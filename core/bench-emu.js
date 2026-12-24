// Silinx - the System Emulator's core (#5212, docs/SPECIFICATION.md, Emulation): a System's boards emulated
// together by the co-simulation scheduler (core/bench-sim.js). An FPGA node's board is the Board Emulator's
// (core/emulate.js boardWiring: its module's ports on its board's pins, the node's `pins`): its switches and buttons
// the module's inputs that no link drives; what it shows counted by its node's compiled engine as the Board Emulator
// counts it (#8051, core/emulate-board-watch.js: each LED's brightness, each digit's segments, over the window since the
// last; its LCD's text, its serial port's bytes, its VGA monitor's frame: fpgaShows). A Zynq's PS's GPIO lines over EMIO
// (#9245) on its board's LEDs, switches and buttons: its PS's node's pins, shown and set with them. A microcontroller's board: its pins' levels and
// its LED L (D13 on an Arduino), the fraction of the window it was on. A circuit node (#5322): its circuit drawn as the
// Circuit editor draws it, its switches and buttons set (setBoardInput: a part's id, a DIP switch's lever `S1:3`), its
// lamps as seen over the window (#10483: core/circuit-lamps.js) and its inputs as they are at its end.
//
//   const boards = emulationBoards(sys, inputs);              // inputs: core/bench-run.js systemInputs'
//   const r = systemFromInputs(sys, withBoards(inputs, boards)); watchBoards(r.sim, boards);
//   r.sim.run(t1); const shown = boardStates(r.sim, boards, t0, t1, prev);
//
// Isomorphic ES module, no DOM.
import { boardWiring, lcdState, lcdText } from './emulate.js';
import { designLevels } from './emulate-headers.js';
import { eventDesign } from './bench-engines.js';
import { resolveBoard } from './devices.js';
import { mcuBoard, nodeMcuBoard } from './bench-doc.js';
import { partInputs } from './circuit-io.js';
import { sensePin, partDefOf } from './circuit-parts.js';
import { explorerBoard, explorerState, setExplorerInput } from './bench-emu-explorer.js';
import { picdemBoard, picdemState, setPicdemInput } from './bench-emu-picdem.js';
import { picdem4Board, picdem4State, setPicdem4Input } from './bench-emu-picdem4.js';
import { headerInputs, setHeaderPin } from './bench-emu-pins.js';
import { matrixShows } from './uno-r4-matrix.js';
import { uartPins } from './uart.js';
import { portKind } from './board-constraints.js';
import { engineOf } from './bench-contract.js';
import { nodeKindOf } from './bench-kinds.js';
import { emioPin, nodeEmio } from './zynq-ps-map.js';
import { psAlone } from './project-devices.js';
import { microbitBoard, microbitState, setMicrobitInput } from './bench-emu-microbit.js';

