// The HB logo (Figma 225:1928) as a file, for other touchpoints.
import { ACCENT, INK } from '../brand/colors';
import { MONOGRAM_PATH, MONOGRAM_VIEWBOX } from '../brand/wordmark';

/** black / yellow: the lettering alone on a transparent background. tile: black on a yellow square. */
export type LogoStyle = 'black' | 'yellow' | 'tile';

const [, , W, H] = MONOGRAM_VIEWBOX.split(' ').map(Number);
// Tile proportions from the Figma frame (225:1927): 642.11 square, lettering at 102, 213.11.
const TILE = 642.11;
const TILE_X = 102;
const TILE_Y = 213.11;

function geometry(style: LogoStyle) {
  return style === 'tile'
    ? { w: TILE, h: TILE, x: TILE_X, y: TILE_Y, ink: INK, bg: ACCENT }
    : { w: W, h: H, x: 0, y: 0, ink: style === 'yellow' ? ACCENT : INK, bg: null };
}

export function logoSvg(style: LogoStyle): Blob {
  const g = geometry(style);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${g.w}" height="${g.h}" viewBox="0 0 ${g.w} ${g.h}">` +
    (g.bg ? `<rect width="${g.w}" height="${g.h}" fill="${g.bg}"/>` : '') +
    `<path transform="translate(${g.x} ${g.y})" fill="${g.ink}" fill-rule="evenodd" d="${MONOGRAM_PATH}"/></svg>\n`;
  return new Blob([svg], { type: 'image/svg+xml' });
}

/** PNG, 3000px on its longer side. */
export async function logoPng(style: LogoStyle, long = 3000): Promise<Blob> {
  const g = geometry(style);
  const k = long / Math.max(g.w, g.h);
  const c = document.createElement('canvas');
  c.width = Math.round(g.w * k);
  c.height = Math.round(g.h * k);
  const ctx = c.getContext('2d')!;
  ctx.scale(k, k);
  if (g.bg) { ctx.fillStyle = g.bg; ctx.fillRect(0, 0, g.w, g.h); }
  ctx.translate(g.x, g.y);
  ctx.fillStyle = g.ink;
  ctx.fill(new Path2D(MONOGRAM_PATH), 'evenodd');
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode image'))), 'image/png'));
}
