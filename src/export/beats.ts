// Offline beat analysis of the trimmed audio, so the animation can follow the
// music. The same result drives the preview and every exported video frame,
// so the MP4 always matches what you hear.

export interface BeatMap {
  /** Beat times in seconds from the start of the video. */
  times: number[];
  /** Strength of each beat, 0..1. */
  strength: number[];
  /** Loudness of the low end over time, 0..1, sampled every `step` seconds. */
  energy: Float32Array;
  step: number;
  /** Rough tempo from the median gap between beats (for display). */
  bpm: number | null;
}

const HOP = 0.01; // 10 ms analysis frames

export function energyAt(map: BeatMap, t: number): number {
  const i = Math.min(map.energy.length - 1, Math.max(0, Math.round(t / map.step)));
  return map.energy[i] ?? 0;
}

function percentile(values: number[] | Float32Array, p: number): number {
  const a = Array.from(values).sort((x, y) => x - y);
  if (!a.length) return 0;
  return a[Math.min(a.length - 1, Math.floor(p * a.length))];
}

/** Detect kick / bass beats in an AudioBuffer that is already trimmed to the video. */
export async function analyseBeats(buf: AudioBuffer): Promise<BeatMap> {
  const rate = buf.sampleRate;
  // Low-pass the mix to the kick/bass range, mono.
  const ctx = new OfflineAudioContext(1, buf.length, rate);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 150;
  lp.Q.value = 0.7;
  src.connect(lp).connect(ctx.destination);
  src.start();
  const bass = (await ctx.startRendering()).getChannelData(0);

  // Energy envelope (RMS over 20 ms windows every 10 ms), log-compressed.
  const hop = Math.round(rate * HOP);
  const win = hop * 2;
  const n = Math.floor(bass.length / hop);
  const rms = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    const start = i * hop;
    const end = Math.min(bass.length, start + win);
    for (let j = start; j < end; j++) s += bass[j] * bass[j];
    rms[i] = Math.sqrt(s / Math.max(1, end - start));
  }
  const ref = percentile(rms, 0.95) || 1;
  const level = rms.map((v) => Math.log1p((20 * v) / ref));

  // Onset strength: positive change in level.
  const flux = new Float32Array(n);
  for (let i = 1; i < n; i++) flux[i] = Math.max(0, level[i] - level[i - 1]);

  // Adaptive threshold: local mean over ±0.4 s, scaled, plus a floor.
  const radius = Math.round(0.4 / HOP);
  const fluxMax = percentile(flux, 0.99) || 1;
  const floor = 0.12 * fluxMax;
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + flux[i];

  const times: number[] = [];
  const raw: number[] = [];
  const minGap = 0.2;
  const peakRadius = Math.round(0.05 / HOP);
  for (let i = 1; i < n - 1; i++) {
    const a = Math.max(0, i - radius);
    const b = Math.min(n, i + radius + 1);
    const thr = ((prefix[b] - prefix[a]) / (b - a)) * 1.6 + floor;
    if (flux[i] < thr) continue;
    let isPeak = true;
    for (let k = Math.max(0, i - peakRadius); k <= Math.min(n - 1, i + peakRadius); k++) {
      if (flux[k] > flux[i]) { isPeak = false; break; }
    }
    if (!isPeak) continue;
    const t = i * HOP;
    if (times.length && t - times[times.length - 1] < minGap) {
      // Keep the stronger of two close onsets.
      if (flux[i] > raw[raw.length - 1]) { times[times.length - 1] = t; raw[raw.length - 1] = flux[i]; }
      continue;
    }
    times.push(t);
    raw.push(flux[i]);
  }
  const top = percentile(raw, 0.9) || 1;
  const strength = raw.map((v) => Math.min(1, v / top));

  // Smoothed loudness curve (0.5 s window), normalised.
  const sm = Math.round(0.25 / HOP);
  const energy = new Float32Array(n);
  const p2 = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) p2[i + 1] = p2[i] + rms[i];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - sm);
    const b = Math.min(n, i + sm + 1);
    energy[i] = Math.min(1, (p2[b] - p2[a]) / (b - a) / ref);
  }

  let bpm: number | null = null;
  if (times.length > 4) {
    const gaps = times.slice(1).map((t, i) => t - times[i]);
    let g = percentile(gaps, 0.5);
    while (g > 0 && 60 / g < 70) g /= 2;
    while (g > 0 && 60 / g > 180) g *= 2;
    bpm = g > 0 ? Math.round(60 / g) : null;
  }
  return { times, strength, energy, step: HOP, bpm };
}
