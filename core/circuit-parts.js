// The parts of a digital circuit (#3897, docs/CIRCUITS.md): each part's pins (their number, name, direction and place
// on the 0.1 inch grid, relative to its pin 1 unturned), its logic and its typical delay; one description for the
// editor, the simulation (core/circuit-sim.js), the checks (core/circuit-check.js), the HDL (core/circuit-hdl.js) and
// the MCP server. Digital only: a pin carries a logic level; the supply is VCC = 1 and GND = 0. The ICs' tables:
// core/circuit-ics.js. Isomorphic module.
import { ICS, dip } from './circuit-ics.js';
import { MSI } from './circuit-msi.js';
import { SEQ } from './circuit-seq.js';
import { MODEL_ICS } from './circuit-model-ics.js';
import { shortFunction } from './part-function.js';
import { COUNTER_ICS } from './circuit-model-counters.js';
import { SHIFT_ICS } from './circuit-model-shift.js';
import { DECODER_ICS } from './circuit-model-decoders.js';
import { MUX_ICS } from './circuit-model-mux.js';
import { MEMORY_ICS } from './circuit-model-memory.js';
import { SWITCH_ICS } from './circuit-model-switches.js';
import { MONOSTABLE_ICS } from './circuit-model-monostables.js';
import { mcuChipPart } from './mcu-chip-index.js';
import { BOARD_PARTS, INSTRUMENTS } from './circuit-boards.js';
import { SHIELDS } from './circuit-shields.js';
import { LCD_1602 } from './circuit-lcd.js';
import { LM75 } from './circuit-lm75.js';
import { SERVO_SG90 } from './circuit-servo.js';
import { BUZZER } from './circuit-buzzer.js';
import { STEPPER_28BYJ48 } from './circuit-stepper.js';
import { SD_CARD } from './circuit-sd.js';
import { HC_SR04 } from './circuit-sonar.js';
import { HC_SR501 } from './circuit-pir.js';
import { DHT11, DHT22 } from './circuit-dht.js';
import { KEYPAD_4X4 } from './circuit-keypad.js';
import { ROTARY_ENCODER } from './circuit-encoder.js';
import { OLED_SSD1306 } from './circuit-oled.js';
import { ANALOG_PARTS } from './circuit-analog-parts.js';
import { OSCILLOSCOPE, SCOPE_PROPS } from './circuit-scope.js';
import { FUNCTION_GENERATOR, LM393 } from './circuit-analog-devices.js';
import { PMOD_DA2, PMOD_AD1 } from './circuit-pmod.js';
import { intelPackageName } from './devices-intel.js';
import { PACKAGE_BALLS } from './package-balls.js';
import { PACKAGE_BALLS_GATEMATE } from './package-balls-gatemate.js';
import { PACKAGE_BALLS_PINOUTS } from './package-balls-pinouts.js';

// ------------------------------------------------------------------ the breadboards
export const BB_COLS = 30;
/** The rows of a breadboard's two halves (a–e above the channel, f–j below), their y from hole a1. */
export const BB_ROWS = { a: 0, b: 1, c: 2, d: 3, e: 4, f: 7, g: 8, h: 9, i: 10, j: 11 };
/** Its power rails, their y (one strip each along the board; a full one's split in the middle): top +, top −, bottom −, bottom +. */
export const BB_RAILS = { tp: -4, tn: -3, bn: 14, bp: 15 };

/** A breadboard's holes: [{ name: 'a1' | 'tp1', strip, dx, dy }] (strip: one name per strip of holes joined; `split`:
 *  its rails cut after the column `split`, each half a strip of its own). */
export function breadboardHoles(cols = BB_COLS, split = 0) {
  const out = [];
  for (let c = 1; c <= cols; c++) {
    for (const [r, dy] of Object.entries(BB_ROWS)) out.push({ name: `${r}${c}`, strip: `${c}${dy < 5 ? 'a' : 'f'}`, dx: c - 1, dy });
    for (const [r, dy] of Object.entries(BB_RAILS)) out.push({ name: `${r}${c}`, strip: split && c > split ? `${r}2` : r, dx: c - 1, dy });
  }
  return out;
}

// ------------------------------------------------------------------ the parts but the ICs
// inputs: the student's (a level, a momentary button, a clock), each a port of the HDL (k: its suffix); sources: a pin
// driven strong by an input; contacts: two pins joined while an input is `when`; pulls: a pin driven weak; lamps: what
// lights (an anode a, a cathode k; name: its port's suffix); bridges: pins joined inside the part
const pin = (n, name, dir, dx, dy) => ({ n, name, dir, dx, dy });
function dipSwitch(n) {
  const at = dip(2 * n);
  return { type: `dip-${n}`, title: `DIP switch (${n})`, kind: 'input', dip: 2 * n,
    pins: Array.from({ length: 2 * n }, (_, i) => pin(i + 1, String(i + 1), 'pass', at(i + 1).dx, at(i + 1).dy)),
    inputs: Array.from({ length: n }, (_, i) => ({ k: String(i + 1), kind: 'level' })),
    contacts: Array.from({ length: n }, (_, i) => ({ a: i + 1, b: 2 * n - i, input: i, when: true })) };
}
// a 7-segment display, 0.56 inch: pins 1–5 below (e, d, COM, c, DP), 6–10 above (b, a, COM, f, g), its rows 0.6 inch apart
const SEG_PINS = ['e', 'd', 'COM', 'c', 'DP', 'b', 'a', 'COM', 'f', 'g'];
function sevenSeg(type, title, anode) {
  const at = dip(10, 6), seg = (s) => SEG_PINS.indexOf(s) + 1;
  return { type, title, kind: 'output', dip: 10,
    pins: SEG_PINS.map((name, i) => pin(i + 1, name, 'in', at(i + 1).dx, at(i + 1).dy)),
    lamps: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'DP'].map((s) => ({ name: s.toLowerCase(), a: anode ? 3 : seg(s), k: anode ? seg(s) : 3 })),
    bridges: [[3, 8]] };
}
function ledBar(n) {
  const at = dip(2 * n);
  return { type: `led-bar-${n}`, title: `LED bar (${n})`, kind: 'output', dip: 2 * n,
    pins: Array.from({ length: 2 * n }, (_, i) => pin(i + 1, i < n ? `A${i + 1}` : `K${2 * n - i}`, 'in', at(i + 1).dx, at(i + 1).dy)),
    lamps: Array.from({ length: n }, (_, i) => ({ name: String(i + 1), a: i + 1, k: 2 * n - i })) };
}

