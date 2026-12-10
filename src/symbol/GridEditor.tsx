import { cellFlip, cellLayout, cellPath, SYMBOL_SIZE, type SymbolSpec } from './shapes';

interface Props {
  spec: SymbolSpec;
  selected: [number, number] | null;
  onSelect: (pos: [number, number] | null) => void;
  onToggle: (row: number, col: number) => void;
}

/** Small editor: click a cell to select it, double-click to switch it on/off. Mirrors update automatically. */
export function GridEditor({ spec, selected, onSelect, onToggle }: Props) {
  const { cellSize, cells } = cellLayout(spec.gridSize, spec.gap);
  const n = spec.gridSize;
  const isMirrorOfSelected = (r: number, c: number) =>
    !!selected &&
    (r === selected[0] || r === n - 1 - selected[0]) &&
    (c === selected[1] || c === n - 1 - selected[1]);

  return (
    <svg className="grid-editor" viewBox={`-8 -8 ${SYMBOL_SIZE + 16} ${SYMBOL_SIZE + 16}`}>
      {cells.map(({ row, col, cx, cy }) => {
        const cell = spec.grid[row][col];
        const { flipX, flipY } = cellFlip(row, col, n);
        const d = cellPath(spec.shape, cell.variant, cx, cy, cellSize * 0.86, cell.rotation, flipX, flipY, cell.scale);
        const sel = isMirrorOfSelected(row, col);
        const primary = selected && selected[0] === row && selected[1] === col;
        return (
          <g
            key={`${row}-${col}`}
            onClick={() => onSelect(primary ? null : [row, col])}
            onDoubleClick={() => onToggle(row, col)}
            style={{ cursor: 'pointer' }}
          >
            <rect
              x={cx - cellSize / 2}
              y={cy - cellSize / 2}
              width={cellSize}
              height={cellSize}
              className={`ge-cell${sel ? ' sel' : ''}${primary ? ' primary' : ''}`}
            />
            <clipPath id={`ge-clip-${row}-${col}`}>
              <rect x={cx - cellSize / 2} y={cy - cellSize / 2} width={cellSize} height={cellSize} />
            </clipPath>
            <path
              d={d}
              clipPath={`url(#ge-clip-${row}-${col})`}
              className={cell.active ? 'ge-shape' : 'ge-shape off'}
            />
          </g>
        );
      })}
    </svg>
  );
}
