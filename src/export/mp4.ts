// Real MP4 export: H.264 video + AAC audio via WebCodecs, muxed with mp4-muxer.
// This is the format Instagram Reels / Stories accept.
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { frameAt } from '../motion/timeline';
import { blockLines, renderFrame } from '../render/renderFrame';
import { LAYOUTS } from '../render/layouts';
import { activeMusic, type Design, type Format, type MotionSettings } from '../state';
import { prepareAudio } from './audio';

const AVC_CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.640032', 'avc1.42e032'];

export interface Mp4Support {
  video: string | null;
  audio: 'aac' | 'opus' | null;
}

export async function checkMp4Support(w = 1080, h = 1920, fps = 30): Promise<Mp4Support> {
  let video: string | null = null;
  if (typeof VideoEncoder !== 'undefined') {
    for (const codec of AVC_CODECS) {
      try {
        const r = await VideoEncoder.isConfigSupported({ codec, width: w, height: h, bitrate: 8e6, framerate: fps });
        if (r.supported) { video = codec; break; }
      } catch { /* try next */ }
    }
  }
  let audio: Mp4Support['audio'] = null;
  if (typeof AudioEncoder !== 'undefined') {
    for (const codec of ['mp4a.40.2', 'opus'] as const) {
      try {
        const r = await AudioEncoder.isConfigSupported({ codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 });
        if (r.supported) { audio = codec === 'opus' ? 'opus' : 'aac'; break; }
      } catch { /* try next */ }
    }
  }
  return { video, audio };
}

export async function renderMp4(
  format: Format,
  design: Design,
  motion: MotionSettings,
  onProgress: (p: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  const L = LAYOUTS[format];
  const { fps, duration } = motion;
  const support = await checkMp4Support(L.w, L.h, fps);
  if (!support.video) {
    throw new Error('This browser cannot encode H.264 video. Please use a recent Chrome, Edge or Safari.');
  }
  const useAudio = motion.withSound && !!motion.audio;
  if (useAudio && !support.audio) {
    throw new Error('This browser cannot encode audio. Export without sound, or use Chrome / Safari.');
  }

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width: L.w, height: L.h, frameRate: fps },
    audio: useAudio ? { codec: support.audio!, numberOfChannels: 2, sampleRate: 48000 } : undefined,
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });

  let encodeError: unknown = null;
  const video = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => { encodeError = e; },
  });
  video.configure({
    codec: support.video,
    width: L.w,
    height: L.h,
    bitrate: 10e6,
    framerate: fps,
    avc: { format: 'avc' },
  });

  const canvas = document.createElement('canvas');
  canvas.width = L.w;
  canvas.height = L.h;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const lengths = blockLines(design).map((l) => l.join('\n').length);
  const total = Math.round(duration * fps);
  const music = activeMusic(motion);
  const frameUs = 1e6 / fps;

  for (let i = 0; i < total; i++) {
    if (signal?.aborted) { video.close(); throw new DOMException('Cancelled', 'AbortError'); }
    if (encodeError) throw encodeError;
    const t = i / fps;
    renderFrame(ctx, format, design, frameAt(t, duration, lengths, music));
    const frame = new VideoFrame(canvas, { timestamp: Math.round(i * frameUs), duration: Math.round(frameUs) });
    video.encode(frame, { keyFrame: i % (fps * 2) === 0 });
    frame.close();
    // Keep the encoder queue short and let the UI breathe.
    while (video.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 1));
    if (i % 5 === 0) { onProgress((i / total) * (useAudio ? 0.9 : 1)); await new Promise((r) => setTimeout(r, 0)); }
  }
  await video.flush();
  video.close();
  if (encodeError) throw encodeError;

  if (useAudio) {
    const buf = await prepareAudio(motion.audio!, motion.audioOffset, duration);
    await encodeAudio(buf, support.audio!, muxer);
  }
  onProgress(1);
  muxer.finalize();
  return new Blob([muxer.target.buffer], { type: 'video/mp4' });
}

async function encodeAudio(buf: AudioBuffer, codec: 'aac' | 'opus', muxer: Muxer<ArrayBufferTarget>) {
  let err: unknown = null;
  const enc = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (e) => { err = e; },
  });
  enc.configure({ codec: codec === 'aac' ? 'mp4a.40.2' : 'opus', sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 });
  const left = buf.getChannelData(0);
  const right = buf.numberOfChannels > 1 ? buf.getChannelData(1) : left;
  const block = 4800; // 100 ms
  for (let start = 0; start < buf.length; start += block) {
    const n = Math.min(block, buf.length - start);
    const planar = new Float32Array(n * 2);
    planar.set(left.subarray(start, start + n), 0);
    planar.set(right.subarray(start, start + n), n);
    const data = new AudioData({
      format: 'f32-planar', sampleRate: 48000, numberOfFrames: n, numberOfChannels: 2,
      timestamp: Math.round((start / 48000) * 1e6), data: planar,
    });
    enc.encode(data);
    data.close();
    if (err) throw err;
  }
  await enc.flush();
  enc.close();
  if (err) throw err;
}
