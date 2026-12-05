// Silinx - the System Emulator's core (#5212, docs/SYSTEMS.md, Emulation): a System's boards emulated
// together by the co-simulation scheduler (core/system-sim.js). An FPGA node's board is the Board Emulator's
// (core/emulate.js boardWiring: its module's ports on its board's pins, the node's `pins`): its switches and buttons
// the module's inputs that no link drives, its LEDs and displays the outputs, watched (compiled with the link's pins,
// their changes kept by the scheduler's watch) and shown as the Board Emulator shows them (boardOutputs: each LED's
// brightness, each digit's segments, over the window since the last). A microcontroller's board: its pins' levels and
// its LED L (D13 on an Arduino), the fraction of the window it was on. A circuit node (#5322): its circuit drawn as the
// Circuit editor draws it, its switches and buttons set (setBoardInput: a part's id, a DIP switch's lever `S1:3`), its
// lamps and its inputs as they are at the window's end.
//
//   const boards = emulationBoards(sys, inputs);              // inputs: core/system-run.js systemInputs'
//   const r = systemFromInputs(sys, withBoards(inputs, boards)); watchBoards(r.sim, boards);
//   r.sim.run(t1); const shown = boardStates(r.sim, boards, t0, t1, prev);
//
// Isomorphic ES module, no DOM.
import { boardWiring, boardOutputs } from './emulate.js';
import { resolveBoard } from './devices.js';
import { mcuBoard } from './system-doc.js';
import { partInputs } from './circuit-io.js';
import { sensePin, partDefOf } from './circuit-parts.js';
import { explorerBoard, explorerState, setExplorerInput } from './system-emu-explorer.js';
import { headerInputs, setHeaderPin } from './system-emu-pins.js';
import { engineOf } from './system-contract.js';
import { nodeKindOf } from './system-kinds.js';
import { microbitBoard, microbitState, setMicrobitInput } from './system-emu-microbit.js';

// a netlist's top's ports: [{ name, dir, width }]
function portsOf(netlist) {
  const ports = netlist?.json?.modules?.[netlist.top]?.ports || {};
  return Object.entries(ports).map(([name, p]) => ({ name, dir: p.direction === 'input' ? 'in' : p.direction === 'output' ? 'out' : 'inout', width: p.bits.length }));
}
// a port as boardWiring reads it (its bits by position, the last at the left)
const portOf = p => ({ name: p.name, dir: p.dir, sig: { t: { w: p.width, left: p.width - 1, right: 0, desc: true, kind: 'logic', scalar: p.width === 1 } } });
// a wiring bit's pin of the node (core/system-sim.js's names: 'tx', 'led[3]')
export const pinOf = b => (b.sig.t.w === 1 ? b.port : `${b.port}[${b.pos}]`);

/**
 * The System's boards to emulate: [{ id, kind: 'fpga', board, wiring, inputs: [{ pin, kind, res, idx }], outputs: [pin] }
 * | { id, kind: 'mcu', board, outputs: [pin], led } (an Arduino's) | an Explorer 16/32's (explorerBoard's) | { id, kind: 'circuit', model, inputs: [{ pin, part, index, kind }],
 * outputs: [] }] (`inputs`: systemInputs'; an FPGA node with no board: none). An FPGA board's inputs are its switches'
 * and buttons' pins that no link drives; its outputs, its LEDs' and displays'. A circuit's inputs are its parts'
 * (switches, buttons, a DIP switch's levers: `S1`, `DIP1:2`; its clocks tick themselves).
 */
export function emulationBoards(sys, inputs) {
  // (driven by a link, or held at 0, its link cut, #5581: not a switch of its board)
  const driven = new Set([...inputs.plan.wires.map(w => w.to), ...(inputs.plan.idle ?? []).filter(i => i.held).map(i => `${i.node}.${i.pin}`)]);
  // (a wire's either end: not a header pin to drive, #5885)
  const used = new Set([...driven, ...inputs.plan.wires.map(w => w.from)]);
  // (each node's board by its kind, core/system-kinds.js, #6197: none for a terminal, a broker)
  return sys.nodes.map(n => EMU_BOARDS[kindId(n)]?.(n, { inputs, driven, used })).filter(Boolean);
}

// a node's kind's id, null for one of no kind (its run says why)
const kindId = n => { try { return nodeKindOf(n).id; } catch { return null; } };

