// IndexedDB Smart Cache (Datasets + Avatares) e compressão Gzip nativa

export function openTurmaCacheDb() {
  return new Promise((resolve) => {
    if (!window.indexedDB) {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open('ime_dashboard_cache_v2', 2);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('datasets')) db.createObjectStore('datasets', { keyPath: 'turmaId' });
        if (!db.objectStoreNames.contains('avatars')) db.createObjectStore('avatars', { keyPath: 'cacheKey' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getCachedTurmaDataset(turmaId, expectedUpdatedAt) {
  if (!turmaId || !expectedUpdatedAt) return null;
  const db = await openTurmaCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('datasets', 'readonly');
      const req = tx.objectStore('datasets').get(turmaId);
      req.onsuccess = () => {
        const rec = req.result;
        if (rec && rec.updatedAt === expectedUpdatedAt && rec.dataset) {
          resolve(rec.dataset);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function setCachedTurmaDataset(turmaId, updatedAt, dataset) {
  if (!turmaId || !updatedAt || !dataset) return;
  const db = await openTurmaCacheDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('datasets', 'readwrite');
      tx.objectStore('datasets').put({ turmaId, updatedAt, dataset, cachedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getCachedAvatarBlob(turmaId, alunoNumero, expectedStoragePath, expectedUpdatedAt) {
  const db = await openTurmaCacheDb();
  if (!db) return null;
  const cacheKey = `${turmaId}:${alunoNumero}`;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('avatars', 'readonly');
      const req = tx.objectStore('avatars').get(cacheKey);
      req.onsuccess = () => {
        const rec = req.result;
        if (
          rec &&
          rec.storagePath === expectedStoragePath &&
          rec.updatedAt === expectedUpdatedAt &&
          rec.blob instanceof Blob
        ) {
          resolve(rec.blob);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function setCachedAvatarBlob(turmaId, alunoNumero, storagePath, updatedAt, blob) {
  const db = await openTurmaCacheDb();
  if (!db || !(blob instanceof Blob)) return;
  const cacheKey = `${turmaId}:${alunoNumero}`;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('avatars', 'readwrite');
      tx.objectStore('avatars').put({ cacheKey, storagePath, updatedAt, blob, cachedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function compressJsonToGzipBlob(payload) {
  const jsonStr = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const rawBlob = new Blob([jsonStr], { type: 'application/json' });
  if (typeof CompressionStream === 'undefined') {
    return { blob: rawBlob, gzipped: false };
  }
  try {
    const cs = new CompressionStream('gzip');
    const compressedStream = rawBlob.stream().pipeThrough(cs);
    const gzBlob = await new Response(compressedStream).blob();
    return {
      blob: new Blob([gzBlob], { type: 'application/gzip' }),
      gzipped: true,
    };
  } catch {
    return { blob: rawBlob, gzipped: false };
  }
}

export async function parseDatasetBlob(blob) {
  if (!blob) return null;
  const buf = new Uint8Array(await blob.arrayBuffer());
  const isGzip = buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
  let text = '';
  if (isGzip) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Navegador sem suporte a DecompressionStream para arquivo .json.gz.');
    }
    const ds = new DecompressionStream('gzip');
    const stream = new Blob([buf]).stream().pipeThrough(ds);
    text = await new Response(stream).text();
  } else {
    text = new TextDecoder('utf-8').decode(buf);
  }
  return JSON.parse(text);
}
