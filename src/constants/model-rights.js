// Droits sur le modèle, vérifiés par le propriétaire avant chaque devis payant.
// Le demandeur n'a rien à renseigner : le formulaire reste simple.

export const MODEL_RIGHTS = {
  original: { label: 'Création originale ou pièce technique, sans droits de tiers', sellable: true },
  free: { label: 'Licence libre qui autorise la vente (CC0, CC BY, CC BY-SA…)', sellable: true, credit: true },
  commercial: { label: 'Licence commerciale obtenue auprès de l’auteur', sellable: true, credit: true },
  blocked: { label: 'Vente interdite (NC, usage personnel, personnage, logo, marque…)', sellable: false },
};

export const modelRight = status => Object.hasOwn(MODEL_RIGHTS, status) ? MODEL_RIGHTS[status] : null;

// Valeur stockée dans le devis (`estimate.rights`).
export function rightsValue(status, credit) {
  const right = modelRight(status);
  if (!right) return null;
  const text = right.credit ? String(credit ?? '').trim().slice(0, 300) : '';
  return { status, credit: text || null };
}