/** Each node kind's emulated board: (node, { inputs, driven, used }) → its board, or null. A microcontroller's header
 *  pins no wire uses are its inputs, held or floating (#5885: `header`, its pins its only inputs, the Explorer's its
 *  buttons too). */
const EMU_BOARDS = {
  circuit(n, { inputs }) {
    const c = inputs.plan.circuits?.find(x => x.id === n.id);
    if (!c) return null;
    const ins = c.model.parts.flatMap(p => partInputs(p).filter(x => x.kind !== 'clock').map((x, i, all) => ({ pin: all.length > 1 ? `${p.id}:${x.index + 1}` : p.id, part: p.id, index: x.index, kind: x.kind })));
    // (a temperature sensor's temperature, #5342: its id, a value in °C)
    for (const p of c.model.parts.filter(x => x.type === 'lm75')) ins.push({ pin: p.id, part: p.id, index: 0, kind: 'temp' });
    // (what a part senses, #5456: an ultrasonic sensor's distance, its id, a value in its unit)
    for (const p of c.model.parts) for (const x of partDefOf(p)?.sense ?? []) ins.push({ pin: sensePin(p, x), part: p.id, index: 0, kind: 'sense', prop: x.prop });
    return { id: n.id, kind: 'circuit', model: c.model, inputs: ins, outputs: [] };
  },
  // (an Arduino's)
  'mcu:avr': (n, { used }) => { const b = mcuBoard(n.board); return { id: n.id, kind: 'mcu', board: b, header: true, inputs: headerInputs(n, b, used), outputs: b.pins.filter(p => !/^A[67]$/.test(p)), led: 'D13' }; },
  // (an Explorer 16/32's, its LEDs, buttons, potentiometer and LCD: core/system-emu-explorer.js, #5484)
  'mcu:pic24': (n, { driven, used }) => explorerBoard(n, mcuBoard(n.board), driven, used),
  // (an ESP32 DevKitC's pins, #5495: no LED of its program's)
  'mcu:esp32': (n, { used }) => { const b = mcuBoard(n.board); return { id: n.id, kind: 'mcu', board: b, header: true, inputs: headerInputs(n, b, used), outputs: [...b.pins], led: null }; },
  // (a micro:bit's edge pins and its display's 25 LEDs, #6646: buttons A and B its pins P5 and P11; its sensors,
  // core/system-emu-microbit.js)
  'mcu:nrf52': (n, { used }) => microbitBoard(n, mcuBoard(n.board), used),
  // (an STM32 board's pins, its LED (the Blue Pill's on at 0) and its button (the Nucleo's B1 on PC13, pulled up by the
  // board: at 1 until pressed), #6647)
  'mcu:stm32': (n, { used }) => {
    const b = mcuBoard(n.board), btn = Object.entries(b.buttons ?? {}).map(([name, pin]) => ({ pin, kind: 'btn', activeLow: true, name }));
    return { id: n.id, kind: 'mcu', board: b, header: true, inputs: [...headerInputs(n, b, used, btn.map(x => x.pin)), ...btn], outputs: [...b.pins], led: b.led, ledOn: b.ledOn ?? 1, rest: btn.map(x => x.pin) };
  },
  // (an MSP430 LaunchPad's header pins, its LEDs (the G2ET's D1, D2 and RGB D3; the FR2433's LED1 and LED2) and its buttons:
  // the G2ET's S1 pulled up by the board (R6: at 1 until pressed), the FR2433's S1 and S2 by the program's own pull-ups
  // (released: floating), #6648)
  'mcu:msp430': (n, { used }) => {
    const b = mcuBoard(n.board), btn = Object.entries(b.buttons).map(([name, pin]) => ({ pin, kind: 'btn', activeLow: true, name, ...(b.pullups.includes(name) ? {} : { float: true }) }));
    const leds = Object.entries(b.leds).map(([name, [pin, colour]]) => ({ name, pin, colour }));
    return { id: n.id, kind: 'mcu', board: b, header: true, inputs: [...headerInputs(n, b, used, btn.map(x => x.pin)), ...btn],
      outputs: [...new Set([...b.pins, ...leds.map(x => x.pin), ...btn.map(x => x.pin)])], led: null, leds, rest: btn.filter(x => !x.float).map(x => x.pin) };
  },
  // (a Pico's pins and its LED on GP25; a Pico W's LED is its wireless chip's, not one of its pins, #5909)
  // (a Pico 2's pins and its LED on GP25, #6644)
  'mcu:rp2350': (n, { used }) => { const b = mcuBoard(n.board); return { id: n.id, kind: 'mcu', board: b, header: true, inputs: headerInputs(n, b, used), outputs: [...b.pins], led: b.led ?? null }; },
  'mcu:rp2040': (n, { used }) => { const b = mcuBoard(n.board); return { id: n.id, kind: 'mcu', board: b, header: true, inputs: headerInputs(n, b, used), outputs: [...b.pins], led: b.id === 'pico' ? 'GP25' : null }; },
  fpga(n, { inputs, driven }) {
    if (!n.board || !inputs.netlists[n.id]) return null;
    const r = resolveBoard(n.board, { variant: n.variant });
    if (!r) return null;
    const assignments = Object.fromEntries(Object.entries(n.pins || {}).map(([k, loc]) => [k, { loc }]));
    const wiring = boardWiring({ ports: portsOf(inputs.netlists[n.id]).map(portOf), assignments, board: r });
    const ins = wiring.bits.filter(b => b.dir === 'in' && (b.kind === 'sw' || b.kind === 'btn') && !driven.has(`${n.id}.${pinOf(b)}`) && !driven.has(`${n.id}.${b.port}`));
    const outs = wiring.bits.filter(b => b.dir === 'out' && ['led', 'seg', 'dp', 'an'].includes(b.kind));
    return { id: n.id, kind: 'fpga', board: wiring.board, wiring,
      inputs: ins.map(b => ({ pin: pinOf(b), kind: b.kind, res: b.res.name, idx: b.idx, activeLow: !!b.res.extra?.activeLow })),
      outputs: [...new Set(outs.map(pinOf))] };
  },
};

