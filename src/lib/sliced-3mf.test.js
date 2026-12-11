import { DOMParser } from '@xmldom/xmldom';
import { strToU8, zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseSliced3mf } from './sliced-3mf';

const sliceInfo = 'Metadata/slice_info.config';
const config = (...plates) => `<?xml version="1.0" encoding="UTF-8"?><config>${plates.join('')}</config>`;
const plate = (index, fields, filament = '') => `<plate><metadata key="index" value="${index}"/>${
  Object.entries(fields).map(([key, value]) => `<metadata key="${key}" value="${value}"/>`).join('')
}${filament}</plate>`;
const archive = entries => new Blob([zipSync(Object.fromEntries(
  Object.entries(entries).map(([name, text]) => [name, strToU8(text)]),
))]);

beforeEach(() => vi.stubGlobal('DOMParser', DOMParser));
afterEach(() => vi.unstubAllGlobals());

describe('parseSliced3mf', () => {
  it('lit le poids et la durée du slicer sans compter une deuxième fois le G-code', async () => {
    const file = archive({
      [sliceInfo]: config(plate(1, { prediction: '7200', weight: '38.5' })),
      'Metadata/plate_1.gcode': ';TIME:9000\n; total filament used [g] = 90',
      '3D/3dmodel.model': '<model>maillage</model>',
    });
    await expect(parseSliced3mf(file)).resolves.toEqual({ format: '3mf', grams: 38.5, hours: 2, plateCount: 1 });
  });

  it('cumule plusieurs plateaux et utilise les grammes par filament si le poids total manque', async () => {
    const file = archive({
      [sliceInfo]: config(
        plate(2, { prediction: '1h 30m' }, '<filament used_g="2.5"/><filament used_g="7.5"/>'),
        plate(4, { prediction: '1800', weight: '12,5 g' }),
      ),
    });
    await expect(parseSliced3mf(file)).resolves.toMatchObject({ grams: 22.5, hours: 2, plateCount: 2 });
  });

  it('complète les champs manquants de chaque plateau avec le G-code correspondant', async () => {
    const file = archive({
      [sliceInfo]: config(plate(2, { prediction: '3600' }), plate(4, { weight: '20' })),
      'Metadata/plate_2.gcode': ';TIME:8000\n; total filament used [g] = 10',
      'Metadata/plate_4.gcode': ';TIME:1800\n; total filament used [g] = 99',
    });
    await expect(parseSliced3mf(file)).resolves.toMatchObject({ grams: 30, hours: 1.5, plateCount: 2 });
  });

  it('additionne les poids des mêmes filaments sur plusieurs plateaux', async () => {
    const file = archive({
      [sliceInfo]: config(
        plate(1, { prediction: '3600', weight: '25' },
          '<filament id="1" type="PLA" color="#8855AA" used_g="20"/><filament id="3" type="PETG" color="#111111FF" used_g="5"/>'),
        plate(2, { prediction: '900', weight: '6' },
          '<filament id="3" type="PETG" color="#111111" used_g="6"/>'),
      ),
    });
    await expect(parseSliced3mf(file)).resolves.toMatchObject({ grams: 31, filaments: [
      { slot: 1, material: 'pla', hex: '#8855aa', grams: 20 },
      { slot: 3, material: 'petg', hex: '#111111', grams: 11 },
    ] });
  });

  it('laisse le poids vide s’il manque pour un plateau et conserve la durée totale', async () => {
    const file = archive({
      [sliceInfo]: config(
        plate(1, { prediction: '3600', weight: '10' }),
        plate(2, { prediction: '1800' }, '<filament used_g="4"/><filament used_m="2"/>'),
      ),
    });
    await expect(parseSliced3mf(file)).resolves.toMatchObject({ grams: 0, hours: 1.5, plateCount: 2 });
  });

  it('lit les fichiers de production embarqués sans métadonnées XML', async () => {
    const file = archive({
      'piece.gcode': ';TIME:3600\n; total filament used [g] = 15',
      'autre.gcode': ';TIME:900\n; total filament used [g] = 5',
    });
    await expect(parseSliced3mf(file)).resolves.toMatchObject({ grams: 20, hours: 1.25, plateCount: 2 });
  });

  it('ne transforme pas une longueur de filament en poids pour un 3MF', async () => {
    const file = archive({ 'Metadata/plate_1.gcode': ';TIME:900\n; filament used [mm] = 1000' });
    await expect(parseSliced3mf(file)).resolves.toMatchObject({ grams: 0, hours: 0.25, plateCount: 1 });
  });

  it('laisse la saisie manuelle pour un projet non découpé ou une archive illisible', async () => {
    await expect(parseSliced3mf(archive({ '3D/3dmodel.model': '<model/>' }))).resolves.toBeNull();
    await expect(parseSliced3mf(new Blob(['archive invalide']))).resolves.toBeNull();
  });
});
