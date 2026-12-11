import { describe, expect, it, vi } from 'vitest';
import { BRIDGE_URL, hasLiveProgress, parseMoonrakerStatus } from './moonraker';
import { readPrinterBridge } from './printer-monitor';

const payload = (state, progress, extra = {}) => ({
  result: { status: {
    webhooks: { state: 'ready' },
    print_stats: { filename: 'dossier/Support violet.gcode.3mf', state },
    virtual_sdcard: { progress },
    ...extra,
  } },
});

describe('lecture de la K2', () => {
  it('donne la priorité à la progression du fichier et conserve le nom du travail', () => {
    const status = parseMoonrakerStatus(payload('printing', 0.64, { display_status: { progress: 0.2 } }));
    expect(status).toEqual({ state: 'printing', filename: 'Support violet.gcode.3mf', progress: 64 });
    expect(hasLiveProgress(status)).toBe(true);
    expect(parseMoonrakerStatus(payload('printing', 0)).progress).toBe(0);
    expect(parseMoonrakerStatus(payload('printing', 0.999)).progress).toBe(99);
  });

  it('utilise le pourcentage de l’écran si le suivi du fichier est absent et garde la pause visible', () => {
    const status = parseMoonrakerStatus(payload('paused', undefined, { display_status: { progress: 0.31 } }));
    expect(status).toMatchObject({ state: 'paused', progress: 31 });
    expect(hasLiveProgress(status)).toBe(true);
  });

  it('refuse les valeurs invalides et ne présente pas un ancien travail comme actif', () => {
    expect(parseMoonrakerStatus({ result: { status: {} } })).toBeNull();
    expect(hasLiveProgress(parseMoonrakerStatus(payload('printing', -1)))).toBe(false);
    expect(hasLiveProgress(parseMoonrakerStatus(payload('standby', 0.64)))).toBe(false);
    expect(parseMoonrakerStatus(payload('complete', 0.75)).progress).toBe(100);
    expect(parseMoonrakerStatus(payload('printing', 0.64, { webhooks: { state: 'shutdown' } })))
      .toEqual({ state: 'not-ready' });
  });

  it('interroge uniquement la boucle locale et demande une mesure non mise en cache', async () => {
    const snapshot = { state: 'printing', progress: 64, filename: 'piece.gcode' };
    const fetchStatus = vi.fn().mockResolvedValue(Response.json(snapshot));
    await expect(readPrinterBridge(new AbortController().signal, fetchStatus)).resolves.toEqual(snapshot);
    expect(fetchStatus).toHaveBeenCalledWith(BRIDGE_URL, expect.objectContaining({
      credentials: 'omit', cache: 'no-store', targetAddressSpace: 'loopback',
    }));
  });

  it('retire le pourcentage réel dès que le relais ou Moonraker est indisponible', async () => {
    const signal = new AbortController().signal;
    await expect(readPrinterBridge(signal, vi.fn().mockRejectedValue(new TypeError('network'))))
      .resolves.toEqual({ state: 'bridge-offline' });
    await expect(readPrinterBridge(signal, vi.fn().mockResolvedValue(Response.json({ error: 'moonraker-offline' }, { status: 503 }))))
      .resolves.toEqual({ state: 'moonraker-offline' });
  });
});