/** The inputs with each FPGA board's outputs compiled watched too (systemFromInputs then builds them so). */
export function withBoards(inputs, boards) {
  const extra = new Map(boards.filter(b => b.kind === 'fpga').map(b => [b.id, b.outputs]));
  return { ...inputs, plan: { ...inputs.plan, fpga: inputs.plan.fpga.map(f => ({ ...f, pins: [...new Set([...f.pins, ...(extra.get(f.id) || [])])] })) } };
}

/** The boards' outputs watched by the scheduler, and each FPGA board's switches and buttons at their resting level. */
export function watchBoards(sim, boards) {
  for (const b of boards) {
    sim.watch(b.id, b.outputs);
    if (b.kind === 'fpga') for (const i of b.inputs) sim.nodes.get(b.id).setPin(i.pin, i.activeLow ? 1 : 0);
    for (const p of b.rest ?? []) sim.nodes.get(b.id).setPin(p, 1);   // (a board's button pulled up, released: an STM32's)
  }
}

// a watched pin's changes as a waveform (core/emulate.js's: { t, v: [{ v }] }), its value at t0 first
function waveOf(trace) {
  const t = [], v = [];
  for (let k = 0; k < trace.length; k += 2) { t.push(trace[k]); v.push(trace[k + 1] == null ? null : { v: BigInt(trace[k + 1]) }); }
  return { t, v };
}
// a board's LED's brightness from its pin's time at 1: the Blue Pill's on at 0 (#6647)
const ledLevel = (b, high) => (b.ledOn === 0 ? 1 - high : high);
// the time in [t0, t1] a watched pin was at 1
function onTime(trace, t0, t1) {
  let total = 0;
  for (let k = 0; k < trace.length; k += 2) {
    const a = Math.max(trace[k], t0), b = Math.min(k + 2 < trace.length ? trace[k + 2] : t1, t1);
    if (trace[k + 1] === 1 && b > a) total += b - a;
  }
  return total;
}

/**
 * What each board shows over the window [t0, t1] (ps): { id: { leds, digits } (an FPGA board's, boardOutputs') |
 * { pins: { pin: 0|1|null }, led, pinsIn } (a microcontroller's: its LED's brightness, its header pins held from outside, #5885) }; `prev`, the last window's (a digit's
 * persistence). The watched traces are then cut to their value at t1.
 */
