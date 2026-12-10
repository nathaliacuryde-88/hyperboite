// "Motion accelerated" — the Concept 01 animation, as a pure function of time.
// Frame 0 and the last frame are identical (no symbol, no text, bands at the
// same offset), so the video loops seamlessly as a Reel or Story.
import type { Piece } from '../symbol/shapes';
import { clamp01, easeInExpo, easeInOutCubic, easeOutBack, easeOutExpo, progress } from './easing';

export interface FrameAnim {
  /** Horizontal shift of the top / bottom wordmark bands, in lockup pitches. */
  bandTop: number;
  bandBottom: number;
  /** Scale of a piece around its cell centre, and whether it shows its alternate piece. */
  piece: (p: Piece) => { scale: number; alt: boolean };
  /** Number of characters visible in info block i. */
  chars: (i: number) => number;
  dot: (i: number) => number;
}

export const STATIC: FrameAnim = {
  bandTop: 0,
  bandBottom: 0,
  piece: () => ({ scale: 1, alt: false }),
  chars: () => Infinity,
  dot: () => 1,
};

const OUTRO = 0.9;
const CHARS_PER_SEC = 38;
const FLIP = 0.32;

/** Beat times of the accelerating rhythm in the hold section. */
export function beats(duration: number): number[] {
  const out: number[] = [];
  let t = 2.3;
  let gap = 1.0;
  while (t < duration - OUTRO - 0.5) {
    out.push(t);
    t += gap;
    gap = Math.max(0.26, gap * 0.82);
  }
  return out;
}

export function frameAt(t: number, duration: number, textLengths: number[]): FrameAnim {
  const loops = Math.max(1, Math.round(duration / 5));
  const band = (t / duration) * loops;
  const outroStart = duration - OUTRO;
  const bs = beats(duration);

  return {
    bandTop: band,
    bandBottom: -band,
    piece: (p) => {
      // Build-in from the mirror lines outwards.
      let scale = easeOutExpo(progress(t, 0.25 + p.dist * 0.9, 0.55));
      let alt = false;
      for (let b = 0; b < bs.length; b++) {
        const local = t - bs[b] - p.dist * 0.22;
        if (local < 0) break;
        if (b % 2 === 0) {
          // Pulse: the wave runs out from the mirror line.
          scale *= 1 - 0.22 * Math.sin(Math.PI * clamp01(local / 0.28));
        } else {
          // Flip: shrink, swap to the alternate piece, grow back.
          const k = clamp01(local / FLIP);
          if (k >= 0.5) alt = !alt;
          scale *= k >= 1 ? 1 : Math.abs(1 - 2 * easeInOutCubic(k));
        }
      }
      // Outro: outer pieces leave first.
      scale *= 1 - easeInExpo(progress(t, outroStart + (1 - p.dist) * 0.35, 0.45));
      return { scale, alt };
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
