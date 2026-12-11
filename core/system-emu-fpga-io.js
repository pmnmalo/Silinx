// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An FPGA board's inputs in time and its power switch in a System's run (#8051 phase 3c), as the Board Emulator has them:
// its rotary encoder's turn (ROT_A / ROT_B in quadrature) and the line typed to its serial port (UART frames on RX) are
// levels set on its pins at times of the run, each sequence after the last one of its board (turns and lines queued, not
// interleaved); its power switch off darkens the board (what it shows: none), on starts its design again from now (its
// registers as after configuration; the compiled engine's, the event-driven one's when it can), its LCD blank.
// Isomorphic ES module, no DOM.
import { engineOf } from './system-contract.js';
import { lcdState } from './emulate.js';
import { setBoardInput } from './system-emu.js';
import { textBytes, uartFrames, uartPins } from './uart.js';
import { setXadc } from './system-emu-watch.js';

/** A detent's quarter (ps): the time each of its four quadrature states lasts, the Board Emulator's 1000 cycles at 50 MHz. */
const QUARTER_PS = 20e6;

/** The levels of `n` detents of the rotary encoder (ROT_A on `a`, ROT_B on `b`: their pins), clockwise when n > 0 (A
 *  leads), one after the other: [{ dt, pin, level }]. */
export function knobSteps(n, a, b) {
  const seq = n > 0 ? [[0, 1], [0, 0], [1, 0], [1, 1]] : [[1, 0], [0, 0], [0, 1], [1, 1]];
  return Array.from({ length: Math.abs(n) * 4 }, (_, k) => [k, seq[k % 4]]).flatMap(([k, [va, vb]]) => [
    { dt: (k + 1) * QUARTER_PS, pin: a, level: va }, { dt: (k + 1) * QUARTER_PS, pin: b, level: vb }]);
}

/** The levels of `text` and a CR sent to the FPGA board `b`'s serial port's RX at `baud` (8N1): [{ dt, pin, level }]. */
export function rxSteps(b, text, baud = 9600) {
  const rx = b.inputs.find(i => i.kind === 'rx');
  if (!rx) throw new Error(`${b.id}'s board has no serial port's RX linked to its module`);
  return uartFrames(textBytes(`${text}\n`), 1e12 / baud).map(f => ({ dt: f.dt, pin: rx.pin, level: f.level ? 1 : 0 }));
}

/** A control's step done now in the run `sim` (core/system-controls.js controlSteps': { b, pin, on } | { b, seq } |
 *  { b, power }): a switch or button set, levels in time (after the board's last sequence), its power switch. */
export function applyControl(sim, c) {
  if (c.seq) c.b.seqEnd = sequenceInputs(sim, c.b, c.seq, c.b.seqEnd ?? 0);
  else if (c.power != null) setPower(sim, c.b, c.power);
  else if (c.xadc) setXadc(sim, c.b.id, c.xadc.inst, c.xadc.what, c.xadc.value);   // (#8051 phase 3d)
  else setBoardInput(sim, c.b, c.pin, c.on);
}

/** The levels `steps` ([{ dt (ps, from its start), pin, level: 0 | 1 }]) set on the FPGA board `b`'s inputs (its
 *  rotary encoder's, its serial port's RX…, core/system-emu.js's), from now or after `from` (the end of its last
 *  sequence, ps), in the run `sim`'s time. Its end (ps). */
export function sequenceInputs(sim, b, steps, from = 0) {
  if (!b.wiring) throw new Error(`${b.id} is not an FPGA board`);
  for (const s of steps) {
    if (!b.inputs.some(i => i.pin === s.pin)) throw new Error(`'${s.pin}' is not an input of ${b.id}'s board`);
    if (!(s.dt >= 0)) throw new Error(`a step's time from the start (ps), not ${s.dt}`);
  }
  const t0 = Math.max(sim.now, from), node = sim.nodes.get(b.id);
  for (const s of steps) sim.at(t0 + s.dt, () => node.setPin(s.pin, s.level ? 1 : 0));
  return t0 + Math.max(0, ...steps.map(s => s.dt));
}

/** The FPGA board `b`'s power switch: off, the board dark (`b.off`, what it shows none); on, its design started again
 *  (its engine's restart; false: its engine cannot, it goes on as it was), its LCD blank. Whether its design started
 *  again. */
export function setPower(sim, b, on) {
  if (!b.wiring) throw new Error(`${b.id} is not an FPGA board`);
  const was = !b.off;
  b.off = !on;
  if (!on || was) return false;
  if (b.lcd) Object.assign(b.lcd, lcdState());
  const e = engineOf(sim.nodes.get(b.id));
  if (!e?.restart) return false;
  e.restart();
  return true;
}
