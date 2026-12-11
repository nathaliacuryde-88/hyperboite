// Library inside the Claude artifact: entries in the artifact's shared `db`,
// files in its `assets`, people from `user`.
import { aborted, entryRecord, parseEntry, renderVersion, type Backend, type LibEntry, type LibFile } from './common';

interface Snap { id: string; data(): Record<string, unknown> | undefined }
interface QuerySnap { docs: Snap[]; metadata: { fromCache: boolean } }
interface DocRef { set(d: Record<string, unknown>): Promise<void>; delete(): Promise<void> }
interface Query { onSnapshot(next: (s: QuerySnap) => void, err?: (e: { code: string }) => void): () => void }
interface Coll extends Query { doc(id?: string): DocRef; orderBy(f: string, dir?: 'asc' | 'desc'): Query }
interface Db { collection(path: string): Coll }
interface Assets { upload(blob: Blob): Promise<{ id: string }> }
interface User {
  id(): Promise<string | null>;
  can(name: string): Promise<boolean | null>;
  profiles(ids: string[]): Promise<Record<string, { name: string }>>;
}
type ClaudeWindow = Window & { claude?: { use?: (name: string) => Promise<unknown> } };

export const inClaude = () => !!(window as ClaudeWindow).claude?.use;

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

const ASSET_ID = /^[A-Za-z0-9_.:-]{1,200}$/;
const isAssetId = (v: unknown): v is string => typeof v === 'string' && ASSET_ID.test(v);
const assetUrl = (id: string) => new URL('/_blob/' + encodeURIComponent(id), location.href).href;

function uploadError(e: unknown): Error {
  const code = (e as { code?: string })?.code;
  if (code === 'unsupported_type') return new Error((e as Error).message);
  if (code === 'too_large') return new Error('The file is too large for the library. Try a shorter reel.');
  if (code === 'quota_exceeded') return new Error('The library is full. Ask the owner to remove old versions.');
  return new Error('You don’t have permission to save to the library. Ask the owner for Contributor access.');
}

export const artifactBackend: Backend = {
  async access() {
    const [db, user, assets] = await Promise.all([cap<Db>('db'), cap<User>('user'), cap<Assets>('assets')]);
    if (!db) return { available: false, read: false, write: false, needsLogin: false };
    const write = !assets ? false : user ? await user.can('data.write') : null;
    return { available: true, read: true, write, needsLogin: false };
  },

  async watch(next, error) {
    const db = await cap<Db>('db');
    if (!db) return () => {};
    return db
      .collection('library')
      .orderBy('createdAt', 'desc')
      .onSnapshot(
        (s) => next(
          s.docs.map((d) => parseEntry(d.id, d.data(), isAssetId)).filter((e): e is LibEntry => !!e),
          !s.metadata.fromCache,
        ),
        (e) => error(e.code === 'revoked' ? 'The library is no longer available in this view.' : 'Could not load the library.'),
      );
  },

  async save(o) {
    const [db, assets, user] = await Promise.all([cap<Db>('db'), cap<Assets>('assets'), cap<User>('user')]);
    if (!db || !assets) throw new Error('The library is not available here.');
    const r = await renderVersion(o);
    o.onStatus('Uploading…');
    const up = async (b: Blob) => {
      aborted(o.signal);
      try {
        return (await assets.upload(b)).id;
      } catch (e) {
        throw uploadError(e);
      }
    };
    const files: LibFile[] = [];
    for (const out of r.outputs) files.push({ assetId: await up(out.blob), name: out.name, type: out.blob.type });
    const thumbId = await up(r.thumb);
    const photoAssetId = r.photo ? await up(r.photo) : null;
    o.onStatus('Saving…');
    try {
      await db.collection('library').doc().set(entryRecord({
        edition: o.edition, format: o.format, createdAt: Date.now(),
        by: user ? await user.id() : null, byName: '',
        files, thumbId, duration: o.format === 'reel' ? o.motion.duration : null,
        design: o.design, photoAssetId,
      }));
    } catch (e) {
      if ((e as { code?: string })?.code === 'quota_exceeded') throw new Error('The library is full. Ask the owner to remove old versions.');
      throw new Error('You don’t have permission to save to the library. Ask the owner for Contributor access.');
    }
  },

  async remove(entry) {
    const db = await cap<Db>('db');
    if (!db) throw new Error('The library is not available here.');
    try {
      await db.collection('library').doc(entry.id).delete();
    } catch {
      throw new Error('You don’t have permission to delete from the library. Ask the owner for Contributor access.');
    }
  },

  assetUrl,

  async fetchAsset(id) {
    const res = await fetch(assetUrl(id));
    if (!res.ok) throw new Error('Could not fetch the file from the library.');
    return res.blob();
  },

  async names(ids) {
    const user = await cap<User>('user');
    if (!user || !ids.length) return {};
    const ps = await user.profiles(ids);
    return Object.fromEntries(ids.map((id) => [id, ps[id]?.name || '']));
  },
};
