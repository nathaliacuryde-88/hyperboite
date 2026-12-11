import { LOCKUP_HEIGHT } from '../brand/wordmark';
import type { Format } from '../state';

export interface Layout {
  w: number;
  h: number;
  /** Wordmark bands: y of the lockup's top edge, x of the first lockup, scale.
   *  `fit`: when static, only draw whole lockups (the 4:5 post); otherwise the band runs off the edge. */
  band: { topY: number; bottomY: number; startX: number; scale: number; fit?: boolean };
  /** Info blocks. `tops` are the cap-height tops of each block's first line. */
  text: {
    x: number; tops: number[]; fontSize: number; lineHeight: number; dotX: number; dotR: number;
    /** Extra space between letters, in px (negative: tighter). */
    tracking?: number;
    /** Exact centres of the bullets; without it each bullet is centred on its block's cap height. */
    dotYs?: number[];
  } | null;
  symbol: { x: number; y: number; size: number };
  photo: { x: number; y: number; w: number; h: number; r: number } | null;
  /** Areas Instagram covers with its own interface (px from each edge), shown in the preview. */
  safe?: { top: number; bottom: number; right: number; label: string };
}

// Measurements taken from the Figma post frame (Hyper, Hyper_logo3_post1, 191:4554).
const POST: Layout = {
  w: 1080, h: 1350,
  band: { topY: 17.17, bottomY: 1259, startX: 36, scale: 1, fit: true },
  // Fragment Mono 35px, line height 42 (Figma: "normal"); tops are cap-height tops.
  // Bullets: ellipses 24.53 at x 62, y 179 / 625 / 1070.
  text: { x: 109, tops: [180, 626, 1072], fontSize: 35, lineHeight: 42, dotX: 74.27, dotR: 12.27, dotYs: [191.27, 637.27, 1082.27] },
  // Fixed (Figma 191:4554: x 580, y 180, 1000 × 1000). The vertical mirror line
  // sits on the right edge (x = 1080), so the mirrored half bleeds off the canvas.
  symbol: { x: 580, y: 180, size: 1000 },
  photo: null,
};

// Slide 2 (Figma 191:4756) continues slide 1: the symbol sits exactly 1080px
// further left (x −500), so the two slides join seamlessly in the carousel.
const CAROUSEL: Layout = {
  ...POST,
  text: null,
  symbol: { x: POST.symbol.x - 1080, y: POST.symbol.y, size: POST.symbol.size },
  photo: { x: 458, y: 174, w: 891, h: 999, r: 225.38 },
};

// Measured from the team's reference story (HB_post1_stories, 1080 × 1920).
// Symbol and text sit 22px higher than in the reference so the last line of the
// venue stays out of the bottom 250px Instagram covers.
const STORY: Layout = {
  w: 1080, h: 1920,
  band: { topY: 280, bottomY: 1812, startX: -5, scale: 0.85 },
  text: { x: 121, tops: [452, 1052, 1541], fontSize: 40, lineHeight: 46.5, tracking: -1.4, dotX: 72, dotR: 12, dotYs: [464, 1064, 1552] },
  // As in the reference: the mirror line sits 6px inside the right edge.
  symbol: { x: 474, y: 450, size: 1200 },
  photo: null,
  safe: { top: 250, bottom: 250, right: 0, label: 'Story: profile bar, reply bar' },
};

/**
 * Reel / Story — one layout for both, safe in each:
 *   story: Instagram covers the top and bottom ~250px (profile bar, reply bar);
 *   reel:  it covers the bottom ~420px (caption, username, audio) and the right
 *          ~120px (buttons).
 * The reference story layout is scaled to 88% (stripes keep their size), the top
 * stripe sits right below the 250px line, and the symbol + text block is centred
 * exactly between the two stripes, which keeps all the text above y = 1500.
 */
const REEL: Layout = (() => {
  const k = 0.88;
  const bandTop = 250;
  const bandH = LOCKUP_HEIGHT * STORY.band.scale;
  const bandBottom = bandTop + (STORY.band.bottomY - STORY.band.topY) * k;
  // The block's ink in the story layout: symbol top to the venue's last descender.
  const blockTop = STORY.symbol.y;
  const blockBottom = 1671;
  const mid = (bandTop + bandH + bandBottom) / 2;
  const y = (v: number) => mid + (v - (blockTop + blockBottom) / 2) * k;
  const T = STORY.text!;
  const S = STORY.symbol;
  const size = S.size * k;
  return {
    ...STORY,
    band: { ...STORY.band, topY: bandTop, bottomY: bandBottom },
    text: {
      ...T,
      tops: T.tops.map(y),
      fontSize: T.fontSize * k,
      lineHeight: T.lineHeight * k,
      tracking: (T.tracking ?? 0) * k,
      dotR: T.dotR * k,
      dotYs: T.dotYs?.map(y),
    },
    // Keep the mirror line where it is in the story (6px inside the right edge).
    symbol: { x: S.x + S.size / 2 - size / 2, y: y(S.y), size },
    safe: { top: 250, bottom: 420, right: 120, label: 'Story + reel: profile bar, caption, buttons' },
  };
})();

export const LAYOUTS: Record<Format, Layout> = {
  post: POST,
  carousel: CAROUSEL,
  // Older library entries may still be stories: they use the Reel / Story layout.
  story: REEL,
  reel: REEL,
};
