import { loadDraft, loadPhoto as loadDraftPhoto, saveDraft, savePhoto as saveDraftPhoto } from './draft';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MONOGRAM_PATH, MONOGRAM_VIEWBOX } from './brand/wordmark';
import { decodeAudio, prepareAudio } from './export/audio';
import { listen, type ListenSource } from './export/listen';
import { analyseBeats } from './export/beats';
import { isSynced } from './motion/timeline';
import { download, fileName } from './export/download';
import { checkMp4Support, renderMp4, type Mp4Support } from './export/mp4';
import { exportPng } from './export/png';
import { shapePng, shapeSvg, type ShapeColor } from './export/shape';
import { logoPng, logoSvg, type LogoStyle } from './export/logo';
import { DEFAULT_DESIGN, DEFAULT_MOTION, FORMATS, type Design, type Format, type MotionSettings, type Photo } from './state';
import { GridEditor } from './symbol/GridEditor';
import { cloneSeed, cycleCell, generate, STARTERS, type ShapeType } from './symbol/shapes';
import { SymbolThumb } from './symbol/SymbolThumb';
import { Preview } from './ui/Preview';
import { library, type LibEntry, type LibraryAccess } from './library/library';
import { LibraryPanel } from './library/LibraryPanel';
import { styleText } from './render/renderFrame';

const SHAPES: ShapeType[] = ['circle', 'square', 'triangle'];

function toBW(img: HTMLImageElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  const p = data.data;
  for (let i = 0; i < p.length; i += 4) {
    const y = 0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2];
    p[i] = p[i + 1] = p[i + 2] = y;
  }
  ctx.putImageData(data, 0, 0);
  return c;
}

const initialDraft = loadDraft();
const initialFormat: Format = (() => {
  const f = initialDraft?.format === 'story' ? 'reel' : initialDraft?.format;
  return FORMATS.some((x) => x.id === f) ? f! : 'post';
})();

