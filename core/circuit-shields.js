// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The shields: boards that plug onto a board's headers (#6321, the assembly model's phase 2, roadmap #6313). A shield is
// a part of the assembly placed on the board: its pins are the board's header pins it uses, where the board's part has
// them (core/circuit-boards.js), so that on the board each one is on the board's pin of the same name and the circuit's
// geometric nets (core/circuit-net.js) join them with no wire. Its `header` names the boards it fits (an Uno R3's).
//
// The Multi-function Shield (`mfs`), the one introductory courses use, as the real one wires it:
//   - LEDs D1–D4 on D13, D12, D11, D10, active low (lamps from its 5V to the pin);
//   - buttons S1–S3 on A1, A2, A3, active low (to GND), each pulled up (10 kΩ);
//   - the buzzer on D3, active low (sounding while D3 is 0, a tone()'s wave measured);
//   - the four-digit display: two 74HC595 chained on D8 (data), D7 (clock) and D4 (latch): the first byte shifted is the
//     segments (active low, a to g then dp: bits 0 to 7), the second the digit select (bits 0 to 3 at 1: digits 1 to 4,
//     the leftmost first); common anode, multiplexed, seen with the eye's persistence;
//   - the potentiometer on A0 (drawn: its reading waits for the boards' ADC).
// Isomorphic module.
import { BOARD_PARTS } from './circuit-boards.js';
import { createBuzzer } from './circuit-buzzer.js';

const UNO = BOARD_PARTS.find((d) => d.type === 'arduino-uno');
// a header pin of the Uno: its place on the part
const unoAt = (name) => { const q = UNO.pins.find((x) => x.name === name); return { dx: q.dx, dy: q.dy }; };

/** The pins the Multi-function Shield uses, in its pins' order. */
export const MFS_PINS = ['5V', 'GND', 'D3', 'D4', 'D7', 'D8', 'D10', 'D11', 'D12', 'D13', 'A0', 'A1', 'A2', 'A3'];
const n = (name) => MFS_PINS.indexOf(name) + 1;
/** Its LEDs (D1–D4) and their pins; its buttons (S1–S3) and theirs. */
export const MFS_LEDS = [['D1', 'D13'], ['D2', 'D12'], ['D3', 'D11'], ['D4', 'D10']];
export const MFS_BUTTONS = [['S1', 'A1'], ['S2', 'A2'], ['S3', 'A3']];

export const MFS = {
  type: 'mfs', title: 'Multi-function Shield', kind: 'shield', prefix: 'SH', header: 'uno',
  pins: MFS_PINS.map((name, i) => ({ n: i + 1, name, dir: 'pass', ...unoAt(name) })),
  inputs: MFS_BUTTONS.map(([s]) => ({ k: s, kind: 'momentary' })),
  contacts: MFS_BUTTONS.map(([, a], i) => ({ a: n(a), b: n('GND'), input: i, when: true })),
  pulls: MFS_BUTTONS.map(([, a]) => ({ pin: n(a), value: '1' })),
  lamps: MFS_LEDS.map(([name, k]) => ({ name, a: n('5V'), k: n(k), color: 'red' })),
  // (its board, 2.15 x 2.1 inch: from the Uno's power jack's right to its right edge at its headers, 2.6 inch; core/circuit-boards.js's grid)
  size: { x0: -2.9, y0: -1, x1: 18.6, y1: 20 },
};

// the boards' headers, by their part's type: what fits on them
const HEADERS = { 'arduino-uno': 'uno', 'arduino-mega': 'uno', 'arduino-leonardo': 'uno' };   // (a Mega 2560's first headers and a Leonardo's are the Uno's, #10121)
/** Whether a shield (its part's definition `s`) fits on a board (its `b`): its header the board's. */
export const shieldFits = (s, b) => s?.kind === 'shield' && b?.kind === 'board' && s.header === HEADERS[b.type];
/** (grid steps) how near a board a shield dropped goes onto it. */
export const SNAP = 3;