// a netlist's top's ports: [{ name, dir, width }]
function portsOf(netlist) {
  const ports = netlist?.json?.modules?.[netlist.top]?.ports || {};
  return Object.entries(ports).map(([name, p]) => ({ name, dir: p.direction === 'input' ? 'in' : p.direction === 'output' ? 'out' : 'inout', width: p.bits.length }));
}
// an event-driven node's top's ports (#8051), its design elaborated once for its board (its engine elaborates its own)
const designPorts = (inputs, id) => eventDesign(inputs.designs[id]).top.ports.map(p => ({ name: p.name, dir: p.dir, width: p.sig.t.w })).map(portOf);
// a port as boardWiring reads it (its bits by position, the last at the left)
const portOf = p => ({ name: p.name, dir: p.dir, sig: { t: { w: p.width, left: p.width - 1, right: 0, desc: true, kind: 'logic', scalar: p.width === 1 } } });
// a wiring bit's pin of the node (core/bench-sim.js's names: 'tx', 'led[3]')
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
  // (each node's board by its kind, core/bench-kinds.js, #6197: none for a terminal, a broker)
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
  'mcu:avr': (n, { used }) => { const b = mcuBoard(n.board); return { id: n.id, kind: 'mcu', board: b, header: true, inputs: headerInputs(n, b, used), outputs: b.pins.filter(p => !/^A[67]$/.test(p)), led: b.led ?? 'D13', ledOn: b.ledOn ?? 1 }; },   // (a Pro Micro's its RX LED, lit at 0, #10121)
  // (an Explorer 16/32's, its LEDs, buttons, potentiometer and LCD: core/bench-emu-explorer.js, #5484)
  'mcu:pic24': (n, { driven, used }) => explorerBoard(n, mcuBoard(n.board), driven, used),
  'mcu:dspic33': (n, { driven, used }) => explorerBoard(n, mcuBoard(n.board), driven, used),
  'mcu:pic32': (n, { driven, used }) => explorerBoard(n, mcuBoard(n.board), driven, used),
  // (a PICDEM 2 Plus's, #5506, or a PICDEM 4's, #10068)
  'mcu:pic16': (n, { driven, used }) => (n.board === 'picdem4' ? picdem4Board : picdemBoard)(n, nodeMcuBoard(n), driven, used),
  // (an ESP32 board's pins, #5495: a DevKit has no LED of its program's, a XIAO ESP32S3 its own on GPIO21, on at 0, #10123)
  'mcu:esp32': (n, { used }) => { const b = mcuBoard(n.board); return { id: n.id, kind: 'mcu', board: b, header: true, inputs: headerInputs(n, b, used), outputs: [...b.pins], led: b.led ?? null, ledOn: b.ledOn ?? 1 }; },
  // (a micro:bit's edge pins and its display's 25 LEDs, #6646: buttons A and B its pins P5 and P11; its sensors,
  // core/bench-emu-microbit.js)
  'mcu:nrf52': (n, { used }) => microbitBoard(n, mcuBoard(n.board), used),
  // (an STM32 board's pins, its LED (the Blue Pill's on at 0) and its button (the Nucleo's B1 on PC13, pulled up by the
  // board: at 1 until pressed, #6647; the Black Pill's KEY on PA0 by the program's own pull-up: released, floating, #10122))
  'mcu:stm32': (n, { used }) => {
    const b = mcuBoard(n.board), btn = Object.entries(b.buttons ?? {}).map(([name, pin]) => ({ pin, kind: 'btn', activeLow: true, name, ...(b.pullups?.includes(name) === false ? { float: true } : {}) }));
    return { id: n.id, kind: 'mcu', board: b, header: true, inputs: [...headerInputs(n, b, used, btn.map(x => x.pin)), ...btn], outputs: [...b.pins], led: b.led, ledOn: b.ledOn ?? 1, rest: btn.filter(x => !x.float).map(x => x.pin) };
  },
  // (an Arduino Uno R4's pins, its LED L on D13, its TX and RX LEDs, on at 0, on pins of its part on no header, #10124: the
  // WiFi's RX on its USB's side of P110, dark while no terminal is there; its LED matrix's pins, `matrix`)
  'mcu:ra4m1': (n, { inputs, used }) => {
    const b = mcuBoard(n.board), usb = b.uarts[b.usbUart], leds = Object.entries(b.leds).map(([name, [pin, colour]]) => ({ name, pin, colour, on: b.ledsOn }));
    if (b.usbOnly) Object.assign(leds.find(x => x.pin === usb.rx), { from: inputs.plan.wires.find(w => w.to === `${n.id}.${usb.rx}`)?.from ?? null });
    return { id: n.id, kind: 'mcu', board: b, header: true, inputs: headerInputs(n, b, used), outputs: [...b.pins, ...leds.filter(x => x.from === undefined).map(x => x.pin)], led: b.led, leds, ...(b.matrix ? { matrix: b.matrix } : {}) };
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
  // (a Nano 33 BLE's, #10124: its LED, D13's)
  'mcu:nrf52840': (n, { used }) => { const b = mcuBoard(n.board); return { id: n.id, kind: 'mcu', board: b, header: true, inputs: headerInputs(n, b, used), outputs: [...b.pins], led: b.led }; },
  'mcu:rp2040': (n, { used }) => { const b = mcuBoard(n.board); return { id: n.id, kind: 'mcu', board: b, header: true, inputs: headerInputs(n, b, used), outputs: [...b.pins], led: b.id === 'pico' ? 'GP25' : null }; },
  fpga(n, { inputs, driven }) {
    // (its ports its netlist's, an event-driven node's its design's, #8051)
    const ports = inputs.netlists[n.id] ? portsOf(inputs.netlists[n.id]).map(portOf) : inputs.designs?.[n.id] ? designPorts(inputs, n.id) : psAlone(n) ? [] : null;   // (no module, #9657: its PS's lines alone)
    if (!n.board || !ports) return null;
    const r = resolveBoard(n.board, { variant: n.variant });
    if (!r) return null;
    const assignments = Object.fromEntries(Object.entries(n.pins || {}).map(([k, loc]) => [k, { loc }]));
    const levels = inputs.netlists[n.id] ? inputs.netlists[n.id].levels : inputs.designs?.[n.id] ? designLevels(eventDesign(inputs.designs[n.id]).top.params) : {};
    const wiring = boardWiring({ ports, assignments, board: r, levels });
    // (its rotary encoder's ROT_A and ROT_B, at rest at 1, and its serial port's RX, idle at 1, too: driven by the host's
    // `sequence`, #8051 phase 3c)
    const rx = uartPins(wiring)?.rx ?? null;
    const ins = wiring.bits.filter(b => b.dir === 'in' && (b.kind === 'sw' || b.kind === 'btn' || b.kind === 'rot' || b === rx) && !driven.has(`${n.id}.${pinOf(b)}`) && !driven.has(`${n.id}.${b.port}`));
    // (a switch's or a button's bit with no pin at all: off, at 1 where the design takes them active low, SW_LOW; nothing to turn on, #10607)
    const rest = wiring.unmapped.filter(b => b.dir === 'in' && !b.loc && levels[portKind(b.port)] && !driven.has(`${n.id}.${pinOf(b)}`) && !driven.has(`${n.id}.${b.port}`)).map(pinOf);
    const emio = psEmio(n, inputs, r, driven);
    // (what it shows counted by its node's compiled engine as the Board Emulator counts it, #8051: its LEDs, digits, LCD,
    // VGA and serial port, core/emulate-board-watch.js; its pins not watched for it)
    return { id: n.id, kind: 'fpga', board: wiring.board, wiring, res: r, assignments, lcd: lcdState(),
      ...(emio ? { emio: { node: emio.node, leds: emio.leds } } : {}), ...(rest.length ? { rest } : {}),
      inputs: [...ins.map(b => ({ pin: pinOf(b), kind: b === rx ? 'rx' : b.kind, res: b.res.name, idx: b.idx, activeLow: !!b.res.extra?.activeLow, ...(b === rx || b.kind === 'rot' ? { idle: 1 } : {}) })), ...(emio?.inputs ?? [])],
      outputs: [] };
  },
};

