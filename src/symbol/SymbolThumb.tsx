import { ACCENT } from '../brand/colors';
import { symbolPath, SYMBOL_SIZE, type SymbolSpec } from './shapes';

export function SymbolThumb({ spec }: { spec: SymbolSpec }) {
  return (
    <svg viewBox={`0 0 ${SYMBOL_SIZE} ${SYMBOL_SIZE}`} className="thumb">
      <path d={symbolPath(spec)} fill={ACCENT} fillRule="evenodd" />
    </svg>
  );
}
