export const PRESET_COLORS = [
  { name: 'Noir',        hex: '#1a1a1a' },
  { name: 'Blanc',       hex: '#f5f5f0' },
  { name: 'Gris',        hex: '#9ca3af' },
  { name: 'Gris foncé',  hex: '#4b5563' },
  { name: 'Argent',      hex: '#c4c9d2' },
  { name: 'Rouge',       hex: '#dc2626' },
  { name: 'Bordeaux',    hex: '#7f1d1d' },
  { name: 'Orange',      hex: '#ea580c' },
  { name: 'Jaune',       hex: '#facc15' },
  { name: 'Or',          hex: '#caa53d' },
  { name: 'Vert',        hex: '#16a34a' },
  { name: 'Vert clair',  hex: '#84cc16' },
  { name: 'Vert sapin',  hex: '#14532d' },
  { name: 'Turquoise',   hex: '#06b6d4' },
  { name: 'Bleu',        hex: '#2563eb' },
  { name: 'Bleu ciel',   hex: '#38bdf8' },
  { name: 'Bleu marine', hex: '#1e3a8a' },
  { name: 'Violet',      hex: '#7c3aed' },
  { name: 'Rose',        hex: '#ec4899' },
  { name: 'Marron',      hex: '#92400e' },
  { name: 'Beige',       hex: '#e7d8b1' },
  { name: 'Naturel',     hex: '#efe8d8' },
  { name: 'Au choix',    hex: null },
];

export const DEFAULT_COLOR = PRESET_COLORS[PRESET_COLORS.length - 1]; // "Au choix"

export const MAX_MULTI_COLORS = 4; // limite système CFS du K2 Combo