const OTHERS = [
  { type: 'breadboard-half', title: 'Half breadboard', kind: 'breadboard', cols: BB_COLS, pins: [] },
  { type: 'breadboard-full', title: 'Full breadboard (its rails split in the middle)', kind: 'breadboard', cols: 63, split: 31, pins: [] },
  { type: 'supply', title: 'Power supply (+5 V, GND)', kind: 'supply', pins: [pin(1, '+', 'vcc', 0, 0), pin(2, '-', 'gnd', 0, 1)] },
  { type: 'logic-switch', title: 'Logic switch', kind: 'input', pins: [pin(1, 'out', 'out', 0, 0)], inputs: [{ k: null, kind: 'level' }], sources: [{ pin: 1, input: 0 }] },
  { type: 'button', title: 'Push button (momentary, normally open)', kind: 'input', pins: [pin(1, '1', 'pass', 0, 0), pin(2, '2', 'pass', 3, 0)],
    inputs: [{ k: null, kind: 'momentary' }], contacts: [{ a: 1, b: 2, input: 0, when: true }] },
  { type: 'spdt', title: 'Slide switch (SPDT)', kind: 'input', pins: [pin(1, 'A', 'pass', 0, 0), pin(2, 'C', 'pass', 1, 0), pin(3, 'B', 'pass', 2, 0)],
    inputs: [{ k: null, kind: 'level' }], contacts: [{ a: 2, b: 1, input: 0, when: false }, { a: 2, b: 3, input: 0, when: true }] },
  dipSwitch(4), dipSwitch(8),
  // a 4×4 matrix keypad (#5364, core/circuit-keypad.js)
  KEYPAD_4X4,
  // a rotary encoder, a KY-040 (#5451, core/circuit-encoder.js)
  ROTARY_ENCODER,
  { type: 'clock', title: 'Clock source', kind: 'input', pins: [pin(1, 'out', 'out', 0, 0)], inputs: [{ k: null, kind: 'clock' }], sources: [{ pin: 1, input: 0 }] },
  { type: 'pull-up', title: 'Pull-up (a weak 1)', kind: 'pull', pins: [pin(1, 'out', 'weak', 0, 0)], pulls: [{ pin: 1, value: '1' }] },
  { type: 'pull-down', title: 'Pull-down (a weak 0)', kind: 'pull', pins: [pin(1, 'out', 'weak', 0, 0)], pulls: [{ pin: 1, value: '0' }] },
  { type: 'led', title: 'LED', kind: 'output', pins: [pin(1, 'A', 'in', 0, 0), pin(2, 'K', 'in', 1, 0)], lamps: [{ name: null, a: 1, k: 2 }] },
  sevenSeg('seg7-cc', '7-segment display, common cathode', false), sevenSeg('seg7-ca', '7-segment display, common anode', true),
  ledBar(10),
  // a logic probe (#3900): it shows its tip's level (H, L, open, X) and records it in the waveforms; no port of the HDL
  // (`instrument`, #12125: a part that only measures, or feeds a signal by hand; Check says nothing of one with no wire)
  { type: 'probe', title: 'Logic probe', kind: 'probe', instrument: true, pins: [pin(1, 'tip', 'probe', 0, 0)] },
  // a character LCD 16×2 (#5330, core/circuit-lcd.js)
  LCD_1602,
  // a graphic OLED 128×64 on I²C (#5336, core/circuit-oled.js)
  OLED_SSD1306,
  // a temperature sensor on I²C (#5342, core/circuit-lm75.js)
  LM75,
  // a servo on PWM (#5347, core/circuit-servo.js)
  SERVO_SG90,
  // a buzzer (#5454, core/circuit-buzzer.js)
  BUZZER,
  // a stepper motor on its driver board (#5476, core/circuit-stepper.js)
  STEPPER_28BYJ48,
  // an ultrasonic range sensor (#5456, core/circuit-sonar.js)
  HC_SR04,
  // a motion sensor, a PIR (#5463, core/circuit-pir.js)
  HC_SR501,
  // the temperature and humidity sensors (#5470, core/circuit-dht.js)
  DHT11, DHT22,
  // an SD card on SPI (#5477, core/circuit-sd.js)
  SD_CARD,
  // the analog parts: resistors, capacitors, a potentiometer, an LDR, a thermistor, a diode, a voltmeter (#5382,
  // core/circuit-analog-parts.js)
  ...ANALOG_PARTS,
  // an oscilloscope, two channels (#5383, core/circuit-scope.js)
  OSCILLOSCOPE,
  // a function generator, a dual comparator, Digilent's DAC and ADC Pmods (#5384)
  FUNCTION_GENERATOR, LM393, PMOD_DA2, PMOD_AD1,
];

