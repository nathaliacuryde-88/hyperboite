// Library on the website: saved versions are committed to a `library` branch of
// this GitHub repository (kept apart from `main`, so saving never rebuilds the
// site). `index.json` on that branch lists the entries; each version's files sit
// in their own folder. The "team password" is a GitHub token that may write the
// repository's contents; each browser keeps it after the first sign-in.
import { aborted, entryRecord, parseEntry, renderVersion, type Backend, type LibEntry } from './common';

const OWNER = 'nathaliacuryde-88';
const REPO = 'hyperboite';
const BRANCH = 'library';
const API = `https://api.github.com/repos/${OWNER}/${REPO}`;
const TOKEN_KEY = 'hb.library.token';
const NAME_KEY = 'hb.library.name';

const store = {
  get token() { try { return localStorage.getItem(TOKEN_KEY) ?? ''; } catch { return ''; } },
  get name() { try { return localStorage.getItem(NAME_KEY) ?? ''; } catch { return ''; } },
  set(token: string, name: string) {
    try { localStorage.setItem(TOKEN_KEY, token); localStorage.setItem(NAME_KEY, name); } catch { /* private mode */ }
  },
  clear() { try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } },
};

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function gh<T>(path: string, init: RequestInit & { raw?: boolean } = {}, token = store.token): Promise<T> {
  const res = await fetch(API + path, {
    ...init,
    cache: 'no-store',
    headers: {
      Accept: init.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      Authorization: `Bearer ${token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (!res.ok) {
    if (res.status === 401) throw new HttpError(401, 'The team password is wrong or has expired. Ask the owner for the new one.');
    if (res.status === 403) throw new HttpError(403, 'This team password can’t save to the library. Ask the owner to check its permissions.');
    throw new HttpError(res.status, `GitHub answered ${res.status}. Try again in a moment.`);
  }
  return (init.raw ? res.text() : res.json()) as Promise<T>;
}

const SAFE_PATH = /^files\/[A-Za-z0-9_.\-/]{1,200}$/;
const isAssetId = (v: unknown): v is string => typeof v === 'string' && SAFE_PATH.test(v) && !v.includes('..');

/** The commit the list was last read from: files are fetched from exactly that commit. */
let head: string | null = null;
const listeners = new Set<() => void>();
const refresh = () => listeners.forEach((f) => f());

async function readHead(): Promise<string | null> {
  try {
    return (await gh<{ object: { sha: string } }>(`/git/ref/heads/${BRANCH}`)).object.sha;
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) return null; // nothing saved yet
    throw e;
  }
}

async function readIndex(sha: string): Promise<unknown[]> {
  try {
    const list = JSON.parse(await gh<string>(`/contents/index.json?ref=${sha}`, { raw: true }));
    return Array.isArray(list) ? list : [];
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) return [];
    throw e;
  }
}

function toEntries(list: unknown[]): LibEntry[] {
  return list
    .map((r) => parseEntry(typeof (r as { id?: unknown })?.id === 'string' ? (r as { id: string }).id.slice(0, 80) : '', r, isAssetId))
    .filter((e): e is LibEntry => !!e && !!e.id)
    .sort((a, b) => b.createdAt - a.createdAt);
}

async function base64(blob: Blob): Promise<string> {
  const url: string = await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(new Error('Could not read the file'));
    r.readAsDataURL(blob);
  });
  return url.slice(url.indexOf(',') + 1);
}

const createBlob = async (content: string, encoding: 'base64' | 'utf-8') =>
  (await gh<{ sha: string }>('/git/blobs', { method: 'POST', body: JSON.stringify({ content, encoding }) })).sha;

/**
 * One commit on the library branch: the given file changes plus the updated
 * list. If someone else changed the library in the meantime, read their list
 * again and retry. `update` returning null means there is nothing left to do.
 */
async function commitChange(
  message: string,
  update: (list: unknown[]) => unknown[] | null,
  files: { path: string; sha: string | null }[],
  signal?: AbortSignal,
): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    if (signal) aborted(signal);
    const parent = await readHead();
    const list = parent ? await readIndex(parent) : [];
    const next = update(list);
    if (!next) { refresh(); return; }
    const indexSha = await createBlob(JSON.stringify(next, null, 1), 'utf-8');
    const baseTree = parent ? (await gh<{ tree: { sha: string } }>(`/git/commits/${parent}`)).tree.sha : undefined;
    const newTree = await gh<{ sha: string }>('/git/trees', {
      method: 'POST',
      body: JSON.stringify({
        ...(baseTree ? { base_tree: baseTree } : {}),
        tree: [...files, { path: 'index.json', sha: indexSha }].map((t) => ({ ...t, mode: '100644', type: 'blob' })),
      }),
    });
    const commit = await gh<{ sha: string }>('/git/commits', {
      method: 'POST',
      body: JSON.stringify({ message, tree: newTree.sha, parents: parent ? [parent] : [] }),
    });
    try {
      if (parent) {
        await gh(`/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }) });
      } else {
        await gh('/git/refs', { method: 'POST', body: JSON.stringify({ ref: `refs/heads/${BRANCH}`, sha: commit.sha }) });
      }
      refresh();
      return;
    } catch (e) {
      if (!(e instanceof HttpError && e.status === 422)) throw e; // 422: the branch moved — retry
    }
  }
  throw new Error('Someone else was changing the library at the same moment. Try again.');
}

