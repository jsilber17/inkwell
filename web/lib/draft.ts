// Crash recovery for the editor: the current draft and timer session live in
// IndexedDB on the phone until they reach the server. Cleared on sign-out.
const DB = "inkwell";
const STORE = "drafts";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}

export type Draft = { body: string; title: string; savedAt: number; syncedAt: number };
export type ActiveSession = { id: string; startedAt: number; startWords: number; chimed: boolean };

export const draftStore = {
  get: <T>(key: string) => tx<T | undefined>("readonly", (s) => s.get(key)).catch(() => undefined),
  set: (key: string, value: unknown) => tx<void>("readwrite", (s) => s.put(value, key)).catch(() => undefined),
  del: (key: string) => tx<void>("readwrite", (s) => s.delete(key)).catch(() => undefined),
  clear: () => tx<void>("readwrite", (s) => s.clear()).catch(() => undefined),
};
