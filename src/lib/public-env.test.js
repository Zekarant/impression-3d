import { expect, it } from 'vitest';

const sources = import.meta.glob('../**/*.{js,jsx}', { query: '?raw', import: 'default', eager: true });

// Vite remplace `import.meta.env` sans nom de variable par un objet qui contient toutes
// les variables VITE_* du projet : une seule occurrence suffit à les publier.
it('chaque variable publique est lue par son nom', () => {
  const leaks = Object.entries(sources)
    .filter(([path]) => !path.endsWith('.test.js'))
    .filter(([, code]) => /import\.meta\.env(?!\.[A-Z])/.test(code.replace(/\/\/.*$/gm, '')))
    .map(([path]) => path);
  expect(Object.keys(sources).length).toBeGreaterThan(50);
  expect(leaks).toEqual([]);
});
