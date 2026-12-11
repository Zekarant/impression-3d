export const VIEW_LINKS = {
  home: '#accueil',
  queue: '#file',
  new: '#nouvelle-demande',
  pricing: '#tarifs',
  gallery: '#galerie',
  mine: '#mes-demandes',
  admin: '#admin',
};

export function getCurrentView() {
  return Object.keys(VIEW_LINKS).find(view => VIEW_LINKS[view] === window.location.hash) ?? 'home';
}
