import { expect, it, vi } from 'vitest';
import { connectWebcam } from './webcam';

function fakePeer() {
  const peer = new EventTarget();
  Object.assign(peer, {
    iceGatheringState: 'complete',
    connectionState: 'new',
    localDescription: { type: 'offer', sdp: 'v=0\r\noffre' },
    addTransceiver: vi.fn(),
    createOffer: vi.fn().mockResolvedValue({ type: 'offer', sdp: 'v=0\r\noffre' }),
    setLocalDescription: vi.fn(),
    setRemoteDescription: vi.fn(async () => {
      peer.connectionState = 'connected';
      peer.dispatchEvent(new Event('connectionstatechange'));
    }),
    close: vi.fn(),
  });
  return peer;
}

it('négocie le direct via le relais avec le code dans un en-tête uniquement', async () => {
  const peer = fakePeer();
  const fetchCamera = vi.fn().mockResolvedValue(Response.json({ type: 'answer', sdp: 'v=0\r\nréponse' }));
  const result = await connectWebcam('webcam-test', {
    signal: new AbortController().signal, onStream: vi.fn(), fetchCamera, createPeer: () => peer,
  });
  expect(result).toBe(peer);
  expect(peer.addTransceiver).toHaveBeenCalledWith('video', { direction: 'recvonly' });
  expect(fetchCamera).toHaveBeenCalledWith('http://127.0.0.1:43125/camera', expect.objectContaining({
    method: 'POST', cache: 'no-store', credentials: 'omit',
    headers: { Authorization: 'Bearer webcam-test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'offer', sdp: 'v=0\r\noffre' }),
  }));
  expect(peer.setRemoteDescription).toHaveBeenCalledWith({ type: 'answer', sdp: 'v=0\r\nréponse' });
  expect(peer.close).not.toHaveBeenCalled();
});

it('signale un code incorrect et ferme la connexion', async () => {
  const peer = fakePeer();
  const fetchCamera = vi.fn().mockResolvedValue(new Response(null, { status: 401 }));
  await expect(connectWebcam('faux', {
    signal: new AbortController().signal, onStream: vi.fn(), fetchCamera, createPeer: () => peer,
  })).rejects.toMatchObject({ status: 401, message: expect.stringContaining('Code webcam incorrect') });
  expect(peer.close).toHaveBeenCalled();
});