// ------------------------------------------------------------------ the library
export const PARTS = Object.fromEntries([...OTHERS, ...BOARD_PARTS, ...INSTRUMENTS, ...SHIELDS, ...ICS, ...MSI, ...SEQ, ...MODEL_ICS, ...COUNTER_ICS, ...SHIFT_ICS, ...DECODER_ICS, ...MUX_ICS, ...MEMORY_ICS, ...SWITCH_ICS, ...MONOSTABLE_ICS].map((d) => [d.type, d]));
/** The order of the library (the side panel's, circuit_parts'): the parts as written, the boards (#5215), the instruments that
 *  are a System's nodes (#6433), the shields (#6321), then the ICs. */
export const PART_ORDER = [...OTHERS, ...BOARD_PARTS, ...INSTRUMENTS, ...SHIELDS, ...ICS, ...MSI, ...SEQ, ...MODEL_ICS, ...COUNTER_ICS, ...SHIFT_ICS, ...DECODER_ICS, ...MUX_ICS, ...MEMORY_ICS, ...SWITCH_ICS, ...MONOSTABLE_ICS].map((d) => d.type);
export const LED_COLORS = ['red', 'green', 'yellow', 'blue', 'white'];
export const WIRE_COLORS = ['red', 'black', 'blue', 'green', 'yellow', 'orange', 'white', 'purple'];
/** A clock's frequency (Hz): the live simulation's, in real time, up to `max`; up to `device` where an FPGA is, as its own
 *  clock (#11163, core/bench-own-clock.js). */
export const CLOCK_HZ = { min: 0.1, max: 50, default: 1, device: 200e6 };
/** The highest frequency (Hz) of a clock source among the parts `parts`: a device's own clock's where an FPGA is one of them (its
 *  chip or its board), else CLOCK_HZ.max. */
export const clockMax = (parts) => (parts.some((p) => /^fpga-/.test(p?.type) || (/^chip:/.test(p?.type) && !partDefOf(p)?.board)) ? CLOCK_HZ.device : CLOCK_HZ.max);

// ------------------------------------------------------------------ the project's own parts
// a project's KiCad parts (#4280, core/circuit-kicad.js): the symbols of its parts/ folder, each a part whose type is
// its file's path and its name (parts/gates.kicad_sym#74HC00); set (all of them at once) when one of its circuits is
// read, so that the editor, the simulation, the checks and the HDL find them as the library's
// (on a server, each call has its own, #4294: two calls on two projects run at once, each one's awaits between the
// other's; the scope, server/parts-scope.js, gives the current call's store, { parts }; the browser has one project
// open at a time, and no scope)
let PROJECT_PARTS = new Map(), scope = () => null;
const NONE = new Map();
const theParts = () => { const s = scope(); return s ? s.parts ?? NONE : PROJECT_PARTS; };
/** The current call's store of the project's parts (a server's: `fn` returns its store, or null outside any call). */
export function setPartsScope(fn) { scope = fn; }
// (the project's KiCad parts and packages, and its modules' parts, #6839: each set on its own, the two together its parts)
let KICAD = [], MODULES = [];
function setParts(kicad, modules) {
  const parts = new Map([...kicad, ...modules].map((d) => [d.type, d])), s = scope();
  if (s) Object.assign(s, { parts, kicad, modules }); else { PROJECT_PARTS = parts; KICAD = kicad; MODULES = modules; }
}
/** The project's own parts set, the previous project's dropped: `defs` their descriptions (core/circuit-kicad.js). */
export function setProjectParts(defs = []) {
  const s = scope();
  setParts(defs, (s ? s.modules : MODULES) ?? []);
}
/** The parts of the project's modules set (#6839, core/circuit-modules.js), the previous ones dropped. */
export function setModuleParts(defs = []) {
  const s = scope();
  setParts((s ? s.kicad : KICAD) ?? [], defs);
}
/** The project's own parts set by setProjectParts. */
export const projectParts = () => [...theParts().values()];

/** A part's description by its type (the library's, or one of the project's own parts), or null. */
/** A sensed value on its `sense`'s step (#5470: 0.1 kept a tenth, not 25.300000000000004). */
export const onStep = (v, step) => +(Math.round(v / step) * step).toFixed(String(step).split('.')[1]?.length ?? 0);
/** A sensed value a nudge more (dir 1) or less (-1), in its range: Try it's and the System Emulator's − and +. */
export const nudged = (x, v, dir) => Math.min(x.max, Math.max(x.min, onStep(v + dir * x.nudge, x.step)));
/** A sensed value's control (a System's, the MCP's): the part's id, or <id>.<prop> for a part that senses more than one. */
export const sensePin = (p, x) => (partDefOf(p).sense.length > 1 ? `${p.id}.${x.prop}` : p.id);
// (a device's chip, chip:<part>-<package>, #6840: made from its package, below)
/** What pulls a net at the pin `q` of a part of the type `type`: '1' or '0', null when nothing does. A pull's own pin, or a
 *  board's that has resistors on it (a Mega 2560's SDA and SCL, #10121). */
