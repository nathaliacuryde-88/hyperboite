// "Motion accelerated" — the Concept 01 animation, as a pure function of time.
// Frame 0 and the last frame are identical (no symbol, no text, bands at the
// same offset), so the video loops seamlessly as a Reel or Story.
import { energyAt, type BeatMap } from '../export/beats';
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
const ATTACK = 0.03;

/** Beat times of the fixed accelerating rhythm (used when there is no music). */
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

interface BeatEvent {
  time: number;
  kind: 'pulse' | 'flip';
  /** How far pieces shrink on a pulse (0..1). */
  amp: number;
  /** Length of the pulse / flip in seconds. */
  len: number;
}

interface Events {
  list: BeatEvent[];
  /** Delay of the wave between the mirror line and the outer corner. */
  spread: number;
  synced: boolean;
}

const FIRST_BEAT = 1.8;

function fixedEvents(duration: number): Events {
  return {
    list: beats(duration).map((time, i) => ({ time, kind: i % 2 ? 'flip' : 'pulse', amp: 0.22, len: i % 2 ? FLIP : 0.28 })),
    spread: 0.22,
    synced: false,
  };
}

/**
 * Events that follow the music: every detected beat pulses the symbol, harder on
 * strong beats and in loud passages. Every 4th beat — every 2nd when the track is
 * loud — the pieces swap to their pair.
 */
function musicEvents(duration: number, map: BeatMap): Events | null {
  const end = duration - OUTRO - 0.4;
  const idx = map.times.map((_, i) => i).filter((i) => map.times[i] >= FIRST_BEAT && map.times[i] <= end);
  if (idx.length < 4) return null;
  const list: BeatEvent[] = [];
  let lastFlip = -Infinity;
  idx.forEach((i, k) => {
    const time = map.times[i];
    const next = k + 1 < idx.length ? map.times[idx[k + 1]] : time + 0.5;
    const gap = next - time;
    const energy = energyAt(map, time);
    const flipEvery = energy > 0.65 ? 2 : 4;
    const canFlip = time - lastFlip >= 0.45 && gap >= 0.18;
    if (k % flipEvery === flipEvery - 1 && canFlip) {
      lastFlip = time;
      list.push({ time, kind: 'flip', amp: 1, len: Math.max(0.16, Math.min(FLIP, gap * 0.9)) });
    } else {
      const amp = 0.1 + 0.28 * map.strength[i] * (0.5 + 0.5 * energy);
      list.push({ time, kind: 'pulse', amp, len: Math.max(0.12, Math.min(0.28, gap * 0.85)) });
    }
  });
  return { list, spread: 0.1, synced: true };
}

const cache = new WeakMap<object, Map<number, Events>>();
const NO_MUSIC = {};
function eventsFor(duration: number, map: BeatMap | null | undefined): Events {
  const key = map ?? NO_MUSIC;
  let byDur = cache.get(key);
  if (!byDur) cache.set(key, (byDur = new Map()));
  let ev = byDur.get(duration);
  if (!ev) {
    ev = (map && musicEvents(duration, map)) || fixedEvents(duration);
    byDur.set(duration, ev);
  }
  return ev;
}

/** True when the animation for these settings follows the music's beats. */
export const isSynced = (duration: number, map: BeatMap | null | undefined) => eventsFor(duration, map).synced;

export function frameAt(t: number, duration: number, textLengths: number[], music?: BeatMap | null): FrameAnim {
  const loops = Math.max(1, Math.round(duration / 5));
  const band = (t / duration) * loops;
  const outroStart = duration - OUTRO;
  const ev = eventsFor(duration, music);

  return {
    bandTop: band,
    bandBottom: -band,
    piece: (p) => {
      // Build-in from the mirror lines outwards.
      let scale = easeOutExpo(progress(t, 0.25 + p.dist * 0.9, 0.55));
      let alt = false;
      for (const e of ev.list) {
        // Every hit lands on the beat: pulses snap in 30 ms ahead and decay after it;
        // flips shrink before the beat, swap exactly on it and grow back after.
        const local = t - e.time - p.dist * ev.spread;
        if (e.kind === 'pulse') {
          if (local < -ATTACK) break;
          const hit = local < 0 ? 1 + local / ATTACK : Math.pow(1 - clamp01(local / e.len), 2);
          scale *= 1 - e.amp * hit;
        } else {
          const half = e.len / 2;
          if (local < -half) break;
          if (local >= 0) alt = !alt;
          const k = clamp01((local + half) / e.len);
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