/** The shields, in the library's order. */
export const SHIELDS = [MFS];

/** (ns) how long a digit stays seen after it was last lit: the eye's persistence (a multiplexed display's frame). */
export const PERSIST_NS = 25e6;

/**
 * The Multi-function Shield's display and buzzer: clock(data) at D7's rise, latch() at D4's rise, buzz(level, t) at
 * D3's changes, state(t): { digits: [[a…g, dp] on/off] × 4 (each seen while lit within PERSIST_NS), raw: { segments, select
 * } (its registers' latched bytes), buzzer: { sounding, hz, how } }, reset() (unpowered).
 */
export function createMfs() {
  let chain = 0, segments = 0xff, select = 0;
  const seen = [null, null, null, null];   // each digit: { bits (its segments, 1 lit), at (ns) }
  const buzzer = createBuzzer();
  const show = (t) => { for (let k = 0; k < 4; k++) if (select & (1 << k)) seen[k] = { bits: ~segments & 0xff, at: t }; };
  return {
    buzzer,
    clock(data) { chain = ((chain << 1) | (data ? 1 : 0)) & 0xffff; },
    latch(t) { select = chain & 0xff; segments = (chain >> 8) & 0xff; show(t); },
    state(t) {
      const digits = seen.map((s, k) => {
        const lit = s && ((select & (1 << k)) || t - s.at <= PERSIST_NS) ? s.bits : 0;
        return Array.from({ length: 8 }, (_, b) => ((lit >> b) & 1 ? 'on' : 'off'));
      });
      return { digits, raw: { segments, select }, buzzer: buzzer.state(t) };
    },
    reset(t) { chain = 0; segments = 0xff; select = 0; seen.fill(null); buzzer.stop(t); },
  };
}

/** The pins of one point that are a shield's on its board's header (`pins` [{ part, name }], a circuit's nets' `at`;
 *  `defOf(part)` its part's definition): the shield's pin on the board's pin of the same name, which the check takes as one lead, as a
 *  header's. The pins left are the point's others. */
export function headerPins(pins, defOf) {
  const board = pins.find((q) => defOf(q.part)?.kind === 'board');
  return board ? pins.filter((q) => !(shieldFits(defOf(q.part), defOf(board.part)) && q.name === board.name)) : pins;
}

/** Why the shield `p` (its definition `d`) is on no board, the circuit's nets `nets` (circuitNets'), or null: none of its pins on a board's
 *  pin. */
export function shieldOffBoard(p, d, nets, defOf) {
  const on = d.pins.some((q) => { const k = nets.pinNet.get(`${p.id}.${q.n}`); return k != null && nets.nets[k].pins.some((x) => x.part !== p.id && defOf(x.part)?.kind === 'board'); });
  return on ? null : `${p.id} (${d.title}) is on no Arduino Uno: placed on one, its pins are the board's header's`;
}

// a digit's segments (a…g lit: bit 0 a … bit 6 g) as the character it shows
const GLYPHS = { 0x3f: '0', 0x06: '1', 0x5b: '2', 0x4f: '3', 0x66: '4', 0x6d: '5', 0x7d: '6', 0x07: '7', 0x7f: '8', 0x6f: '9',
  0x77: 'A', 0x7c: 'b', 0x39: 'C', 0x5e: 'd', 0x79: 'E', 0x71: 'F', 0x40: '-', 0x00: ' ' };
/** A display's digits (createMfs's state().digits) as text, as one reads them: `12.34`; a digit no character of the
 *  segments' is `?`. */
export function displayText(digits) {
  return digits.map((d) => {
    const bits = d.slice(0, 7).reduce((v, s, i) => v | (s === 'on' ? 1 << i : 0), 0);
    return `${GLYPHS[bits] ?? '?'}${d[7] === 'on' ? '.' : ''}`;
  }).join('');
}
