import { cell, fromSeed, type GridCell, type ShapeType, type SymbolSpec } from './shapes';

export interface Preset extends SymbolSpec {
  name: string;
}

const P = (name: string, shape: ShapeType, gridSize: number, gap: number, rings: number, seed: GridCell[][]): Preset =>
  ({ name, shape, gridSize, gap, rings, grid: fromSeed(seed, gridSize) });

/** Symbols from the Concept 01 key-visual slides. The first one is the Figma output symbol. */
export const PRESETS: Preset[] = [
  P('Losange', 'square', 2, 4, 3, [[cell(true, 0, 'full')]]),
  P('Broadcast', 'circle', 3, 0, 1, [
    [cell(true, 0, 'quarter'), cell(true, 0, 'half')],
    [cell(true, 270, 'half'), cell(true, 0, 'full')],
  ]),
  P('Nested', 'circle', 3, 0, 3, [
    [cell(true, 0, 'quarter'), cell(true, 0, 'half')],
    [cell(true, 270, 'half'), cell(true, 0, 'full')],
  ]),
  P('Star', 'circle', 2, 0, 1, [[cell(true, 0, 'quarter')]]),
  P('Bloom', 'circle', 2, 0, 2, [[cell(true, 315, 'half')]]),
  P('Target', 'circle', 1, 0, 5, [[cell(true, 0, 'full')]]),
  P('Diamonds', 'square', 3, 0, 1, [
    [cell(true, 0, 'full', 1.4), cell(true, 0, 'full', 0.8)],
    [cell(true, 0, 'full', 0.8), cell(true, 0, 'full', 1.6)],
  ]),
  P('Checker', 'square', 4, 0, 1, [
    [cell(true, 0, 'full'), cell(true, 0, 'half')],
    [cell(true, 270, 'half'), cell(true, 45, 'full', 0.7)],
  ]),
  P('Arrow', 'triangle', 3, 0, 1, [
    [cell(true, 0, 'half'), cell(true, 0, 'quarter')],
    [cell(true, 90, 'quarter'), cell(true, 90, 'full')],
  ]),
  P('Prism', 'triangle', 2, 0, 3, [[cell(true, 180, 'half')]]),
];

export const clonePreset = (p: Preset): SymbolSpec => ({
  shape: p.shape, gridSize: p.gridSize, gap: p.gap, rings: p.rings,
  grid: p.grid.map((r) => r.map((c) => ({ ...c }))),
});
