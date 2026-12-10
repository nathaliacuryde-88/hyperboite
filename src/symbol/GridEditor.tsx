import { PIECES, piecePath, QUARTER, type Piece, type SymbolSpec } from './shapes';

interface Props {
  spec: SymbolSpec;
  onCycle: (row: number, col: number) => void;
}

const CELL = 1000 / 6;

/**
 * Edits the 3×3 quarter next to the centre (the top-left one).
 * Click a cell to cycle: empty → each piece of the shape → empty.
 * The other three quarters are mirrored automatically.
 */
export function GridEditor({ spec, onCycle }: Props) {
  const size = CELL * QUARTER;
  const cells = [];
  for (let r = 0; r < QUARTER; r++) {
    for (let c = 0; c < QUARTER; c++) {
      const id = spec.seed[r][c];
      const p: Piece | null = id ? { row: r, col: c, qr: r, qc: c, flipX: false, flipY: false, id, dist: 0 } : null;
      const label = id ? `piece ${PIECES[spec.shape].indexOf(id) + 1}` : 'empty';
      cells.push(
        <g key={`${r}-${c}`} onClick={() => onCycle(r, c)} style={{ cursor: 'pointer' }} role="button" aria-label={`Row ${r + 1}, column ${c + 1}: ${label}`}>
          <rect x={c * CELL} y={r * CELL} width={CELL} height={CELL} className="ge-cell" />
          {p ? <path d={piecePath(p)} className="ge-shape" /> : (
            <path d={`M ${c * CELL + CELL / 2 - 14} ${r * CELL + CELL / 2} h 28 M ${c * CELL + CELL / 2} ${r * CELL + CELL / 2 - 14} v 28`} className="ge-plus" />
          )}
        </g>,
      );
    }
  }
  return (
    <div className="ge-wrap">
      <svg className="grid-editor" viewBox={`-4 -4 ${size + 8} ${size + 8}`}>{cells}</svg>
      <div className="ge-axis" aria-hidden>
        <span>mirror →</span>
      </div>
    </div>
  );
}
