import type { WebUserArchive } from './models';
import {
  ARCHIVE_IDB_NAME,
  ARCHIVE_IDB_RECORD_KEY,
  ARCHIVE_IDB_STORE,
} from './storageKeys';

const IDB_VERSION = 1;
let dbPromise: Promise<IDBDatabase | null> | null = null;
let persistRequested = false;

function openArchiveDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(ARCHIVE_IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(ARCHIVE_IDB_STORE)) {
          db.createObjectStore(ARCHIVE_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export async function readArchiveFromIdb(): Promise<unknown | null> {
  const db = await openArchiveDb();
  if (!db) return null;
  return new Promise<unknown | null>((resolve) => {
    try {
      const tx = db.transaction(ARCHIVE_IDB_STORE, 'readonly');
      const req = tx.objectStore(ARCHIVE_IDB_STORE).get(ARCHIVE_IDB_RECORD_KEY);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeArchiveToIdb(archive: WebUserArchive): Promise<void> {
  const db = await openArchiveDb();
  if (!db) return;
  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(ARCHIVE_IDB_STORE, 'readwrite');
      tx.objectStore(ARCHIVE_IDB_STORE).put(archive, ARCHIVE_IDB_RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function requestPersistentStorage(): void {
  if (persistRequested) return;
  persistRequested = true;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      void navigator.storage.persist().catch(() => {});
    }
  } catch {
    // ignore unsupported storage persistence APIs
  }
}
