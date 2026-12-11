// The Concept 01 symbol (reference: Figma "Hyper_logo3_post1").
//
// One shape family — circle, square or triangle — on a coarse 6×6 grid.
// You design one 3×3 quarter (the top-left one, next to the centre); it is
// mirrored left/right and top/bottom. Every piece fills its cell and is
// oriented away from the centre, so the mirror always reads and the half that
// bleeds off the post continues on the other side.

export type ShapeType = 'circle' | 'square' | 'triangle';
export type PieceId =
  | 'qOut' | 'qIn' | 'disc'        // circle
  | 'diamond' | 'half' | 'full'    // square
  | 'tIn' | 'tOut' | 'wedge';      // triangle

export interface SymbolSpec {
  shape: ShapeType;
  /** The 3×3 top-left quarter. [row][col]; row 0 = top (outer), col 2 = next to the vertical mirror line. */
  seed: (PieceId | null)[][];
}

export const SYMBOL_SIZE = 1000;
export const GRID = 6;
export const QUARTER = 3;
const CELL = SYMBOL_SIZE / GRID;

export const PIECES: Record<ShapeType, PieceId[]> = {
  circle: ['qOut', 'qIn', 'disc'],
  square: ['diamond', 'half', 'full'],
  triangle: ['tIn', 'tOut', 'wedge'],
};

// Pieces in unit cell space for a top-left-quarter cell: (0,0) is the outer
// corner, (1,1) the corner nearest the centre of the symbol.
type Cmd = ['M' | 'L', number, number] | ['A', number, number, number] | ['Z'];
const UNIT: Record<PieceId, Cmd[]> = {
  // Quarter disc, centre on the inner corner: curve faces out (Figma piece).
  qOut: [['M', 1, 1], ['L', 0, 1], ['A', 1, 1, 0], ['Z']],
  // Quarter disc, centre on the outer corner: curve faces the centre.
  qIn: [['M', 0, 0], ['L', 1, 0], ['A', 1, 0, 1], ['Z']],
  disc: [['M', 1, 0.5], ['A', 0.5, 0, 0.5], ['A', 0.5, 1, 0.5], ['Z']],
  full: [['M', 0, 0], ['L', 1, 0], ['L', 1, 1], ['L', 0, 1], ['Z']],
  // Inner half (towards the vertical mirror line), so pairs join across the bleed.
  half: [['M', 0.5, 0], ['L', 1, 0], ['L', 1, 1], ['L', 0.5, 1], ['Z']],
  diamond: [['M', 0.5, 0], ['L', 1, 0.5], ['L', 0.5, 1], ['L', 0, 0.5], ['Z']],
  // Right triangle with the right angle on the inner corner.
  tIn: [['M', 1, 0], ['L', 1, 1], ['L', 0, 1], ['Z']],
  // Right triangle with the right angle on the outer corner.
  tOut: [['M', 0, 0], ['L', 1, 0], ['L', 0, 1], ['Z']],
  // Base on the inner edge, point on the outer edge.
  wedge: [['M', 1, 0], ['L', 1, 1], ['L', 0, 0.5], ['Z']],
};

const f = (n: number) => (Math.round(n * 100) / 100).toString();

/** One placed cell of the full 6×6 symbol. */
export interface Piece {
  row: number;
  col: number;
  /** Position in the quarter (0..2). */
  qr: number;
  qc: number;
  flipX: boolean;
  flipY: boolean;
  id: PieceId;
  /** 0 at the mirror lines … 1 at the outer corner — orders the build-in. */
  dist: number;
}

export function symbolPieces(spec: SymbolSpec): Piece[] {
  const out: Piece[] = [];
  for (let row = 0; row < GRID; row++) {
    for (let col = 0; col < GRID; col++) {
      const flipX = col >= QUARTER;
      const flipY = row >= QUARTER;
      const qr = flipY ? GRID - 1 - row : row;
      const qc = flipX ? GRID - 1 - col : col;
      const id = spec.seed[qr]?.[qc];
      if (!id) continue;
      out.push({ row, col, qr, qc, flipX, flipY, id, dist: ((2 - qc) * 2 + (2 - qr)) / 6 });
    }
  }
  return out;
}

/** SVG path for a piece in symbol space (1000 box), scaled around its cell centre. */
export function piecePath(p: Piece, id: PieceId = p.id, scale = 1): string {
  if (scale <= 0.001) return '';
  const x0 = p.col * CELL;
  const y0 = p.row * CELL;
  const tx = (u: number) => x0 + (0.5 + ((p.flipX ? 1 - u : u) - 0.5) * scale) * CELL;
  const ty = (v: number) => y0 + (0.5 + ((p.flipY ? 1 - v : v) - 0.5) * scale) * CELL;
  const flips = (p.flipX ? 1 : 0) ^ (p.flipY ? 1 : 0);
  return UNIT[id]
    .map((c) => {
      if (c[0] === 'Z') return 'Z';
      if (c[0] === 'A') {
        const r = f(c[1] * CELL * scale);
        return `A ${r} ${r} 0 0 ${flips ? 0 : 1} ${f(tx(c[2]))} ${f(ty(c[3]))}`;
      }
      return `${c[0]} ${f(tx(c[1]))} ${f(ty(c[2]))}`;
    })
    .join(' ');
}

