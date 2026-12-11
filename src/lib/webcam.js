import { BRIDGE_HOST, BRIDGE_PORT } from './moonraker.js';

export const CAMERA_PATH = '/camera';
const CAMERA_URL = `http://${BRIDGE_HOST}:${BRIDGE_PORT}${CAMERA_PATH}`;
const FRAME_LIMIT = 4 * 1024 * 1024;
const HEADER_END = new Uint8Array([13, 10, 13, 10]);

function findBytes(bytes, pattern, start = 0) {
  for (let i = start; i <= bytes.length - pattern.length; i++) {
    if (pattern.every((byte, j) => bytes[i + j] === byte)) return i;
  }
  return -1;
}

export async function* mjpegFrames(body, contentType) {
  const [, quoted, bare] = contentType?.match(/\bboundary=(?:"([^"]+)"|([^;\s]+))/i) ?? [];
  const boundary = quoted ?? bare;
  if (!body || !/^multipart\/x-mixed-replace\b/i.test(contentType) || !boundary || boundary.length > 74) {
    throw new Error('Format caméra incompatible.');
  }
  const marker = new TextEncoder().encode(boundary.startsWith('--') ? boundary : `--${boundary}`);
  const delimiter = new Uint8Array(marker.length + 2);
  delimiter.set([13, 10]);
  delimiter.set(marker, 2);
  const reader = body.getReader();
  let pending = new Uint8Array(0);
  let synced = false;
  let search = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      const data = new Uint8Array(pending.length + value.length);
      data.set(pending);
      data.set(value, pending.length);
      pending = data;
      if (!synced) {
        const first = findBytes(pending, marker);
        if (first < 0) {
          pending = pending.slice(-(marker.length - 1));
          continue;
        }
        pending = pending.subarray(first + marker.length);
        synced = true;
      }

      let end;
      while ((end = findBytes(pending, delimiter, search)) >= 0) {
        const start = findBytes(pending, HEADER_END);
        const frame = start < 0 ? null : pending.subarray(start + HEADER_END.length, end);
        pending = pending.subarray(end + delimiter.length);
        search = 0;
        if (frame?.length >= 4 && frame.length <= FRAME_LIMIT &&
            frame[0] === 255 && frame[1] === 216 && frame.at(-2) === 255 && frame.at(-1) === 217) {
          yield new Blob([frame], { type: 'image/jpeg' });
        }
      }
      if (pending.length > FRAME_LIMIT + 8192) throw new Error('Image de la caméra trop volumineuse.');
      search = Math.max(0, pending.length - delimiter.length + 1);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function watchWebcam(code, controller, onFrame, fetchCamera = fetch) {
  let idleTimer;
  const resetTimer = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => controller.abort(new Error('La caméra ne répond plus.')), 17000);
  };
  resetTimer();
  try {
    const response = await fetchCamera(CAMERA_URL, {
      mode: 'cors', credentials: 'omit', cache: 'no-store', redirect: 'error',
      targetAddressSpace: 'loopback', signal: controller.signal,
      headers: { Authorization: `Bearer ${code}` },
    });
    if (response.status === 401) throw new Error('Code webcam incorrect. Relis le code dans le terminal du relais.');
    if (response.status === 415) throw new Error('La caméra ne fournit pas de flux MJPEG à cette adresse.');
    if (!response.ok) throw new Error('Caméra indisponible. Vérifie le relais et le flux MJPEG.');
    for await (const frame of mjpegFrames(response.body, response.headers.get('content-type'))) {
      resetTimer();
      onFrame(frame);
    }
    throw new Error('Le direct s’est interrompu.');
  } finally {
    clearTimeout(idleTimer);
  }
}
