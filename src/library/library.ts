// Shared library: every saved version (files + the design that made them) is
// stored with the Claude artifact, so the whole team sees which version was
// chosen for each edition and downloads the files straight from the tool.
//
// Uses the artifact's `db` (shared rows), `assets` (file storage) and `user`
// capabilities. Outside a Claude artifact (local dev, GitHub Pages) they are
// absent and the library stays hidden.
import { renderMp4 } from '../export/mp4';
import { renderPng } from '../export/png';
import type { Design, Format, MotionSettings } from '../state';
import { PIECES, type PieceId, type ShapeType, type SymbolSpec } from '../symbol/shapes';

// ── Capability access ────────────────────────────────────────

interface Snap { id: string; exists: boolean; data(): Record<string, unknown> | undefined; metadata: { fromCache: boolean } }
interface QuerySnap { docs: Snap[]; metadata: { fromCache: boolean } }
interface DocRef { id: string; set(d: Record<string, unknown>): Promise<void> }
interface Query { onSnapshot(next: (s: QuerySnap) => void, err?: (e: { code: string; message: string }) => void): () => void }
interface Coll extends Query { doc(id?: string): DocRef; orderBy(f: string, dir?: 'asc' | 'desc'): Query }
interface Db { collection(path: string): Coll }
interface Assets { upload(blob: Blob): Promise<{ id: string; url: string; sizeBytes: number; contentType: string }> }
interface Profile { name: string }
interface User {
  id(): Promise<string | null>;
  can(name: string): Promise<boolean | null>;
  profiles(ids: string[]): Promise<Record<string, Profile>>;
}

type ClaudeWindow = Window & { claude?: { use?: (name: string) => Promise<unknown> } };

const cache = new Map<string, Promise<unknown>>();
function cap<T>(name: string): Promise<T | null> {
  if (!cache.has(name)) {
    const use = (window as ClaudeWindow).claude?.use;
    cache.set(
      name,
      use
        ? Promise.race([
            use(name).then((ns) => ns ?? null).catch(() => null),
            new Promise((r) => setTimeout(() => r(null), 15000)),
          ])
        : Promise.resolve(null),
    );
  }
  return cache.get(name) as Promise<T | null>;
}

export interface LibraryAccess {
  /** The library can be read here. */
  read: boolean;
  /** This viewer may save to it (null: the platform didn't say — let a refused write decide). */
  write: boolean | null;
}

export async function libraryAccess(): Promise<LibraryAccess> {
  const [db, user, assets] = await Promise.all([cap<Db>('db'), cap<User>('user'), cap<Assets>('assets')]);
  if (!db) return { read: false, write: false };
  if (!assets) return { read: true, write: false };
  const w = user ? await user.can('data.write') : null;
  return { read: true, write: w };
}

export async function profileNames(ids: string[]): Promise<Record<string, string>> {
  const user = await cap<User>('user');
  if (!user || !ids.length) return {};
  const ps = await user.profiles(ids);
  const out: Record<string, string> = {};
  for (const id of ids) out[id] = ps[id]?.name || '';
  return out;
}

// ── Entries ──────────────────────────────────────────────────

export interface LibFile { assetId: string; name: string; type: string }

/** What is needed to reopen a version in the tool. */
export interface SavedDesign {
  artist: string;
  date: string;
  venue: string;
  symbol: SymbolSpec;
  photoBW: boolean;
  photoZoom: number;
  photoX: number;
  photoY: number;
  photoAssetId: string | null;
}

export interface LibEntry {
  id: string;
  edition: string;
  format: Format;
  createdAt: number;
  by: string | null;
  files: LibFile[];
  thumbId: string;
  design: SavedDesign;
  duration: number | null;
}

export const blobUrl = (assetId: string) => new URL('/_blob/' + encodeURIComponent(assetId), location.href).href;

const FORMATS: Format[] = ['post', 'carousel', 'story', 'reel'];
const SHAPES: ShapeType[] = ['circle', 'square', 'triangle'];
const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown, lo: number, hi: number, dflt: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt;
const ASSET_ID = /^[A-Za-z0-9_.:-]{1,200}$/;
const assetId = (v: unknown) => (typeof v === 'string' && ASSET_ID.test(v) ? v : null);

/** Shared rows are written by other people: check every field before using it. */
function parseEntry(id: string, raw: Record<string, unknown> | undefined): LibEntry | null {
  if (!raw) return null;
  const format = FORMATS.find((f) => f === raw.format);
  const thumbId = assetId(raw.thumbId);
  if (!format || !thumbId) return null;
  const files = (Array.isArray(raw.files) ? raw.files : [])
    .map((f) => {
      const o = (f ?? {}) as Record<string, unknown>;
      const aid = assetId(o.assetId);
      return aid ? { assetId: aid, name: str(o.name, 120).replace(/[^\w.-]/g, '_') || 'file', type: str(o.type, 60) } : null;
    })
    .filter((f): f is LibFile => !!f)
    .slice(0, 4);
  if (!files.length) return null;

  const d = (raw.design ?? {}) as Record<string, unknown>;
  const sym = (d.symbol ?? {}) as Record<string, unknown>;
  const shape = SHAPES.find((s) => s === sym.shape) ?? 'circle';
  const allowed = new Set<string>(PIECES[shape]);
  const rows = Array.isArray(sym.seed) ? sym.seed : [];
  const seed: (PieceId | null)[][] = [0, 1, 2].map((r) =>
    [0, 1, 2].map((c) => {
      const v = Array.isArray(rows[r]) ? (rows[r] as unknown[])[c] : null;
      return typeof v === 'string' && allowed.has(v) ? (v as PieceId) : null;
    }),
  );

  return {
    id,
    edition: str(raw.edition, 200),
    format,
    createdAt: num(raw.createdAt, 0, 1e14, 0),
    by: typeof raw.by === 'string' ? raw.by.slice(0, 200) : null,
    files,
    thumbId,
    duration: typeof raw.duration === 'number' ? num(raw.duration, 1, 60, 10) : null,
    design: {
      artist: str(d.artist),
      date: str(d.date),
      venue: str(d.venue),
      symbol: { shape, seed },
      photoBW: d.photoBW !== false,
      photoZoom: num(d.photoZoom, 1, 4, 1),
      photoX: num(d.photoX, -1, 1, 0),
      photoY: num(d.photoY, -1, 1, 0),
      photoAssetId: assetId(d.photoAssetId),
    },
  };
}