export function boardStates(sim, boards, t0, t1, prev = {}) {
  const out = {};
  for (const b of boards) {
    const trace = p => sim.watched.get(`${b.id}.${p}`);
    if (b.kind === 'circuit') {
      // (its lamps and its inputs now, #5322)
      const node = engineOf(sim.nodes.get(b.id));   // (its engine now, behind the contract, #6189)
      out[b.id] = { leds: node.sim.leds(), lcds: node.sim.lcds(), oleds: node.sim.oleds(), sensors: node.sim.sensors(), servos: node.sim.servos(), buzzers: node.sim.buzzers(), shields: node.sim.shields?.(), steppers: node.sim.steppers(), sds: node.sim.sds(), sonars: node.sim.sonars(), pirs: node.sim.pirs(), dhts: node.sim.dhts(), serials: node.sim.serials?.(), inputs: node.sim.inputs(), lit: Object.entries(node.sim.outputs()).filter(([, v]) => v === '1').map(([k]) => k) };
      continue;
    }
    if (b.kind === 'fpga') {
      // (each bit its own waveform: the wiring's bits as boardOutputs reads them, at position 0 of theirs)
      const bits = b.wiring.bits.map(x => (b.outputs.includes(pinOf(x)) ? { ...x, pos: 0, sig: { wave: waveOf(trace(pinOf(x))) } } : x));
      out[b.id] = boardOutputs({ ...b.wiring, bits }, t0, t1, prev[b.id] || null);
    } else if (b.arch === 'pic24') {
      const span = t1 - t0;
      out[b.id] = explorerState(sim, b, pin => (span > 0 ? onTime(trace(pin), t0, t1) / span : trace(pin).at(-1) ?? 0));
    } else if (b.senses) {
      // (a micro:bit's: its display's brightness and its sensors too, #6646)
      out[b.id] = microbitState(sim, b, p => trace(p).at(-1));
    } else {
      const span = t1 - t0;
      // (a header pin held from outside at its level, #5885: not the node's view of it, its pull-up's)
      const level = p => (span > 0 ? onTime(trace(p), t0, t1) / span : trace(p).at(-1) ?? 0);
      out[b.id] = { pins: { ...Object.fromEntries(b.outputs.map(p => [p, trace(p).at(-1)])), ...b.pinsIn }, ...(b.pinsIn && Object.keys(b.pinsIn).length ? { pinsIn: { ...b.pinsIn } } : {}), ...(b.led ? { led: ledLevel(b, level(b.led)) } : {}),
        // (a board of several LEDs, each its brightness by its name: an MSP430 LaunchPad's, #6648)
        ...(b.leds ? { lights: Object.fromEntries(b.leds.map(x => [x.name, level(x.pin)])) } : {}) };
    }
    for (const p of b.outputs) { const tr = trace(p), v = tr.at(-1); tr.length = 0; tr.push(t1, v); }
  }
  return out;
}

/** An FPGA board's switch or button set (`value`: on 1, off 0; its pin at the level its board gives it); a circuit's
 *  switch or button (its part's id; a DIP switch's lever, `DIP1:2`); an Explorer 16/32's button, R6 or TC1047A. */
export function setBoardInput(sim, board, pin, value) {
  if (board.kind === 'circuit') {
    const c = board.inputs.find(x => x.pin === pin);
    if (!c) throw new Error(`'${pin}' is not a switch or a button of the circuit ${board.id}`);
    // (its node's controls, kept for a replay of its run, #6189)
    if (c.kind === 'temp') sim.nodes.get(board.id).control('setTemp', c.part, Number(value));   // (°C, #5342)
    else if (c.kind === 'sense') sim.nodes.get(board.id).control('setSensed', c.part, c.prop, Number(value));   // (#5456)
    else sim.nodes.get(board.id).control('setInput', c.part, value, c.index);
    return;
  }
  // (a processor board's header pin: 0, 1 or null, floating, #5885)
  if (board.inputs?.some(x => x.pin === pin && x.kind === 'pin')) { setHeaderPin(sim, board, pin, value); return; }
  if (board.arch === 'pic24') { setExplorerInput(sim, board, pin, value); return; }
  // (a micro:bit's sensor, #6646)
  if (board.senses && pin in board.senses) { setMicrobitInput(sim, board, pin, value); return; }
  const i = board.inputs.find(x => x.pin === pin);
  if (!i) throw new Error(`'${pin}' is not a switch or a button of ${board.id}'s board`);
  // (a button nothing pulls up, released: its pin floating, the program's pull-up's; an MSP430 LaunchPad's, #6648)
  sim.nodes.get(board.id).setPin(pin, i.float && !value ? null : (value ? 1 : 0) ^ (i.activeLow ? 1 : 0));
}
