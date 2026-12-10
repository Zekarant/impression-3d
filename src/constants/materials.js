// Matériaux de filament disponibles, avec leur densité (g/cm³).
// La densité sert à affiner l'estimation du poids/prix à partir du volume.

export const MATERIALS = {
  pla:   { name: 'PLA',        density: 1.24 },
  petg:  { name: 'PETG',       density: 1.27 },
};

const MATERIAL_HISTORY = {
  ...MATERIALS,
  abs:   { name: 'ABS',        density: 1.04 },
  asa:   { name: 'ASA',        density: 1.07 },
  tpu:   { name: 'TPU (flex)', density: 1.21 },
  nylon: { name: 'Nylon (PA)', density: 1.14 },
  pc:    { name: 'PC',         density: 1.20 },
};

export const DEFAULT_MATERIAL = 'pla';

export const materialName = (key) => MATERIAL_HISTORY[key]?.name || null;
export const materialDensity = (key) => MATERIAL_HISTORY[key]?.density ?? null;
