import { describe, it, expect } from 'vitest';
import { parseSTL, signedTetraVolume } from './stl-parser';

// Cube de 10 mm de côté (= 1 cm³), 12 triangles orientés vers l'extérieur.
const CUBE = [
  [[0,0,0],[0,10,0],[10,10,0]], [[0,0,0],[10,10,0],[10,0,0]],       // bas
  [[0,0,10],[10,0,10],[10,10,10]], [[0,0,10],[10,10,10],[0,10,10]], // haut
  [[0,0,0],[10,0,0],[10,0,10]], [[0,0,0],[10,0,10],[0,0,10]],       // avant
  [[0,10,0],[0,10,10],[10,10,10]], [[0,10,0],[10,10,10],[10,10,0]], // arrière
  [[0,0,0],[0,0,10],[0,10,10]], [[0,0,0],[0,10,10],[0,10,0]],       // gauche
  [[10,0,0],[10,10,0],[10,10,10]], [[10,0,0],[10,10,10],[10,0,10]], // droite
];

const binaryStl = (tris) => {
  const buf = new ArrayBuffer(84 + tris.length * 50);
  const view = new DataView(buf);
  view.setUint32(80, tris.length, true);
  tris.forEach((tri, i) => {
    let o = 84 + i * 50 + 12; // normale ignorée
    tri.forEach((v) => v.forEach((c) => { view.setFloat32(o, c, true); o += 4; }));
  });
  return new Blob([buf]);
};

const asciiStl = (tris) =>
  'solid cube\n' +
  tris.map((t) => `facet normal 0 0 0\n outer loop\n${t.map((v) => `  vertex ${v.join(' ')}`).join('\n')}\n endloop\nendfacet`).join('\n') +
  '\nendsolid cube\n';

describe('signedTetraVolume', () => {
  it('vaut 1/6 pour le tétraèdre unité', () => {
    expect(signedTetraVolume(1, 0, 0, 0, 1, 0, 0, 0, 1)).toBeCloseTo(1 / 6, 10);
  });
});

describe('parseSTL', () => {
  it('calcule le volume d\'un cube binaire (10 mm → 1 cm³)', async () => {
    const r = await parseSTL(binaryStl(CUBE));
    expect(r.format).toBe('binary');
    expect(r.volumeCm3).toBeCloseTo(1, 5);
  });

  it('calcule le volume d\'un cube ASCII', async () => {
    const r = await parseSTL(new Blob([asciiStl(CUBE)]));
    expect(r.format).toBe('ascii');
    expect(r.volumeCm3).toBeCloseTo(1, 5);
  });

  it('le volume ne dépend pas de la position du modèle', async () => {
    const moved = CUBE.map((t) => t.map(([x, y, z]) => [x + 123, y - 40, z + 7]));
    expect((await parseSTL(binaryStl(moved))).volumeCm3).toBeCloseTo(1, 4);
  });

  it('reconnaît un STL binaire dont l\'en-tête commence par « solid »', async () => {
    const blob = binaryStl(CUBE);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    bytes.set(new TextEncoder().encode('solid exporté par un slicer'), 0);
    const r = await parseSTL(new Blob([bytes]));
    expect(r.format).toBe('binary');
    expect(r.volumeCm3).toBeCloseTo(1, 5);
  });

  it('renvoie null pour un fichier qui n\'est pas un STL', async () => {
    expect(await parseSTL(new Blob(['hello world']))).toBeNull();
    expect(await parseSTL(new Blob([]))).toBeNull();
  });
});