export function pullAt(type, q) {
  const d = partDef(type);
  return (q.dir === 'weak' ? d?.pulls?.[0] : d?.kind === 'board' ? d.pulls?.find((u) => u.pin === q.n) : null)?.value ?? null;
}
export const partDef = (type) => (Object.hasOwn(PARTS, String(type)) ? PARTS[type] : theParts().get(String(type)) ?? chipPartDef(type));
// an instance's own definition by its parameters (#7194): setInstanceDefs's resolver, (part) → its definition or null
let instanceDef = null;
/** The resolver of a module part's instance with parameters (`p.generics`: { NAME: integer }), its definition its module
 *  elaborated with them (core/circuit-live-model.js instanceDefs: its pins as its ports are then); null: none. */
export const setInstanceDefs = (fn) => { instanceDef = fn; };
/** A part's (`p`: { type, … } on a circuit) definition: its type's, or, a module's instance with parameters (#7194: its
 *  generics), its own (its pins its module's ports with them). Every reader of a placed part's pins asks this. */
export const partDefOf = (p) => (p?.generics && instanceDef ? instanceDef(p) ?? partDef(p?.type) : partDef(p?.type));

/** What a circuit's Try it says of its boards, which it does not run itself (#7550; #7785: Emulate Bench retired): run on
 *  the bench's Try it, the bench run whole on its drawing; null when it holds none. */
export function boardsNote(m) {
  const boards = (Array.isArray(m?.parts) ? m.parts : []).filter((p) => ['board', 'chip'].includes(partDefOf(p)?.kind)).map((p) => p.label || p.id);
  return boards.length ? `Try it runs the circuit's own parts; its boards (${boards.join(', ')}) run on the bench's Try it` : null;
}

/** The pins a part drives as a supply's terminals: [{ n, value: '1' | '0', volts }] (the supply's + and −, a board's 5V, 3V3 and
 *  GND, #5215). */
export function supplyPins(d) {
  if (d?.kind === 'supply') return [{ n: 1, value: '1', volts: 5 }, { n: 2, value: '0', volts: 0 }];
  return (d?.pins || []).filter((p) => p.supply).map((p) => ({ n: p.n, value: p.dir === 'vcc' ? '1' : '0', volts: p.dir === 'vcc' ? p.volts ?? 5 : 0 }));
}

/** A pin's place unturned (dx, dy) turned by `rot` quarter turns clockwise; `mirror`: flipped along the part's own x axis
 *  first (#8554, as a schematic symbol's). */
function turn(dx, dy, rot = 0, mirror = false) {
  let x = mirror ? -dx : dx, y = dy;
  for (let k = ((rot % 4) + 4) % 4; k > 0; k--) [x, y] = [-y, x];
  return [x, y];
}

/** Whether a part of the description `d` may be mirrored (#8554): not a board, a shield, a breadboard nor a bench's
 *  instrument, which turn but are never flipped over, as on a real bench. */
export const mirrorable = (d) => !!d && !['board', 'shield', 'breadboard', 'node'].includes(d.kind);

// (a point to a hundredth of the grid's step: a board's own I/O pin's, off the grid, #9079, the same wherever it is computed)
export const hundredth = (v) => Math.round(v * 100) / 100 || 0;

/** A part's pins on the grid: [{ n, name, dir, x, y }] (a breadboard's: none; its holes: partHoles); a board's own I/O
 *  pin (`onboard`, #8931) on its part's own pin, off the grid (#9079: x, y to a hundredth of its step). */
export function partPins(part) {
  const d = partDefOf(part);
  if (!d) return [];
  return d.pins.map((p) => { const [dx, dy] = turn(p.dx, p.dy, part.rot || 0, part.mirror); return { n: p.n, name: p.name, dir: p.dir, ...(p.tri ? { tri: true } : {}), ...(p.io ? { io: true } : {}), ...(p.supply ? { supply: true } : {}), ...(p.onboard ? { onboard: true } : {}), x: hundredth(part.x + dx), y: hundredth(part.y + dy) }; });
}

/** The board's own I/O pins of the circuit `m`'s parts (#8931, #9079): Map('x,y' of each pin → its grid point before
 *  #9079, turned with its part, 'x,y'; null: one that had none, a Pro Mini's, #10121): where a wire's end may be off the grid, and where a saved one to it ended. */
export function onboardPoints(m) {
  const out = new Map();
  for (const part of m.parts ?? []) {
    const d = partDefOf(part);
    for (const p of d?.pins ?? []) {
      if (!p.onboard) continue;
      const [dx, dy] = turn(p.dx, p.dy, part.rot || 0, part.mirror), at = `${hundredth(part.x + dx)},${hundredth(part.y + dy)}`;
      if (!p.grid) { out.set(at, null); continue; }
      const [gx, gy] = turn(p.grid[0], p.grid[1], part.rot || 0, part.mirror);
      out.set(at, `${part.x + gx},${part.y + gy}`);
    }
  }
  return out;
}

/** The board's own I/O pins of the circuit `m`'s parts whose places moved, their drawing corrected (#10498): Map('x,y'
 *  where each was → [x, y] where it is), turned with its part: where a saved wire's end goes, its connection kept. No
 *  mark of the part tells them, as a header's (movedPins): only such a wire's end is off the grid, to a hundredth; but one
 *  whose header's pins moved with them (`marked`, #10727: its new place may be where another was) moves with that mark. */
