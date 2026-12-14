import { assertRequestVersion } from './request-edits';
import { computeDeductions, isLow } from './spools';
import { assertBatchProgressVersion } from './batch-progress';

export function buildPrintOutcome(current, expected, rows, now, spools, failed) {
  assertRequestVersion(current, expected);
  assertBatchProgressVersion(current, expected);
  if ((failed && current.status !== 'printing') ||
      (current.failedAttempts?.length ?? 0) !== (expected.failedAttempts?.length ?? 0)) {
    const error = new Error('Cette tentative a déjà changé. Rouvre la demande avant de continuer.');
    error.code = 'request-changed';
    throw error;
  }

  const usage = (rows ?? []).map(row => ({ ...row, grams: Number(row.grams) }));
  if (usage.some(row => !Number.isFinite(row.grams) || row.grams < 0 ||
      (row.grams > 0 && row.spoolId && !spools.has(row.spoolId)))) {
    const error = new Error('Vérifie les poids saisis et les bobines sélectionnées.');
    error.code = 'invalid-usage';
    throw error;
  }

  const { patches, used } = computeDeductions(usage, [...spools.values()]);
  const result = {
    used,
    lowSpools: patches.filter(patch => isLow({ ...spools.get(patch.id), ...patch }))
      .map(patch => spools.get(patch.id).name),
  };
  if (!failed) {
    const requestPatch = { status: 'completed', completedAt: now };
    if (rows !== null) requestPatch.filamentUsed = used;
    return { patches, result, requestPatch };
  }

  const total = usage.reduce((sum, row) => sum + row.grams, 0);
  return {
    patches,
    result,
    requestPatch: {
      status: 'accepted',
      printStartedAt: null,
      completedAt: null,
      failedAttempts: [...(current.failedAttempts ?? []), {
        startedAt: current.printStartedAt ?? null,
        failedAt: now,
        grams: rows?.some(row => row.grams !== '' && row.grams != null) ? Math.round(total * 10) / 10 : null,
        filamentUsed: used,
      }],
    },
  };
}
