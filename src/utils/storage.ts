const DB_NAME = 'StreamWaveDB';
const DB_VERSION = 1;
const STORE_NAME = 'datasets';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    } catch (err) {
      reject(err);
    }
  });
}

export async function saveLargeDataset<T>(key: string, value: T): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IndexedDB quota/privacy mode errors
  }
}

export async function loadLargeDataset<T>(key: string): Promise<T | null> {
  try {
    const db = await openDb();
    const result = await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function deleteLargeDataset(key: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IndexedDB quota/privacy mode errors
  }
}

interface ChunkMeta {
  chunkCount: number;
  totalItems: number;
}

export async function saveChunkedArray<T>(
  keyPrefix: string,
  items: T[],
  chunkSize = 25000
): Promise<void> {
  try {
    const oldMeta = await loadLargeDataset<ChunkMeta>(`${keyPrefix}_chunk_meta`);
    const chunkCount = Math.max(1, Math.ceil(items.length / chunkSize));
    const db = await openDb();

    for (let i = 0; i < chunkCount; i++) {
      const slice = items.slice(i * chunkSize, (i + 1) * chunkSize);
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put(slice, `${keyPrefix}_chunk_${i}`);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put({ chunkCount, totalItems: items.length } satisfies ChunkMeta, `${keyPrefix}_chunk_meta`);
      // Clean up legacy single-key entry and any extra old chunks
      store.delete(keyPrefix);
      if (oldMeta && oldMeta.chunkCount > chunkCount) {
        for (let i = chunkCount; i < oldMeta.chunkCount; i++) {
          store.delete(`${keyPrefix}_chunk_${i}`);
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    db.close();
  } catch {
    // Ignore IndexedDB quota/privacy mode errors
  }
}

export async function loadChunkedArray<T>(keyPrefix: string): Promise<T[] | null> {
  try {
    const meta = await loadLargeDataset<ChunkMeta>(`${keyPrefix}_chunk_meta`);
    if (meta && meta.chunkCount > 0) {
      const db = await openDb();
      const combined: T[] = [];
      for (let i = 0; i < meta.chunkCount; i++) {
        const chunk = await new Promise<T[] | null>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const store = tx.objectStore(STORE_NAME);
          const req = store.get(`${keyPrefix}_chunk_${i}`);
          req.onsuccess = () => resolve((req.result as T[] | undefined) ?? null);
          req.onerror = () => reject(req.error);
        });
        if (!chunk) {
          db.close();
          return null;
        }
        for (let j = 0; j < chunk.length; j++) {
          combined.push(chunk[j]);
        }
      }
      db.close();
      return combined;
    }

    // Backward-compatible fallback to single-key storage
    const legacy = await loadLargeDataset<T[]>(keyPrefix);
    return legacy && legacy.length > 0 ? legacy : null;
  } catch {
    return null;
  }
}

export async function deleteChunkedArray(keyPrefix: string): Promise<void> {
  try {
    const meta = await loadLargeDataset<ChunkMeta>(`${keyPrefix}_chunk_meta`);
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(keyPrefix);
      store.delete(`${keyPrefix}_chunk_meta`);
      if (meta && meta.chunkCount > 0) {
        for (let i = 0; i < meta.chunkCount; i++) {
          store.delete(`${keyPrefix}_chunk_${i}`);
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IndexedDB errors
  }
}