export function movedOnboard(m) {
  const out = new Map();
  for (const part of m.parts ?? []) {
    for (const p of partDefOf(part)?.pins ?? []) {
      if (!p.moved || (p.marked && part.pinout === PINOUT)) continue;
      const [dx, dy] = turn(p.dx, p.dy, part.rot || 0);
      for (const at of [p.older, p.moved]) {   // (one that moved twice: from its first place too, #10748)
        if (!at) continue;
        const [wx, wy] = turn(at[0], at[1], part.rot || 0);
        out.set(`${hundredth(part.x + wx)},${hundredth(part.y + wy)}`, [hundredth(part.x + dx), hundredth(part.y + dy)]);
      }
    }
  }
  return out;
}

/** The version of the places of a board's pins a part is written with (`pinout`): 2 since #9710 (and #10440, #10720, #10723, #10727, #10762, more
 *  boards'), whose board's Pmods' pins moved (their `was`); a part without it was saved before. */
export const PINOUT = 2;
const movedBoard = (d) => !!d?.pins?.some((p) => p.was || p.marked);   // (or its own I/O's, by the mark, #10723)
/** The part with its board's pins where they are now (#9710): `pinout` on one whose board's pins moved, on no other (a
 *  board changed for one whose pins did not move, #10440). A part placed by the code with wires already on its pins says so. */
export const withPinout = (part) => {
  if (movedBoard(partDefOf(part))) return { ...part, pinout: PINOUT };
  if (!('pinout' in part)) return part;
  const { pinout, ...rest } = part;
  return rest;
};

/** The pins that moved (#9710) of the circuit `m`'s parts saved before: Map('x,y' where each was → [x, y] where it is),
 *  turned with its part: where a saved wire's end goes, its connection kept. A DIP's pin (#10722) is in a breadboard:
 *  the wires in its column's other holes go with it too (movedColumn). */
export function movedPins(m) {
  const out = new Map();
  for (const part of m.parts ?? []) {
    const d = partDefOf(part);
    if (!movedBoard(d) || part.pinout === PINOUT) continue;
    for (const p of d.pins) {
      if (!p.was) continue;
      const [dx, dy] = turn(p.dx, p.dy, part.rot || 0), [wx, wy] = turn(p.was[0], p.was[1], part.rot || 0);
      out.set(`${part.x + wx},${part.y + wy}`, [part.x + dx, part.y + dy]);
      if (d.dip) movedColumn(m, [part.x + wx, part.y + wy], [part.x + dx, part.y + dy], out);
    }
  }
  return out;
}

/** The holes of the breadboard's column a DIP board's pin was in at `from`, each to the same hole of the one it is in now,
 *  at `to`, put in the Map `out`: only when no other part has a pin in either column (it would be parted from its wires) and
 *  no wire ends in the new one (it would be joined to them). */
function movedColumn(m, from, to, out) {
  const key = ([x, y]) => `${x},${y}`;
  for (const bb of m.parts) {
    const holes = partHoles(bb), column = (at) => { const h = holes.find((q) => q.x === at[0] && q.y === at[1]); return h ? holes.filter((q) => q.strip === h.strip).map((q) => [q.x, q.y]) : []; };
    const old = column(from), now = column(to);
    if (!old.length || !now.length) continue;
    const pins = new Set(m.parts.flatMap((p) => partPins(p).map((q) => key([q.x, q.y])))), ends = new Set((m.wires ?? []).flatMap((w) => [w.points[0], w.points.at(-1)].map(key)));
    if ([...old, ...now].some((q) => key(q) !== key(to) && pins.has(key(q))) || now.some((q) => ends.has(key(q)))) return;
    for (const q of old) out.set(key(q), [q[0] + to[0] - from[0], q[1] + to[1] - from[1]]);
    return;
  }
}

/** A part's body's corners on the grid, turned with it, when it is larger than its pins (a board, #5215; a character
 *  LCD, #5330: its description's `size`): [[x, y]…], none for another part (the editor's Fit and print, #5330). */
export function partCorners(part) {
  const s = partDefOf(part)?.size;
  if (!s) return [];
  return [[s.x0, s.y0], [s.x1, s.y0], [s.x0, s.y1], [s.x1, s.y1]].map(([dx, dy]) => { const [x, y] = turn(dx, dy, part.rot || 0, part.mirror); return [part.x + x, part.y + y]; });
}

/** A breadboard part's holes on the grid, turned with it (#4065): [{ name, strip, x, y }] (none for any other part). */
export function partHoles(part) {
  const d = partDefOf(part);
  if (d?.kind !== 'breadboard') return [];
  return breadboardHoles(d.cols, d.split).map((h) => { const [dx, dy] = turn(h.dx, h.dy, part.rot || 0, part.mirror); return { name: h.name, strip: h.strip, x: part.x + dx, y: part.y + dy }; });
}

