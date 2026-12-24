// Silinx - a System's controls (#5602, moved from server/mcp-bench-sim.js for #5581's stimulus file): the MCP simulate's
// `controls` ([{ node, control, on | value, at_ns }]) resolved against the System's emulated boards (core/bench-emu.js
// emulationBoards): an FPGA board's switch or button (its rotary encoder's detents, `rot`, the line sent to its serial
// port's RX, `rx`, its power switch, `power`, #8051 phase 3c: core/bench-emu-fpga-io.js; its XADC's inputs, `xadc`, phase 3d), a circuit's switch, button or sensor (#5322, #5342, #5456), an
// Explorer 16/32's button, R6 or TC1047A (#5484), a PICDEM 2 Plus's or a PICDEM 4's (#5506, #10068), a processor board's header pin (#5885), a micro:bit's sensor (#6646). Isomorphic module (browser + Node).
import { knobSteps, rxSteps } from './bench-emu-fpga-io.js';
import { BAUDS } from './uart.js';
import { setXadcInput } from './emulate-xadc.js';
import { pinOf } from './bench-emu.js';
import { partDef } from './circuit-parts.js';
import { pinLevel } from './bench-emu-pins.js';
import { senseValue } from './microbit-sense.js';

/** The controls' steps, by time: [{ t (ps), b (the board), pin, on (its level or value) } | { t, b, seq } (an FPGA
 *  board's levels in time) | { t, b, power }], each set at t as its click does
 *  (core/bench-emu.js setBoardInput); `end` the run's time (ps). Throws an Error naming the control that cannot be. */
// an FPGA board's rot (value: its detents, clockwise above 0), rx (value: a line, sent with a CR at baud, 9600 by default)
// power (on) or xadc (input: temp, vp, vaux0..15; value °C or V; instance: its path, when the design has several, #8051
// phase 3d) control: { seq } | { power } | { xadc }, or null (a switch's or a button's)
function fpgaControl(b, c, i) {
  const what = String(c.control ?? '').toLowerCase(), pin = res => b.inputs.find(x => x.res === res)?.pin;
  if (what === 'rot') {
    if (!pin('rot_a') || !pin('rot_b')) throw new Error(`controls[${i}]: ${b.id}'s board has no rotary encoder linked to its module`);
    if (!Number.isInteger(c.value) || !c.value || Math.abs(c.value) > 100) throw new Error(`controls[${i}]: rot's value: its detents, clockwise above 0, from -100 to 100, not 0`);
    return { seq: knobSteps(c.value, pin('rot_a'), pin('rot_b')) };
  }
  if (what === 'rx') {
    if (typeof c.value !== 'string') throw new Error(`controls[${i}]: rx's value: the line sent (a CR after it)`);
    const baud = c.baud ?? 9600;
    if (!BAUDS.includes(baud)) throw new Error(`controls[${i}]: rx's baud: ${BAUDS.join(', ')}`);
    try { return { seq: rxSteps(b, c.value, baud) }; } catch (e) { throw new Error(`controls[${i}]: ${e.message}`); }
  }
  if (what === 'power') return { power: !!c.on };
  if (what === 'xadc') {
    // (its input and value checked as the Board Emulator's are, on an XADC of every input: core/emulate-xadc.js)
    try { setXadcInput({ temp: {}, vp: {}, vaux: Array.from({ length: 16 }, () => ({})) }, String(c.input ?? ''), c.value, () => {}); }
    catch (e) { throw new Error(`controls[${i}]: xadc's ${e.message.replace(/^no XADC input .*$/, 'input: temp, vp or vaux0 to vaux15')}`); }
    return { xadc: { inst: c.instance ?? null, what: String(c.input), value: Number(c.value) } };
  }
  return null;
}

