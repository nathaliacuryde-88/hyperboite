import { useEffect, useState } from 'react';
import { download } from '../export/download';
import { styleText } from '../render/renderFrame';
import { FORMATS } from '../state';
import { library, type LibEntry, type LibraryAccess } from './library';

interface Props {
  access: LibraryAccess;
  onLogin: (password: string, name: string) => Promise<void>;
  onLogout: () => void;
  entries: LibEntry[];
  status: 'loading' | 'ready' | 'stale' | 'error';
  error: string | null;
  onOpen: (e: LibEntry) => void;
  onClose: () => void;
}

const firstLine = (s: string) => s.split('\n')[0] ?? '';

export function LibraryPanel({ access, onLogin, onLogout, entries, status, error, onOpen, onClose }: Props) {
  const [names, setNames] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const canDelete = !access.needsLogin && access.write !== false;

  const remove = async (e: LibEntry) => {
    setMessage(null);
    setConfirming(null);
    setRemoving(e.id);
    try {
      await library.remove(e);
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setRemoving(null);
    }
  };

  // Resolve the names of the people who saved, every time the list changes.
  useEffect(() => {
    const ids = [...new Set(entries.map((e) => e.by).filter((x): x is string => !!x))];
    let live = true;
    library.names(ids).then((n) => live && setNames(n));
    return () => { live = false; };
  }, [entries]);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => ev.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const save = async (e: LibEntry) => {
    setMessage(null);
    setBusy(e.id);
    try {
      // One at a time: each save may ask the viewer to confirm.
      for (const f of e.files) {
        if (!(await download(await library.fetchAsset(f.assetId), f.name))) break;
      }
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="lib-overlay" role="dialog" aria-label="Library">
      <div className="lib-head">
        <div>
          <h2>Library</h2>
          <p className="dim small">The versions the team chose for each edition. Download them, or open one to edit it.</p>
        </div>
        <div className="row">
          {access.needsLogin === false && library.logout && <button className="link" onClick={onLogout}>Sign out</button>}
          <button className="btn" onClick={onClose}>Close</button>
        </div>
      </div>
      {access.needsLogin && <Login onLogin={onLogin} />}
      {message && <p className="warn">{message}</p>}
      {!access.needsLogin && status === 'loading' && <p className="dim small">Loading…</p>}
      {status === 'stale' && <p className="dim small">The library can’t be reached right now — this list may be out of date.</p>}
      {status === 'error' && <p className="warn">{error}</p>}
      {status !== 'loading' && status !== 'error' && entries.length === 0 && (
        <p className="dim small">Nothing saved yet. Use “Save to library” in the Export panel.</p>
      )}
      <div className="lib-grid">
        {entries.map((e) => {
          const fmt = FORMATS.find((f) => f.id === e.format)!;
          const who = e.byName || (e.by && names[e.by]) || 'Someone';
          return (
            <article key={e.id} className="lib-card">
              <img src={library.assetUrl(e.thumbId)} alt="" loading="lazy" />
              <div className="lib-info">
                <strong>{e.edition || firstLine(styleText(e.design.artist, true))}</strong>
                <span>{firstLine(styleText(e.design.date))}</span>
                <span className="dim">{fmt.label}{e.duration ? ` · ${e.duration}s` : ''}</span>
                <span className="dim small">
                  Saved by {who} · {e.createdAt ? new Date(e.createdAt).toLocaleDateString() : ''}
                </span>
              </div>
              <div className="lib-actions">
                <button className="btn primary" disabled={busy === e.id} onClick={() => save(e)}>
                  {busy === e.id ? 'Downloading…' : e.files.length > 1 ? `Download ${e.files.length} files` : 'Download'}
                </button>
                <button className="btn" onClick={() => onOpen(e)}>Open in editor</button>
                {canDelete && (confirming === e.id ? (
                  <div className="lib-confirm">
                    <span className="small">Delete for everyone?</span>
                    <button className="btn danger" onClick={() => remove(e)}>Delete</button>
                    <button className="btn" onClick={() => setConfirming(null)}>Cancel</button>
                  </div>
                ) : (
                  <button className="link lib-delete" disabled={removing === e.id} onClick={() => setConfirming(e.id)}>
                    {removing === e.id ? 'Deleting…' : 'Delete'}
                  </button>
                ))}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

function Login({ onLogin }: { onLogin: (password: string, name: string) => Promise<void> }) {
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onLogin(password, name);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="lib-login" onSubmit={submit}>
      <p className="dim small">Enter the team password once. This browser remembers it.</p>
      <label className="field">
        <span>Team password</span>
        <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <label className="field">
        <span>Your name (shown on what you save)</span>
        <input value={name} autoComplete="name" onChange={(e) => setName(e.target.value)} />
      </label>
      <button className="btn primary" disabled={busy || !password.trim()}>{busy ? 'Checking…' : 'Open the library'}</button>
      {error && <p className="warn">{error}</p>}
    </form>
  );
}
