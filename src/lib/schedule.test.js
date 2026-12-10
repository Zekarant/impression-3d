import { describe, it, expect } from 'vitest';
import { computeSchedule, itemHours, DEFAULT_PRINT_HOURS } from './schedule';

const H = 3_600_000;
const NOW = 1_700_000_000_000;

describe('itemHours', () => {
  it('utilise la durée estimée, sinon une valeur par défaut', () => {
    expect(itemHours({ estimate: { hours: 5 } })).toBe(5);
    expect(itemHours({ estimate: null })).toBe(DEFAULT_PRINT_HOURS);
    expect(itemHours({ estimate: { hours: 0 } })).toBe(DEFAULT_PRINT_HOURS);
    expect(itemHours(undefined)).toBe(DEFAULT_PRINT_HOURS);
  });
});

describe('computeSchedule', () => {
  it('enchaîne les demandes validées dans l\'ordre de la file', () => {
    const s = computeSchedule([
      { id: 'a', status: 'accepted', estimate: { hours: 2 } },
      { id: 'b', status: 'accepted', estimate: { hours: 3 } },
    ], NOW);
    expect(s.a).toEqual({ startAt: NOW, endAt: NOW + 2 * H });
    expect(s.b).toEqual({ startAt: NOW + 2 * H, endAt: NOW + 5 * H });
  });

  it('ne planifie ni les demandes en attente ni les terminées', () => {
    const s = computeSchedule([
      { id: 'p', status: 'pending' }, { id: 'c', status: 'completed' },
      { id: 'r', status: 'rejected' }, { id: 'a', status: 'accepted', estimate: { hours: 1 } },
    ], NOW);
    expect(Object.keys(s)).toEqual(['a']);
  });

  it('une impression en cours ne compte que son temps restant', () => {
    const s = computeSchedule([
      { id: 'run', status: 'printing', estimate: { hours: 4 }, printStartedAt: NOW - 1 * H },
      { id: 'next', status: 'accepted', estimate: { hours: 2 } },
    ], NOW);
    expect(s.run.endAt).toBe(NOW + 3 * H);
    expect(s.next.startAt).toBe(NOW + 3 * H);
  });

  it('une impression dépassant son estimation ne recule pas dans le temps', () => {
    const s = computeSchedule([
      { id: 'run', status: 'printing', estimate: { hours: 1 }, printStartedAt: NOW - 5 * H },
      { id: 'next', status: 'accepted', estimate: { hours: 1 } },
    ], NOW);
    expect(s.run.endAt).toBe(NOW);
    expect(s.next.startAt).toBe(NOW);
  });

  it('file vide', () => {
    expect(computeSchedule([], NOW)).toEqual({});
  });

  it('décale les prochaines impressions jusqu’à la reprise et conserve leur ordre', () => {
    const resumes = NOW + 7 * H;
    const s = computeSchedule([
      { id: 'a', status: 'accepted', durationHours: 2 },
      { id: 'run', status: 'printing', durationHours: 4, printStartedAt: NOW - H },
      { id: 'b', status: 'accepted', durationHours: 3 },
    ], NOW, resumes);
    expect(s.run).toEqual({ startAt: NOW - H, endAt: NOW + 3 * H });
    expect(s.a).toEqual({ startAt: resumes, endAt: resumes + 2 * H });
    expect(s.b).toEqual({ startAt: resumes + 2 * H, endAt: resumes + 5 * H });
  });

  it('attend la fin de l’impression en cours si elle dépasse la date de reprise', () => {
    const s = computeSchedule([
      { id: 'run', status: 'printing', durationHours: 4, printStartedAt: NOW - H },
      { id: 'a', status: 'accepted', durationHours: 2 },
    ], NOW, NOW + H);
    expect(s.a.startAt).toBe(NOW + 3 * H);
  });

  it.each([null, NOW - H, NOW, 'invalid'])('ignore une pause inactive (%s)', (pausedUntil) => {
    const s = computeSchedule([{ id: 'a', status: 'accepted' }], NOW, pausedUntil);
    expect(s.a.startAt).toBe(NOW);
  });
});
