import { describe, it, expect } from 'vitest';
import { formatDuration, formatGrams, cls, uid } from './utils';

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
  it('formatGrams', () => {
    expect(formatGrams(12.34)).toBe('12.3 g');
    expect(formatGrams(NaN)).toBe('—');
  });
  it('cls ignore les valeurs falsy', () => {
    expect(cls('a', false, null, 'b')).toBe('a b');
  });
  it('uid est unique', () => {
    expect(new Set(Array.from({ length: 200 }, uid)).size).toBe(200);
  });
});