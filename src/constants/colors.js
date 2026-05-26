export const PRESET_COLORS = [
  { name: 'Noir',    hex: '#1a1a1a' },
  { name: 'Blanc',   hex: '#f5f5f0' },
  { name: 'Gris',    hex: '#9ca3af' },
  { name: 'Rouge',   hex: '#dc2626' },
  { name: 'Orange',  hex: '#ea580c' },
  { name: 'Jaune',   hex: '#facc15' },
  { name: 'Vert',    hex: '#16a34a' },
  { name: 'Bleu',    hex: '#2563eb' },
  { name: 'Violet',  hex: '#7c3aed' },
  { name: 'Rose',    hex: '#ec4899' },
  { name: 'Au choix', hex: null },
];

export const DEFAULT_COLOR = PRESET_COLORS[PRESET_COLORS.length - 1]; // "Au choix"

export const MAX_MULTI_COLORS = 4; // limite système CFS du K2 Combo
