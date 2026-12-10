// Symbol geometry for Concept 01: circle / square / triangle cells on a grid,
// mirrored on both axes, optionally repeated as concentric rings, filled even-odd.
// Adapted from the Figma Make shape generator (shape-utils.ts).

export type ShapeType = 'circle' | 'square' | 'triangle';
export type ShapeVariant = 'full' | 'half' | 'quarter';

export interface GridCell {
  active: boolean;
  /** Degrees, 90° steps (45° allowed). */
  rotation: number;
  variant: ShapeVariant;
  /** 0.4 – 2.0 */
  scale: number;
}

export interface SymbolSpec {
  shape: ShapeType;
  gridSize: number;
  /** Gap between cells, in symbol units (symbol box is 1000). */
  gap: number;
  /** Number of concentric repeats (1 – 5). */
  rings: number;
  grid: GridCell[][];
}

export const SYMBOL_SIZE = 1000;
export const VARIANTS: ShapeVariant[] = ['full', 'half', 'quarter'];

const f = (n: number) => (Math.round(n * 100) / 100).toString();

function transformPoint(
  lx: number, ly: number, cx: number, cy: number,
  rotation: number, flipX: boolean, flipY: boolean, scale: number,
): [number, number] {
  let x = lx * scale;
  let y = ly * scale;
  if (flipX) x = -x;
  if (flipY) y = -y;
  const rad = (rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return [cx + x * cos - y * sin, cy + x * sin + y * cos];
}

/** SVG path for one cell, in absolute symbol coordinates. */
export function cellPath(
  type: ShapeType, variant: ShapeVariant, cx: number, cy: number, cellSize: number,
  rotation: number, flipX: boolean, flipY: boolean, scale: number,
): string {
  if (scale <= 0.001) return '';
  const r = cellSize / 2;
  const sweepFlip = (flipX ? 1 : 0) ^ (flipY ? 1 : 0);
  const tp = (lx: number, ly: number) => transformPoint(lx, ly, cx, cy, rotation, flipX, flipY, scale);
  const poly = (pts: [number, number][]) =>
    'M ' + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join(' L ') + ' Z';

  if (type === 'circle') {
    if (variant === 'full') {
      const ar = r * scale;
      return `M ${f(cx + ar)} ${f(cy)} A ${f(ar)} ${f(ar)} 0 1 0 ${f(cx - ar)} ${f(cy)} A ${f(ar)} ${f(ar)} 0 1 0 ${f(cx + ar)} ${f(cy)} Z`;
    }
    if (variant === 'half') {
      const [x1, y1] = tp(-r, 0);
      const [x2, y2] = tp(r, 0);
      const ar = r * scale;
      return `M ${f(x1)} ${f(y1)} A ${f(ar)} ${f(ar)} 0 0 ${sweepFlip ? 0 : 1} ${f(x2)} ${f(y2)} Z`;
    }
    const [px, py] = tp(-r, -r);
    const [lx, ly] = tp(r, -r);
    const [ax, ay] = tp(-r, r);
    const ar = cellSize * scale;
    return `M ${f(px)} ${f(py)} L ${f(lx)} ${f(ly)} A ${f(ar)} ${f(ar)} 0 0 ${sweepFlip ? 0 : 1} ${f(ax)} ${f(ay)} Z`;
  }

  if (type === 'square') {
    // A "square" in the Concept 01 language is drawn as a losange (45°).
    if (variant === 'full') return poly([tp(0, -r), tp(r, 0), tp(0, r), tp(-r, 0)]);
    if (variant === 'half') return poly([tp(-r, 0), tp(0, -r), tp(r, 0)]);
    return poly([tp(0, 0), tp(0, -r), tp(r, 0)]);
  }

  // triangle
  if (variant === 'full') {
    const h = r * Math.sqrt(3) * 0.5;
    return poly([tp(0, -h), tp(r, h), tp(-r, h)]);
  }
  if (variant === 'half') return poly([tp(-r, r), tp(r, r), tp(-r, -r)]);
  return poly([tp(0, -r), tp(r, r), tp(0, r)]);
}

export function cellLayout(gridSize: number, gap: number) {
  const cellSize = (SYMBOL_SIZE - (gridSize - 1) * gap) / gridSize;
  const cells: { row: number; col: number; cx: number; cy: number }[] = [];
  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      cells.push({ row: r, col: c, cx: c * (cellSize + gap) + cellSize / 2, cy: r * (cellSize + gap) + cellSize / 2 });
    }
  }
  return { cellSize, cells };
}

/** Cells in the right / bottom half are drawn mirrored (mirror-XY symmetry). */
export function cellFlip(row: number, col: number, gridSize: number) {
  const half = Math.ceil(gridSize / 2);
  return { flipX: col >= half, flipY: row >= half };
}