export default function App() {
  const [format, setFormat] = useState<Format>(initialFormat);
  const [design, setDesign] = useState<Design>(() =>
    initialDraft ? { ...DEFAULT_DESIGN, ...initialDraft.design, photo: null } : DEFAULT_DESIGN);
  const [motion, setMotion] = useState<MotionSettings>(() =>
    initialDraft?.duration ? { ...DEFAULT_MOTION, duration: initialDraft.duration } : DEFAULT_MOTION);
  const [playing, setPlaying] = useState(true);
  const [time, setTime] = useState(0);
  const [showSafe, setShowSafe] = useState(false);
  const [shapeColor, setShapeColor] = useState<ShapeColor>('yellow');
  const [logoStyle, setLogoStyle] = useState<LogoStyle>('black');
  const saveLogo = async (kind: 'svg' | 'png') => {
    setMessage(null);
    try {
      const blob = kind === 'svg' ? logoSvg(logoStyle) : await logoPng(logoStyle);
      await download(blob, fileName(`logo-HB-${logoStyle === 'tile' ? 'black-on-yellow' : logoStyle}`, kind));
    } catch (e) {
      setMessage((e as Error).message);
    }
  };
  const saveShape = async (kind: 'svg' | 'png') => {
    setMessage(null);
    try {
      const blob = kind === 'svg' ? shapeSvg(design.symbol, shapeColor) : await shapePng(design.symbol, shapeColor);
      await download(blob, fileName(`symbol-${design.symbol.shape}-${shapeColor}`, kind));
    } catch (e) {
      setMessage((e as Error).message);
    }
  };
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [support, setSupport] = useState<Mp4Support | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const audioInput = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => { checkMp4Support().then(setSupport); }, []);

  // ── Library (only inside the Claude artifact) ──
  const [lib, setLib] = useState<LibraryAccess>({ available: false, read: false, write: false, needsLogin: false });
  const [libOpen, setLibOpen] = useState(false);
  const [entries, setEntries] = useState<LibEntry[]>([]);
  const [libStatus, setLibStatus] = useState<'loading' | 'ready' | 'stale' | 'error'>('loading');
  const [libError, setLibError] = useState<string | null>(null);
  const [edition, setEdition] = useState(initialDraft?.edition ?? '');
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => { library.access().then(setLib); }, []);
  useEffect(() => {
    if (!lib.read) return;
    let unsub = () => {};
    let live = true;
    const timer = setTimeout(() => setLibStatus((s) => (s === 'loading' ? 'stale' : s)), 10000);
    setLibStatus('loading');
    setLibError(null);
    library.watch(
      (list, confirmed) => {
        setEntries(list);
        if (confirmed) { clearTimeout(timer); setLibStatus('ready'); }
        else setLibStatus((s) => (s === 'loading' ? 'ready' : s));
      },
      (msg) => { clearTimeout(timer); setLibError(msg); setLibStatus('error'); },
    ).then((u) => { if (live) unsub = u; else u(); });
    return () => { live = false; clearTimeout(timer); unsub(); };
  }, [lib.read]);

  // Analyse the beats of the part of the track that goes into the video.
  const [analysing, setAnalysing] = useState(false);
  useEffect(() => {
    const { audio, audioOffset, duration } = motion;
    if (!audio) return;
    let cancelled = false;
    setAnalysing(true);
    const id = setTimeout(async () => {
      try {
        const map = await analyseBeats(await prepareAudio(audio, audioOffset, duration));
        if (!cancelled) setMotion((m) => ({ ...m, beatMap: map }));
      } catch {
        if (!cancelled) setMotion((m) => ({ ...m, beatMap: null }));
      } finally {
        if (!cancelled) setAnalysing(false);
      }
    }, 250);
    return () => { cancelled = true; clearTimeout(id); };
  }, [motion.audio, motion.audioOffset, motion.duration]);

  // ── Draft: keep the working state in this browser so a reload comes back to it ──
  useEffect(() => {
    const id = setTimeout(() => {
      const { photo: _photo, ...rest } = design;
      saveDraft({ format, duration: motion.duration, edition, design: rest });
    }, 300);
    return () => clearTimeout(id);
  }, [design, format, motion.duration, edition]);
  const photoRestored = useRef(false);
  useEffect(() => {
    loadDraftPhoto().then((blob) => {
      if (blob && !photoRestored.current) {
        const img = new Image();
        img.onload = () => {
          setDesign((d) => (d.photo ? d : { ...d, photo: { original: img, source: d.photoBW ? toBW(img) : img } }));
        };
        img.src = URL.createObjectURL(blob);
      }
      photoRestored.current = true;
    });
  }, []);
  const photoSrc = design.photo?.original.src ?? null;
  useEffect(() => {
    if (!photoRestored.current) return; // don't wipe the stored photo before it has been restored
    if (!photoSrc) { saveDraftPhoto(null); return; }
    fetch(photoSrc).then((r) => r.blob()).then(saveDraftPhoto).catch(() => {});
  }, [photoSrc]);

  const set = useCallback(<K extends keyof Design>(key: K, value: Design[K]) => setDesign((d) => ({ ...d, [key]: value })), []);
  const setSymbol = useCallback((symbol: Design['symbol']) => setDesign((d) => ({ ...d, symbol })), []);
  const spec = design.symbol;
  const fmt = FORMATS.find((f) => f.id === format)!;

  // ── Photo ──
  const loadPhoto = (file: File) => {
    const img = new Image();
    img.onload = () => {
      const photo: Photo = { original: img, source: design.photoBW ? toBW(img) : img };
      setDesign((d) => ({ ...d, photo, photoZoom: 1, photoX: 0, photoY: 0 }));
    };
    img.src = URL.createObjectURL(file);
  };
  const setPhotoBW = (bw: boolean) =>
    setDesign((d) => ({
      ...d, photoBW: bw,
      photo: d.photo ? { original: d.photo.original, source: bw ? toBW(d.photo.original) : d.photo.original } : null,
    }));

  const openEntry = async (e: LibEntry) => {
    const d = e.design;
    setLibOpen(false);
    setFormat(e.format === 'story' ? 'reel' : e.format); // stories now live in Reel / Story
    if (e.duration) setMotion((m) => ({ ...m, duration: e.duration! }));
    setEdition(e.edition);
    setDesign((cur) => ({
      ...cur,
      artist: d.artist, date: d.date, venue: d.venue, symbol: d.symbol,
      photoBW: d.photoBW, photoZoom: d.photoZoom, photoX: d.photoX, photoY: d.photoY,
      photo: d.photoAssetId ? cur.photo : null,
    }));
    if (d.photoAssetId) {
      try {
        const img = new Image();
        img.src = URL.createObjectURL(await library.fetchAsset(d.photoAssetId));
        await img.decode();
        setDesign((cur) => ({ ...cur, photo: { original: img, source: cur.photoBW ? toBW(img) : img } }));
      } catch {
        setMessage('The photo of this version could not be loaded.');
      }
    }
  };

  const defaultEdition = () =>
    [styleText(design.artist).split('\n').filter(Boolean).join(' + '), styleText(design.date).split('\n')[0]]
      .filter(Boolean).join(' — ');

  const login = async (password: string, name: string) => {
    await library.login!(password, name);
    setLib(await library.access());
  };
  const logout = () => {
    library.logout?.();
    setEntries([]);
    library.access().then(setLib);
  };

  const doSave = async () => {
    if (lib.needsLogin) { setLibOpen(true); return; }
    setMessage(null);
    setSaved(null);
    setPlaying(false);
    setProgress(0);
    abortRef.current = new AbortController();
    try {
      await library.save({
        edition: edition.trim() || defaultEdition(),
        format, design, motion,
        onStatus: setBusy, onProgress: setProgress, signal: abortRef.current.signal,
      });
      setSaved('Saved to the library.');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMessage((e as Error).message || String(e));
    } finally {
      setBusy(null);
      abortRef.current = null;
    }
  };

  // ── Audio ──
  const loadAudio = async (file: File) => {
    try {
      const buf = await decodeAudio(file);
      setMotion((m) => ({ ...m, audio: buf, audioName: file.name, audioOffset: 0, withSound: true, beatMap: null }));
    } catch {
      setMessage('Could not read that audio file. Try MP3, WAV or M4A.');
    }
  };

  // Listen to the room or another tab (e.g. Spotify) for the reel's length.
  const [listening, setListening] = useState<{ source: ListenSource; elapsed: number; level: number } | null>(null);
  const listenAbort = useRef<AbortController | null>(null);
  const startListening = async (source: ListenSource) => {
    setMessage(null);
    const ac = new AbortController();
    listenAbort.current = ac;
    setPlaying(false);
    setListening({ source, elapsed: 0, level: 0 });
    try {
      const buf = await listen({
        source, seconds: motion.duration, signal: ac.signal,
        onLevel: (level, elapsed) => setListening({ source, elapsed, level }),
      });
      setMotion((m) => ({
        ...m, audio: buf, audioOffset: 0, withSound: false, beatMap: null,
        audioName: source === 'mic' ? 'Listened through the microphone' : 'Listened to a tab / the computer',
      }));
      setTime(0);
      setPlaying(true);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMessage((e as Error).message);
    } finally {
      setListening(null);
      listenAbort.current = null;
    }
  };

  // ── Export ──
  const doExport = async () => {
    setMessage(null);
    try {
      if (fmt.kind === 'png') {
        setBusy('Exporting PNG…');
        if (format === 'carousel') {
          // One save at a time: each one may ask the viewer to confirm.
          if (await exportPng('post', design, 'carousel-1')) await exportPng('carousel', design, 'carousel-2');
        } else {
          await exportPng(format, design);
        }
      } else {
        setBusy('Rendering video…');
        setPlaying(false);
        setProgress(0);
        abortRef.current = new AbortController();
        const blob = await renderMp4(format, design, motion, setProgress, abortRef.current.signal);
        await download(blob, fileName(motion.withSound && motion.audio ? 'reel-sound' : 'reel', 'mp4'));
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMessage((e as Error).message || String(e));
    } finally {
      setBusy(null);
      abortRef.current = null;
    }
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <svg viewBox={MONOGRAM_VIEWBOX} className="monogram"><path d={MONOGRAM_PATH} fillRule="evenodd" /></svg>
          <span className="label">Post generator<br /><span className="muted">Concept 01</span></span>
        </div>
        <nav className="tabs">
          {FORMATS.map((f) => (
            <button key={f.id} className={f.id === format ? 'on' : ''} onClick={() => setFormat(f.id)}>
              {f.label}
              <span className="dim">{f.w}×{f.h} · {f.kind.toUpperCase()}</span>
            </button>
          ))}
        </nav>
        <div className="top-right">
          {lib.available && (
            <button className="btn" onClick={() => setLibOpen(true)}>
              Library{entries.length ? ` (${entries.length})` : ''}
            </button>
          )}
        </div>
      </header>
      {libOpen && (
        <LibraryPanel access={lib} onLogin={login} onLogout={logout} entries={entries} status={libStatus} error={libError}
          onOpen={openEntry} onClose={() => setLibOpen(false)} />
      )}

      <main className="main">
        <aside className="panel panel-left">
          {/* ───────────── Symbol ───────────── */}
          <section>
            <h2>01 · Symbol</h2>
            <p className="dim small">
              One shape, mirrored on both axes. The half beyond the mirror line bleeds off the post
              (and lands on carousel slide 2). Position and size are fixed.
            </p>
            <div className="field">
              <span>Shape</span>
              <div className="shape-pick">
                {SHAPES.map((s) => (
                  <button key={s} className={spec.shape === s ? 'on' : ''}
                    onClick={() => setSymbol({ shape: s, seed: cloneSeed(STARTERS[s].seed) })}>
                    <SymbolThumb spec={spec.shape === s ? spec : STARTERS[s]} />
                    <span>{s}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="row">
              <button className="btn grow" onClick={() => setSymbol(generate(spec.shape, spec))}>↻ Generate</button>
              <button className="btn" onClick={() => setSymbol({ shape: spec.shape, seed: cloneSeed(STARTERS[spec.shape].seed) })}>Reset</button>
            </div>
            <div className="field">
              <span>Edit <em className="muted">— click a cell to change its piece; the other three quarters mirror it</em></span>
              <GridEditor spec={spec} onCycle={(r, c) => setSymbol(cycleCell(spec, r, c))} />
            </div>
            <div className="field">
              <span>Download the shape only <em className="muted">— the whole mirrored symbol, transparent background</em></span>
              <div className="seg">
                {(['yellow', 'black'] as const).map((c) => (
                  <button key={c} className={shapeColor === c ? 'on' : ''} onClick={() => setShapeColor(c)}>{c}</button>
                ))}
              </div>
              <div className="row">
                <button className="btn grow" onClick={() => saveShape('svg')}>SVG · vector</button>
                <button className="btn grow" onClick={() => saveShape('png')}>PNG · 3000px</button>
              </div>
            </div>
          </section>
        </aside>

        <div className="stage">
          <Preview
            format={format}
            design={design}
            motion={motion}
            playing={playing && !busy}
            time={time}
            onTime={setTime}
            onPhotoClick={format === 'carousel' ? () => photoInput.current?.click() : undefined}
            showSafe={showSafe}
          />
          {format === 'reel' && (
            <label className="safe-toggle dim small">
              <input type="checkbox" checked={showSafe} onChange={(e) => setShowSafe(e.target.checked)} />
              Show safe zones
            </label>
          )}
          {format === 'reel' && (
            <div className="transport">
              <button className="btn" onClick={() => setPlaying((p) => !p)}>{playing ? '❚❚ Pause' : '▶ Play'}</button>
              <input type="range" min={0} max={motion.duration} step={1 / 30} value={time}
                onChange={(e) => { setPlaying(false); setTime(+e.target.value); }} />
              <span className="dim">{time.toFixed(1)} / {motion.duration}s</span>
            </div>
          )}
          {format === 'carousel' && <p className="dim center">Slide 2 continues the symbol of slide 1 — post both as one carousel.</p>}
        </div>

        <aside className="panel panel-right">
          {/* ───────────── Content ───────────── */}
          <section>
            <h2>02 · Content</h2>
            <label className="field">
              <span>Artist / line-up</span>
              <textarea rows={2} value={design.artist} onChange={(e) => set('artist', e.target.value)} />
            </label>
            <label className="field">
              <span>Date / time</span>
              <textarea rows={2} value={design.date} onChange={(e) => set('date', e.target.value)} />
            </label>
            <label className="field">
              <span>Venue</span>
              <textarea rows={3} value={design.venue} onChange={(e) => set('venue', e.target.value)} />
            </label>
            {format === 'carousel' && (
              <div className="field">
                <span>Photo (slide 2)</span>
                <div className="row">
                  <button className="btn" onClick={() => photoInput.current?.click()}>
                    {design.photo ? 'Replace photo' : 'Upload photo'}
                  </button>
                  <label className="check">
                    <input type="checkbox" checked={design.photoBW} onChange={(e) => setPhotoBW(e.target.checked)} /> B&amp;W
                  </label>
                </div>
                {design.photo && (
                  <>
                    <Slider label="Zoom" min={1} max={3} step={0.01} value={design.photoZoom} onChange={(v) => set('photoZoom', v)} />
                    <Slider label="Move ←→" min={-1} max={1} step={0.01} value={design.photoX} onChange={(v) => set('photoX', v)} />
                    <Slider label="Move ↑↓" min={-1} max={1} step={0.01} value={design.photoY} onChange={(v) => set('photoY', v)} />
                  </>
                )}
              </div>
            )}
          </section>
          {/* ───────────── Export ───────────── */}
          <section>
            <h2>03 · Export</h2>
            {format === 'reel' && (
              <>
                <div className="field">
                  <span>Length</span>
                  <div className="seg">
                    {[6, 10, 15].map((d) => (
                      <button key={d} className={motion.duration === d ? 'on' : ''}
                        onClick={() => { setMotion((m) => ({ ...m, duration: d })); setTime(0); }}>{d}s</button>
                    ))}
                  </div>
                </div>
                <div className="field">
                  <span>Sound</span>
                  <div className="row">
                    <button className="btn" onClick={() => audioInput.current?.click()}>
                      {motion.audio ? 'Replace audio' : 'Add audio'}
                    </button>
                    <label className="check">
                      <input type="checkbox" checked={motion.withSound} disabled={!motion.audio}
                        onChange={(e) => setMotion((m) => ({ ...m, withSound: e.target.checked }))} /> sound in the video
                    </label>
                  </div>
                  <span className="muted small">Or move to music playing now — it is only used for the beat, never put in the video:</span>
                  {listening ? (
                    <div className="listening">
                      <span className="small">● Listening {listening.source === 'mic' ? 'through the microphone' : 'to the shared sound'} · {Math.max(0, Math.ceil(motion.duration - listening.elapsed))}s left</span>
                      <div className="meter"><div style={{ width: `${Math.round(listening.level * 100)}%` }} /></div>
                      <button className="link" onClick={() => listenAbort.current?.abort()}>cancel</button>
                    </div>
                  ) : (
                    <div className="row">
                      <button className="btn grow" disabled={!!busy} onClick={() => startListening('mic')}>Listen · microphone</button>
                      <button className="btn grow" disabled={!!busy} onClick={() => startListening('tab')}>Listen · tab sound</button>
                    </div>
                  )}
                  {motion.audio && (
                    <>
                      <span className="muted small">{motion.audioName} · {motion.audio.duration.toFixed(1)}s</span>
                      <span className={`beat-status small${motion.beatMap && isSynced(motion.duration, motion.beatMap) ? ' on' : ''}`}>
                        {analysing || !motion.beatMap ? 'Finding the beat…'
                          : isSynced(motion.duration, motion.beatMap)
                            ? `● Synced to the beat · ${motion.beatMap.times.length} beats${motion.beatMap.bpm ? ` · ~${motion.beatMap.bpm} BPM` : ''}${motion.withSound ? '' : ' · no sound in the video'}`
                            : 'No clear beat in this part — using the fixed rhythm'}
                      </span>
                      <button className="link small" onClick={() => setMotion((m) => ({ ...m, audio: null, audioName: '', beatMap: null, withSound: true }))}>
                        Remove audio — back to the fixed rhythm
                      </button>
                      <Slider label="Start at (s)" min={0} max={Math.max(0, motion.audio.duration - motion.duration)} step={0.1}
                        value={motion.audioOffset} onChange={(v) => setMotion((m) => ({ ...m, audioOffset: v }))} />
                    </>
                  )}
                </div>
                {support && !support.video && (
                  <p className="warn">This browser can’t encode MP4 (H.264). Use a recent Chrome, Edge or Safari.</p>
                )}
                {support && support.video && motion.withSound && motion.audio && support.audio === 'opus' && (
                  <p className="warn">This browser has no AAC encoder — sound will be Opus. For best Instagram support use Chrome on Mac/Windows or Safari.</p>
                )}
              </>
            )}
            {fmt.kind === 'png' && <p className="dim small">Exports at {fmt.w}×{fmt.h}px — ready for Instagram.</p>}
            <div className="export-bar">
              <button className="btn primary export-btn" disabled={!!busy} onClick={doExport}>
                {busy ?? (fmt.kind === 'mp4'
                  ? `Export MP4 ${motion.withSound && motion.audio ? 'with sound' : 'without sound'}`
                  : format === 'carousel' ? 'Export slides 1 + 2 (PNG)' : 'Export PNG')}
              </button>
              {lib.available && (lib.needsLogin || lib.write !== false) && (
                <div className="lib-save">
                  <label className="field">
                    <span>Edition</span>
                    <input value={edition} placeholder={defaultEdition()} onChange={(e) => setEdition(e.target.value)} />
                  </label>
                  <button className="btn export-btn" disabled={!!busy} onClick={doSave}>Save to library</button>
                  {saved && <p className="ok small">{saved} <button className="link" onClick={() => setLibOpen(true)}>Open library</button></p>}
                </div>
              )}
              {busy && (fmt.kind === 'mp4' || progress > 0) && (
                <div className="progress">
                  <div style={{ width: `${Math.round(progress * 100)}%` }} />
                  <button className="link" onClick={() => abortRef.current?.abort()}>cancel</button>
                </div>
              )}
              {message && <p className="warn">{message}</p>}
            </div>
            <div className="field">
              <span>HB logo <em className="muted">— the official lettering</em></span>
              <div className="seg">
                {([['black', 'Black'], ['yellow', 'Yellow'], ['tile', 'On yellow']] as const).map(([id, label]) => (
                  <button key={id} className={logoStyle === id ? 'on' : ''} onClick={() => setLogoStyle(id)}>{label}</button>
                ))}
              </div>
              <div className="row">
                <button className="btn grow" onClick={() => saveLogo('svg')}>SVG · vector</button>
                <button className="btn grow" onClick={() => saveLogo('png')}>PNG · 3000px</button>
              </div>
            </div>
          </section>
        </aside>
      </main>

      <input ref={photoInput} type="file" accept="image/*" hidden
        onChange={(e) => { const f = e.target.files?.[0]; if (f) loadPhoto(f); e.target.value = ''; }} />
      <input ref={audioInput} type="file" accept="audio/*" hidden
        onChange={(e) => { const f = e.target.files?.[0]; if (f) loadAudio(f); e.target.value = ''; }} />
    </div>
  );
}

function Slider({ label, min, max, step, value, onChange }: {
  label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void;
}) {
  return (
    <label className="slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
      <output>{Number.isInteger(step) ? value : value.toFixed(2)}</output>
    </label>
  );
}
