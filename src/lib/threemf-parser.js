// Parser 3MF — calcule le volume d'un modèle 3MF côté client.
//
// Un fichier .3mf est une archive ZIP (format OPC) contenant un descripteur XML
// (`3D/3dmodel.model` par convention) qui décrit les maillages : une liste de
// sommets <vertex x y z> et de triangles <triangle v1 v2 v3>.
//
// On décompresse avec fflate, on lit le XML, puis on somme le volume signé des
// tétraèdres de chaque maillage (même méthode que le parser STL). Le résultat
// est converti en cm³ en tenant compte de l'unité déclarée par le modèle.

import { unzipSync, strFromU8 } from 'fflate';
import { signedTetraVolume } from './stl-parser';

// Facteur de conversion vers le millimètre selon l'attribut `unit` du modèle.
// Le 3MF par défaut est en millimètres.
const UNIT_TO_MM = {
  micron: 0.001,
  millimeter: 1,
  centimeter: 10,
  meter: 1000,
  inch: 25.4,
  foot: 304.8,
};

// Seuls les modèles sont décompressés (ni textures, ni vignettes, ni G-code), et
// une archive piégée ne peut pas remplir la mémoire de l'onglet.
const MAX_MODEL_BYTES = 256 * 1024 * 1024;

// Récupère des éléments par nom local, en tolérant les espaces de noms (la
// plupart des 3MF déclarent un namespace par défaut) avec repli sans namespace.
const elementsByTag = (parent, tag) => {
  const ns = parent.getElementsByTagNameNS('*', tag);
  return ns.length ? ns : parent.getElementsByTagName(tag);
};

// Calcule le volume (mm³) de tous les maillages présents dans le XML d'un modèle.
const modelVolumeMm3 = (xmlText) => {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) return 0;

  const modelEl = elementsByTag(doc, 'model')[0];
  const unit = (modelEl?.getAttribute('unit') || 'millimeter').toLowerCase();
  const factor = UNIT_TO_MM[unit] ?? 1;

  let volume = 0;
  const meshes = elementsByTag(doc, 'mesh');
  for (let m = 0; m < meshes.length; m++) {
    const mesh = meshes[m];

    // Sommets → tableau plat [x0,y0,z0, x1,y1,z1, …]
    const vertexEls = elementsByTag(mesh, 'vertex');
    const verts = new Float64Array(vertexEls.length * 3);
    for (let i = 0; i < vertexEls.length; i++) {
      const v = vertexEls[i];
      verts[i * 3]     = parseFloat(v.getAttribute('x'));
      verts[i * 3 + 1] = parseFloat(v.getAttribute('y'));
      verts[i * 3 + 2] = parseFloat(v.getAttribute('z'));
    }

    // Triangles : indices vers les sommets ci-dessus.
    const triEls = elementsByTag(mesh, 'triangle');
    for (let i = 0; i < triEls.length; i++) {
      const t = triEls[i];
      const a = parseInt(t.getAttribute('v1'), 10);
      const b = parseInt(t.getAttribute('v2'), 10);
      const c = parseInt(t.getAttribute('v3'), 10);
      volume += signedTetraVolume(
        verts[a * 3], verts[a * 3 + 1], verts[a * 3 + 2],
        verts[b * 3], verts[b * 3 + 1], verts[b * 3 + 2],
        verts[c * 3], verts[c * 3 + 1], verts[c * 3 + 2],
      );
    }
  }

  // Le volume varie comme le cube du facteur d'échelle linéaire.
  return Math.abs(volume) * factor * factor * factor;
};

// Lit un File/Blob 3MF et renvoie { volumeCm3, format: '3mf' }.
// Renvoie null si le fichier n'est pas un 3MF exploitable.
export async function parse3MF(file) {
  try {
    const buffer = new Uint8Array(await file.arrayBuffer());
    const entries = unzipSync(buffer, {
      filter: ({ name, originalSize }) => /\.model$/i.test(name) && originalSize <= MAX_MODEL_BYTES,
    });

    // On parse TOUS les fichiers *.model de l'archive. Les 3MF de slicers
    // (extension "production") placent les maillages dans des fichiers séparés
    // (3D/Objects/*.model), le 3dmodel.model principal ne contenant que des
    // références — d'où un volume nul si on ne lisait que ce dernier.
    const modelNames = Object.keys(entries);
    if (modelNames.length === 0) return null;

    let volumeMm3 = 0;
    for (const name of modelNames) {
      volumeMm3 += modelVolumeMm3(strFromU8(entries[name]));
    }
    if (!(volumeMm3 > 0)) return null;

    return { volumeCm3: volumeMm3 / 1000, format: '3mf' };
  } catch (e) {
    console.warn('[parse3MF] échec:', e);
    return null;
  }
}
