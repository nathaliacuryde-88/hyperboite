// The symbol on its own — the whole mirrored shape, uncropped, on a transparent
// background — for use on other touchpoints (merch, signage, slides…).
import { ACCENT, INK } from '../brand/colors';
import { cellPath, symbolCells, SYMBOL_SIZE, type SymbolSpec } from '../symbol/shapes';

export type ShapeColor = 'yellow' | 'black';
const FILL: Record<ShapeColor, string> = { yellow: ACCENT, black: INK };

/** The symbol exactly as the posts draw it at rest, in a 1000 × 1000 space. */
function shapePath(spec: SymbolSpec): string {
  return symbolCells(spec)
    .filter((c) => c.id)
    .map((c) => cellPath(c, c.id!, c.id!, 0, 1, 0))
    .join(' ');
}

export function shapeSvg(spec: SymbolSpec, color: ShapeColor): Blob {
  const s = SYMBOL_SIZE;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">` +
    `<path fill="${FILL[color]}" fill-rule="evenodd" d="${shapePath(spec)}"/></svg>\n`;
  return new Blob([svg], { type: 'image/svg+xml' });
}

export async function shapePng(spec: SymbolSpec, color: ShapeColor, size = 3000): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.scale(size / SYMBOL_SIZE, size / SYMBOL_SIZE);
  ctx.fillStyle = FILL[color];
  ctx.fill(new Path2D(shapePath(spec)), 'evenodd');
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode image'))), 'image/png'));
}