// a Zynq node's PS's EMIO lines on its board's own parts in the run (#9245): { node (its PS's), leds: [{ pin, led, on }]
// (its number among the board's LEDs, its level lit), inputs (its switches' and buttons' no wire drives) }, or null
function psEmio(n, inputs, res, driven) {
  const q = inputs.plan.ps?.find(x => x.node === n.id && x.emio);
  if (!q) return null;
  const lines = nodeEmio(n), ports = lines.map(x => portOf({ name: emioPin(x.line), dir: x.dir, width: 1 }));
  const { bits } = boardWiring({ ports, assignments: Object.fromEntries(lines.map(x => [emioPin(x.line), { loc: x.loc }])), board: res });
  return { node: q.id, leds: bits.filter(b => b.kind === 'led' && b.dir !== 'in').map(b => ({ pin: b.port, led: b.led, on: b.res.extra?.activeLow ? 0 : 1 })),
    inputs: bits.filter(b => b.dir === 'in' && (b.kind === 'sw' || b.kind === 'btn') && !driven.has(`${q.id}.${b.port}`)).map(b => ({ node: q.id, pin: b.port, kind: b.kind, res: b.res.name, idx: b.idx, activeLow: !!b.res.extra?.activeLow })) };
}

/** The inputs with each FPGA board's wiring, its node compiled with what its board shows watched (systemFromInputs then
 *  builds them so, #8051). */
export function withBoards(inputs, boards) {
  const fb = new Map(boards.filter(b => b.kind === 'fpga').map(b => [b.id, b]));
  return { ...inputs, plan: { ...inputs.plan, fpga: inputs.plan.fpga.map(f => (fb.has(f.id) ? { ...f, board: { wiring: fb.get(f.id).wiring, res: fb.get(f.id).res, assignments: fb.get(f.id).assignments } } : f)) } };
}

// a board's LEDs on what another node sends (#10124: an Uno R4 WiFi's RX; an Explorer's `leds` no list)
const sentLeds = b => (Array.isArray(b.leds) ? b.leds.filter(x => x.from) : []);
// 'node.pin' as [node, [pin]]
const splitPin = (ref) => [ref.slice(0, ref.indexOf('.')), [ref.slice(ref.indexOf('.') + 1)]];

/** The boards' outputs watched by the scheduler, and each FPGA board's switches and buttons at their resting level. */
export function watchBoards(sim, boards) {
  for (const b of boards) {
    if (b.outputs.length || sim.nodes.has(b.id)) sim.watch(b.id, b.outputs);   // (a Zynq with no module: no node of its own, #9657)
    if (b.kind === 'fpga') for (const i of b.inputs) sim.nodes.get(i.node ?? b.id).setPin(i.pin, i.idle ?? (i.activeLow ? 1 : 0));
    if (b.emio?.leds.length) sim.watch(b.emio.node, b.emio.leds.map(x => x.pin));
    if (b.matrix) sim.watch(b.id, b.matrix);
    for (const x of sentLeds(b)) sim.watch(...splitPin(x.from));
    for (const p of b.rest ?? []) sim.nodes.get(b.id).setPin(p, 1);   // (a board's button pulled up, released: an STM32's)
  }
}

