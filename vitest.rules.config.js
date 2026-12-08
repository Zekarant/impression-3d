import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/rules/**/*.test.js'],
    // Les règles s'exécutent dans un émulateur partagé : pas de fichiers en parallèle.
    fileParallelism: false,
    testTimeout: 20000,
  },
});