/** Live list of the library, newest first. Returns an unsubscribe function. */
export async function watchLibrary(
  next: (entries: LibEntry[], confirmed: boolean) => void,
  error: (message: string) => void,
): Promise<() => void> {
  const db = await cap<Db>('db');
  if (!db) return () => {};
  return db
    .collection('library')
    .orderBy('createdAt', 'desc')
    .onSnapshot(
      (s) => next(s.docs.map((d) => parseEntry(d.id, d.data())).filter((e): e is LibEntry => !!e), !s.metadata.fromCache),
      (e) => error(e.code === 'revoked' ? 'The library is no longer available in this view.' : 'Could not load the library.'),
    );
}

// ── Saving ───────────────────────────────────────────────────

const stamp = () => {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
};
const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'edition';

async function canvasBlob(c: HTMLCanvasElement, type: string, q?: number): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode image'))), type, q));
}

async function thumbnail(png: Blob): Promise<Blob> {
  const img = await createImageBitmap(png);
  const c = document.createElement('canvas');
  c.width = 360;
  c.height = Math.round((img.height / img.width) * 360);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return canvasBlob(c, 'image/jpeg', 0.85);
}

async function photoBlob(img: HTMLImageElement): Promise<Blob> {
  const k = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k);
  c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return canvasBlob(c, 'image/jpeg', 0.9);
}

function uploadError(e: unknown): Error {
  const code = (e as { code?: string })?.code;
  if (code === 'unsupported_type') return new Error((e as Error).message);
  if (code === 'too_large') return new Error('The file is too large for the library. Try a shorter reel.');
  if (code === 'quota_exceeded') return new Error('The library is full. Ask the owner to remove old versions.');
  return new Error('You don’t have permission to save to the library. Ask the owner for Contributor access.');
}

export async function saveToLibrary(opts: {
  edition: string;
  format: Format;
  design: Design;
  motion: MotionSettings;
  onStatus: (s: string) => void;
  onProgress: (p: number) => void;
  signal: AbortSignal;
}): Promise<void> {
  const { format, design, motion, onStatus, onProgress, signal } = opts;
  const [db, assets, user] = await Promise.all([cap<Db>('db'), cap<Assets>('assets'), cap<User>('user')]);
  if (!db || !assets) throw new Error('The library is not available here.');

  const base = `hyperboite_${slug(opts.edition)}_${format}_${stamp()}`;
  const outputs: { blob: Blob; name: string }[] = [];
  let thumbSource: Blob;

  if (format === 'reel') {
    onStatus('Rendering video…');
    const mp4 = await renderMp4(format, design, motion, onProgress, signal);
    outputs.push({ blob: mp4, name: `${base}.mp4` });
    thumbSource = await renderPng('story', design);
  } else if (format === 'carousel') {
    onStatus('Rendering slides…');
    const s1 = await renderPng('post', design);
    outputs.push({ blob: s1, name: `${base}_1.png` }, { blob: await renderPng('carousel', design), name: `${base}_2.png` });
    thumbSource = s1;
  } else {
    onStatus('Rendering…');
    const png = await renderPng(format, design);
    outputs.push({ blob: png, name: `${base}.png` });
    thumbSource = png;
  }

  onStatus('Uploading…');
  const up = async (b: Blob) => {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      return (await assets.upload(b)).id;
    } catch (e) {
      throw uploadError(e);
    }
  };
  // One upload at a time keeps the order and the error simple.
  const files: LibFile[] = [];
  for (const o of outputs) files.push({ assetId: await up(o.blob), name: o.name, type: o.blob.type });
  const thumbId = await up(await thumbnail(thumbSource));
  const photoAssetId = design.photo && format === 'carousel' ? await up(await photoBlob(design.photo.original)) : null;

  onStatus('Saving…');
  const by = user ? await user.id() : null;
  try {
    await db.collection('library').doc().set({
      edition: opts.edition.slice(0, 200),
      format,
      createdAt: Date.now(),
      by,
      files: files.map((f) => ({ ...f })),
      thumbId,
      duration: format === 'reel' ? motion.duration : null,
      design: {
        artist: design.artist,
        date: design.date,
        venue: design.venue,
        symbol: { shape: design.symbol.shape, seed: design.symbol.seed.map((r) => [...r]) },
        photoBW: design.photoBW,
        photoZoom: design.photoZoom,
        photoX: design.photoX,
        photoY: design.photoY,
        photoAssetId,
      },
    });
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code === 'quota_exceeded') throw new Error('The library is full. Ask the owner to remove old versions.');
    throw new Error('You don’t have permission to save to the library. Ask the owner for Contributor access.');
  }
}

export async function fetchAsset(assetId: string): Promise<Blob> {
  const res = await fetch(blobUrl(assetId));
  if (!res.ok) throw new Error('Could not fetch the file from the library.');
  return res.blob();
}
