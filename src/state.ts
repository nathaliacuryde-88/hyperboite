import { BG_GREY } from './brand/colors';
import type { BeatMap } from './export/beats';
import { cloneSeed, STARTERS, type SymbolSpec } from './symbol/shapes';

export type Format = 'post' | 'carousel' | 'story' | 'reel';

export const FORMATS: { id: Format; label: string; w: number; h: number; kind: 'png' | 'mp4' }[] = [
  { id: 'post', label: 'Post 4:5', w: 1080, h: 1350, kind: 'png' },
  { id: 'carousel', label: 'Carousel 2', w: 1080, h: 1350, kind: 'png' },
  { id: 'story', label: 'Story', w: 1080, h: 1920, kind: 'png' },
  { id: 'reel', label: 'Reel / Story ▶', w: 1080, h: 1920, kind: 'mp4' },
];

export interface Photo {
  /** Image already converted (B&W or colour) and ready to draw. */
  source: CanvasImageSource & { width: number; height: number };
  original: HTMLImageElement;
}

export interface Design {
  artist: string;
  date: string;
  venue: string;
  background: string;
  symbol: SymbolSpec;
  photo: Photo | null;
  photoBW: boolean;
  photoZoom: number;
  /** -1..1 pan inside the frame. */
  photoX: number;
  photoY: number;
}

export interface MotionSettings {
  duration: number;
  fps: number;
  /** Put the audio in the MP4 (the motion follows the beat either way). */
  withSound: boolean;
  audio: AudioBuffer | null;
  audioName: string;
  audioOffset: number;
  /** Beats of the trimmed audio (null until analysed, or without audio). */
  beatMap: BeatMap | null;
}

/** The beat map the animation follows: any loaded or recorded audio, whether or not its sound goes in the video. */
export const activeMusic = (m: MotionSettings) => (m.audio ? m.beatMap : null);

export const DEFAULT_DESIGN: Design = {
  artist: 'Johannex\nPOL NOT PAUL',
  date: 'Fri, 17/04/26\n10pm-late',
  venue: 'Bohne Caffèbar\nHauptstätterstr. 37\nStuttgart',
  background: BG_GREY,
  symbol: { shape: 'circle', seed: cloneSeed(STARTERS.circle.seed) },
  photo: null,
  photoBW: true,
  photoZoom: 1,
  photoX: 0,
  photoY: 0,
};

export const DEFAULT_MOTION: MotionSettings = {
  duration: 10,
  fps: 30,
  withSound: true,
  audio: null,
  audioName: '',
  audioOffset: 0,
  beatMap: null,
};
