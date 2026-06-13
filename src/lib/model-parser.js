// Point d'entrée unifié pour l'estimation de volume des modèles 3D.
// Dispatche vers le parser adapté selon l'extension du fichier.
//
// Renvoie { volumeCm3, format } ('binary' | 'ascii' | '3mf'), ou null si le
// format n'est pas reconnu / le parsing échoue.

import { parseSTL } from './stl-parser';
import { parse3MF } from './threemf-parser';

export async function parseModel(file) {
  if (!file?.name) return null;
  if (/\.3mf$/i.test(file.name)) return parse3MF(file);
  if (/\.stl$/i.test(file.name)) return parseSTL(file);
  return null;
}

export { parseSTL, parse3MF };
