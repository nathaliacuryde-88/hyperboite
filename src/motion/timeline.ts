// "Motion accelerated" — the Concept 01 animation, as a pure function of time.
// An endless loop: the symbol and the bands end exactly where they start, so a
// Reel repeats with no jump. The info text types in at the start of each loop and
// stays on screen until the end (it never erases).
//
// The static symbol stays simple; the motion travels through richer states of
// the same shape family and always comes back to the designed symbol:
//   morph      pieces flow into the next shape of their family (gradual, not swapped)
//   interlace  a checkerboard of cells morphs the opposite way, so the pattern weaves
//   negative   a square grows inside each cell and turns the piece into a hole
//   more/less  empty cells bloom with the main piece; then the symbol thins out
// Every move travels as a wave from the mirror line outwards.
import { energyAt, type BeatMap } from '../export/beats';
import type { Cell } from '../symbol/shapes';
import { clamp01, easeInOutCubic, easeOutBack, progress } from './easing';

export interface CellAnim {
  /** Morph position along the shape family's cycle (0 = the designed piece; may be fractional). */
  step: number;
  /** Scale around the cell centre. */
  scale: number;
  /** 0..1 — positive ↔ negative. */
  invert: number;
  /** 0..1 — how far an empty cell has bloomed with the main piece. */
  bloom: number;
}

export interface FrameAnim {
  /** Horizontal shift of the top / bottom wordmark bands, in lockup pitches (negative: towards the left). */
  bandTop: number;
  bandBottom: number;
  cell: (c: Cell) => CellAnim;
  /** Number of characters visible in info block i. */
  chars: (i: number) => number;
  dot: (i: number) => number;
}

export const STATIC: FrameAnim = {
  bandTop: 0,
  bandBottom: 0,
  cell: () => ({ step: 0, scale: 1, invert: 0, bloom: 0 }),
  chars: () => Infinity,
  dot: () => 1,
};

/** Room at the end of the loop for the symbol to arrive back on its design. */
const TAIL = 0.9;
const ATTACK = 0.03;
/** Info text: each block's bullet pops in, then its text types out. It stays until the loop restarts. */
const CHARS_PER_SEC = 38;
const TEXT_START = 0.3;
const TEXT_STAGGER = 0.3;
const FIRST_BEAT = 0.5;
/**
 * Wordmark bands, measured from the team's reference story (HB_post1_stories):
 * both bands move together, right to left, 5 lockups per move. A move takes
 * 4 s on an S-curve (smoothstep), then the bands hold for 0.5 s.
 */
const BAND_MOVE = 4;
const BAND_HOLD = 0.5;
const BAND_PERIOD = BAND_MOVE + BAND_HOLD;
const BAND_LOCKUPS = 5;
const smoothstep = (k: number) => k * k * (3 - 2 * k);
/** All families have three pieces, so a morph returns home every 3 steps. */
const CYCLE = 3;

/** Beat times of the fixed accelerating rhythm (used when there is no music). */
export function beats(duration: number): number[] {
  const out: number[] = [];
  let t = 0.9;
  let gap = 1.0;
  while (t < duration - TAIL - 0.5) {
    out.push(t);
    t += gap;
    gap = Math.max(0.26, gap * 0.82);
  }
  return out;
}

/** A morph step: group A (even cells) moves dA steps, group B (odd cells) dB. */
interface Step { time: number; len: number; dA: number; dB: number }
/** An envelope: rises over `up`, holds, falls over `down`. */
interface Env { time: number; up: number; hold: number; down: number }
interface Pulse { time: number; amp: number; len: number }

interface Plan {
  steps: Step[];
  invert: Env[];
  bloom: Env[];
  thin: Env[];
  pulses: Pulse[];
  /** Delay of every wave between the mirror line and the outer corner. */
  spread: number;
  synced: boolean;
}

/** When the symbol starts settling back to its designed state. */
const settleAt = (duration: number) => duration - TAIL - 0.9;

/** Return steps that bring each group back to a multiple of the cycle (the shortest way). */
function home(n: number) {
  const r = ((n % CYCLE) + CYCLE) % CYCLE;
  return r === 0 ? 0 : r <= CYCLE / 2 ? -r : CYCLE - r;
}