// ------------------------------------------------------------------ the gates' logic (0, 1, X)
/** A gate's output from its inputs' levels ('0', '1', 'X'), as std_logic_1164's operators. */
export function gateValue(fn, ins, terms = null) {
  const any = (v) => ins.includes(v);
  switch (fn) {
    case 'not': return ins[0] === '0' ? '1' : ins[0] === '1' ? '0' : 'X';
    case 'buf': return ins[0] === '0' || ins[0] === '1' ? ins[0] : 'X';
    case 'and': return any('0') ? '0' : any('X') ? 'X' : '1';
    case 'nand': return any('0') ? '1' : any('X') ? 'X' : '0';
    case 'or': return any('1') ? '1' : any('X') ? 'X' : '0';
    case 'nor': return any('1') ? '0' : any('X') ? 'X' : '1';
    case 'xor': return any('X') ? 'X' : (ins.filter((v) => v === '1').length % 2 ? '1' : '0');
    case 'xnor': return any('X') ? 'X' : (ins.filter((v) => v === '1').length % 2 ? '0' : '1');
    // (an AND-OR-INVERT, #4397: the NOR of its terms' ANDs, `terms` their sizes)
    case 'aoi': { let k = 0; return gateValue('nor', terms.map((n) => gateValue('and', ins.slice(k, (k += n))))); }
    default: throw new Error(`no gate function '${fn}'`);
  }
}

/** How a family's input reads a net's level: a floating (Z) 74LS input reads high, a 4000's reads X; one pulled up inside
 *  the chip (`pullup`, the MM74C923's rows, #9237) high. */
export const readInput = (family, level, pullup = false) => (level === 'Z' ? (pullup || family === 'ttl' ? '1' : 'X') : level === '0' || level === '1' ? level : 'X');

/** The library as the MCP server's circuit_parts lists it: each part's type, title, pins and delay. */
/**
 * What a project's KiCad part is (#4495): { text, silinx }: the title of the IC of the library it behaves as (silinx:
 * true), else its description shortened to its function (core/part-function.js), else the title of the library's part
 * it behaves as (an LED); text '' for none.
 */
export function kicadPartFunction(d) {
  const as = d.behaves && PARTS[d.behaves];
  if (as && d.kind === 'ic') return { text: as.title, silinx: true };
  const own = shortFunction(d.kicad?.description);
  return own ? { text: own, silinx: false } : { text: as ? as.title : '', silinx: !!as };
}

export function partsList() {
  return [...PART_ORDER.map((t) => PARTS[t]), ...projectParts()].map(partEntry);
}
/** A part's entry in partsList (a device's chip's, #6840, given by its type). */
export const partEntry = (d) => ({
  type: d.type, title: d.title, kind: d.kind, ...(d.chip ? { chip: d.chip, family: d.family, tpd: d.tpd, ...(d.oc ? { openCollector: true } : {}) } : {}),
  pins: d.pins.map((p) => ({ n: p.n, name: p.name, dir: p.dir, dx: p.dx, dy: p.dy, ...(p.loc ? { loc: p.loc } : {}), ...(p.volts ? { volts: p.volts } : {}) })),
  ...(d.kind === 'board' ? { board: d.board } : {}),
  // (an analog part's values and what it senses, #5382: their ranges and defaults)
  ...(d.values ? { values: d.values.map((x) => ({ prop: x.prop, unit: x.unit, min: x.min, max: x.max, default: x.default })) } : {}),
  ...(d.sense ? { sense: d.sense.map((x) => ({ prop: x.prop, unit: x.unit, min: x.min, max: x.max, step: x.step, default: x.default })) } : {}),
  // (a generator's wave, #5384; an oscilloscope's settings, #5383)
  ...(d.choices ? { choices: d.choices.map((x) => ({ prop: x.prop, options: x.options, default: x.default })) } : {}),
  ...(d.type === 'oscilloscope' ? { settings: SCOPE_PROPS } : {}),
  ...(d.gates ? { gates: d.gates.map((g) => `${g.fn} (${g.ins.join(', ')}) → ${g.out}`) } : {}),
  ...(d.model || d.seq ? { function: d.title } : {}),
  // (a project's KiCad part: its file, its symbol, its source; the library part it behaves as, or none: drawn only)
  // (a module of the project, #6839: its module and its file)
  // (a schematic's palette block: its symbol; a level of its composition: its symbol's, no file, #7052)
  ...(d.fromModule ? { module: d.module, ...(d.palette ? { symbol: d.palette.symbol } : {}), ...(d.level ? { level: d.level } : typeof d.fromModule === 'string' ? { file: d.fromModule } : {}) } : d.kicad ? { kicad: d.kicad, behavesAs: d.behaves ?? null, function: kicadPartFunction(d).text } : {}),
});

// ------------------------------------------------------------------ a device as its own chip (#6840)
// A device with no board, on its bench as its own chip (#6840; Pedro: a device with no evaluation board exists inside
// the bench too as the drawing of its own chip, its package's: an XC3S250E PQ208 as its symbol): a part of its own,
// chip:<part>-<package>, its body seen from above, marked as the real chip's top (its maker, its part, its package), its
// pins its package's. A QFP or a QFN (PQ208, TQ144, VQ100, SG48, TQFP144) its pins on its four sides, pin 1 at its left side's
// top, numbered counter-clockwise (a Xilinx package's P1…, another's 1…); a BGA (CP132, FT256, FG320, CSG324, the
// Spartan-7's CPGA196, the Zynq's CLG400, Intel's F17 by its size: every device's, #6901) its ball
// grid seen from above, its rows lettered (A…, no I, O, Q, S, X, Z) and its columns numbered, a CP132's centre empty (14
// by 14, its middle 8 by 8 without balls); a package whose balls Silinx knows (core/package-balls.js,
// Xilinx's package files: the 7-series' and Zynq's, #8123; the Virtex's and the Spartan-3's, an FG320's middle four
// without balls, an FG456's ring, #8212) drawn with its own, the CPG236 a 19 by 19 grid, rows A–W,
// depopulated, its 238 balls; a GateMate's FBGA324 by Cologne Chip's pin lists, its I/O balls named by their function,
// IO_SB_A8, as its tools and its constraints name them, #8124; an ECP5's by Lattice's pinout files, its CABGA554's rows G
// and Y with no ball, #8153). Its pins one step of the bench's grid apart (0.1 inch), so
// that a wire reaches each: the package's own pitch (0.5 mm, 1 mm) is not on it. Its pins are its top's in a run (#8049), the
// bench's FPGA running its top module, its pins those its constraints place, as a board's.

