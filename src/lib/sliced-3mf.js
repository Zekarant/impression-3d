import { strFromU8, unzip } from 'fflate';
import { parseDuration, parseGcode } from './gcode-parser';
import { filamentHex, gcodeFilaments } from './quote-filaments';

const SLICE_INFO = 'metadata/slice_info.config';
const GCODE_FILE = /\.(?:gcode|gco|g)$/i;
const PLATE_GCODE = /(?:^|\/)plate_(\d+)\.(?:gcode|gco|g)$/i;
const MIB = 1024 * 1024;
export const MAX_SLICED_3MF_BYTES = 256 * MIB;
const MAX_GCODE_BYTES = 128 * MIB;
const MAX_METADATA_BYTES = MIB;

const normalizePath = name => name.replaceAll('\\', '/').replace(/^\/+/, '').toLowerCase();

function extractEntries(archive, filter) {
  return new Promise((resolve, reject) => {
    unzip(archive, { filter }, (error, entries) => error ? reject(error) : resolve(entries));
  });
}

function numericValue(text) {
  const value = text?.trim();
  if (!/^\d+(?:[.,]\d+)?$/.test(value ?? '')) return null;
  const number = Number(value.replace(',', '.'));
  return Number.isFinite(number) ? number : null;
}

function readPlates(bytes) {
  if (!bytes) return [];
  try {
    // Creality Print et OrcaSlicer écrivent ces mesures dans slice_info.config.
    const xml = strFromU8(bytes);
    if (/<!DOCTYPE\b/i.test(xml)) return [];
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.documentElement?.localName !== 'config' || doc.getElementsByTagName('parsererror').length) return [];

    return Array.from(doc.getElementsByTagName('plate'), (plate, index) => {
      const metadata = new Map(Array.from(plate.childNodes)
        .filter(node => node.localName === 'metadata')
        .map(node => [node.getAttribute('key'), node.getAttribute('value')]));
      const weight = numericValue(metadata.get('weight')?.replace(/\s*g$/i, ''));
      const filaments = Array.from(plate.getElementsByTagName('filament'), (node, i) => ({
        slot: numericValue(node.getAttribute('id')) || i + 1,
        grams: numericValue(node.getAttribute('used_g')),
        hex: filamentHex(node.getAttribute('color')),
        material: node.getAttribute('type')?.trim().toLowerCase() || null,
      }));
      const filamentTotal = filaments.every(row => row.grams !== null)
        ? filaments.reduce((sum, row) => sum + row.grams, 0) : 0;
      const prediction = metadata.get('prediction');
      const seconds = numericValue(prediction);
      return {
        id: String(numericValue(metadata.get('index')) || index + 1),
        grams: weight || filamentTotal,
        hours: (seconds ?? 0) / 3600 || parseDuration(prediction) || 0,
        filaments: filaments.filter(row => row.grams > 0),
      };
    });
  } catch {
    return [];
  }
}

// Le devis porte sur l'archive entière. Un total n'est utilisable que si
// chaque plateau fournit la mesure, dans le XML ou dans son G-code.
export async function parseSliced3mf(file) {
  if (!file || file.size > MAX_SLICED_3MF_BYTES) return null;
  try {
    const archive = new Uint8Array(await file.arrayBuffer());
    const gcodeFiles = [];
    let foundSliceInfo = false;
    const metadata = await extractEntries(archive, entry => {
      const name = normalizePath(entry.name);
      if (GCODE_FILE.test(name)) {
        const index = name.match(PLATE_GCODE)?.[1];
        gcodeFiles.push({ name: entry.name, id: index ? String(Number(index)) : null, size: entry.originalSize });
      }
      if (foundSliceInfo || name !== SLICE_INFO || entry.originalSize > MAX_METADATA_BYTES) return false;
      foundSliceInfo = true;
      return true;
    });
    const sliceInfo = Object.entries(metadata).find(([name]) => normalizePath(name) === SLICE_INFO)?.[1];
    const plates = new Map(readPlates(sliceInfo).map(plate => [plate.id, plate]));
    const indexedFiles = gcodeFiles.filter(entry => entry.id !== null);
    // Les G-codes nommés par plateau priment sur les autres fichiers embarqués.
    const singlePlate = plates.size === 1 && gcodeFiles.length === 1 ? plates.keys().next().value : null;
    const canMatchUnnamed = plates.size === 0 || singlePlate !== null;
    const printFiles = indexedFiles.length ? indexedFiles : (canMatchUnnamed ? gcodeFiles : []);

    for (const { name, id, size } of printFiles) {
      const key = id ?? singlePlate ?? name;
      const plate = plates.get(key) ?? { grams: 0, hours: 0 };
      plates.set(key, plate);
      if ((plate.grams && plate.hours) || size > MAX_GCODE_BYTES) continue;

      const files = await extractEntries(archive, entry => entry.name === name && entry.originalSize <= MAX_GCODE_BYTES);
      if (!files[name]) continue;
      const stats = await parseGcode(new Blob([files[name]]), { estimateWeightFromLength: false });
      plate.grams ||= stats?.grams || 0;
      plate.hours ||= stats?.hours || 0;
      if (!plate.filaments?.length) plate.filaments = gcodeFilaments(stats);
    }

    const values = [...plates.values()];
    const total = field => {
      if (!values.every(plate => plate[field] > 0)) return 0;
      const sum = values.reduce((value, plate) => value + plate[field], 0);
      return Number.isFinite(sum) ? sum : 0;
    };
    const grams = total('grams');
    const hours = total('hours');
    const filaments = new Map();
    if (grams) {
      for (const plate of values) {
        for (const row of plate.filaments ?? []) {
          const key = JSON.stringify([row.slot, row.hex, row.material]);
          const current = filaments.get(key);
          filaments.set(key, { ...row, grams: (current?.grams ?? 0) + row.grams });
        }
      }
    }
    return grams || hours ? { format: '3mf', grams, hours, plateCount: values.length,
      ...(filaments.size && { filaments: [...filaments.values()].sort((a, b) => a.slot - b.slot) }),
    } : null;
  } catch {
    return null;
  }
}
