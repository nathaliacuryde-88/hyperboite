import type { Design, Format } from './state';

/** The working state kept in this browser, so a reload brings back exactly what was on screen. */
export interface Draft {
  format: Format;
  duration: number;
  edition: string;
  design: Omit<Design, 'photo'>;
}

const KEY = 'hb-draft-v1';

export function loadDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Draft;
    return d && d.design && d.design.symbol ? d : null;
  } catch {
    return null;
  }
}

export function saveDraft(d: Draft) {
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
  } catch {
    /* storage full or blocked: the draft is a convenience only */
  }
}

// ── Photo: kept in IndexedDB (too large for localStorage) ──
const DB = 'hb-draft';
const STORE = 'files';

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function savePhoto(blob: Blob | null) {
  try {
    const d = await db();
    await new Promise<void>((resolve, reject) => {
      const tx = d.transaction(STORE, 'readwrite');
      if (blob) tx.objectStore(STORE).put(blob, 'photo');
      else tx.objectStore(STORE).delete('photo');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    d.close();
  } catch {
    /* ignore */
  }
}

export async function loadPhoto(): Promise<Blob | null> {
  try {
    const d = await db();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const req = d.transaction(STORE).objectStore(STORE).get('photo');
      req.onsuccess = () => resolve((req.result as Blob) ?? null);
      req.onerror = () => reject(req.error);
    });
    d.close();
    return blob;
  } catch {
    return null;
  }
}