/** A chip part's type: chip:<part>-<package>, in lower case (chip:xc3s250e-pq208). */
export const chipType = (part, pkg) => `chip:${String(part).toLowerCase()}-${String(pkg).toLowerCase()}`;

// a BGA's rows, JEDEC's: no I, O, Q, S, X, Z; after Y, AA, AB…
const LETTERS = 'ABCDEFGHJKLMNPRTUVWY';
/** A BGA's row `i` (0 its first): A, B… Y, AA, AB… */
export const bgaRow = (i) => (i < LETTERS.length ? LETTERS[i] : LETTERS[Math.floor(i / LETTERS.length) - 1] + LETTERS[i % LETTERS.length]);

// the maker marked on its top, by the part's name
const MAKERS = [[/^xc/i, 'XILINX'], [/^(ice40|ice5|lfe|lcmxo|lifcl)/i, 'LATTICE'], [/^gw/i, 'GOWIN'], [/^cc/i, 'COLOGNE CHIP'], [/^(10m|ep4ce|5c)/i, 'INTEL']];

// an Intel package named by its body's size, not its balls' count (#6901): F17 a 17 mm FineLine BGA, 256 balls…
const INTEL_BGA = { f17: 256, f23: 484, f29: 780, f31: 896, u23: 672 };
// a package's name and its pins' count, at most (#6974): a name is a few letters and digits, the largest packages have
// some 3000 balls; a part's type is a drawing's text, so anything past them is no package
const PACKAGE_NAME_MAX = 24, PACKAGE_PINS_MAX = 4096;
/** A package's form and its pins' count, by its name: { form: 'qfp' | 'bga', count } or null (one not known). A suffix
 *  after the count is not the package's (the iCE40's SWG16TR: its tape and reel, #6901). */
export function packageForm(pkg) {
  const name = String(pkg).toLowerCase();
  if (name.length > PACKAGE_NAME_MAX) return null;
  const k = name.replace(/^([a-z]+\d+)[a-z]+$/, '$1'), m = /(?<!\d)(\d+)$/.exec(k);
  if (!m) return null;
  if (INTEL_BGA[k]) return { form: 'bga', count: INTEL_BGA[k] };
  const count = Number(m[1]);
  if (count < 1 || count > PACKAGE_PINS_MAX) return null;
  if (/^(pq|tq|vq|lq|eq|tg|sg|qn|tqfp|lqfp|qfn)g?\d+$/.test(k) && count % 4 === 0) return { form: 'qfp', count };
  // (the Spartan-7's CPGA, CSGA, FTGB, FGGA; the 7-series' and Zynq's CLG, SBG, FBG, FFG; the Virtex's FF, SF; the
  // GateMate's FBGA; Intel's F484, #6901)
  if (/^(cp|ft|fg|csg|cpg|cs|bg|cm|cb|cabga|csfbga|mg|pg|ug|ub|swg|uwg|ct|cpga|csga|ftgb|fgga|clg|sbg|fbg|ffg|ff|sf|fbga|f)g?\d+$/.test(k)) return { form: 'bga', count };
  return null;
}

// a BGA's grid: its side, and the balls it lacks (its centre: a CP132's; its four corners: an FG320's)
function bgaGrid(count) {
  for (let n = Math.ceil(Math.sqrt(count)); n <= 40; n++) {
    const lack = n * n - count, c = Math.round(Math.sqrt(lack));
    if (lack === 0) return { n, missing: () => false };
    if (lack === 4) return { n, missing: (r, k) => (r === 0 || r === n - 1) && (k === 0 || k === n - 1) };
    if (c * c === lack && (n - c) % 2 === 0 && c <= n - 4) { const a = (n - c) / 2; return { n, missing: (r, k) => r >= a && r < a + c && k >= a && k < a + c }; }
  }
  const n = Math.ceil(Math.sqrt(count));
  return { n, missing: (r, k, i) => i >= count };
}

/** A BGA's grid as its chip part draws it by its balls' count, when Silinx knows not its own: { grid, absent: [ball] },
 *  or null (not a BGA). What a package's own balls (core/package-balls*.js) need not say again (#8159). */
export function countGrid(pkg) {
  const f = packageForm(pkg);
  if (f?.form !== 'bga') return null;
  const g = bgaGrid(f.count), absent = [];
  let i = 0;
  for (let r = 0; r < g.n; r++) for (let k = 0; k < g.n; k++) { if (g.missing(r, k, i)) absent.push(`${bgaRow(r)}${k + 1}`); else i++; }
  return { grid: g.n, absent };
}

// a package's places with no ball, by their row (#8153): A1 B5, or a row's columns together, its runs as ranges, A1,6,12
// G1-26 (Lattice's: its large packages' rows of empty places, a short text at start-up)
function absentBalls(text) {
  const out = new Set();
  for (const w of text.split(' ').filter(Boolean)) {
    const [, row, cols] = /^([A-Z]+)(.*)$/.exec(w);
    for (const c of cols.split(',')) { const [a, b = a] = c.split('-').map(Number); for (let k = a; k <= b; k++) out.add(`${row}${k}`); }
  }
  return out;
}