// the time in [t0, t1] a watched pin was at `at` (1; 0: the Blue Pill's LED's, on at 0, #6647; a pin not driven, null, is
// at neither: such a LED is off, #9843)
function onTime(trace, t0, t1, at = 1) {
  let total = 0;
  for (let k = 0; k < trace.length; k += 2) {
    const a = Math.max(trace[k], t0), b = Math.min(k + 2 < trace.length ? trace[k + 2] : t1, t1);
    if (trace[k + 1] === at && b > a) total += b - a;
  }
  return total;
}

// the boards with LEDs, buttons, analog parts and an LCD of their own, by their architecture (a PICDEM 4 by its id):
// what they show, a part set
const EXPLORER = { state: explorerState, set: setExplorerInput };
const OWN_PARTS = { pic24: EXPLORER, dspic33: EXPLORER, pic32: EXPLORER, pic16: { state: picdemState, set: setPicdemInput }, picdem4: { state: picdem4State, set: setPicdem4Input } };
const ownParts = (b) => OWN_PARTS[b.board?.id] ?? OWN_PARTS[b.arch];

/**
 * What each board shows over the window [t0, t1] (ps): { id: { leds, digits } (an FPGA board's, fpgaShows') |
 * { pins: { pin: 0|1|null }, led, pinsIn } (a microcontroller's: its LED's brightness, its header pins held from outside, #5885) }; `prev`, the last window's (a digit's
 * persistence; `more`, `vga`: an FPGA board's LCD, serial port and VGA frame too, fpgaShows'). The watched traces are then cut to their value at t1.
 */
export function boardStates(sim, boards, t0, t1, prev = {}, { more = false, vga = false } = {}) {
  const out = {};
  for (const b of boards) {
    const trace = p => sim.watched.get(`${b.id}.${p}`);
    if (b.kind === 'circuit') {
      // (its lamps over the window, #10483, its inputs now, #5322; its oscilloscopes' samples since the last state, #8799)
      const node = engineOf(sim.nodes.get(b.id));   // (its engine now, behind the contract, #6189)
      const scopes = node.scopes?.();
      out[b.id] = { ...node.shown(), lcds: node.sim.lcds(), oleds: node.sim.oleds(), sensors: node.sim.sensors(), servos: node.sim.servos(), buzzers: node.sim.buzzers(), shields: node.sim.shields?.(), steppers: node.sim.steppers(), sds: node.sim.sds(), sonars: node.sim.sonars(), pirs: node.sim.pirs(), dhts: node.sim.dhts(), serials: node.sim.serials?.(), inputs: node.sim.inputs(), ...(scopes ? { scopes } : {}) };
      continue;
    }
    if (b.kind === 'fpga') {
      out[b.id] = fpgaShows(engineOf(sim.nodes.get(b.id)), b, t0, t1, prev[b.id] || null, { more, vga });
      if (b.emio) emioLeds(sim, b, t0, t1, out[b.id]);
      continue;
    } else if (ownParts(b)) {
      const span = t1 - t0;
      out[b.id] = ownParts(b).state(sim, b, pin => (span > 0 ? onTime(trace(pin), t0, t1) / span : trace(pin).at(-1) ?? 0), trace);
    } else if (b.senses) {
      // (a micro:bit's: its display's brightness and its sensors too, #6646)
      out[b.id] = microbitState(sim, b, p => trace(p).at(-1));
    } else {
      const span = t1 - t0;
      // (a header pin held from outside at its level, #5885: not the node's view of it, its pull-up's)
      const levelOf = (tr, at = 1) => (span > 0 ? onTime(tr, t0, t1, at) / span : Number(tr.at(-1) === at)), level = (p, at) => levelOf(trace(p), at);
      // (an LED on another node's output, #10124: dark with none there)
      const sent = x => { const tr = sim.watched.get(x.from), v = tr && levelOf(tr, x.on); if (tr) tr.splice(0, tr.length, t1, tr.at(-1)); return v ?? 0; };
      out[b.id] = { pins: { ...Object.fromEntries(b.outputs.map(p => [p, trace(p).at(-1)])), ...b.pinsIn }, ...(b.pinsIn && Object.keys(b.pinsIn).length ? { pinsIn: { ...b.pinsIn } } : {}), ...(b.led ? { led: level(b.led, b.ledOn ?? 1) } : {}),
        // (a board of several LEDs, each its brightness by its name: an MSP430 LaunchPad's, #6648)
        ...(b.leds ? { lights: Object.fromEntries(b.leds.map(x => [x.name, x.from === undefined ? level(x.pin, x.on ?? 1) : sent(x)])) } : {}),
        // (an Arduino Uno R4 WiFi's LED matrix, #10124: its LEDs' brightness)
        ...(b.matrix ? { matrix: matrixShows(b.matrix.map(trace), t1) } : {}) };
    }
    for (const p of b.outputs) { const tr = trace(p), v = tr.at(-1); tr.length = 0; tr.push(t1, v); }
  }
  return out;
}

