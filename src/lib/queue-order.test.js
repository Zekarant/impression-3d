import { describe, expect, it } from 'vitest';
import { compareQueueOrder, planQueueMove } from './queue-order';

const request = (id, order, status = 'accepted') => ({ id, order, status });
const acceptedOrder = (requests, move) => requests
  .filter(entry => entry.status === 'accepted')
  .map(entry => ({ ...entry, ...move.updates.find(update => update.id === entry.id) }))
  .sort(compareQueueOrder)
  .map(entry => entry.id);

describe('planQueueMove', () => {
  const requests = [
    request('a', 100), request('p', 120, 'pending'), request('b', 200),
    request('run', 240, 'printing'), request('c', 300), request('d', 400),
  ];

  it('insère une urgence en tête et conserve l’ordre des autres pièces', () => {
    const move = planQueueMove(requests, 'd', 'a', 'before');
    expect(acceptedOrder(requests, move)).toEqual(['d', 'a', 'b', 'c']);
    expect(move.updates).toEqual([{ id: 'd', order: 99 }]);
  });

  it('déplace une pièce vers le bas ou en fin de file', () => {
    const between = planQueueMove(requests, 'a', 'b', 'after');
    expect(acceptedOrder(requests, between)).toEqual(['b', 'a', 'c', 'd']);
    expect(acceptedOrder(requests, planQueueMove(requests, 'a', 'd', 'after'))).toEqual(['b', 'c', 'd', 'a']);
  });

  it('répartit les rangs égaux quand le dépôt doit se faire entre eux', () => {
    const tied = [request('a', 100), request('b', 100), request('c', 100), request('d', 200)];
    expect(acceptedOrder(tied, planQueueMove(tied, 'd', 'b', 'before'))).toEqual(['a', 'd', 'b', 'c']);
  });

  it('ne modifie rien si la pièce est déposée à sa place et refuse les autres statuts', () => {
    expect(planQueueMove(requests, 'a', 'b', 'before')).toBeNull();
    expect(planQueueMove(requests, 'a', 'a', 'after')).toBeNull();
    expect(() => planQueueMove(requests, 'run', 'a', 'before')).toThrowError(expect.objectContaining({ code: 'queue-changed' }));
    expect(() => planQueueMove(requests, 'a', 'p', 'before')).toThrowError(expect.objectContaining({ code: 'queue-changed' }));
  });
});
