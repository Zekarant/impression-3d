export const VIEW_LINKS = {
  home: '#accueil',
  queue: '#file',
  new: '#nouvelle-demande',
  pricing: '#tarifs',
  gallery: '#galerie',
  mine: '#mes-demandes',
  privacy: '#confidentialite',
  orderInfo: '#modalites-de-commande',
  admin: '#admin',
};

// Sous-onglets de l'administration : `#admin/<section>`. Le premier est l'onglet par défaut.
export const ADMIN_SECTIONS = ['demandes', 'imprimante', 'stock', 'galerie', 'historique', 'reglages'];

export const adminLink = section => `${VIEW_LINKS.admin}/${section}`;

export function getCurrentView(hash = window.location.hash) {
  if (hash === VIEW_LINKS.admin || hash.startsWith(`${VIEW_LINKS.admin}/`)) return 'admin';
  return Object.keys(VIEW_LINKS).find(view => VIEW_LINKS[view] === hash) ?? 'home';
}

export function getAdminSection(hash = window.location.hash) {
  const section = hash.startsWith(`${VIEW_LINKS.admin}/`) ? hash.slice(VIEW_LINKS.admin.length + 1) : '';
  return ADMIN_SECTIONS.includes(section) ? section : ADMIN_SECTIONS[0];
}
