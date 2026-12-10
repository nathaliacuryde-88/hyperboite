import { ACCENTS, BG_GREY } from './brand/colors';
import { clonePreset, PRESETS } from './symbol/presets';
import type { SymbolSpec } from './symbol/shapes';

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
  accent: string;
  background: string;
  symbol: SymbolSpec;
  /** Multiplier on the layout's symbol size. */
  symbolScale: number;
  /** Vertical offset in px (output pixels). */
  symbolOffsetY: number;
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
  withSound: boolean;
  audio: AudioBuffer | null;
  audioName: string;
  audioOffset: number;
}

export const DEFAULT_DESIGN: Design = {
  artist: 'Johannex\nPol Not Paul',
  date: 'Fri,25/09/26\n10pm-late',
  venue: 'Bohne Caffèbar\nHauptstätterstr. 37\nStuttgart',
  accent: ACCENTS[0].hex,
  background: BG_GREY,
  symbol: clonePreset(PRESETS[0]),
  symbolScale: 1,
  symbolOffsetY: 0,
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
};
