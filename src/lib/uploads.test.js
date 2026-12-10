import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDoc, getDocs, setDoc } from 'firebase/firestore';
import { copyRequestFile } from './uploads';

vi.mock('../firebase/config', () => ({ db: {}, isFirebaseEnabled: true }));
vi.mock('./utils', () => ({ uid: () => 'new-file' }));
vi.mock('firebase/firestore', () => ({
  collection: (_db, ...path) => path.join('/'),
  doc: (_db, ...path) => path.join('/'),
  query: (path) => path,
  orderBy: vi.fn(),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  setDoc: vi.fn(),
  deleteDoc: vi.fn(),
}));

describe('copyRequestFile', () => {
  beforeEach(() => vi.resetAllMocks());

  it('donne des chunks indépendants à une nouvelle demande', async () => {
    const data = 'data:application/octet-stream;base64,YQ==';
    const source = { name: 'support.stl', size: 1, fileId: 'original' };
    getDoc.mockResolvedValue({ exists: () => true, data: () => ({ chunkCount: 1 }) });
    getDocs.mockResolvedValue({ docs: [{ data: () => ({ data }) }] });

    await expect(copyRequestFile(source, 'uid_ada')).resolves.toEqual({
      name: 'support.stl', size: 1, fileId: 'new-file', private: true,
    });
    expect(getDocs).toHaveBeenCalledWith('files/original/chunks');
    expect(setDoc).toHaveBeenNthCalledWith(1, 'privateFiles/new-file', expect.objectContaining({ chunkCount: 1, ownerUid: 'uid_ada' }));
    expect(setDoc).toHaveBeenNthCalledWith(2, 'privateFiles/new-file/chunks/0', { i: 0, data });
    expect(source.fileId).toBe('original');
  });

  it('n’écrit aucun fichier si la pièce jointe a disparu', async () => {
    getDoc.mockResolvedValue({ exists: () => true, data: () => ({ chunkCount: 2 }) });
    getDocs.mockResolvedValue({ empty: false, docs: [{ data: () => ({ data: 'fragment' }) }] });

    await expect(copyRequestFile({ fileId: 'deleted' })).rejects.toMatchObject({ code: 'repeat-file-missing' });
    expect(setDoc).not.toHaveBeenCalled();
  });

  it('conserve le lien de téléchargement des pièces jointes historiques', async () => {
    const file = { name: 'support.stl', size: 1, url: 'https://example.test/support.stl' };
    await expect(copyRequestFile(file)).resolves.toEqual(file);
    expect(getDocs).not.toHaveBeenCalled();
    expect(setDoc).not.toHaveBeenCalled();
  });
});
