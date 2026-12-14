import { formatFilamentUsed } from './spools';

export const MAX_PRINT_PROFILE_LENGTH = 120;
export const MAX_PRINT_SETTINGS_LENGTH = 2000;
const validId = id => typeof id === 'string' && /^[\w-]{1,64}$/.test(id);

export function repeatRequestId(request) {
  return request && !request.fromGallery && ['completed', 'picked_up'].includes(request.status)
    && validId(request.id) ? request.id : undefined;
}

export function recipeFilament(request, recipe) {
  return formatFilamentUsed(request.filamentUsed) || recipe?.filament || '';
}

export function updatePrintRecipe(request, current, draft, expectedRevision) {
  const revision = current?.revision ?? 0;
  if (revision !== expectedRevision) throw new Error('La fiche a changé. Rouvre-la pour voir la dernière version.');
  const profile = draft.profile.trim();
  const settings = draft.settings.trim();
  if (profile.length > MAX_PRINT_PROFILE_LENGTH || settings.length > MAX_PRINT_SETTINGS_LENGTH) {
    throw new RangeError('Le profil ou les réglages dépassent la longueur autorisée.');
  }
  return { profile, settings, filament: recipeFilament(request, current).slice(0, 2000), revision: revision + 1 };
}

export async function findPreviousPrintRecipe(request, loadRequest, loadRecipe) {
  const visited = new Set([request.id]);
  let id = request.repeatOf;
  let previousFilament = null;
  while (validId(id) && !visited.has(id)) {
    visited.add(id);
    const source = await loadRequest(id);
    if (!source || (source.ownerUid ?? null) !== (request.ownerUid ?? null)) break;
    const recipe = await loadRecipe(id);
    const previous = {
      partName: source.partName,
      profile: recipe?.profile ?? '',
      settings: recipe?.settings ?? '',
      filament: recipeFilament(source, recipe),
    };
    if (previous.profile || previous.settings) return previous;
    if (previous.filament && !previousFilament) previousFilament = previous;
    id = source.repeatOf;
  }
  return previousFilament;
}
