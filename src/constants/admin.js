// Liste des emails autorisés en mode propriétaire.
// Configurée via la variable d'environnement VITE_ADMIN_EMAILS (CSV).
// Ex: VITE_ADMIN_EMAILS=alice@x.com,bob@y.com
//
// Si la liste est vide, on retombe sur le mode PIN (utile en mode local
// sans Firebase). Si Firebase est actif et que la liste contient l'email
// du user connecté, l'accès admin se fait sans PIN.

const RAW = import.meta.env.VITE_ADMIN_EMAILS || '';

export const ADMIN_EMAILS = RAW
  .split(',')
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

export const ADMIN_WHITELIST_ENABLED = ADMIN_EMAILS.length > 0;

export const isAdminEmail = (email) =>
  !!email && ADMIN_EMAILS.includes(email.toLowerCase());
