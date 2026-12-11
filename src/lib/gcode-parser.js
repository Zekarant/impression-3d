// Lecture des statistiques d'impression d'un fichier G-code déjà « slicé ».
//
// Les slicers (Creality Print, OrcaSlicer, PrusaSlicer, Bambu Studio, Cura…)
// écrivent le temps et la consommation de filament en commentaires, au début
// et/ou à la fin du fichier. On ne lit donc que ces deux extrémités
// (File.slice) : un G-code de 100 Mo ne charge jamais plus de ~1,5 Mo en mémoire.
//
// Renvoie les mesures du slicer ou null si
// aucune donnée exploitable n'est trouvée.
//   - grams       : poids total de filament (g), tous filaments confondus
//   - hours       : durée d'impression estimée par le slicer (h)
//   - perFilament : poids par filament (g) pour les impressions multi-couleurs
//                   (tableau, mêmes positions que dans le slicer), ou null

const HEAD_BYTES = 512 * 1024;
const TAIL_BYTES = 1024 * 1024;

const PLA_DENSITY = 1.24;
const DEFAULT_DIAMETER = 1.75; // mm

const num = (s) => {
  const n = parseFloat(String(s).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

// "1d 2h 3m 4s" | "2h 3m" | "45m 10s" → heures
export function parseDuration(text) {
  if (!text) return null;
  let seconds = 0;
  let found = false;
  for (const [, value, unit] of text.matchAll(/(\d+(?:[.,]\d+)?)\s*([dhms])\b/gi)) {
    const v = num(value);
    if (v === null) continue;
    found = true;
    seconds += v * { d: 86400, h: 3600, m: 60, s: 1 }[unit.toLowerCase()];
  }
  return found && Number.isFinite(seconds) && seconds > 0 ? seconds / 3600 : null;
}

// Valeurs séparées par des virgules ("12.3, 4.5, 0.00") → tableau de nombres.
const numberList = (s) => {
  if (!s) return [];
  const values = s.split(s.includes(';') ? ';' : ',').map(value => {
    const token = value.trim();
    return /^\d+(?:[.,]\d+)?$/.test(token) ? num(token) : null;
  });
  return values.every(Number.isFinite) ? values : [];
};
const sum = (values) => values.reduce((total, value) => total + value, 0);

// Un total peut être écrit avec une virgule décimale, ou sous forme de liste
// Bambu (poids par filament, séparés par des virgules sans espaces).
function reportedWeight(text) {
  if (!text) return [];
  if (/^\d+(?:[.,]\d+)?$/.test(text)) return [num(text)];
  return numberList(text);
}

// Longueur de filament (mm) → poids (g) via diamètre et densité.
const lengthToGrams = (mm, diameter, density) => {
  const areaCm2 = Math.PI * (diameter / 2) ** 2 / 100;
  return (mm / 10) * areaCm2 * density;
};

// Extrait les stats depuis le texte des commentaires. Exporté pour les tests.
export function parseGcodeText(text, { defaultDensity = PLA_DENSITY, estimateWeightFromLength = true } = {}) {
  const line = (re) => text.match(re)?.[1]?.trim() ?? null;

  // ---- Durée ----
  const hours =
    parseDuration(line(/^;\s*estimated printing time \(normal mode\)\s*[=:]\s*(.+)$/im)) ??
    // Bambu : "; model printing time: 1h 2m 3s; total estimated time: 1h 5m 3s"
    // (sur la même ligne), d'où l'absence d'ancrage en début de ligne.
    parseDuration(line(/total estimated time\s*[=:]\s*([^;\r\n]+)/i)) ??
    parseDuration(line(/model printing time\s*[=:]\s*([^;\r\n]+)/i)) ??
    (() => {
      const cura = num(line(/^;TIME:\s*(\d+)/m));
      return cura ? cura / 3600 : null;
    })();

  // ---- Poids ----
  const weights = numberList(line(/^;[ \t]*filament used \[g\][ \t]*[=:][ \t]*([^\r\n]+)/im));
  const total = reportedWeight(line(/^;[ \t]*total filament (?:used|weight) \[g\][ \t]*[=:][ \t]*([^\r\n]+)/im));
  let perFilament = weights.length > 1 ? weights : total.length > 1 ? total : null;
  let grams = sum(total) || sum(weights);

  const colorList = line(/^;[ \t]*filament_colou?r[ \t]*[=:][ \t]*([^\r\n]+)/im);
  const materialList = line(/^;[ \t]*filament_type[ \t]*[=:][ \t]*([^\r\n]+)/im);
  const colors = colorList?.split(/[;,]/).map(value => {
    const hex = value.trim().replace(/^"|"$/g, '');
    return /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(hex) ? hex.slice(0, 7).toLowerCase() : null;
  });
  const purge = reportedWeight(line(/^;[ \t]*(?:total )?(?:(?:purged|flushed) filament|filament (?:purged|flushed)|(?:purge|flush)(?: filament| weight)?) \[g\][ \t]*[=:][ \t]*([^\r\n]+)/im));

  // Pas de poids ? On le déduit de la longueur de filament.
  if (!grams && estimateWeightFromLength) {
    const densities = reportedWeight(line(/^;[ \t]*filament_density[ \t]*[=:][ \t]*([^\r\n]+)/im));
    const diameters = reportedWeight(line(/^;[ \t]*filament_diameter[ \t]*[=:][ \t]*([^\r\n]+)/im));
    const weightFromLength = (length, index) => lengthToGrams(
      length, diameters[index] || diameters[0] || DEFAULT_DIAMETER, densities[index] || densities[0] || defaultDensity,
    );

    const mmList = line(/^;\s*filament used \[mm\]\s*[=:]\s*(.+)$/im);
    const cura = line(/^;\s*Filament used:\s*([\d.,]+)\s*m\b/im); // mètres
    if (mmList) {
      const converted = numberList(mmList).map(weightFromLength);
      grams = sum(converted);
      if (converted.length > 1) perFilament = converted;
    } else if (cura) {
      const m = num(cura);
      grams = m ? weightFromLength(m * 1000, 0) : null;
    }
  }

  if (!grams && !hours) return null;
  const filamentColors = colors?.some(Boolean) && colors.length === (perFilament?.length ?? 1) ? colors : null;
  const materials = materialList?.split(/[;,]/).map(value => value.trim().replace(/^"|"$/g, '').toLowerCase());
  const filamentMaterials = materials?.length === (perFilament?.length ?? 1) ? materials : null;

  const slicer =
    line(/^;\s*generated by\s+(.+?)\s*(?:on|at|$)/im) ??
    line(/^;\s*(?:Creality Print|OrcaSlicer|PrusaSlicer|BambuStudio|Cura_SteamEngine)[^\r\n]*/im) ??
    null;

  return { format: 'gcode', grams: grams || 0, hours: hours || 0, perFilament, filamentColors,
    ...(filamentMaterials && { filamentMaterials }),
    purgeGrams: purge.length ? sum(purge) : null, slicer };
}

const readSlice = (blob) => blob.text();

// Certains slicers balisent la purge sans écrire son poids. En lecture devis
// seulement, on estime l'extrusion nette des blocs physiques complets.
// Les volumes de configuration et les blocs virtuels ne sont pas cumulés.
async function scanTaggedPurge(file, metadata, defaultDensity) {
  const configValues = key => numberList(metadata.match(new RegExp(`^;[ \\t]*${key}[ \\t]*[=:][ \\t]*([^\\r\\n]+)`, 'im'))?.[1]);
  const diameters = configValues('filament_diameter');
  const densities = configValues('filament_density');
  let e = null;
  let tool = 0;
  let relative = false;
  let relativeE = false;
  let millimeters = true;
  let volumetric = false;
  let block = null;
  let total = 0;
  let found = false;
  let remainder = '';

  const consume = (raw) => {
    const text = raw.trim();
    if (/^;\s*VFLUSH_(?:START|END)\b/i.test(text)) return false;
    if (/^;\s*FLUSH_START\b/i.test(text)) {
      if (block !== null) return false;
      block = 0;
      return true;
    }
    if (/^;\s*FLUSH_END\b/i.test(text)) {
      if (block === null) return false;
      total += Math.max(0, block);
      block = null;
      return true;
    }
    const command = text.split(';', 1)[0].match(/^(G0?0|G0?1|G20|G21|G90|G91|G92|M82|M83|M200|T\d+)(?=[\sA-Z]|$)(.*)$/i);
    if (!command) return true;
    const op = command[1].toUpperCase();
    const args = command[2];
    if (op === 'M82' || op === 'M83') relativeE = op === 'M83';
    else if (op === 'G90' || op === 'G91') relative = op === 'G91';
    else if (op === 'G20' || op === 'G21') { millimeters = op === 'G21'; e = null; }
    else if (op === 'M200') volumetric = Number(args.match(/(?:^|\s)D(\d+(?:\.\d+)?)/i)?.[1]) > 0;
    else if (op[0] === 'T') {
      const next = Number(op.slice(1));
      if (tool !== next) e = null;
      tool = next;
    } else {
      const value = args.match(/E([+-]?(?:\d+(?:\.\d*)?|\.\d+))/i)?.[1];
      if (value === undefined) return true;
      const position = Number(value);
      if (op === 'G92') {
        e = position;
        return true;
      }
      const delta = relative || relativeE ? position : e === null ? null : position - e;
      e = relative || relativeE ? (e === null ? null : e + position) : position;
      if (block !== null) {
        if (delta === null || !millimeters || volumetric) return false;
        block += lengthToGrams(delta, diameters[tool] || DEFAULT_DIAMETER, densities[tool] || defaultDensity);
        found = true;
      }
    }
    return true;
  };

  for (let offset = 0; offset < file.size; offset += HEAD_BYTES) {
    const chunk = await readSlice(file.slice(offset, offset + HEAD_BYTES));
    const lines = (remainder + chunk).split('\n');
    remainder = lines.pop();
    if (remainder.length > HEAD_BYTES || !lines.every(consume)) return null;
  }
  if (!consume(remainder) || block !== null || !found) return null;
  return Math.round(total * 100) / 100;
}

// `file` : un File. `defaultDensity` : densité du matériau choisi (utilisée
// seulement quand le G-code ne donne que la longueur de filament).
export async function parseGcode(file, options) {
  if (!file) return null;
  try {
    const head = await readSlice(file.slice(0, HEAD_BYTES));
    // Le début suffit pour Bambu/Cura ; Orca/Prusa/Creality écrivent le détail
    // à la fin. On concatène les deux (têtes et queues se recouvrent sur les petits fichiers).
    const tail = file.size > HEAD_BYTES
      ? await readSlice(file.slice(Math.max(HEAD_BYTES, file.size - TAIL_BYTES)))
      : '';
    const metadata = `${head}\n${tail}`;
    const stats = parseGcodeText(metadata, options);
    if (options?.scanPurge && stats && stats.purgeGrams === null) {
      try {
        stats.purgeGrams = await scanTaggedPurge(file, metadata, options.defaultDensity ?? PLA_DENSITY);
        if (stats.purgeGrams !== null) stats.purgeEstimated = true;
      } catch (error) {
        console.warn('Lecture des blocs de purge impossible :', error);
      }
    }
    return stats;
  } catch (e) {
    console.warn('parseGcode failed:', e);
    return null;
  }
}
