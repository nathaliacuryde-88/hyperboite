/** Decode an uploaded audio file (mp3, wav, m4a, ogg…) to an AudioBuffer at 48 kHz. */
export async function decodeAudio(file: File): Promise<AudioBuffer> {
  const data = await file.arrayBuffer();
  const ctx = new OfflineAudioContext(2, 48000, 48000);
  return ctx.decodeAudioData(data);
}

/**
 * Cut `duration` seconds from `offset`, resample to 48 kHz stereo,
 * fade in 20 ms and fade out the last 0.6 s so the loop has no click.
 */
export async function prepareAudio(buf: AudioBuffer, offset: number, duration: number): Promise<AudioBuffer> {
  const rate = 48000;
  const ctx = new OfflineAudioContext(2, Math.ceil(duration * rate), rate);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, 0);
  gain.gain.linearRampToValueAtTime(1, 0.02);
  gain.gain.setValueAtTime(1, Math.max(0.02, duration - 0.6));
  gain.gain.linearRampToValueAtTime(0, duration);
  src.connect(gain).connect(ctx.destination);
  src.start(0, Math.min(offset, Math.max(0, buf.duration - 0.1)));
  return ctx.startRendering();
}
