export const BRIDGE_HOST = '127.0.0.1';
export const BRIDGE_PORT = 43125;
export const BRIDGE_PATH = '/status';
export const BRIDGE_URL = `http://${BRIDGE_HOST}:${BRIDGE_PORT}${BRIDGE_PATH}`;

const PRINT_STATES = ['standby', 'printing', 'paused', 'complete', 'error', 'cancelled'];
const isFraction = value => Number.isFinite(value) && value >= 0 && value <= 1;

export function parseMoonrakerStatus(payload) {
  const status = payload?.result?.status;
  const printerState = status?.webhooks?.state;
  if (printerState && printerState !== 'ready') return { state: 'not-ready' };

  const print = status?.print_stats;
  if (!PRINT_STATES.includes(print?.state)) return null;
  const filename = typeof print.filename === 'string'
    ? print.filename.split(/[/\\]/).pop().slice(0, 255) : '';
  const raw = [status.virtual_sdcard?.progress, status.display_status?.progress].find(isFraction);

  return {
    state: print.state,
    filename,
    progress: print.state === 'complete' || raw === 1 ? 100
      : raw === undefined ? null : Math.min(99, Math.round(raw * 100)),
  };
}

export function isPrinterStatus(value) {
  if (value?.state === 'not-ready') return true;
  return PRINT_STATES.includes(value?.state) && typeof value.filename === 'string' &&
    (value.progress === null || (Number.isInteger(value.progress) && value.progress >= 0 && value.progress <= 100));
}

export function hasLiveProgress(status) {
  return (status?.state === 'printing' || status?.state === 'paused') && Number.isFinite(status.progress);
}
