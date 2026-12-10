import { useCallback, useEffect, useRef, useState } from 'react';
import { ACCENTS } from './brand/colors';
import { MONOGRAM_PATH, MONOGRAM_VIEWBOX } from './brand/wordmark';
import { decodeAudio } from './export/audio';
import { download, fileName } from './export/download';
import { checkMp4Support, renderMp4, type Mp4Support } from './export/mp4';
import { exportPng } from './export/png';
import { DEFAULT_DESIGN, DEFAULT_MOTION, FORMATS, type Design, type Format, type MotionSettings, type Photo } from './state';
import { GridEditor } from './symbol/GridEditor';
import { clonePreset, PRESETS } from './symbol/presets';
import { randomGrid, resizeGrid, updateCell, VARIANTS, type ShapeType } from './symbol/shapes';
import { SymbolThumb } from './symbol/SymbolThumb';
import { Preview } from './ui/Preview';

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

export default function App() {
  const [format, setFormat] = useState<Format>('post');
  const [design, setDesign] = useState<Design>(DEFAULT_DESIGN);
  const [motion, setMotion] = useState<MotionSettings>(DEFAULT_MOTION);
  const [activePreset, setActivePreset] = useState<string | null>(PRESETS[0].name);
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [playing, setPlaying] = useState(true);
  const [time, setTime] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [support, setSupport] = useState<Mp4Support | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const audioInput = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => { checkMp4Support().then(setSupport); }, []);

  const set = useCallback(<K extends keyof Design>(key: K, value: Design[K]) => setDesign((d) => ({ ...d, [key]: value })), []);
  const setSymbol = useCallback((patch: Partial<Design['symbol']>, keepPreset = false) => {
    setDesign((d) => ({ ...d, symbol: { ...d.symbol, ...patch } }));
    if (!keepPreset) setActivePreset(null);
  }, []);

  const spec = design.symbol;
  const sel = selected && selected[0] < spec.gridSize && selected[1] < spec.gridSize ? selected : null;
  const selCell = sel ? spec.grid[sel[0]][sel[1]] : null;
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

  // ── Audio ──
  const loadAudio = async (file: File) => {
    try {
      const buf = await decodeAudio(file);
      setMotion((m) => ({ ...m, audio: buf, audioName: file.name, audioOffset: 0, withSound: true }));
    } catch {
      setMessage('Could not read that audio file. Try MP3, WAV or M4A.');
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
      </header>

      <main className="main">
        <aside className="panel">
          {/* ───────────── Content ───────────── */}
          <section>
            <h2>01 · Content</h2>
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
            <div className="field">
              <span>Accent colour</span>
              <div className="swatches">
                {ACCENTS.map((a) => (
                  <button
                    key={a.hex}
                    title={a.name}
                    className={`swatch${design.accent.toLowerCase() === a.hex.toLowerCase() ? ' on' : ''}`}
                    style={{ background: a.hex }}
                    onClick={() => set('accent', a.hex)}
                  />
                ))}
                <label className="swatch custom" title="Custom colour">
                  <input type="color" value={design.accent} onChange={(e) => set('accent', e.target.value)} />
                </label>
              </div>
            </div>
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

          {/* ───────────── Symbol ───────────── */}
          <section>
            <h2>02 · Symbol</h2>
            <div className="presets">
              {PRESETS.map((p) => (
                <button
                  key={p.name}
                  title={p.name}
                  className={`preset${activePreset === p.name ? ' on' : ''}`}
                  onClick={() => { setDesign((d) => ({ ...d, symbol: clonePreset(p) })); setActivePreset(p.name); setSelected(null); }}
                >
                  <SymbolThumb spec={p} color={design.accent} />
                  <span>{p.name}</span>
                </button>
              ))}
            </div>
            <div className="field">
              <span>Shape</span>
              <div className="seg">
                {SHAPES.map((s) => (
                  <button key={s} className={spec.shape === s ? 'on' : ''} onClick={() => setSymbol({ shape: s })}>{s}</button>
                ))}
              </div>
            </div>
            <div className="row2">
              <Stepper label="Grid" value={spec.gridSize} min={1} max={6}
                onChange={(n) => { setSymbol({ gridSize: n, grid: resizeGrid(spec.grid, n) }); setSelected(null); }} />
              <Stepper label="Rings" value={spec.rings} min={1} max={5} onChange={(n) => setSymbol({ rings: n })} />
            </div>
            <Slider label="Gap" min={0} max={60} step={1} value={spec.gap} onChange={(v) => setSymbol({ gap: v })} />
            <button className="btn wide" onClick={() => { setSymbol({ grid: randomGrid(spec.gridSize, spec.shape) }); setSelected(null); }}>
              ↻ Randomize
            </button>

            <div className="field">
              <span>Edit cells <em className="muted">— click to select · double-click on/off</em></span>
              <GridEditor
                spec={spec}
                selected={sel}
                onSelect={setSelected}
                onToggle={(r, c) => setSymbol({ grid: updateCell(spec.grid, r, c, { active: !spec.grid[r][c].active }) })}
              />
              {sel && selCell && (
                <div className="cell-tools">
                  <div className="seg">
                    {VARIANTS.map((v) => (
                      <button key={v} className={selCell.variant === v ? 'on' : ''}
                        onClick={() => setSymbol({ grid: updateCell(spec.grid, sel[0], sel[1], { variant: v, active: true }) })}>{v}</button>
                    ))}
                  </div>
                  <div className="row">
                    <button className="btn" onClick={() => setSymbol({ grid: updateCell(spec.grid, sel[0], sel[1], { rotation: (selCell.rotation + 90) % 360 }) })}>Rotate 90°</button>
                    <button className="btn" onClick={() => setSymbol({ grid: updateCell(spec.grid, sel[0], sel[1], { rotation: (selCell.rotation + 45) % 360 }) })}>45°</button>
                    <button className="btn" onClick={() => setSymbol({ grid: updateCell(spec.grid, sel[0], sel[1], { active: !selCell.active }) })}>
                      {selCell.active ? 'Hide' : 'Show'}
                    </button>
                  </div>
                  <Slider label="Cell size" min={0.4} max={2} step={0.05} value={selCell.scale}
                    onChange={(v) => setSymbol({ grid: updateCell(spec.grid, sel[0], sel[1], { scale: v }) })} />
                </div>
              )}
            </div>
            <Slider label="Symbol size" min={0.6} max={1.4} step={0.01} value={design.symbolScale} onChange={(v) => set('symbolScale', v)} />
            <Slider label="Symbol ↑↓" min={-300} max={300} step={1} value={design.symbolOffsetY} onChange={(v) => set('symbolOffsetY', v)} />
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
                        onChange={(e) => setMotion((m) => ({ ...m, withSound: e.target.checked }))} /> with sound
                    </label>
                  </div>
                  {motion.audio && (
                    <>
                      <span className="muted small">{motion.audioName} · {motion.audio.duration.toFixed(1)}s</span>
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
          />
          {format === 'reel' && (
            <div className="transport">
              <button className="btn" onClick={() => setPlaying((p) => !p)}>{playing ? '❚❚ Pause' : '▶ Play'}</button>
              <input type="range" min={0} max={motion.duration} step={1 / 30} value={time}
                onChange={(e) => { setPlaying(false); setTime(+e.target.value); }} />
              <span className="dim">{time.toFixed(1)} / {motion.duration}s</span>
            </div>
          )}
          {format === 'carousel' && <p className="dim center">Slide 2 continues the symbol of slide 1 — post both as one carousel.</p>}
          <div className="export-bar">
            <button className="btn primary export-btn" disabled={!!busy} onClick={doExport}>
              {busy ?? (fmt.kind === 'mp4'
                ? `Export MP4 ${motion.withSound && motion.audio ? 'with sound' : 'without sound'}`
                : format === 'carousel' ? 'Export slides 1 + 2 (PNG)' : 'Export PNG')}
            </button>
            {busy && fmt.kind === 'mp4' && (
              <div className="progress">
                <div style={{ width: `${Math.round(progress * 100)}%` }} />
                <button className="link" onClick={() => abortRef.current?.abort()}>cancel</button>
              </div>
            )}
            {message && <p className="warn">{message}</p>}
          </div>
        </div>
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

function Stepper({ label, value, min, max, onChange }: {
  label: string; value: number; min: number; max: number; onChange: (v: number) => void;
}) {
  return (
    <div className="stepper">
      <span>{label}</span>
      <button onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min}>−</button>
      <output>{value}</output>
      <button onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max}>+</button>
    </div>
  );
}
