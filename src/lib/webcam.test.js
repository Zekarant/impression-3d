import { expect, it, vi } from 'vitest';
import { mjpegFrames, watchWebcam } from './webcam';

it('reconstitue les images MJPEG même si le réseau coupe les délimiteurs', async () => {
  const encode = text => Array.from(new TextEncoder().encode(text));
  const header = encode('--image\r\nContent-Type: image/jpeg\r\n\r\n');
  const first = [255, 216, 1, 2, 255, 217];
  const second = [255, 216, 3, 4, 255, 217];
  const data = new Uint8Array([...header, ...first, 13, 10, ...header, ...second, ...encode('\r\n--image--\r\n')]);
  const stream = new ReadableStream({
    start(controller) {
      for (let i = 0; i < data.length; i += 3) controller.enqueue(data.subarray(i, i + 3));
      controller.close();
    },
  });
  const frames = [];
  for await (const frame of mjpegFrames(stream, 'multipart/x-mixed-replace; boundary="image"')) {
    expect(frame.type).toBe('image/jpeg');
    frames.push([...new Uint8Array(await frame.arrayBuffer())]);
  }
  expect(frames).toEqual([first, second]);
});

it('envoie le code dans un en-tête uniquement et indique qu’il est incorrect si la caméra refuse l’accès', async () => {
  const fetchCamera = vi.fn().mockResolvedValue(new Response(null, { status: 401 }));
  await expect(watchWebcam('webcam-test', new AbortController(), vi.fn(), fetchCamera)).rejects.toThrow('Code webcam incorrect');
  expect(fetchCamera).toHaveBeenCalledWith('http://127.0.0.1:43125/camera', expect.objectContaining({
    cache: 'no-store', credentials: 'omit', headers: { Authorization: 'Bearer webcam-test' },
  }));
});
