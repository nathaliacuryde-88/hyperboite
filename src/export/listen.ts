// Listen to the room (microphone) or to another tab / the computer's sound
// (e.g. Spotify playing) for the length of the reel. The recording only drives
// the animation's beat; it is not put in the video unless the user asks for it.

export type ListenSource = 'mic' | 'tab';

export interface ListenOptions {
  source: ListenSource;
  seconds: number;
  /** 0..1 loudness, about 20 times a second, and seconds recorded so far. */
  onLevel: (level: number, elapsed: number) => void;
  signal: AbortSignal;
}

async function openStream(source: ListenSource): Promise<MediaStream> {
  const md = navigator.mediaDevices;
  if (!md) throw new Error('This browser can’t listen to audio. Use a recent Chrome or Edge.');
  // Raw signal: no echo cancelling or levelling, which would flatten the beat.
  const raw = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  if (source === 'mic') {
    try {
      return await md.getUserMedia({ audio: raw });
    } catch {
      throw new Error('The microphone was blocked. Allow it in the browser’s address bar and try again.');
    }
  }
  if (!md.getDisplayMedia) throw new Error('This browser can’t share another tab’s sound. Use Chrome or Edge, or listen with the microphone.');
  let stream: MediaStream;
  try {
    // Browsers only share sound together with a tab or screen; the picture is dropped at once.
    stream = await md.getDisplayMedia({ video: true, audio: raw });
  } catch {
    throw new Error('Sharing was cancelled.');
  }
  stream.getVideoTracks().forEach((t) => t.stop());
  if (!stream.getAudioTracks().length) {
    throw new Error('No sound was shared. Pick the tab that plays the music (e.g. Spotify in the browser) and switch on “Share tab audio”.');
  }
  return stream;
}

export async function listen(o: ListenOptions): Promise<AudioBuffer> {
  const stream = await openStream(o.source);
  const audioStream = new MediaStream(stream.getAudioTracks());
  const ctx = new AudioContext();
  const stopAll = () => {
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close();
  };
  try {
    // Level meter
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(audioStream).connect(analyser);
    const buf = new Float32Array(analyser.fftSize);

    const rec = new MediaRecorder(audioStream);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise<void>((res) => { rec.onstop = () => res(); });
    rec.start(250);
    const t0 = performance.now();

    await new Promise<void>((resolve, reject) => {
      const iv = setInterval(() => {
        const elapsed = (performance.now() - t0) / 1000;
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += v * v;
        o.onLevel(Math.min(1, Math.sqrt(sum / buf.length) * 4), elapsed);
        const ended = stream.getAudioTracks().every((t) => t.readyState === 'ended');
        if (o.signal.aborted) { clearInterval(iv); reject(new DOMException('Aborted', 'AbortError')); }
        else if (elapsed >= o.seconds || ended) { clearInterval(iv); resolve(); }
      }, 50);
    }).finally(() => { if (rec.state !== 'inactive') rec.stop(); });
    await stopped;

    const blob = new Blob(chunks, { type: rec.mimeType });
    if (!blob.size) throw new Error('Nothing was recorded. Check the sound is playing and try again.');
    return await ctx.decodeAudioData(await blob.arrayBuffer());
  } finally {
    stopAll();
  }
}
