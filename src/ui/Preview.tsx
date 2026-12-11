import { useEffect, useRef } from 'react';
import { frameAt } from '../motion/timeline';
import { LAYOUTS } from '../render/layouts';
import { blockLines, renderFrame } from '../render/renderFrame';
import { activeMusic, type Design, type Format, type MotionSettings } from '../state';

interface Props {
  format: Format;
  design: Design;
  motion: MotionSettings;
  playing: boolean;
  time: number;
  onTime: (t: number) => void;
  onPhotoClick?: () => void;
  /** Shade the areas Instagram covers (never part of the exports). */
  showSafe?: boolean;
}

/** Live preview. Uses the exact same renderer as the exports. */
export function Preview({ format, design, motion, playing, time, onTime, onPhotoClick, showSafe }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const L = LAYOUTS[format];
  const animated = format === 'reel';
  const timeRef = useRef(time);
  timeRef.current = time;

  // Static or paused frame
  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx || (animated && playing)) return;
    if (animated) {
      const lengths = blockLines(design).map((l) => l.join('\n').length);
      renderFrame(ctx, format, design, frameAt(time, motion.duration, lengths, activeMusic(motion)));
    } else {
      renderFrame(ctx, format, design, undefined, true);
    }
  }, [format, design, motion, animated, playing, time]);

  // Playback loop (with optional audio preview)
  useEffect(() => {
    if (!animated || !playing) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const lengths = blockLines(design).map((l) => l.join('\n').length);
    const D = motion.duration;
    const music = activeMusic(motion);
    const t0 = performance.now() - timeRef.current * 1000;
    let audioCtx: AudioContext | null = null;
    let src: AudioBufferSourceNode | null = null;
    let iv: ReturnType<typeof setInterval> | undefined;
    if (motion.withSound && motion.audio) {
      audioCtx = new AudioContext();
      const startAudio = (at: number) => {
        src?.stop();
        src = audioCtx!.createBufferSource();
        src.buffer = motion.audio;
        src.connect(audioCtx!.destination);
        src.start(0, motion.audioOffset + at, D - at);
      };
      startAudio(timeRef.current % D);
      let lastLoop = Math.floor(timeRef.current / D);
      iv = setInterval(() => {
        const t = (performance.now() - t0) / 1000;
        const loop = Math.floor(t / D);
        if (loop !== lastLoop) { lastLoop = loop; startAudio(0); }
      }, 20);
    }
    let raf = 0;
    let lastReport = 0;
    const tick = (now: number) => {
      const t = ((now - t0) / 1000) % D;
      renderFrame(ctx, format, design, frameAt(t, D, lengths, music));
      if (now - lastReport > 100) { onTime(t); lastReport = now; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      if (audioCtx) {
        clearInterval(iv);
        try { src?.stop(); } catch { /* already stopped */ }
        audioCtx.close();
      }
    };
  }, [animated, playing, format, design, motion]);

  return (
    <div className="preview-frame" style={{ aspectRatio: `${L.w} / ${L.h}` }}>
      <canvas
        ref={canvasRef}
        width={L.w}
        height={L.h}
        onClick={(e) => {
          if (!onPhotoClick || !L.photo) return;
          const r = e.currentTarget.getBoundingClientRect();
          const x = ((e.clientX - r.left) / r.width) * L.w;
          const y = ((e.clientY - r.top) / r.height) * L.h;
          const P = L.photo;
          if (x >= P.x && y >= P.y && y <= P.y + P.h) onPhotoClick();
        }}
      />
      {showSafe && L.safe && (
        <div className="safe" aria-hidden>
          <div style={{ top: 0, left: 0, right: 0, height: `${(L.safe.top / L.h) * 100}%` }} />
          <div style={{ bottom: 0, left: 0, right: 0, height: `${(L.safe.bottom / L.h) * 100}%` }} />
          {L.safe.right > 0 && (
            <div style={{
              top: `${(L.safe.top / L.h) * 100}%`, bottom: `${(L.safe.bottom / L.h) * 100}%`, right: 0,
              width: `${(L.safe.right / L.w) * 100}%`,
            }} />
          )}
          <span>{L.safe.label}</span>
        </div>
      )}
    </div>
  );
}
