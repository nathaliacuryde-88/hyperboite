import { symbolPath, SYMBOL_SIZE, type SymbolSpec } from './shapes';

export function SymbolThumb({ spec, color }: { spec: SymbolSpec; color: string }) {
  return (
    <svg viewBox={`0 0 ${SYMBOL_SIZE} ${SYMBOL_SIZE}`} className="thumb">
      <path d={symbolPath(spec)} fill={color} fillRule="evenodd" />
    </svg>
  );
}
