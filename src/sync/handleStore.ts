/**
 * A one-key IndexedDB store for persisting the chosen FileSystemFileHandle.
 *
 * File handles are structured-cloneable, so they survive reloads in IndexedDB.
 * (localStorage can't hold them — it's strings only.) On reload we still have
 * to re-verify the OS permission, but we don't have to re-pick the file.
 */

const DB_NAME = "nest-sync";
const STORE = "kv";
const KEY = "fileHandle";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export function saveHandle(handle: FileSystemFileHandle): Promise<IDBValidKey> {
  return withStore("readwrite", (s) => s.put(handle, KEY));
}

export function loadHandle(): Promise<FileSystemFileHandle | undefined> {
  return withStore("readonly", (s) => s.get(KEY));
}

export function clearHandle(): Promise<undefined> {
  return withStore("readwrite", (s) => s.delete(KEY)) as Promise<undefined>;
}
