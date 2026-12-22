import { describe, it, expect } from 'vitest';
import { formatDuration, cls, uid } from './utils';

describe('formatDuration', () => {
  it('formate minutes et heures', () => {
    expect(formatDuration(20_000)).toBe('< 1 min');
    expect(formatDuration(45 * 60_000)).toBe('45 min');
    expect(formatDuration(2 * 3_600_000)).toBe('2 h');
    expect(formatDuration(135 * 60_000)).toBe('2 h 15');
    expect(formatDuration(125 * 60_000)).toBe('2 h 05');
  });
  it('gère les valeurs invalides', () => {
    expect(formatDuration(0)).toBe('< 1 min');
    expect(formatDuration(-5)).toBe('< 1 min');
    expect(formatDuration(NaN)).toBe('< 1 min');
  });
});

describe('divers', () => {
  it('cls ignore les valeurs falsy', () => {
    expect(cls('a', false, null, 'b')).toBe('a b');
  });
  it('uid est unique', () => {
    const ids = Array.from({ length: 200 }, uid);
    expect(new Set(ids).size).toBe(200);
    expect(ids.every(id => /^req_[a-z0-9]{16}$/.test(id))).toBe(true);
  });
});