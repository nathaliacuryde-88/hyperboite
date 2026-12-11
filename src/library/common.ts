// What every library backend shares: the entry format, checking rows written by
// other people, and rendering the files that a saved version holds.
import { renderMp4 } from '../export/mp4';
import { renderPng } from '../export/png';
import type { Design, Format, MotionSettings } from '../state';
import { PIECES, type PieceId, type ShapeType, type SymbolSpec } from '../symbol/shapes';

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
  /** The saver's id (Claude artifact) — resolved to a name when shown. */
  by: string | null;
  /** The saver's name as typed (website). */
  byName: string;
  files: LibFile[];
  thumbId: string;
  design: SavedDesign;
  duration: number | null;
}

export interface LibraryAccess {
  /** A library exists in this place. */
  available: boolean;
  /** The list can be read now. */
  read: boolean;
  /** This viewer may save (null: not told — let a refused write decide). */
  write: boolean | null;
  /** The website: the team password has to be entered first. */
  needsLogin: boolean;
}

export interface SaveOptions {
  edition: string;
  format: Format;
  design: Design;
  motion: MotionSettings;
  onStatus: (s: string) => void;
  onProgress: (p: number) => void;
  signal: AbortSignal;
}

export interface Backend {
  access(): Promise<LibraryAccess>;
  /** Live list, newest first. `confirmed` is false for a copy that may be out of date. */
  watch(next: (entries: LibEntry[], confirmed: boolean) => void, error: (message: string) => void): Promise<() => void>;
  save(opts: SaveOptions): Promise<void>;
  /** Take a version out of the library for everyone. */
  remove(entry: LibEntry): Promise<void>;
  assetUrl(id: string): string;
  fetchAsset(id: string): Promise<Blob>;
  /** Display names for the entries' `by` ids. */
  names(ids: string[]): Promise<Record<string, string>>;
  login?(password: string, name: string): Promise<void>;
  logout?(): void;
}

// ── Checking shared rows ─────────────────────────────────────

const FORMATS: Format[] = ['post', 'carousel', 'story', 'reel'];
const SHAPES: ShapeType[] = ['circle', 'square', 'triangle'];
const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown, lo: number, hi: number, dflt: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt;

/** Rows are written by other people: check every field before using it. */
export function parseEntry(id: string, raw: unknown, isAssetId: (v: unknown) => v is string): LibEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const format = FORMATS.find((f) => f === r.format);
  if (!format || !isAssetId(r.thumbId)) return null;
  const files = (Array.isArray(r.files) ? r.files : [])
    .map((f) => {
      const o = (f ?? {}) as Record<string, unknown>;
      return isAssetId(o.assetId)
        ? { assetId: o.assetId, name: str(o.name, 120).replace(/[^\w.-]/g, '_') || 'file', type: str(o.type, 60) }
        : null;
    })
    .filter((f): f is LibFile => !!f)
    .slice(0, 4);
  if (!files.length) return null;

  const d = (r.design ?? {}) as Record<string, unknown>;
  const sym = (d.symbol ?? {}) as Record<string, unknown>;
  const shape = SHAPES.find((s) => s === sym.shape) ?? 'circle';
  const allowed = new Set<string>(PIECES[shape]);
  const rows = Array.isArray(sym.seed) ? sym.seed : [];
  const seed: (PieceId | null)[][] = [0, 1, 2].map((row) =>
    [0, 1, 2].map((c) => {
      const v = Array.isArray(rows[row]) ? (rows[row] as unknown[])[c] : null;
      return typeof v === 'string' && allowed.has(v) ? (v as PieceId) : null;
    }),
  );

  return {
    id,
    edition: str(r.edition, 200),
    format,
    createdAt: num(r.createdAt, 0, 1e14, 0),
    by: typeof r.by === 'string' ? r.by.slice(0, 200) : null,
    byName: str(r.byName, 80),
    files,
    thumbId: r.thumbId,
    duration: typeof r.duration === 'number' ? num(r.duration, 1, 60, 10) : null,
    design: {
      artist: str(d.artist),
      date: str(d.date),
      venue: str(d.venue),
      symbol: { shape, seed },
      photoBW: d.photoBW !== false,
      photoZoom: num(d.photoZoom, 1, 4, 1),
      photoX: num(d.photoX, -1, 1, 0),
      photoY: num(d.photoY, -1, 1, 0),
      photoAssetId: isAssetId(d.photoAssetId) ? d.photoAssetId : null,
    },
  };
}

/** The stored form of an entry (everything but its id). */
export function entryRecord(
  e: Omit<LibEntry, 'id' | 'design'> & { design: Design; photoAssetId: string | null },
): Record<string, unknown> {
  const d = e.design;
  return {
    edition: e.edition.slice(0, 200),
    format: e.format,
    createdAt: e.createdAt,
    by: e.by,
    byName: e.byName.slice(0, 80),
    files: e.files.map((f) => ({ ...f })),
    thumbId: e.thumbId,
    duration: e.duration,
    design: {
      artist: d.artist,
      date: d.date,
      venue: d.venue,
      symbol: { shape: d.symbol.shape, seed: d.symbol.seed.map((r) => [...r]) },
      photoBW: d.photoBW,
      photoZoom: d.photoZoom,
      photoX: d.photoX,
      photoY: d.photoY,
      photoAssetId: e.photoAssetId,
    },
  };
}

// ── Rendering what a version holds ───────────────────────────

const stamp = () => {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
};
const slug = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'edition';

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

export interface Rendered {
  outputs: { blob: Blob; name: string }[];
  thumb: Blob;
  photo: Blob | null;
}

export async function renderVersion(o: SaveOptions): Promise<Rendered> {
  const { format, design, motion } = o;
  const base = `hyperboite_${slug(o.edition)}_${format}_${stamp()}`;
  const outputs: { blob: Blob; name: string }[] = [];
  let thumbSource: Blob;
  if (format === 'reel') {
    o.onStatus('Rendering video…');
    outputs.push({ blob: await renderMp4(format, design, motion, o.onProgress, o.signal), name: `${base}.mp4` });
    thumbSource = await renderPng('reel', design);
  } else if (format === 'carousel') {
    o.onStatus('Rendering slides…');
    const s1 = await renderPng('post', design);
    outputs.push({ blob: s1, name: `${base}_1.png` }, { blob: await renderPng('carousel', design), name: `${base}_2.png` });
    thumbSource = s1;
  } else {
    o.onStatus('Rendering…');
    const png = await renderPng(format, design);
    outputs.push({ blob: png, name: `${base}.png` });
    thumbSource = png;
  }
  return {
    outputs,
    thumb: await thumbnail(thumbSource),
    // Keep the uploaded photo with every version (it shows on carousel slide 2), so reopening restores it.
    photo: design.photo ? await photoBlob(design.photo.original) : null,
  };
}

export const aborted = (signal: AbortSignal) => {
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
};
