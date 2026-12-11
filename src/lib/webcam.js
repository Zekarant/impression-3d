import { BRIDGE_HOST, BRIDGE_PORT } from './moonraker.js';

export const CAMERA_PATH = '/camera';
const CAMERA_URL = `http://${BRIDGE_HOST}:${BRIDGE_PORT}${CAMERA_PATH}`;
const GATHERING_LIMIT = 2500;
const CONNECTION_LIMIT = 15000;

export class WebcamError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'WebcamError';
    this.status = status;
  }
}

// La K2 ne gère pas l'échange progressif des candidats : on attend qu'ils soient tous dans l'offre.
function gatherCandidates(peer, signal) {
  if (peer.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise(resolve => {
    const done = () => {
      clearTimeout(timer);
      peer.removeEventListener('icegatheringstatechange', check);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const check = () => peer.iceGatheringState === 'complete' && done();
    const timer = setTimeout(done, GATHERING_LIMIT);
    peer.addEventListener('icegatheringstatechange', check);
    signal.addEventListener('abort', done, { once: true });
  });
}

async function exchange(code, offer, signal, fetchCamera) {
  const response = await fetchCamera(CAMERA_URL, {
    method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store', redirect: 'error',
    targetAddressSpace: 'loopback', signal,
    headers: { Authorization: `Bearer ${code}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: offer.type, sdp: offer.sdp }),
  });
  if (response.status === 401) throw new WebcamError('Code webcam incorrect. Relis le code dans le terminal du relais.', 401);
  if (!response.ok) {
    throw new WebcamError('Caméra indisponible : la K2 ne répond pas à la demande de direct. La cause exacte s’affiche dans le terminal du relais.', response.status);
  }
  const answer = await response.json();
  if (answer?.type !== 'answer' || typeof answer.sdp !== 'string') throw new WebcamError('Réponse de la caméra illisible.');
  return answer;
}

/**
 * Ouvre le direct WebRTC de la K2. La négociation passe par le relais local,
 * la vidéo arrive ensuite directement de l'imprimante.
 * Retourne la connexion ; l'appelant la ferme avec peer.close().
 */
export async function connectWebcam(code, { signal, onStream, onLost, fetchCamera = fetch, createPeer = () => new RTCPeerConnection() }) {
  const peer = createPeer();
  const close = () => peer.close();
  signal.addEventListener('abort', close, { once: true });
  let timer;
  try {
    peer.addTransceiver('video', { direction: 'recvonly' });
    peer.addEventListener('track', event => onStream(event.streams[0] ?? new MediaStream([event.track])));
    await peer.setLocalDescription(await peer.createOffer());
    await gatherCandidates(peer, signal);
    signal.throwIfAborted();
    const answer = await exchange(code, peer.localDescription, signal, fetchCamera);
    await peer.setRemoteDescription(answer);

    await new Promise((resolve, reject) => {
      const check = () => {
        if (peer.connectionState === 'connected') resolve();
        if (peer.connectionState === 'failed') reject(new WebcamError('La K2 n’a pas pu envoyer la vidéo à ce PC. Vérifie qu’il est sur le même réseau.'));
      };
      timer = setTimeout(() => reject(new WebcamError('La caméra ne répond pas.')), CONNECTION_LIMIT);
      peer.addEventListener('connectionstatechange', check);
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      check();
    });
    peer.addEventListener('connectionstatechange', () => {
      if (['failed', 'disconnected', 'closed'].includes(peer.connectionState) && !signal.aborted) onLost?.();
    });
    return peer;
  } catch (error) {
    close();
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', close);
  }
}
