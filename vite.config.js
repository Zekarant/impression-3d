import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // En-tête nécessaire pour que la connexion Google par popup fonctionne
  // proprement (sinon le navigateur bloque la lecture de window.closed → COOP).
  build: {
    rolldownOptions: {
      output: {
        // Bibliothèques à part : elles restent en cache quand seule l'app change.
        codeSplitting: {
          groups: [
            { name: 'firebase', test: /node_modules[\\/]@?firebase[\\/]/ },
            { name: 'react', test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    },
  },
})