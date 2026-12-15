import { expect, it } from 'vitest';
import { adminLink, getAdminSection, getCurrentView } from './views';

it('reconnaît les vues, y compris les sous-onglets de l’administration', () => {
  expect(getCurrentView('#galerie')).toBe('gallery');
  expect(getCurrentView('#confidentialite')).toBe('privacy');
  expect(getCurrentView('#modalites-de-commande')).toBe('orderInfo');
  expect(getCurrentView('#admin')).toBe('admin');
  expect(getCurrentView('#admin/stock')).toBe('admin');
  expect(getCurrentView('#administration')).toBe('home');
  expect(getCurrentView('')).toBe('home');
});

it('choisit le sous-onglet de l’administration, « demandes » par défaut', () => {
  expect(getAdminSection(adminLink('stock'))).toBe('stock');
  expect(getAdminSection('#admin')).toBe('demandes');
  expect(getAdminSection('#admin/inconnu')).toBe('demandes');
  expect(getAdminSection('#file')).toBe('demandes');
});
