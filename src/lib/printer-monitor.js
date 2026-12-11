import { BRIDGE_URL, isPrinterStatus } from './moonraker';

export async function readPrinterBridge(signal, fetchStatus = fetch) {
  try {
    const response = await fetchStatus(BRIDGE_URL, {
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      targetAddressSpace: 'loopback',
      signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
    });
    const body = await response.json();
    if (response.ok && isPrinterStatus(body)) return body;
    if (response.status === 503 && ['moonraker-auth', 'moonraker-invalid', 'moonraker-offline'].includes(body?.error)) {
      return { state: body.error };
    }
  } catch {
    // Relais arrêté, ou accès local refusé par le navigateur.
  }
  return { state: 'bridge-offline' };
}

export function monitorPrinter(onStatus, read = readPrinterBridge) {
  let timer;
  let active;
  const stopReading = () => {
    clearTimeout(timer);
    active?.abort();
  };
  const refresh = async () => {
    stopReading();
    if (document.hidden) return;
    const controller = new AbortController();
    active = controller;
    const status = await read(controller.signal);
    if (controller.signal.aborted) return;
    onStatus(status);
    const running = status.state === 'printing' || status.state === 'paused';
    timer = setTimeout(refresh, running ? 5000 : 15000);
  };

  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('online', refresh);
  void refresh();
  return () => {
    stopReading();
    document.removeEventListener('visibilitychange', refresh);
    window.removeEventListener('online', refresh);
  };
}
