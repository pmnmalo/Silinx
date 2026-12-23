#!/usr/bin/env node
// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The BBC micro:bit v2's six examples' benches (#6646's phase 5): each examples/<name>-microbit's silinx.json and
// bench/bench.circ.json, the micro:bit plugged into its edge connector's breakout (its part, microbit-v2) with its shield:
// LD0..LD7 on P0, P1, P2, P8, P9, P12, P19, P20 (lit by a 1) and SW0..SW3 on P15, P16, P13, P14 (1 when on; none on P19 or
// P20, which the board pulls up, 4.7 kΩ: a switch there reads on with no shield, #9845), its display's
// pins (P3, P4, P6, P7, P10) and buttons A and B's (P5, P11) left to the board, each LED's and switch's wire from
// its pin of the board down to a lane of its own above the shield's row of parts, along it, and down to the part; the LEDs'
// cathodes joined below them, to GND: no wire over a part it is not wired to (#9845). The programs (examples/<name>-microbit/microbit/main.py) are written by hand: the micro:bit's
// buttons A and B, its touch logo and its display in the place of the Pico's shield's buttons and LCD.
// node scripts/microbit-examples.mjs writes them; test/processor-examples-microbit.test.js checks the files are what it makes.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { partPins } from '../core/circuit-parts.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** The examples made, in the FPGA examples' order. */
const NAMES = ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'];
/** The shield's LEDs' and switches' pins. */
export const LED_PINS = ['P0', 'P1', 'P2', 'P8', 'P9', 'P12', 'P19', 'P20'];
export const SW_PINS = ['P15', 'P16', 'P13', 'P14'];

// the shield's row: its LEDs' anodes' and its switches' pins' y, the first one's x and the step to the next; an LED's body is
// at the right of its pins and its name after it, a switch's at the left of its own. GND's pin, x 20, comes down between them
const ROW = 16, LED = { x: -20, step: 5 }, SW = { x: 23, step: 3 };
// the lanes from the board down (y 2, 3…), the order in which the fewest wires cross, and none lies over another
const LANES = ['LD0', 'SW3', 'LD1', 'LD2', 'LD3', 'LD4', 'SW2', 'LD5', 'LD6', 'SW1', 'SW0', 'LD7'];

// the parts: the micro:bit (its node), LD0..LD7 and SW0..SW3 in a row below it
const PARTS = [
  { id: 'MB1', type: 'microbit-v2', x: 0, y: 0, label: 'microbit', firmware: 'microbit/main.py', lang: 'micropython', interfaces: [{ name: 'UART', kind: 'uart', baud: 9600, frame: '8N1' }] },
  ...LED_PINS.map((_, i) => ({ id: `LD${i}`, type: 'led', x: LED.x + LED.step * i, y: ROW, rot: 1, color: 'red' })),
  ...SW_PINS.map((_, i) => ({ id: `SW${i}`, type: 'logic-switch', x: SW.x + SW.step * i, y: ROW })),
];
// the joins, each [from, to, colour, the y its wire runs along] (B: the micro:bit's part)
const laneOf = (id) => 2 + LANES.indexOf(id);
const JOINS = [
  ...LED_PINS.map((p, i) => [`B.${p}`, `LD${i}.A`, 'green', laneOf(`LD${i}`)]),
  ...LED_PINS.map((_, i) => [`LD${i}.K`, i < 7 ? `LD${i + 1}.K` : 'B.GND', 'black', ROW + 2]),
  ...SW_PINS.map((p, i) => [`B.${p}`, `SW${i}.out`, 'yellow', laneOf(`SW${i}`)]),
];

// a pin's place on the grid: a part's (P.name) or the micro:bit's (B.name)
function at(ref) {
  const [id, name] = [ref.slice(0, ref.indexOf('.')), ref.slice(ref.indexOf('.') + 1)];
  const p = PARTS.find((x) => x.id === (id === 'B' ? 'MB1' : id));
  const q = partPins(p).find((x) => x.name === name);
  if (!q) throw new Error(`no pin ${ref}`);
  return [q.x, q.y];
}

/** The bench of the example `n` (its System's name its project's). */
function bench(n) {
  const wires = JOINS.map(([a, z, color, lane], i) => {
    const [[ax, ay], [zx, zy]] = [at(a), at(z)];
    return { id: `w${i + 1}`, points: [[ax, ay], [ax, lane], [zx, lane], [zx, zy]], color };
  });
  return { format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl', system: `${n}_microbit`, parts: PARTS, wires, vhdlStandard: '2008' };
}

/** The example's silinx.json (uart's: its stimulus, its console's typing). */
const projectJson = (n) => ({ name: `${n}-microbit`, version: 2, profile: 'embedded', device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' },
  board: 'microbit-v2', top: '', simTop: '', files: [], constraints: null, stimuli: {}, impl: { optMode: 'Speed', optLevel: 1, startupClk: 'JtagClk' }, vhdlStandard: '2008',
  ...(n === 'uart' ? { system: { simulate: { stimulus: 'uart.stim.json', ms: 1200 } } } : {}) });

/** Every file it makes: { path (from the repository's root): text }. */
export function microbitExamples() {
  const files = {};
  for (const n of NAMES) {
    files[`examples/${n}-microbit/silinx.json`] = `${JSON.stringify(projectJson(n), null, 2)}\n`;
    files[`examples/${n}-microbit/bench/bench.circ.json`] = `${JSON.stringify(bench(n), null, 2)}\n`;
  }
  return files;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = microbitExamples();
  for (const [f, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(ROOT, f)), { recursive: true }); fs.writeFileSync(path.join(ROOT, f), text); }
  console.log(`${Object.keys(files).length} files written`);
}