function settle(steps: Step[], duration: number) {
  const A = steps.reduce((s, e) => s + e.dA, 0);
  const B = steps.reduce((s, e) => s + e.dB, 0);
  const dA = home(A);
  const dB = home(B);
  if (dA || dB) steps.push({ time: settleAt(duration), len: 0.5, dA, dB });
}

/** Clip an envelope so it is back to zero before the symbol settles. */
function clipEnv(e: Env, end: number): Env | null {
  const room = end - e.time;
  if (room < 0.3) return null;
  const up = Math.min(e.up, room / 3);
  const down = Math.min(e.down, room / 3);
  return { time: e.time, up, down, hold: Math.max(0, Math.min(e.hold, room - up - down)) };
}

function fixedPlan(duration: number): Plan {
  const w0 = FIRST_BEAT;
  const end = settleAt(duration);
  const w = end - w0;
  const at = (f: number) => w0 + f * w;
  const len = Math.max(0.35, Math.min(1.0, w * 0.11));
  const steps: Step[] = [
    // Morph wave: the whole symbol flows through its family.
    { time: at(0.0), len, dA: 1, dB: 1 },
    { time: at(0.12), len, dA: 1, dB: 1 },
    // Interlace: the checkerboard halves move against each other.
    { time: at(0.26), len, dA: 1, dB: -1 },
    { time: at(0.37), len, dA: 1, dB: -1 },
  ];
  settle(steps, duration);
  const env = (a: number, b: number, c: number, d: number): Env => ({
    time: at(a), up: (b - a) * w, hold: (c - b) * w, down: (d - c) * w,
  });
  return {
    steps,
    invert: [env(0.48, 0.55, 0.6, 0.67)],
    bloom: [env(0.68, 0.74, 0.78, 0.84)],
    thin: [env(0.8, 0.86, 0.9, 0.98)],
    pulses: beats(duration).map((time) => ({ time, amp: 0.1, len: 0.26 })),
    spread: 0.25,
    synced: false,
  };
}

const MODES = ['morph', 'interlace', 'negative', 'more', 'less'] as const;
const PHRASE = 4;

/**
 * A plan that follows the music. Beats are grouped into phrases of 4; each phrase
 * plays the next mode (morph → interlace → negative → more → less …). Loud parts
 * morph on every beat, quieter parts every other beat. A sudden jump in energy
 * (a drop) cuts straight to the negative.
 */
function musicPlan(duration: number, map: BeatMap): Plan | null {
  const end = settleAt(duration);
  const times = map.times.map((time, i) => ({ time, i })).filter((b) => b.time >= FIRST_BEAT && b.time <= end);
  if (times.length < 4) return null;

  const steps: Step[] = [];
  const pulses: Pulse[] = [];
  const invert: Env[] = [];
  const bloom: Env[] = [];
  const thin: Env[] = [];
  let mode = 0;
  let inPhrase = 0;
  let sawNegative = false;

  times.forEach(({ time, i }, k) => {
    const next = k + 1 < times.length ? times[k + 1].time : time + 0.5;
    const gap = Math.max(0.2, next - time);
    const energy = energyAt(map, time);
    const strength = map.strength[i];

    // A drop: restart the phrase on the negative.
    const before = energyAt(map, Math.max(0, time - 1.5));
    if (energy - before > 0.3 && MODES[mode] !== 'negative' && k > 0) {
      mode = MODES.indexOf('negative');
      inPhrase = 0;
    }

    const m = MODES[mode];
    if (inPhrase === 0) {
      // A phrase lasts PHRASE beats at the current tempo.
      const span = gap * PHRASE;
      const e = { time, up: Math.min(0.35, gap * 0.9), hold: span - Math.min(0.35, gap * 0.9) - 0.4, down: 0.45 };
      if (m === 'negative') { invert.push(e); sawNegative = true; }
      if (m === 'more') bloom.push(e);
      if (m === 'less') thin.push(e);
    }

    const every = energy > 0.6 ? 1 : 2;
    if (inPhrase % every === 0) {
      const dB = m === 'interlace' ? -1 : m === 'less' ? 0 : 1;
      steps.push({ time, len: Math.min(Math.max(0.35, gap * every * 1.5), 1.1, end + 0.5 - time), dA: 1, dB });
    }
    pulses.push({
      time,
      amp: 0.04 + 0.12 * strength * (0.5 + 0.5 * energy),
      len: Math.max(0.12, Math.min(0.28, gap * 0.85)),
    });

    inPhrase++;
    if (inPhrase >= PHRASE) {
      inPhrase = 0;
      mode = (mode + 1) % MODES.length;
    }
  });

  // Short tracks may never reach the negative phrase: give the strongest beat one.
  if (!sawNegative && times.length >= 6) {
    const best = times.slice(2).reduce((a, b) => (map.strength[b.i] > map.strength[a.i] ? b : a));
    invert.push({ time: best.time, up: 0.3, hold: 0.8, down: 0.45 });
  }

  settle(steps, duration);
  const clip = (list: Env[]) => list.map((e) => clipEnv(e, end)).filter((e): e is Env => !!e);
  return { steps, pulses, invert: clip(invert), bloom: clip(bloom), thin: clip(thin), spread: 0.12, synced: true };
}