export const symbolPath = (spec: SymbolSpec) => symbolPieces(spec).map((p) => piecePath(p)).join(' ');

// ── Morphable geometry (canvas + motion) ─────────────────────
//
// Every piece is drawn as the same structure: 4 anchors, each followed by the two
// control points of a cubic curve to the next anchor. Anchor i always sits in the
// same "slot" of the cell (slot 0 near the outer corner, then clockwise), so any
// two pieces of a family blend smoothly by interpolating the points.

type Pt = [number, number];
/** [A0, c, c, A1, c, c, A2, c, c, A3, c, c] — closes back to A0. */
export type Geom = Pt[];

type Seg = null | { o: Pt; r: number; a0: number; a1: number };
const D = Math.PI / 180;

function makeGeom(anchors: Pt[], segs: Seg[]): Geom {
  const g: Geom = [];
  anchors.forEach((a, i) => {
    const b = anchors[(i + 1) % 4];
    const s = segs[i];
    g.push(a);
    if (!s) {
      g.push([a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3], [a[0] + (2 * (b[0] - a[0])) / 3, a[1] + (2 * (b[1] - a[1])) / 3]);
    } else {
      // Cubic approximation of a circular arc from angle a0 to a1 (y down).
      const k = (4 / 3) * Math.tan((s.a1 - s.a0) / 4) * s.r;
      g.push(
        [a[0] - k * Math.sin(s.a0), a[1] + k * Math.cos(s.a0)],
        [b[0] + k * Math.sin(s.a1), b[1] - k * Math.cos(s.a1)],
      );
    }
  });
  return g;
}

const S2 = Math.SQRT1_2;
const arc = (o: Pt, r: number, a0: number, a1: number): Seg => ({ o, r, a0: a0 * D, a1: a1 * D });

const GEOM: Record<PieceId, Geom> = {
  qOut: makeGeom([[1 - S2, 1 - S2], [1, 0], [1, 1], [0, 1]], [arc([1, 1], 1, 225, 270), null, null, arc([1, 1], 1, 180, 225)]),
  qIn: makeGeom([[0, 0], [1, 0], [S2, S2], [0, 1]], [null, arc([0, 0], 1, 0, 45), arc([0, 0], 1, 45, 90), null]),
  disc: makeGeom(
    [[0.5 - 0.5 * S2, 0.5 - 0.5 * S2], [0.5 + 0.5 * S2, 0.5 - 0.5 * S2], [0.5 + 0.5 * S2, 0.5 + 0.5 * S2], [0.5 - 0.5 * S2, 0.5 + 0.5 * S2]],
    [arc([0.5, 0.5], 0.5, 225, 315), arc([0.5, 0.5], 0.5, 315, 405), arc([0.5, 0.5], 0.5, 45, 135), arc([0.5, 0.5], 0.5, 135, 225)],
  ),
  full: makeGeom([[0, 0], [1, 0], [1, 1], [0, 1]], [null, null, null, null]),
  half: makeGeom([[0.5, 0], [1, 0], [1, 1], [0.5, 1]], [null, null, null, null]),
  diamond: makeGeom([[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]], [null, null, null, null]),
  tIn: makeGeom([[0.5, 0.5], [1, 0], [1, 1], [0, 1]], [null, null, null, null]),
  tOut: makeGeom([[0, 0], [1, 0], [0.5, 0.5], [0, 1]], [null, null, null, null]),
  wedge: makeGeom([[0, 0.5], [1, 0], [1, 1], [0.5, 0.75]], [null, null, null, null]),
};

/** One cell of the full 6×6 grid, empty or not. */
export interface Cell extends Omit<Piece, 'id'> {
  id: PieceId | null;
}

export function symbolCells(spec: SymbolSpec): Cell[] {
  const out: Cell[] = [];
  for (let row = 0; row < GRID; row++) {
    for (let col = 0; col < GRID; col++) {
      const flipX = col >= QUARTER;
      const flipY = row >= QUARTER;
      const qr = flipY ? GRID - 1 - row : row;
      const qc = flipX ? GRID - 1 - col : col;
      out.push({ row, col, qr, qc, flipX, flipY, id: spec.seed[qr]?.[qc] ?? null, dist: ((2 - qc) * 2 + (2 - qr)) / 6 });
    }
  }
  return out;
}

/** The symbol's most used piece — what empty cells grow when the symbol densifies. */
export function mainPiece(spec: SymbolSpec): PieceId {
  const count = new Map<PieceId, number>();
  for (const id of spec.seed.flat()) if (id) count.set(id, (count.get(id) ?? 0) + 1);
  let best: PieceId = PIECES[spec.shape][0];
  let n = 0;
  for (const [id, c] of count) if (c > n) [best, n] = [id, c];
  return best;
}