// a Zynq board's LEDs on its PS's EMIO lines over [t0, t1] (#9245): each the time its line was at its level, with its PL's in
// `shows` (none with the board's power off)
function emioLeds(sim, b, t0, t1, shows) {
  for (const x of b.emio.leds) {
    const tr = sim.watched.get(`${b.emio.node}.${x.pin}`), v = tr.at(-1), high = t1 > t0 ? onTime(tr, t0, t1) / (t1 - t0) : v ?? 0;
    if (!shows.off) shows.leds[x.led] = x.on ? high : 1 - high;
    tr.length = 0;
    tr.push(t1, v);
  }
}

/** What an FPGA board shows over [t0, t1] (its node's engine's board, `board`: core/emulate-board-watch.js BoardReader, an
 *  event-driven node's core/bench-sim-event.js EventBoard, #8051): { leds, digits } (boardOutputs'; its WS2812's colour, `ws2812`:
 *  [r, g, b] or null, #8368); with `more`, its LCD's text when its constraints wire one, `lcd: [row, row]`
 *  (its character codes; null: off) and `cgram` (its custom characters' dots), the bytes its serial port sent since the last, `serial: [{ byte, error }]`, and with
 *  `vga` its VGA monitor's frame, `vga: { fb, widths, status }` (a frame copied only where it is drawn). Its LCD and
 *  serial port read every time (what its cycles recorded not left to pile up). */
function fpgaShows(engine, b, t0, t1, prev = null, { more = false, vga = false } = {}) {
  const r = engine?.board;
  // (no engine: a Zynq with no module of its own, its PS's lines alone, #9657)
  if (!r) return { leds: [], digits: [], ...(b.off ? { off: true } : {}) };
  const out = r.outputs(t0, t1, prev);
  // (its WS2812, #8368: the colour its data last latched, its data's faults in the run's messages)
  const rgb = r.ws2812?.();
  for (const text of rgb?.errors ?? []) engine.log?.push({ kind: 'warning', time: t1, text });
  // (its power switch off, #8051 phase 3c: dark, what it sent not shown)
  if (b.off) { if (r.decoder) r.serial(); return { leds: [], digits: [], off: true }; }
  if (rgb) out.ws2812 = rgb.colour;
  const lcd = r.hasLcd ? (r.lcd(b.lcd), lcdText(b.lcd)) : undefined;
  const serial = r.decoder ? r.serial() : undefined;
  if (!more) return out;
  // (its custom characters' dots too, CGRAM's, #8051 phase 3a: the System Emulator draws them as the Board Emulator)
  if (lcd !== undefined) { out.lcd = lcd; out.cgram = [...b.lcd.cgram]; }
  if (serial) out.serial = serial;
  const v = vga && r.vga();
  if (v) out.vga = v;
  return out;
}

/** An FPGA board's switch or button set (`value`: on 1, off 0; its pin at the level its board gives it); a circuit's
 *  switch or button (its part's id; a DIP switch's lever, `DIP1:2`); an Explorer 16/32's button, R6 or TC1047A; a PICDEM 2
 *  Plus's button, R16 or TC74; a PICDEM 4's button or potentiometer. */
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
  if (ownParts(board)) { ownParts(board).set(sim, board, pin, value); return; }
  // (a micro:bit's sensor, #6646)
  if (board.senses && pin in board.senses) { setMicrobitInput(sim, board, pin, value); return; }
  const i = board.inputs.find(x => x.pin === pin);
  if (!i) throw new Error(`'${pin}' is not a switch or a button of ${board.id}'s board`);
  // (a button nothing pulls up, released: its pin floating, the program's pull-up's; an MSP430 LaunchPad's, #6648)
  sim.nodes.get(i.node ?? board.id).setPin(pin, i.float && !value ? null : (value ? 1 : 0) ^ (i.activeLow ? 1 : 0));
}
