import type { Format } from '../state';

export interface Layout {
  w: number;
  h: number;
  /** Wordmark bands: y of the lockup's top edge, x of the first lockup, scale.
   *  `fit`: when static, only draw whole lockups (the 4:5 post); otherwise the band runs off the edge. */
  band: { topY: number; bottomY: number; startX: number; scale: number; fit?: boolean };
  /** Info blocks. `tops` are the cap-height tops of each block's first line. */
  text: { x: number; tops: number[]; fontSize: number; lineHeight: number; dotX: number; dotR: number; dotInk?: boolean } | null;
  symbol: { x: number; y: number; size: number };
  photo: { x: number; y: number; w: number; h: number; r: number } | null;
}

// Measurements taken from the Figma post frame (Hyper, Hyper_logo3_post1, 191:4554).
const POST: Layout = {
  w: 1080, h: 1350,
  band: { topY: 17.17, bottomY: 1259, startX: 36, scale: 1, fit: true },
  text: { x: 109, tops: [180, 626, 1072], fontSize: 36, lineHeight: 44, dotX: 74.3, dotR: 12.27 },
  // Fixed. The vertical mirror line sits at x = 1066, so the mirrored half bleeds off the right edge.
  symbol: { x: 566, y: 180, size: 1000 },
  photo: null,
};

// Slide 2 continues slide 1: the symbol sits exactly 1080px further left,
// so the two posts join seamlessly in the carousel.
const CAROUSEL: Layout = {
  ...POST,
  // Same info blocks as slide 1, so every format carries the full text.
  // Here they sit on the yellow half of the symbol, so the dots turn black.
  text: { ...POST.text!, dotInk: true },
  symbol: { x: POST.symbol.x - 1080, y: POST.symbol.y, size: POST.symbol.size },
  // Starts where the symbol starts on slide 1, clear of the text column.
  photo: { x: 566, y: 180, w: 800, h: 1000, r: 120 },
};

const STORY: Layout = {
  w: 1080, h: 1920,
  band: { topY: 278, bottomY: 1790, startX: -5, scale: 0.85 },
  text: { x: 120, tops: [473, 1073, 1560], fontSize: 39, lineHeight: 50, dotX: 72, dotR: 13 },
  // Same rule as the post: mirror line at x = 1066, centred between the bands.
  symbol: { x: 566, y: 460, size: 1000 },
  photo: null,
};

export const LAYOUTS: Record<Format, Layout> = {
  post: POST,
  carousel: CAROUSEL,
  story: STORY,
  reel: STORY,
};