/** Family piece `steps` along the cycle from `id` (steps may be fractional or negative). */
export function morphAt(shape: ShapeType, id: PieceId, steps: number): { from: PieceId; to: PieceId; k: number } {
  const fam = PIECES[shape];
  const n = fam.length;
  const base = Math.floor(steps);
  const i = fam.indexOf(id);
  const at = (j: number) => fam[(((i + j) % n) + n) % n];
  return { from: at(base), to: at(base + 1), k: steps - base };
}

/**
 * Path for one cell, in symbol space: the piece blended from `from` to `to` by k,
 * scaled around the cell centre. With `invert` > 0 a square grows from the cell
 * centre; filled even-odd, it turns the piece into a hole (positive ↔ negative).
 */
export function cellPath(c: Cell, from: PieceId, to: PieceId, k: number, scale: number, invert: number): string {
  const x0 = c.col * CELL;
  const y0 = c.row * CELL;
  let s = '';
  if (scale > 0.001) {
    const a = GEOM[from];
    const b = GEOM[to];
    const tx = (u: number) => x0 + (0.5 + ((c.flipX ? 1 - u : u) - 0.5) * scale) * CELL;
    const ty = (v: number) => y0 + (0.5 + ((c.flipY ? 1 - v : v) - 0.5) * scale) * CELL;
    const P = (i: number) => {
      const u = a[i][0] + (b[i][0] - a[i][0]) * k;
      const v = a[i][1] + (b[i][1] - a[i][1]) * k;
      return `${f(tx(u))} ${f(ty(v))}`;
    };
    s = `M ${P(0)}`;
    for (let i = 0; i < 4; i++) s += ` C ${P(i * 3 + 1)} ${P(i * 3 + 2)} ${P(((i + 1) % 4) * 3)}`;
    s += ' Z';
  }
  if (invert > 0.001) {
    const h = (invert * CELL) / 2;
    const cx = x0 + CELL / 2;
    const cy = y0 + CELL / 2;
    s += ` M ${f(cx - h)} ${f(cy - h)} L ${f(cx + h)} ${f(cy - h)} L ${f(cx + h)} ${f(cy + h)} L ${f(cx - h)} ${f(cy + h)} Z`;
  }
  return s;
}

// ── Editing & generating ─────────────────────────────────────

export const cloneSeed = (seed: SymbolSpec['seed']) => seed.map((r) => [...r]);

/** Click cycle for one quarter cell: empty → piece 1 → piece 2 → piece 3 → empty. */
export function cycleCell(spec: SymbolSpec, r: number, c: number): SymbolSpec {
  const list = PIECES[spec.shape];
  const cur = spec.seed[r][c];
  const i = cur ? list.indexOf(cur) : -1;
  const next = i + 1 < list.length ? list[i + 1] : null;
  const seed = cloneSeed(spec.seed);
  seed[r][c] = next;
  return { ...spec, seed };
}

const chance = (p: number) => Math.random() < p;
const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];

/**
 * A new symbol that follows the system:
 * at most two piece types (one dominant), cells along the mirror lines always
 * filled so it joins across the bleed, outer corner often empty, 75–90% filled.
 */
export function generate(shape: ShapeType, avoid?: SymbolSpec): SymbolSpec {
  for (let attempt = 0; attempt < 20; attempt++) {
    const list = PIECES[shape];
    // A full square merges with its neighbours into a flat block, so it is never the main piece.
    const mains = shape === 'square' ? list.slice(0, 2) : list;
    const main = chance(0.5) ? list[0] : pick(mains);
    const second = chance(0.55) ? pick(list.filter((p) => p !== main)) : null;
    const seed: (PieceId | null)[][] = [];
    for (let r = 0; r < QUARTER; r++) {
      seed[r] = [];
      for (let c = 0; c < QUARTER; c++) {
        const onMirror = r === QUARTER - 1 || c === QUARTER - 1;
        const corner = r === 0 && c === 0;
        const filled = onMirror || (corner ? chance(0.35) : chance(0.8));
        seed[r][c] = filled ? (second && chance(0.3) ? second : main) : null;
      }
    }
    const spec = { shape, seed };
    const count = seed.flat().filter(Boolean).length;
    if (count < 7) continue;
    if (avoid && JSON.stringify(avoid.seed) === JSON.stringify(seed)) continue;
    return spec;
  }
  return { shape, seed: STARTERS[shape].seed.map((r) => [...r]) };
}

/** Hand-made starting symbol per shape. Circle = the Figma post (191:4554). */
export const STARTERS: Record<ShapeType, SymbolSpec> = {
  circle: {
    shape: 'circle',
    seed: [
      [null, 'qOut', 'qOut'],
      ['qOut', 'qOut', 'qOut'],
      ['qOut', 'qOut', 'qOut'],
    ],
  },
  square: {
    shape: 'square',
    seed: [
      [null, 'diamond', 'diamond'],
      ['diamond', 'diamond', 'diamond'],
      ['diamond', 'diamond', 'diamond'],
    ],
  },
  triangle: {
    shape: 'triangle',
    seed: [
      [null, 'tIn', 'tIn'],
      ['tIn', 'tIn', 'tIn'],
      ['tIn', 'tIn', 'tIn'],
    ],
  },
};
