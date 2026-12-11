import { useEffect, useState } from 'react';
import { download } from '../export/download';
import { styleText } from '../render/renderFrame';
import { FORMATS } from '../state';
import { blobUrl, fetchAsset, profileNames, type LibEntry } from './library';

interface Props {
  entries: LibEntry[];
  status: 'loading' | 'ready' | 'stale' | 'error';
  error: string | null;
  onOpen: (e: LibEntry) => void;
  onClose: () => void;
}

const firstLine = (s: string) => s.split('\n')[0] ?? '';

export function LibraryPanel({ entries, status, error, onOpen, onClose }: Props) {
  const [names, setNames] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Resolve the names of the people who saved, every time the list changes.
  useEffect(() => {
    const ids = [...new Set(entries.map((e) => e.by).filter((x): x is string => !!x))];
    let live = true;
    profileNames(ids).then((n) => live && setNames(n));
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
        if (!(await download(await fetchAsset(f.assetId), f.name))) break;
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
        <button className="btn" onClick={onClose}>Close</button>
      </div>
      {message && <p className="warn">{message}</p>}
      {status === 'loading' && <p className="dim small">Loading…</p>}
      {status === 'stale' && <p className="dim small">The library can’t be reached right now — this list may be out of date.</p>}
      {status === 'error' && <p className="warn">{error}</p>}
      {status !== 'loading' && status !== 'error' && entries.length === 0 && (
        <p className="dim small">Nothing saved yet. Use “Save to library” in the Export panel.</p>
      )}
      <div className="lib-grid">
        {entries.map((e) => {
          const fmt = FORMATS.find((f) => f.id === e.format)!;
          const who = e.by ? names[e.by] || 'Someone' : 'Someone';
          return (
            <article key={e.id} className="lib-card">
              <img src={blobUrl(e.thumbId)} alt="" loading="lazy" />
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
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
