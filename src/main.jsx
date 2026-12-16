import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Après un déploiement, un onglet resté ouvert réclame d'anciens fichiers JS qui
// n'existent plus. On recharge la page une fois pour prendre la nouvelle version ;
// le drapeau évite une boucle si le fichier manque vraiment.
const RELOAD_FLAG = 'impression3d_reloaded_for_update'
window.addEventListener('vite:preloadError', (event) => {
  if (sessionStorage.getItem(RELOAD_FLAG)) return
  event.preventDefault()
  sessionStorage.setItem(RELOAD_FLAG, '1')
  window.location.reload()
})
window.addEventListener('load', () => {
  setTimeout(() => sessionStorage.removeItem(RELOAD_FLAG), 10_000)
}, { once: true })

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(error => {
      console.warn('Le mode hors connexion n’a pas pu être activé.', error)
    })
  }, { once: true })
}