export const ringScale = (ring: number, rings: number) => (rings === 1 ? 1 : 1 - ring * (0.7 / rings));

/** One drawable piece of the symbol (a cell in a ring). Used by the animation. */
export interface Piece {
  row: number;
  col: number;
  ring: number;
  cx: number;
  cy: number;
  size: number;
  cell: GridCell;
  flipX: boolean;
  flipY: boolean;
  /** 0 (centre) .. 1 (outermost corner) — used to order build-in animations. */
  dist: number;
}

export function symbolPieces(spec: SymbolSpec): Piece[] {
  const { cellSize, cells } = cellLayout(spec.gridSize, spec.gap);
  const c0 = SYMBOL_SIZE / 2;
  const pieces: Piece[] = [];
  const maxD = Math.hypot(c0, c0);
  for (let ring = 0; ring < spec.rings; ring++) {
    const rs = ringScale(ring, spec.rings);
    for (const { row, col, cx, cy } of cells) {
      const cell = spec.grid[row]?.[col];
      if (!cell?.active) continue;
      const x = c0 + (cx - c0) * rs;
      const y = c0 + (cy - c0) * rs;
      pieces.push({
        row, col, ring, cx: x, cy: y, size: cellSize * rs, cell,
        ...cellFlip(row, col, spec.gridSize),
        dist: Math.hypot(x - c0, y - c0) / maxD,
      });
    }
  }
  return pieces;
}

export function piecePath(spec: SymbolSpec, p: Piece, extraScale = 1, extraRotation = 0): string {
  return cellPath(spec.shape, p.cell.variant, p.cx, p.cy, p.size, p.cell.rotation + extraRotation,
    p.flipX, p.flipY, p.cell.scale * extraScale);
}

export function symbolPath(spec: SymbolSpec): string {
  return symbolPieces(spec).map((p) => piecePath(spec, p)).join(' ');
}

// ── Editing helpers ──────────────────────────────────────────

export const cell = (active: boolean, rotation: number, variant: ShapeVariant, scale = 1): GridCell =>
  ({ active, rotation, variant, scale });

/** Positions that mirror (row, col) under XY symmetry, including itself. */
export function mirrors(row: number, col: number, n: number): [number, number][] {
  const set = new Map<string, [number, number]>();
  for (const [r, c] of [[row, col], [row, n - 1 - col], [n - 1 - row, col], [n - 1 - row, n - 1 - col]] as [number, number][]) {
    set.set(`${r},${c}`, [r, c]);
  }
  return [...set.values()];
}

export function updateCell(grid: GridCell[][], row: number, col: number, patch: Partial<GridCell>): GridCell[][] {
  const n = grid.length;
  const next = grid.map((r) => r.map((c) => ({ ...c })));
  for (const [r, c] of mirrors(row, col, n)) next[r][c] = { ...next[r][c], ...patch };
  return next;
}

/** Resize a grid by tiling the top-left quadrant pattern, keeping symmetry. */
export function resizeGrid(grid: GridCell[][], size: number): GridCell[][] {
  const src = grid.length;
  const seed = Math.ceil(src / 2);
  const out: GridCell[][] = [];
  const half = Math.ceil(size / 2);
  for (let r = 0; r < size; r++) {
    out[r] = [];
    for (let c = 0; c < size; c++) {
      const qr = r < half ? r : size - 1 - r;
      const qc = c < half ? c : size - 1 - c;
      out[r][c] = { ...grid[qr % seed][qc % seed] };
    }
  }
  return out;
}

const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];

export function randomGrid(size: number, shape: ShapeType): GridCell[][] {
  const half = Math.ceil(size / 2);
  const rotations = shape === 'square' ? [0, 90, 180, 270, 45] : [0, 90, 180, 270];
  const seed: GridCell[][] = Array.from({ length: half }, () =>
    Array.from({ length: half }, () => cell(Math.random() > 0.12, pick(rotations), pick(VARIANTS), pick([1, 1, 1, 0.8, 1.2]))),
  );
  return fromSeed(seed, size);
}

/** Build a full size×size grid whose top-left quadrant is `seed` (mirror-XY). */
export function fromSeed(seed: GridCell[][], size: number): GridCell[][] {
  // Build a full grid whose top-left quadrant is `seed`.
  const out: GridCell[][] = [];
  const half = Math.ceil(size / 2);
  for (let r = 0; r < size; r++) {
    out[r] = [];
    for (let c = 0; c < size; c++) {
      const qr = r < half ? r : size - 1 - r;
      const qc = c < half ? c : size - 1 - c;
      out[r][c] = { ...seed[qr][qc] };
    }
  }
  return out;
}
