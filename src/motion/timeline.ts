// "Motion accelerated" — the Concept 01 animation, as a pure function of time.
// Frame 0 and the last frame are identical (empty symbol, no text, bands at
// the same offset), so the video loops seamlessly as a Reel or Story.
import type { Piece, ShapeType } from '../symbol/shapes';
import { clamp01, easeInExpo, easeInOutCubic, easeOutBack, easeOutExpo, progress } from './easing';

export interface FrameAnim {
  /** Horizontal shift of the top / bottom wordmark bands, in lockup pitches. */
  bandTop: number;
  bandBottom: number;
  piece: (p: Piece, ringCount: number) => { scale: number; rotation: number };
  /** Number of characters visible in info block i. */
  chars: (i: number) => number;
  dot: (i: number) => number;
}

export const STATIC: FrameAnim = {
  bandTop: 0,
  bandBottom: 0,
  piece: () => ({ scale: 1, rotation: 0 }),
  chars: () => Infinity,
  dot: () => 1,
};

const OUTRO = 0.9;
const CHARS_PER_SEC = 38;

/** Beat times of the accelerating rhythm in the hold section. */
export function beats(duration: number): number[] {
  const out: number[] = [];
  let t = 2.4;
  let gap = 1.0;
  while (t < duration - OUTRO - 0.45) {
    out.push(t);
    t += gap;
    gap = Math.max(0.24, gap * 0.82);
  }
  return out;
}

export function frameAt(t: number, duration: number, shape: ShapeType, textLengths: number[]): FrameAnim {
  const loops = Math.max(1, Math.round(duration / 5));
  const band = (t / duration) * loops;
  const outroStart = duration - OUTRO;
  const bs = beats(duration);
  const step = shape === 'square' ? 45 : 90;

  return {
    bandTop: band,
    bandBottom: -band,
    piece: (p, rings) => {
      // Build-in from the centre outwards, inner rings slightly later.
      const inStart = 0.25 + p.dist * 0.8 + (rings - 1 - p.ring) * 0.1;
      const e = easeOutExpo(progress(t, inStart, 0.6));
      let scale = e;
      let rotation = (1 - e) * -90;

      // Accelerating beats: a pulse wave + a rotation step on every other beat.
      let turns = 0;
      for (let b = 0; b < bs.length; b++) {
        const local = t - bs[b] - p.dist * 0.18;
        if (local < 0) break;
        const pulse = Math.sin(Math.PI * clamp01(local / 0.3));
        scale *= 1 - 0.3 * pulse;
        if (b % 2 === 1) turns += easeInOutCubic(clamp01(local / 0.28));
      }
      rotation += turns * step;

      // Outro: outer pieces leave first.
      const outStart = outroStart + (1 - p.dist) * 0.35;
      scale *= 1 - easeInExpo(progress(t, outStart, 0.45));
      return { scale, rotation };
    },
    chars: (i) => {
      const start = 0.7 + i * 0.3;
      const typed = Math.max(0, (t - start) * CHARS_PER_SEC);
      const erased = Math.max(0, (t - outroStart) * CHARS_PER_SEC * 1.6);
      return Math.max(0, Math.min(textLengths[i] ?? 0, typed) - erased);
    },
    dot: (i) => {
      const s = easeOutBack(progress(t, 0.6 + i * 0.3, 0.35));
      const out = 1 - progress(t, outroStart + 0.3, 0.3);
      return Math.max(0, s * out);
    },
  };
}