export function controlSteps(boards, controls, end) {
  return (Array.isArray(controls) ? controls : []).map((c, i) => {
    const t = Number(c?.at_ns ?? 0) * 1e3;
    // (a circuit's switch or button: its part's id, a DIP switch's lever DIP1:2, #5322)
    const cb = boards.find(x => x.id === c?.node && x.kind === 'circuit');
    if (cb) {
      if (!cb.inputs.some(x => x.pin === String(c.control ?? ''))) throw new Error(`controls[${i}]: no switch or button '${c.control}' in the circuit ${cb.id} (${cb.inputs.map(x => x.pin).join(', ') || 'none'})`);
      if (!(t >= 0) || t > end) throw new Error(`controls[${i}]: at_ns from 0 to the run's time`);
      // (a temperature sensor's: its value, °C, #5342)
      if (cb.inputs.find(x => x.pin === String(c.control)).kind === 'temp') {
        if (!Number.isFinite(Number(c.value))) throw new Error(`controls[${i}]: ${c.control}'s value: a temperature (°C)`);
        return { t, b: cb, pin: String(c.control), on: Number(c.value) };
      }
      // (what a part senses: its value in its unit and range, an ultrasonic sensor's distance, #5456)
      const ci = cb.inputs.find(x => x.pin === String(c.control)), sense = ci.kind === 'sense' && partDef(cb.model.parts.find(p => p.id === ci.part).type).sense.find(x => x.prop === ci.prop);
      if (sense) {
        const v = Number(c.value);
        if (!Number.isFinite(v) || v < sense.min || v > sense.max) throw new Error(`controls[${i}]: ${c.control}'s value: ${sense.label.toLowerCase()} from ${sense.min} to ${sense.max}`);
        return { t, b: cb, pin: String(c.control), on: v };
      }
      return { t, b: cb, pin: String(c.control), on: !!c.on };
    }
    // (a processor board's header pin, #5885: 0, 1 or 'z', floating)
    const hb = boards.find(x => x.id === c?.node && x.inputs?.some(y => y.kind === 'pin' && y.pin === String(c.control ?? '').toUpperCase()));
    if (hb) {
      if (!(t >= 0) || t > end) throw new Error(`controls[${i}]: at_ns from 0 to the run's time`);
      try { return { t, b: hb, pin: String(c.control).toUpperCase(), on: pinLevel(c) }; } catch (e) { throw new Error(`controls[${i}]: ${c.control}'s ${e.message.replace(/^its /, '')}`); }
    }
    // (a micro:bit's sensor, #6646: ACCEL_X, ACCEL_Y, ACCEL_Z in mg, SHAKE and LOGO on, LIGHT 0 to 255, TEMP °C, the
    // compass's MAG_X, MAG_Y, MAG_Z in nT, #7097)
    const sb = boards.find(x => x.id === c?.node && x.senses && String(c.control ?? '').toUpperCase() in x.senses);
    if (sb) {
      if (!(t >= 0) || t > end) throw new Error(`controls[${i}]: at_ns from 0 to the run's time`);
      const name = String(c.control).toUpperCase();
      try { return { t, b: sb, pin: name, on: senseValue(name, c.value ?? c.on) }; } catch (e) { throw new Error(`controls[${i}]: ${e.message}`); }
    }
    // (a processor board's own button by its name, on: pressed, #6647: the Nucleo's B1)
    const bb = boards.find(x => x.id === c?.node && x.inputs?.some(y => y.kind === 'btn' && y.name === String(c.control ?? '')));
    if (bb) {
      if (!(t >= 0) || t > end) throw new Error(`controls[${i}]: at_ns from 0 to the run's time`);
      return { t, b: bb, pin: bb.inputs.find(y => y.name === String(c.control)).pin, on: c.on ? 1 : 0 };
    }
    const mb = boards.find(x => x.id === c?.node && x.header);
    if (mb) throw new Error(`controls[${i}]: no header pin '${c.control}' of ${mb.id}'s ${mb.board.name} free to drive (${mb.inputs.filter(x => x.kind === 'pin').map(x => x.pin).join(', ') || 'none'}${mb.inputs.some(x => x.kind === 'btn') ? `; its button ${mb.inputs.filter(x => x.kind === 'btn').map(x => x.name).join(', ')}` : ''}: a link's, a shield's or its USB serial port's are not)`);
    // (an Explorer 16/32's button, on; R6, a share of its travel, or the TC1047A, °C: a value, #5484; a PICDEM 2 Plus's S1
    // to S3, R16, TC74, #5506; a PICDEM 4's S1 to S3, R33, R34, R15, R12, #10068)
    const eb = boards.find(x => x.id === c?.node && x.arch);
    if (eb) {
      const ei = eb.inputs.find(x => x.pin === String(c.control ?? ''));
      if (!ei) throw new Error(`controls[${i}]: no button, potentiometer nor temperature sensor '${c.control}' nor a free port pin on ${eb.id}'s ${eb.board?.name ?? 'Explorer 16/32'} (${eb.inputs.filter(x => x.kind !== 'pin').map(x => x.pin).join(', ')}, ${eb.inputs.find(x => x.kind === 'pin')?.pin ?? 'RA0'}…)`);
      if (!(t >= 0) || t > end) throw new Error(`controls[${i}]: at_ns from 0 to the run's time`);
      if (ei.kind === 'button') return { t, b: eb, pin: ei.pin, on: c.on ? 1 : 0 };
      const v = Number(c.value);
      if (!Number.isFinite(v) || v < ei.min || v > ei.max) throw new Error(`controls[${i}]: ${ei.pin}'s value: ${ei.kind === 'pot' ? 'its travel' : 'a temperature (°C)'} from ${ei.min} to ${ei.max}`);
      return { t, b: eb, pin: ei.pin, on: v };
    }
    const b = boards.find(x => x.id === c?.node && x.kind === 'fpga');
    if (!b) throw new Error(`controls[${i}]: no FPGA node '${c?.node}' with a board, a circuit, an Explorer 16/32 nor a PICDEM, on the bench`);
    // (its rotary encoder's detents, the line sent to its serial port's RX, its power switch, #8051 phase 3c)
    const io = fpgaControl(b, c, i);
    if (io) { if (!(t >= 0) || t > end) throw new Error(`controls[${i}]: at_ns from 0 to the run's time`); return { t, b, ...io }; }
    const m = /^([a-z_]+?)(\d+)$/i.exec(String(c.control ?? ''));
    // (one on its PS's EMIO line, no port of its module, #9245)
    const own = m && b.inputs.find(y => y.node && y.res === m[1].toLowerCase() && y.idx === Number(m[2]));
    if (own && t >= 0 && t <= end) return { t, b, pin: own.pin, on: !!c.on };
    const x = m && b.wiring.bits.find(y => y.res.name === m[1].toLowerCase() && y.idx === Number(m[2]));
    if (!own && (!x || !b.inputs.some(i2 => i2.pin === pinOf(x)))) throw new Error(`controls[${i}]: no switch or button '${c.control}' of ${b.id}'s board linked to its module (${b.inputs.map(i2 => `${i2.res}${i2.idx}`).join(', ') || 'none'})`);
    if (!(t >= 0) || t > end) throw new Error(`controls[${i}]: at_ns from 0 to the run's time`);
    return { t, b, pin: pinOf(x), on: !!c.on };
  }).sort((a, b) => a.t - b.t);
}
