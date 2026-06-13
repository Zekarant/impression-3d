// Parser STL minimaliste — supporte binaire et ASCII.
// Calcule le volume d'un mesh fermé via la méthode de la somme algébrique
// des volumes signés de tétraèdres (origine, tri[0], tri[1], tri[2]).
//
// Renvoie le volume en cm³ (les unités STL sont conventionnellement en mm).

const isBinarySTL = (buffer) => {
  // Si le fichier commence par "solid " (ASCII), il peut être ASCII OU binaire
  // (certains slicers mettent quand même "solid" en en-tête binaire).
  // Méthode robuste : vérifier si la taille correspond à 80 + 4 + nTri*50.
  if (buffer.byteLength < 84) return false;
  const view = new DataView(buffer);
  const nTri = view.getUint32(80, true);
  const expected = 84 + nTri * 50;
  return buffer.byteLength === expected;
};

const parseBinary = (buffer) => {
  const view = new DataView(buffer);
  const nTri = view.getUint32(80, true);
  let volumeMm3 = 0;
  let offset = 84;
  for (let i = 0; i < nTri; i++) {
    offset += 12; // skip normal
    const x1 = view.getFloat32(offset, true);     const y1 = view.getFloat32(offset + 4, true);  const z1 = view.getFloat32(offset + 8, true);
    const x2 = view.getFloat32(offset + 12, true); const y2 = view.getFloat32(offset + 16, true); const z2 = view.getFloat32(offset + 20, true);
    const x3 = view.getFloat32(offset + 24, true); const y3 = view.getFloat32(offset + 28, true); const z3 = view.getFloat32(offset + 32, true);
    offset += 36 + 2; // 3 vertices + attribute byte count
    volumeMm3 += signedTetraVolume(x1, y1, z1, x2, y2, z2, x3, y3, z3);
  }
  return Math.abs(volumeMm3);
};

const parseAscii = (text) => {
  const re = /vertex\s+(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s+(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s+(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;
  const verts = [];
  let m;
  while ((m = re.exec(text)) !== null) {
    verts.push(parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]));
  }
  let volumeMm3 = 0;
  for (let i = 0; i + 8 < verts.length; i += 9) {
    volumeMm3 += signedTetraVolume(
      verts[i],     verts[i + 1], verts[i + 2],
      verts[i + 3], verts[i + 4], verts[i + 5],
      verts[i + 6], verts[i + 7], verts[i + 8],
    );
  }
  return Math.abs(volumeMm3);
};

// Volume signé du tétraèdre (origine, p1, p2, p3). Réutilisé par le parser 3MF.
export const signedTetraVolume = (x1, y1, z1, x2, y2, z2, x3, y3, z3) =>
  (x1 * (y2 * z3 - y3 * z2) - x2 * (y1 * z3 - y3 * z1) + x3 * (y1 * z2 - y2 * z1)) / 6;

// Lit un File ou Blob STL et renvoie { volumeCm3, format }.
// Renvoie null si le parsing échoue (fichier non-STL, taille trop grande, etc.).
export async function parseSTL(file) {
  try {
    const buffer = await file.arrayBuffer();
    if (isBinarySTL(buffer)) {
      const volumeMm3 = parseBinary(buffer);
      return { volumeCm3: volumeMm3 / 1000, format: 'binary' };
    }
    const text = new TextDecoder('utf-8').decode(buffer);
    if (!text.includes('vertex')) return null;
    const volumeMm3 = parseAscii(text);
    return { volumeCm3: volumeMm3 / 1000, format: 'ascii' };
  } catch (e) {
    console.warn('[parseSTL] échec:', e);
    return null;
  }
}
