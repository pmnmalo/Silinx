// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An empty project's bench of New Project's Circuit Type Analog (#12125): the bench of any new circuit, its breadboard and
// 5 V supply (core/project-bench.js), with a function generator and an oscilloscope above the breadboard, where the analog
// examples have them, not wired. Loaded when such a project is made. Isomorphic module (browser + Node).
import { normalizeCircuit } from './circuit.js';

const INSTRUMENTS = [{ id: 'FG1', type: 'function-generator', x: 2, y: -7 }, { id: 'OSC1', type: 'oscilloscope', x: 15, y: -7 }];

/** The bench `text` (a new circuit's) with the two instruments on it: its text. */
export function analogBench(text) {
  const m = JSON.parse(text);
  return `${JSON.stringify(normalizeCircuit({ ...m, parts: [...m.parts, ...INSTRUMENTS] }), null, 2)}\n`;
}
