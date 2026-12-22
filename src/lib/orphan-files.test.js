import { expect, it } from 'vitest';
import { findOrphanFiles, parseFileDocuments } from './orphan-files';

const DAY = 86_400_000;
const now = 100 * DAY;

it('ne garde que les fichiers anciens sans demande', () => {
  const files = [
    { id: 'joint', createdAt: now - 5 * DAY },
    { id: 'remplace', createdAt: now - 5 * DAY },
    { id: 'envoi-en-cours', createdAt: now - 60_000 },
    { id: 'sans-date', createdAt: NaN },
  ];
  const requests = [{ file: { fileId: 'joint' } }, { file: null }, {}];
  expect(findOrphanFiles(files, requests, now).map(file => file.id)).toEqual(['remplace']);
});

it('lit les documents de l’API REST Firestore', () => {
  expect(parseFileDocuments([{
    name: 'projects/p/databases/(default)/documents/privateFiles/f1',
    createTime: '2026-01-02T00:00:00Z',
    fields: { name: { stringValue: 'cale.stl' }, size: { integerValue: '2048' } },
  }])).toEqual([{ id: 'f1', name: 'cale.stl', size: 2048, createdAt: Date.UTC(2026, 0, 2) }]);
  expect(parseFileDocuments()).toEqual([]);
});
