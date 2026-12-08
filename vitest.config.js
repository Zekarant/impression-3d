import { defineConfig } from 'vitest/config';

// Tests unitaires (`npm test`). Les tests de règles Firestore (tests/rules)
// exigent l'émulateur : ils ont leur propre config et script (`npm run test:rules`).
export default defineConfig({
  test: {
    exclude: ['node_modules/**', 'dist/**', 'tests/rules/**'],
  },
});