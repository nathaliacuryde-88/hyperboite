import { ACCENT, INK } from '../brand/colors';
import { LOCKUP_PATH, LOCKUP_PITCH, LOCKUP_WIDTH } from '../brand/wordmark';
import { STATIC, type FrameAnim } from '../motion/timeline';
import type { Design, Format } from '../state';
import { cellPath, mainPiece, morphAt, symbolCells, SYMBOL_SIZE } from '../symbol/shapes';
import { LAYOUTS, type Layout } from './layouts';

export const FONT_FAMILY = '"Fragment Mono", ui-monospace, monospace';

let lockupPath: Path2D | null = null;
const lockup = () => (lockupPath ??= new Path2D(LOCKUP_PATH));

function drawBand(ctx: CanvasRenderingContext2D, L: Layout, y: number, shift: number) {
  const { startX, scale } = L.band;
  const pitch = LOCKUP_PITCH * scale;
  let x0 = startX;
  if (shift !== 0) {
    // Marquee: shift by a fraction of the pitch and tile from the left edge.
    x0 += (((shift % 1) + 1) % 1) * pitch;
    while (x0 > 0) x0 -= pitch;
  }
  ctx.fillStyle = INK;
  const fitOnly = shift === 0 && L.band.fit;
  for (let x = x0; x < L.w; x += pitch) {
    if (fitOnly && x + LOCKUP_WIDTH * scale > L.w) break;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fill(lockup(), 'evenodd');
    ctx.restore();
  }
}

function drawPhoto(ctx: CanvasRenderingContext2D, L: Layout, d: Design, preview: boolean) {
  const P = L.photo!;
  ctx.save();
  ctx.beginPath();
  // Rounded rectangle; the right side bleeds off the canvas.
  ctx.roundRect(P.x, P.y, P.w, P.h, P.r);
  ctx.clip();
  if (d.photo) {
    const img = d.photo.source;
    const cover = Math.max(P.w / img.width, P.h / img.height) * d.photoZoom;
    const w = img.width * cover;
    const h = img.height * cover;
    const x = P.x + (P.w - w) / 2 + (d.photoX * (w - P.w)) / 2;
    const y = P.y + (P.h - h) / 2 + (d.photoY * (h - P.h)) / 2;
    ctx.drawImage(img, x, y, w, h);
  } else {
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(P.x, P.y, P.w, P.h);
    if (preview) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.font = `30px ${FONT_FAMILY}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillText('+ Upload photo', (P.x + L.w) / 2 + 60, P.y + P.h / 2);
      ctx.textAlign = 'start';
    }
  }
  ctx.restore();
}

function drawSymbol(ctx: CanvasRenderingContext2D, L: Layout, d: Design, anim: FrameAnim) {
  const S = L.symbol;
  const main = mainPiece(d.symbol);
  const parts: string[] = [];
  for (const c of symbolCells(d.symbol)) {
    const a = anim.cell(c);
    // Empty cells only show when the symbol blooms (or turns negative).
    const scale = c.id ? a.scale : a.scale * a.bloom;
    const { from, to, k } = morphAt(d.symbol.shape, c.id ?? main, a.step);
    const path = cellPath(c, from, to, k, scale, a.invert * Math.min(1, a.scale * 1.2));
    if (path) parts.push(path);
  }
  if (!parts.length) return;
  ctx.save();
  ctx.translate(S.x, S.y);
  ctx.scale(S.size / SYMBOL_SIZE, S.size / SYMBOL_SIZE);
  ctx.fillStyle = ACCENT;
  // Even-odd: where a negative square overlaps its piece, the piece becomes a hole.
  ctx.fill(new Path2D(parts.join(' ')), 'evenodd');
  ctx.restore();
}

/** House style for the info text: the line-up always in capitals, and — the font
 *  being monospaced — no space after a comma or a full stop. */
export const styleText = (s: string, caps = false) => {
  const t = s.replace(/\r/g, '').replace(/([,.])[ \t]+/g, '$1');
  return caps ? t.toUpperCase() : t;
};

export const blockLines = (d: Design) =>
  [d.artist, d.date, d.venue].map((s, i) => styleText(s, i === 0).split('\n'));

/** The bullet before each info block takes the symbol's shape: dot, square or triangle.
 *  Sizes are matched by area so the three read with the same weight. */
function drawMarker(ctx: CanvasRenderingContext2D, shape: Design['symbol']['shape'], x: number, y: number, r: number) {
  ctx.beginPath();
  if (shape === 'square') {
    const h = r * 0.886; // same area as the dot
    ctx.rect(x - h, y - h, h * 2, h * 2);
  } else if (shape === 'triangle') {
    // Equilateral, same area as the dot, centred on its centroid; the tip points at the text.
    const s = r * 2.69;
    const hgt = (s * Math.sqrt(3)) / 2;
    ctx.moveTo(x + (hgt * 2) / 3, y);
    ctx.lineTo(x - hgt / 3, y + s / 2);
    ctx.lineTo(x - hgt / 3, y - s / 2);
    ctx.closePath();
  } else {
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }
  ctx.fill();
}

function drawText(ctx: CanvasRenderingContext2D, L: Layout, d: Design, anim: FrameAnim) {
  const T = L.text;
  if (!T) return;
  ctx.font = `${T.fontSize}px ${FONT_FAMILY}`;
  ctx.textBaseline = 'alphabetic';
  const cap = ctx.measureText('H').actualBoundingBoxAscent || T.fontSize * 0.7;
  blockLines(d).forEach((lines, i) => {
    const top = T.tops[i];
    const dot = anim.dot(i);
    if (dot > 0) {
      ctx.fillStyle = ACCENT;
      drawMarker(ctx, d.symbol.shape, T.dotX, top + cap / 2, T.dotR * dot);
    }
    let budget = anim.chars(i);
    ctx.fillStyle = INK;
    lines.forEach((line, li) => {
      if (budget <= 0) return;
      const shown = budget >= line.length ? line : line.slice(0, Math.floor(budget));
      budget -= line.length + 1;
      ctx.fillText(shown, T.x, top + cap + li * T.lineHeight);
    });
  });
}

/**
 * Draw one complete frame at output resolution. `anim` defaults to the static (finished) state.
 * `preview` adds on-canvas hints (e.g. the empty photo placeholder label) that never appear in exports.
 */
export function renderFrame(
  ctx: CanvasRenderingContext2D, format: Format, d: Design, anim: FrameAnim = STATIC, preview = false,
) {
  const L = LAYOUTS[format];
  ctx.save();
  ctx.fillStyle = d.background;
  ctx.fillRect(0, 0, L.w, L.h);
  if (L.photo) drawPhoto(ctx, L, d, preview);
  drawSymbol(ctx, L, d, anim);
  drawText(ctx, L, d, anim);
  drawBand(ctx, L, L.band.topY, anim.bandTop);
  drawBand(ctx, L, L.band.bottomY, anim.bandBottom);
  ctx.restore();
}