/**
 * The chip part of the device `part` in its package `pkg`: its description (kind 'chip'), or null (a package not known).
 * Its pins at (dx, dy) from its corner: a QFP's around its body, a BGA's its grid.
 */
export function chipPart(part, pkg) {
  const f = packageForm(pkg);
  if (!f) return null;
  const P = String(part).toUpperCase(), K = String(pkg).toUpperCase(), xilinx = /^xc/i.test(part), pins = [];
  const maker = MAKERS.find(([re]) => re.test(part))?.[1] ?? '';
  // (an Intel package's kind and balls, #6876: F23 an FBGA-484)
  const kind = maker === 'INTEL' ? intelPackageName(pkg) : null;
  const base = { type: chipType(part, pkg), title: `${P} ${K}`, kind: 'chip', device: P, package: K, maker, ...(kind ? { packageName: kind } : {}) };
  // (its own balls or pads where Silinx knows them, #8123; else a grid by its count)
  // (a GateMate's I/O balls named by their function, IO_SB_A8, as its tools and constraints name them, #8124)
  const id = `${String(part).toLowerCase()}-${String(pkg).toLowerCase()}`, own = PACKAGE_BALLS[id] ?? PACKAGE_BALLS_GATEMATE[id] ?? PACKAGE_BALLS_PINOUTS[id];
  // (a QFN of two rows of pads, an iCE40's QN84, #8159: its outer row A1…A48 on its four sides, its inner row B1…B36 a step
  // inside, each counter-clockwise from its left side's top, as Lattice's pinout files name them; the inner pads under
  // the body, no lead)
  if (own?.pads) {
    const [na, nb] = own.pads.split(' ').map(Number), s = na / 4, t = nb / 4;
    for (let i = 0; i < na; i++) {
      const side = Math.floor(i / s), j = i % s;
      const [dx, dy] = [[0, 1 + j], [1 + j, s + 1], [s + 1, s - j], [s - j, 0]][side];
      pins.push({ n: i + 1, name: `A${i + 1}`, dir: 'nc', dx, dy, side: ['left', 'bottom', 'right', 'top'][side] });
    }
    for (let i = 0; i < nb; i++) {
      const side = Math.floor(i / t), j = i % t;
      const [dx, dy] = [[1, 2 + j], [2 + j, s], [s, s - 1 - j], [s - 1 - j, 1]][side];
      pins.push({ n: na + i + 1, name: `B${i + 1}`, dir: 'nc', dx, dy });
    }
    return { ...base, form: 'qfp', count: na + nb, pins, size: { x0: 0, y0: 0, x1: s + 1, y1: s + 1 } };
  }
  if (f.form === 'qfp') {
    const s = f.count / 4;
    for (let i = 0; i < f.count; i++) {
      const side = Math.floor(i / s), j = i % s;
      // (its left side top to bottom, its bottom left to right, its right bottom to top, its top right to left)
      const [dx, dy] = [[0, 1 + j], [1 + j, s + 1], [s + 1, s - j], [s - j, 0]][side];
      pins.push({ n: i + 1, name: xilinx ? `P${i + 1}` : String(i + 1), dir: 'nc', dx, dy, side: ['left', 'bottom', 'right', 'top'][side] });
    }
    return { ...base, form: 'qfp', count: f.count, pins, size: { x0: 0, y0: 0, x1: s + 1, y1: s + 1 } };
  }
  // (a grid of other rows than columns, an iCE40's UWG30's 6 by 5, #8159)
  const absent = absentBalls(own?.absent ?? ''), named = new Map((own?.names ?? '').split(' ').filter(Boolean).map((x) => x.split(':')));
  const g = own ? { n: own.grid, rows: own.rows ?? own.grid, missing: (r, k) => absent.has(`${bgaRow(r)}${k + 1}`) } : { rows: null, ...bgaGrid(f.count) };
  const rows = g.rows ?? g.n;
  let i = 0;
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < g.n; k++) {
      if (g.missing(r, k, i)) continue;
      // (an Intel ball named as Quartus names it, PIN_A8: a QSF's, #6876)
      const ball = `${bgaRow(r)}${k + 1}`;
      pins.push({ n: i + 1, name: named.get(ball) ?? `${maker === 'INTEL' ? 'PIN_' : ''}${ball}`, dir: 'nc', dx: k, dy: r });
      i++;
    }
  }
  return { ...base, form: 'bga', count: pins.length, grid: g.n, ...(rows !== g.n ? { rows } : {}), pins, size: { x0: -1, y0: -1, x1: g.n, y1: rows } };
}

const memo = new Map();
/** A chip part's description by its type (chip:xc3s250e-pq208), or null: made once. */
function chipPartDef(type) {
  // (a part's name may hold hyphens, lcmxo2-1200ze, lfe5u-25f: its package the last one's)
  const m = /^chip:([a-z0-9][a-z0-9-]*)-([a-z]+\d+[a-z]*)$/i.exec(String(type ?? ''));
  if (!m) return null;
  // (a microcontroller's, #7662: its datasheet's pins, its board's node)
  const mcu = mcuChipPart(type);
  if (mcu) return mcu;
  const key = m[0].toLowerCase();
  if (!memo.has(key)) memo.set(key, chipPart(m[1], m[2]));
  return memo.get(key);
}
