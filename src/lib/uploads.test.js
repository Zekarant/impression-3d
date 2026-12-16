import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDoc, getDocs, setDoc } from 'firebase/firestore';
import { copyRequestFile, loadRequestFile } from './uploads';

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

  afterEach(() => vi.unstubAllGlobals());

  it('copie un ancien fichier HTTPS vers des chunks privés', async () => {
    const file = { name: 'support.stl', size: 1, url: 'https://example.test/support.stl' };
    const blob = new Blob(['a']);
    const data = 'data:application/octet-stream;base64,YQ==';
    const fetch = vi.fn(async () => new Response(blob));
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('FileReader', class {
      readAsDataURL() { this.onload({ target: { result: data } }); }
    });
    await expect(loadRequestFile(file)).resolves.toEqual(file.url);
    await expect(copyRequestFile(file, 'uid_ada')).resolves.toEqual({
      name: file.name, size: 1, fileId: 'new-file', private: true,
    });
    expect(fetch).toHaveBeenCalledWith(file.url, { credentials: 'omit', redirect: 'error' });
    expect(setDoc).toHaveBeenNthCalledWith(2, 'privateFiles/new-file/chunks/0', { i: 0, data });
  });

  it('rejette une URL de fichier non HTTPS et un contenu inline non base64', async () => {
    await expect(loadRequestFile({ url: 'file:///support.stl' })).resolves.toBeNull();
    await expect(loadRequestFile({ data: 'data:text/plain,support' })).resolves.toBeNull();
    await expect(copyRequestFile({ url: 'file:///support.stl' })).rejects.toMatchObject({ code: 'repeat-file-missing' });
    expect(setDoc).not.toHaveBeenCalled();
  });
});