const cache = new WeakMap<object, Map<number, Plan>>();
const NO_MUSIC = {};
function planFor(duration: number, map: BeatMap | null | undefined): Plan {
  const key = map ?? NO_MUSIC;
  let byDur = cache.get(key);
  if (!byDur) cache.set(key, (byDur = new Map()));
  let plan = byDur.get(duration);
  if (!plan) {
    plan = (map && musicPlan(duration, map)) || fixedPlan(duration);
    byDur.set(duration, plan);
  }
  return plan;
}

/** True when the animation for these settings follows the music's beats. */
export const isSynced = (duration: number, map: BeatMap | null | undefined) => planFor(duration, map).synced;

function envAt(list: Env[], t: number): number {
  let v = 0;
  for (const e of list) {
    if (t < e.time) break;
    const rise = easeInOutCubic(progress(t, e.time, e.up));
    const fall = easeInOutCubic(progress(t, e.time + e.up + e.hold, e.down));
    v = Math.max(v, rise * (1 - fall));
  }
  return v;
}

/**
 * Bands march right to left in long eased moves, then pause. A whole number of
 * moves per loop, each a whole number of lockups, so the last frame matches the first.
 */
function bandShift(t: number, duration: number): number {
  const moves = Math.max(1, Math.round(duration / BAND_PERIOD));
  const period = duration / moves;
  // Moves keep the reference's 4 s; a longer period only lengthens the pause.
  const move = Math.min(BAND_MOVE, Math.max(0.1, period - BAND_HOLD));
  const n = Math.floor(t / period);
  return -BAND_LOCKUPS * (n + smoothstep(clamp01((t - n * period) / move)));
}

export function frameAt(t: number, duration: number, textLengths: number[], music?: BeatMap | null): FrameAnim {
  const plan = planFor(duration, music);

  return {
    bandTop: bandShift(t, duration),
    bandBottom: bandShift(t, duration),
    cell: (c) => {
      const tc = t - c.dist * plan.spread;
      const odd = (c.qr + c.qc) % 2 === 1;

      // Morph: each step starts just before the beat and glides on after it.
      // Steps overlap, so the symbol keeps flowing instead of stepping.
      let step = 0;
      for (const s of plan.steps) {
        if (tc < s.time - 0.06) break;
        const k = 1 - Math.pow(1 - progress(tc, s.time - 0.06, s.len), 3);
        step += (odd ? s.dB : s.dA) * k;
      }

      // Small hits on the beat.
      let scale = 1;
      for (const p of plan.pulses) {
        const local = tc - p.time;
        if (local < -ATTACK) break;
        const hit = local < 0 ? 1 + local / ATTACK : Math.pow(1 - clamp01(local / p.len), 2);
        scale *= 1 - p.amp * hit;
      }
      // Less: the odd cells of the checkerboard thin out.
      if (odd) scale *= 1 - 0.85 * envAt(plan.thin, tc);

      return { step, scale, invert: envAt(plan.invert, tc), bloom: envAt(plan.bloom, tc) };
    },
    chars: (i) => {
      const start = TEXT_START + 0.1 + i * TEXT_STAGGER;
      return Math.min(textLengths[i] ?? 0, Math.max(0, (t - start) * CHARS_PER_SEC));
    },
    dot: (i) => Math.max(0, easeOutBack(progress(t, TEXT_START + i * TEXT_STAGGER, 0.35))),
  };
}