const rawUrl =(sha: string, path: string) =>
  `https://raw.githubusercontent.com/${OWNER}/${REPO}/${sha}/${path.split('/').map(encodeURIComponent).join('/')}`;

export const githubBackend: Backend = {
  async access() {
    const signedIn = !!store.token;
    return { available: true, read: signedIn, write: signedIn, needsLogin: !signedIn };
  },

  async login(password, name) {
    const token = password.trim();
    if (!token) throw new Error('Enter the team password.');
    await gh(`/git/ref/heads/main`, {}, token); // proves the password opens this repository
    store.set(token, name.trim().slice(0, 80));
  },

  logout() {
    store.clear();
    head = null;
  },

  async watch(next, error) {
    let live = true;
    let lastSha: string | null | undefined;
    const poll = async () => {
      if (!live || !store.token) return;
      try {
        const sha = await readHead();
        if (sha === lastSha) return;
        lastSha = sha;
        const list = sha ? toEntries(await readIndex(sha)) : [];
        head = sha;
        if (live) next(list, true);
      } catch (e) {
        if (live) error((e as Error).message);
      }
    };
    // Others' saves show within half a minute; your own at once.
    void poll();
    const timer = setInterval(poll, 30000);
    const onShow = () => document.visibilityState === 'visible' && poll();
    document.addEventListener('visibilitychange', onShow);
    listeners.add(poll);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onShow);
      listeners.delete(poll);
    };
  },

  async save(o) {
    if (!store.token) throw new Error('Sign in to the library first.');
    const r = await renderVersion(o);

    o.onStatus('Uploading…');
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const dir = `files/${new Date().getFullYear()}/${id}`;
    const tree: { path: string; sha: string }[] = [];
    const put = async (blob: Blob, name: string) => {
      aborted(o.signal);
      const path = `${dir}/${name}`;
      tree.push({ path, sha: await createBlob(await base64(blob), 'base64') });
      return path;
    };
    const files = [];
    for (const out of r.outputs) files.push({ assetId: await put(out.blob, out.name), name: out.name, type: out.blob.type });
    const thumbId = await put(r.thumb, 'thumb.jpg');
    const photoAssetId = r.photo ? await put(r.photo, 'photo.jpg') : null;
    const record = {
      id,
      ...entryRecord({
        edition: o.edition, format: o.format, createdAt: Date.now(), by: null, byName: store.name,
        files, thumbId, duration: o.format === 'reel' ? o.motion.duration : null, design: o.design, photoAssetId,
      }),
    };

    o.onStatus('Saving…');
    await commitChange(
      `Library: ${o.edition.slice(0, 100)} (${o.format})`,
      (list) => [record, ...list],
      tree,
      o.signal,
    );
  },

  async remove(entry) {
    if (!store.token) throw new Error('Sign in to the library first.');
    const paths = [...new Set([
      ...entry.files.map((f) => f.assetId),
      entry.thumbId,
      ...(entry.design.photoAssetId ? [entry.design.photoAssetId] : []),
    ])];
    await commitChange(
      `Library: remove ${entry.edition.slice(0, 100)} (${entry.format})`,
      (list) => {
        const rest = list.filter((r) => (r as { id?: unknown })?.id !== entry.id);
        return rest.length === list.length ? null : rest; // already removed by someone else
      },
      paths.map((path) => ({ path, sha: null })),
    );
  },

  assetUrl: (id) => rawUrl(head ?? BRANCH, id),

  async fetchAsset(id) {
    const res = await fetch(rawUrl(head ?? BRANCH, id));
    if (!res.ok) throw new Error('Could not fetch the file from the library.');
    return res.blob();
  },

  async names() {
    return {};
  },
};
