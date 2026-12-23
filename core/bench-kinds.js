// Silinx - the System's node kinds (#6183, the architecture audit #5902 §11.3, docs/SPECIFICATION.md "The device contract"):
// one entry per kind of node, or per microcontroller's architecture, registered once. Each makes its node of the
// contract (core/bench-contract.js: run, save, restore, messages, its typed ports and fidelity notes) as the scheduler
// drives it (an adapter: advanceTo, setPin…), and says what it shows as a terminal and what pulls a pin it drives.
//
//   id          'fpga', 'mcu:avr', 'mcu:pic24'…: the kind, then the architecture of a microcontroller's board
//   kind, arch  the System document's node it makes: its kind (core/bench-doc.js NODE_KINDS), its board's architecture
//               (MCU_BOARDS); `run: true`, a node of the run with no node of its own in the document (a Zynq's PS, a
//               board's USB serial terminal), made from the plan's entry
//   repl        its terminal is its console's, `<id>.repl` (else the node's own id)
//   create(n, ctx)  { node (the contract's), terminal (its console or traffic as a terminal: { received, send }, or
//               null) }; ctx: { sys, plan, fpga: { id: { model, pins } }, firmware: { id: { name, data, files } } };
//               null: a kind that is not simulated in a System (why: its text)
//   load(nodes, { esp32 })  optional: its engines loaded or made before the run, for these document nodes of its kind
//               (avr8js; rp2040js and its firmware; an ESP32's MicroPython, `esp32` its back end forced; a Zynq PS's
//               Worker)
//   pull(node, pin)  optional: whether the node's pin is pulled up now (a circuit's pin it drives weak while so)
//   fidelity    its engines' notes (#5499): [{ name (the engine's, when it has more than one), when(n) (whether the node n runs
//               on it; the first with none, the usual one), on(b) (whether
//               the board b can run on it, when not every one of the kind can), notes }]; the same its node has once made
//   saves       how its state is saved: 'replay' (its inputs replayed on a new engine), 'engine' (its engine's own), or
//               a refusal's text (an engine in a Worker of its own): its usual engine's, the node made says its own
//               (`refusal`: an ESP32-C3's in C is replayed, a behavioural Pico 2 refuses)
//
// nodeKindOf(n) finds a document node's kind: an unknown kind or architecture is an error, never an idle terminal.
// Isomorphic ES module, no DOM.
import { boardKind, mcuBoard, nodeMcuBoard, nodeArch, linkEnd, partNodeKind } from './bench-doc.js';
import { compiles } from './device-classes.js';
import { AdapterNode } from './bench-contract.js';
import { fpgaAdc } from './bench-analog.js';
import { chipRunner } from './circuit-live-model.js';
import { CompiledNode, COMPILED_FIDELITY } from './bench-sim-compiled.js';
import { EventNode, EVENT_FIDELITY } from './bench-sim-event.js';
import { AvrNode, AVR_FIDELITY, AVR2560_FIDELITY, AVR32U4_FIDELITY, AVR_PRO_MINI_FIDELITY, AVR_PRO_MINI_3V3_FIDELITY, AVR_PRO_MICRO_FIDELITY, AVR_PRO_MICRO_3V3_FIDELITY, avrFidelity, loadAvr8js } from './bench-sim-avr.js';
import { pic24Contract, PIC24_FIDELITY } from './bench-sim-pic24.js';
import { dspic33Contract, loadDspic33, DSPIC33_FIDELITY } from './bench-sim-dspic33.js';
import { pic32Contract, loadPic32, PIC32_FIDELITY } from './bench-sim-pic32.js';
import { pic16Contract, PIC16_BOARD_FIDELITY } from './bench-sim-pic16.js';
import { stm32Contract, STM32_FIDELITY } from './bench-sim-stm32.js';
import { unoR4Contract, UNO_R4_FIDELITY, UNO_R4_WIFI_FIDELITY } from './bench-sim-ra4m1.js';
import { msp430Contract, MSP430_FIDELITY } from './bench-sim-msp430.js';
import { rp2040Contract, replOf, loadRp2040, RP2040_FIDELITY, CIRCUITPYTHON_FIDELITY } from './bench-sim-rp2040.js';
import { rp2040CContract, RP2040_C_FIDELITY } from './bench-sim-rp2040-c.js';
import { esp32c3Contract, ESP32C3_FIDELITY } from './bench-sim-esp32c3.js';
import { Esp32Node, prepareEsp32, ESP32_FIDELITY, ESP8266_FIDELITY, NRF52840_FIDELITY } from './bench-sim-esp32.js';
import { Rp2350Node, RP2350_FIDELITY } from './bench-sim-rp2350.js';
import { loadRp2350, rp2350Loaded, rp2350Contract, RP2350_EMU_FIDELITY, RP2350_CP_FIDELITY } from './bench-sim-rp2350-emu.js';
import { MicrobitNode, MICROBIT_FIDELITY } from './bench-sim-nrf52.js';
import { RadioAir } from './microbit-radio.js';
import { ZynqPsNode, prepareZynqPs, PS_FIDELITY } from './bench-sim-zynq.js';
import { ZynqPsArmNode, PS_ARM_FIDELITY } from './bench-sim-zynq-arm.js';
import { nodePs } from './zynq-ps-clocks.js';
import { psNodeId } from './zynq-ps-map.js';
import { BrokerNode, BROKER_FIDELITY } from './bench-mqtt.js';
import { TerminalNode, TERMINAL_FIDELITY } from './bench-sim-terminal.js';
import { CircuitNode, CIRCUIT_FIDELITY } from './bench-sim-circuit.js';
import { EXTERNAL_REFUSAL, ESP32_QEMU_FIDELITY, RealTimeClock, externalContract } from './bench-realtime.js';

// (why the Pico 2's firmware could not be read, its node behavioural then, #7038)
let rp2350Unread = null;

/** Why an ESP32's state is not saved (its MicroPython's; an ESP32-C3's in C is, its inputs replayed, #9232). */
export const ESP32_REFUSAL = 'an ESP32\'s state cannot be saved: its MicroPython runs in a Worker of its own (or under JSPI), its engine made once';
/** Why a behavioural Pico 2's state is not saved (#6644: its MicroPython an ESP32's engine; the emulated one's is, #7038). */
export const RP2350_REFUSAL = 'a Pico 2\'s state cannot be saved: its MicroPython runs in a Worker of its own (or under JSPI), its engine made once';
/** Why a micro:bit's state is not saved (#6646): its engine the ESP32's. */
export const MICROBIT_REFUSAL = 'a micro:bit\'s state cannot be saved: its MicroPython runs in a Worker of its own (or under JSPI), its engine made once';
/** Why a Nano 33 BLE's state is not saved (#10124, #10566): its engine the ESP32's. */
const NANO33_REFUSAL = 'a Nano 33 BLE\'s state cannot be saved: its MicroPython runs in a Worker of its own (or under JSPI), its engine made once';
/** Why a Zynq PS's state is not saved. */
export const PS_REFUSAL = 'a Zynq PS\'s state cannot be saved: its program runs in a Worker of its own, its engine made once';

export { psNodeId };   // (a Zynq FPGA node's PS, a node of the run of its own, #4689: its name)

/** A node of the contract's engine as a terminal: { received (its engine's now), send(bytes) (a control, kept for a
 *  replay) }. */
export const terminalView = node => ({ get received() { return node.engine.received; }, send: bytes => node.control('send', bytes) });

const vio = n => mcuBoard(n.board)?.vio ?? null;
// a microcontroller node's program or firmware
const program = (n, ctx) => ctx.firmware?.[n.id];

/** The cable of the System `sys` a wire of its `plan` is of (its shorts said by the scheduler, #10305), or null: a circuit's
 *  wire, a board's USB serial port's, an MQTT link's, a PS's registers'. */
export const cableOf = (sys, plan, w) => (w.kind !== 'mqtt' && sys?.links?.some(l => l.id === w.link) && !plan.circuits?.some(c => c.id === w.link) ? w.link : null);

/** The pins of the node `id` a circuit or a cable is on: the circuit says their shorts (#10295), the scheduler a cable's
 *  (#10305), each knowing what drives the other end; what a line held idle or the board's USB chip sets is the node's to say. */
function wiredPins(id, { sys, plan }) {
  const circuit = (plan?.circuits ?? []).flatMap(c => c.pins.filter(q => q.node === id).map(q => q.nodePin));
  const cable = (plan?.wires ?? []).filter(w => cableOf(sys, plan, w)).flatMap(w => [w.from, w.to]).filter(e => e.startsWith(`${id}.`)).map(e => e.slice(id.length + 1));
  const idle = new Set((plan?.idle ?? []).filter(i => i.node === id).map(i => i.pin));
  return [...new Set([...circuit, ...cable])].filter(p => !idle.has(p));
}

// a node's pins on an I²C cable, whose lines its cable pulls up (#10124)
const pulledUpPins = (id, { plan }) => (plan?.wires ?? []).filter(w => w.kind === 'i2c' && w.from.startsWith(`${id}.`)).map(w => w.from.slice(id.length + 1));

// a PS's registers in the PL (the plan's ps entry `q`): its program's function's hardware, #9246, at FCLK0
const psPl = (q, ctx) => (q.pl?.fn ? { ...q.pl, fn: { ...q.pl.fn, node: new CompiledNode({ ...ctx.psFns[q.id], period: Math.round(1e12 / q.pl.fclkHz) }) } } : q.pl ?? null);

/** The pins of the node `id` held at 1 as a UART's RX that nothing on the bench drives: no other end there, so no short
 *  (an Uno R4 WiFi's D0, its SCI2's, #10124); one held at 0, its link cut, is not of them. */
const idlePins = (id, { plan }) => (plan?.idle ?? []).filter(i => i.node === id && !i.held).map(i => i.pin);

export const NODE_KIND_LIST = [
  {
    id: 'fpga', kind: 'fpga', saves: 'replay',
    fidelity: [{ name: 'Compiled engine', notes: COMPILED_FIDELITY }, { name: 'Event-driven engine', when: n => n.engine === 'event', notes: EVENT_FIDELITY }],
    // (a Zynq's PS's program, in a Worker of its own, #4689; its compiled one's engine needs none, #4690)
    load: async nodes => { const ps = nodes.filter(n => n.ps && nodePs(n) && n.psEngine !== 'arm').map(n => psNodeId(n.id)); if (ps.length) await prepareZynqPs(ps); },
    // (its module in Silinx's compiled engine, at its main clock's period)
    create(n, ctx) {
      const p = ctx.plan.fpga.find(x => x.id === n.id), m = ctx.fpga?.[n.id];
      if (!m) throw new Error(`${n.id}: its module ${n.module} not compiled`);
      // (the event-driven engine, #8051: a new design for each engine, its clock at its period, none for a combinational
      // module)
      if (p.engine === 'event') return { node: new AdapterNode({ make: () => new EventNode({ design: m.design(), clocks: p.clock.port ? [{ port: p.clock.port, period: p.clock.period }] : [], pins: m.pins, board: m.board, adc: fpgaAdc(n.board) }), fidelity: EVENT_FIDELITY }), terminal: null };
      return { node: new AdapterNode({ make: () => new CompiledNode({ ...m, period: p.clock.period, adc: fpgaAdc(n.board) }), fidelity: COMPILED_FIDELITY }), terminal: null };
    },
  },
  {
    id: 'mcu:avr', kind: 'mcu', arch: 'avr', saves: 'replay',
    // (each chip's notes its boards' alone, `on`, #10121)
    fidelity: [AVR_FIDELITY, AVR2560_FIDELITY, AVR32U4_FIDELITY, AVR_PRO_MINI_FIDELITY, AVR_PRO_MINI_3V3_FIDELITY, AVR_PRO_MICRO_FIDELITY, AVR_PRO_MICRO_3V3_FIDELITY].map(notes => ({ on: b => avrFidelity(b?.id) === notes, notes })),
    load: () => loadAvr8js(),
    // (a chip on its own has no bootloader, #9393; a Leonardo's Serial, its chip's own USB, its terminal, #10121)
    create(n, ctx) {
      const node = new AdapterNode({ make: () => new AvrNode({ board: n.board, firmware: program(n, ctx), bootloader: !n.chip }), volts: vio(n), fidelity: avrFidelity(n.board) });
      return { node, terminal: mcuBoard(n.board).usbCdc ? terminalView(node) : null };
    },
    pull: (node, pin) => !!node.engine.pulled?.(pin),
  },
  {
    // (silinx-pic24's behind the contract, #5484: its inputs replayed on a new engine)
    id: 'mcu:pic24', kind: 'mcu', arch: 'pic24', saves: 'replay',
    fidelity: [{ notes: PIC24_FIDELITY }],
    create: (n, ctx) => ({ node: pic24Contract({ board: n.board, firmware: program(n, ctx) }), terminal: null }),
    pull: (node, pin) => !!node.engine?.pulled?.(pin),
  },
  {
    // (silinx-pic24/dspic's dsPIC33EP512MU810, the PIC24's engine with its chip, #5506)
    id: 'mcu:dspic33', kind: 'mcu', arch: 'dspic33', saves: 'replay',
    fidelity: [{ notes: DSPIC33_FIDELITY }],
    load: () => loadDspic33(),
    create: (n, ctx) => ({ node: dspic33Contract({ board: n.board, firmware: program(n, ctx) }), terminal: null }),
    pull: (node, pin) => !!node.engine?.pulled?.(pin),
  },
  {
    // (silinx-pic24/pic32's PIC32MX360F512L on the Explorer 16/32, #5506: its inputs replayed on a new engine)
    id: 'mcu:pic32', kind: 'mcu', arch: 'pic32', saves: 'replay',
    fidelity: [{ notes: PIC32_FIDELITY }],
    load: () => loadPic32(),
    create: (n, ctx) => ({ node: pic32Contract({ board: n.board, firmware: program(n, ctx) }), terminal: null }),
    pull: (node, pin) => !!node.engine?.pulled?.(pin),
  },
  {
    // (silinx-pic24/pic16's PIC16F877A and the PICDEM 4's chips on their boards behind the contract, #5506, #10068: their inputs
    // replayed on a new engine)
    id: 'mcu:pic16', kind: 'mcu', arch: 'pic16', saves: 'replay',
    fidelity: PIC16_BOARD_FIDELITY,
    create: (n, ctx) => ({ node: pic16Contract({ board: n.board, chip: n.mcu, firmware: program(n, ctx) }), terminal: null }),
    pull: (node, pin) => !!node.engine?.pulled?.(pin),
  },
  {
    // (silinx-cortexm's STM32 behind the contract, #6647: its part and the board's external clock, its inputs replayed)
    id: 'mcu:stm32', kind: 'mcu', arch: 'stm32', saves: 'replay',
    fidelity: [{ notes: STM32_FIDELITY }],
    create(n, ctx) {
      const b = mcuBoard(n.board);
      return { node: stm32Contract({ part: b.chip, hse: b.hse, firmware: program(n, ctx), circuit: wiredPins(n.id, ctx) }), terminal: null };
    },
    pull: (node, pin) => !!node.engine?.pulled?.(pin),
  },
  {
    // (silinx-cortexm's RA4M1 behind the contract, #10124: an Arduino Uno R4's, its inputs replayed)
    id: 'mcu:ra4m1', kind: 'mcu', arch: 'ra4m1', saves: 'replay',
    fidelity: [{ on: b => b?.id !== 'uno-r4-wifi', notes: UNO_R4_FIDELITY }, { on: b => b?.id === 'uno-r4-wifi', notes: UNO_R4_WIFI_FIDELITY }],
    create: (n, ctx) => ({ node: unoR4Contract({ board: n.board, firmware: program(n, ctx), circuit: [...wiredPins(n.id, ctx), ...idlePins(n.id, ctx)], pullUp: pulledUpPins(n.id, ctx) }), terminal: null }),
    pull: (node, pin) => !!node.engine?.pulled?.(pin),
  },
  {
    // (silinx-msp430's MSP430G2553 or MSP430FR2433 behind the contract, #6648: its device and whether the board's
    // crystal reaches it, its inputs replayed)
    id: 'mcu:msp430', kind: 'mcu', arch: 'msp430', saves: 'replay',
    fidelity: [{ notes: MSP430_FIDELITY }],
    create(n, ctx) {
      const b = mcuBoard(n.board);
      return { node: msp430Contract({ device: b.mcu, crystal: b.crystal, firmware: program(n, ctx) }), terminal: null };
    },
    pull: (node, pin) => !!node.engine?.pulled?.(pin),
  },
  {
    // (rp2040js on MicroPython or CircuitPython, its REPL a terminal of its own, `<id>.repl`, #5494, #5697; a Pico W's
    // MQTT, #5500; its C program its own firmware, no Python nor console, #9231)
    id: 'mcu:rp2040', kind: 'mcu', arch: 'rp2040', saves: 'replay', repl: true,
    fidelity: [{ name: 'MicroPython', notes: RP2040_FIDELITY }, { name: 'CircuitPython', when: n => n.lang !== 'c' && n.runtime === 'circuitpython', notes: CIRCUITPYTHON_FIDELITY }, { name: 'C', when: n => n.lang === 'c', notes: RP2040_C_FIDELITY }],
    load: nodes => loadRp2040(nodes.filter(n => n.lang !== 'c').map(n => n.runtime || 'micropython')),
    create(n, ctx) {
      const network = !!mcuBoard(n.board)?.network && n.interfaces.some(f => f.kind === 'mqtt');
      // (its I²C interfaces' lines held up by their cables' pull-ups, #9095)
      const pullUps = n.interfaces.filter(f => f.kind === 'i2c').flatMap(f => { const s = mcuBoard(n.board)?.i2cs?.[f.name]; return s ? [s.scl, s.sda] : []; });
      if (n.lang === 'c') return { node: rp2040CContract({ board: n.board, program: program(n, ctx), pullUps }), terminal: null };
      const node = rp2040Contract({ board: n.board, program: program(n, ctx), runtime: n.runtime, files: program(n, ctx)?.files, network, pullUps });
      return { node, terminal: replOf({ node }) };
    },
    // (its input's pull-up or pull-down on, #6072)
    pull: (node, pin) => !!node.engine?.pulled?.(pin),
  },
  {
    // (MicroPython in a Worker of its own, #5495: its console a terminal too; its MQTT, the Pico W's, #9038)
    id: 'mcu:esp32', kind: 'mcu', arch: 'esp32', saves: ESP32_REFUSAL, repl: true,
    fidelity: [{ name: 'MicroPython', on: b => b?.port !== 'esp8266', notes: ESP32_FIDELITY }, { name: 'MicroPython', on: b => b?.port === 'esp8266', notes: ESP8266_FIDELITY }, { name: 'C', when: n => n.lang === 'c', on: b => compiles(boardKind(b), 'c'), notes: ESP32C3_FIDELITY }],   // (an ESP32's real firmware in QEMU: the kind 'real', #9773)
    // (each made now, before the run, #5495: in a Worker, or on this thread with JSPI, #5658)
    // (an ESP32-C3's C, #9232: its chip emulated by silinx-riscv, on this thread, nothing to make before)
    load: async (nodes, { esp32 = null } = {}) => { const py = nodes.filter(n => n.lang !== 'c'); if (py.length) await prepareEsp32(py.map(n => n.id), { backend: esp32 }); },
    create(n, ctx) {
      if (n.lang === 'c') return { node: esp32c3Contract({ program: program(n, ctx) }), terminal: null };
      const network = !!mcuBoard(n.board)?.network && n.interfaces.some(f => f.kind === 'mqtt');
      const node = new AdapterNode({ make: () => new Esp32Node({ id: n.id, board: n.board, program: program(n, ctx), files: program(n, ctx)?.files, network }), refusal: ESP32_REFUSAL });
      return { node, terminal: terminalView(node) };
    },
    // (its C's input with its pull-up or pull-down on; MicroPython's engine tells none)
    pull: (node, pin) => !!node.engine?.pulled?.(pin),
  },
  {
    // (a Raspberry Pi Pico 2: its RP2350 emulated by silinx-cortexm on MicroPython's own firmware, #7038, its REPL a
    // terminal of its own, `<id>.repl`; where the firmware cannot be read (the static site: no local server), its
    // MicroPython behavioural, on the ESP32's engine with the RP2 port's machine, #6644, said; on CircuitPython's firmware
    // too, as the Pico's, none behavioural)
    id: 'mcu:rp2350', kind: 'mcu', arch: 'rp2350', saves: 'replay', repl: true,
    fidelity: [{ name: 'MicroPython', notes: RP2350_EMU_FIDELITY }, { name: 'CircuitPython', when: n => n.runtime === 'circuitpython', notes: RP2350_CP_FIDELITY }, { name: 'MicroPython, its firmware not read (behavioural)', when: n => !!n.behavioural, notes: RP2350_FIDELITY }],
    async load(nodes, { esp32 = null } = {}) {
      const cp = nodes.filter(n => n.runtime === 'circuitpython'), mp = nodes.filter(n => n.runtime !== 'circuitpython');
      if (cp.length) await loadRp2350(['circuitpython']);
      if (!mp.length) return;
      try { await loadRp2350(); rp2350Unread = null; } catch (e) { rp2350Unread = e.message; await prepareEsp32(mp.map(n => n.id), { backend: esp32 }); }
    },
    create(n, ctx) {
      const network = !!mcuBoard(n.board)?.network && n.interfaces.some(f => f.kind === 'mqtt');
      const opts = { board: n.board, program: program(n, ctx), files: program(n, ctx)?.files };
      // (its I²C cables' pull-ups, as the Pico's, #9095)
      const pullUps = n.interfaces.filter(f => f.kind === 'i2c').flatMap(f => { const s = mcuBoard(n.board)?.i2cs?.[f.name]; return s ? [s.scl, s.sda] : []; });
      if (n.runtime === 'circuitpython') {
        const node = rp2350Contract({ ...opts, runtime: 'circuitpython', pullUps });
        return { node, terminal: replOf({ node }) };
      }
      if (rp2350Loaded()) {
        const node = rp2350Contract({ ...opts, network, pullUps });   // (a Pico 2 W's network, as the Pico W's)
        return { node, terminal: replOf({ node }) };
      }
      const note = `its MicroPython behavioural: MicroPython's firmware for the Pico 2 not read (${rp2350Unread ?? 'not loaded'})`;
      const node = new AdapterNode({ make: () => new Rp2350Node({ id: n.id, ...opts, note }), refusal: RP2350_REFUSAL });
      return { node, terminal: terminalView(node) };
    },
    // (its input's pull-up or pull-down on, #6072)
    pull: (node, pin) => !!node.engine?.pulled?.(pin),
  },
  {
    // (a micro:bit v2, #6646: the ESP32's engine with the micro:bit's MicroPython modules; its console a terminal)
    id: 'mcu:nrf52', kind: 'mcu', arch: 'nrf52', saves: MICROBIT_REFUSAL, repl: true,
    fidelity: [{ notes: MICROBIT_FIDELITY }],
    load: (nodes, { esp32 = null } = {}) => prepareEsp32(nodes.map(n => n.id), { backend: esp32 }),
    create(n, ctx) {
      // (the run's micro:bits share one air, their radio's, #6646's phase 3)
      const air = ctx.air ??= new RadioAir();
      const node = new AdapterNode({ make: () => new MicrobitNode({ id: n.id, board: n.board, program: program(n, ctx), files: program(n, ctx)?.files, air }), refusal: MICROBIT_REFUSAL });
      return { node, terminal: terminalView(node) };
    },
  },
  {
    // (an Arduino Nano 33 BLE Rev2, #10124: the ESP32's node with MicroPython's nrf port's machine)
    id: 'mcu:nrf52840', kind: 'mcu', arch: 'nrf52840', saves: NANO33_REFUSAL, repl: true,
    fidelity: [{ notes: NRF52840_FIDELITY }],
    load: (nodes, { esp32 = null } = {}) => prepareEsp32(nodes.map(n => n.id), { backend: esp32 }),
    create(n, ctx) {
      const node = new AdapterNode({ make: () => new Esp32Node({ id: n.id, board: n.board, program: program(n, ctx), files: program(n, ctx)?.files }), refusal: NANO33_REFUSAL });
      return { node, terminal: terminalView(node) };
    },
  },
  {
    id: 'circuit', kind: 'circuit', saves: 'replay',
    fidelity: [{ notes: CIRCUIT_FIDELITY }],
    create(n, ctx) {
      const c = ctx.plan.circuits.find(x => x.id === n.id);
      // (its chips of the project's modules run, #7194: their HDL compiled, their drawings by their engines)
      const runner = c.chips ? chipRunner(c.chips) : null;
      return { node: new AdapterNode({ make: () => new CircuitNode({ model: c.model, pins: c.pins, runner, clocks: c.clocks, still: c.still }), fidelity: CIRCUIT_FIDELITY }), terminal: null };
    },
  },
  {
    // (an MQTT broker, #5500: a pin pair for each client its links join; its traffic's view, a terminal's)
    id: 'broker', kind: 'broker', saves: 'replay',
    fidelity: [{ notes: BROKER_FIDELITY }],
    create(n, ctx) {
      const clients = ctx.sys.links.filter(l => l.kind === 'mqtt').map(l => [linkEnd(l.a), linkEnd(l.b)]).filter(es => es.some(e => e?.node === n.id)).map(es => es.find(e => e?.node !== n.id)?.node).filter(Boolean);
      const node = new AdapterNode({ make: () => new BrokerNode({ clients }) });
      return { node, terminal: terminalView(node) };
    },
  },
  {
    id: 'terminal', kind: 'terminal', saves: 'replay',
    fidelity: [{ notes: TERMINAL_FIDELITY }],
    create(n) {
      const u = n.interfaces.find(f => f.kind === 'uart');
      const node = new AdapterNode({ make: () => new TerminalNode({ baud: u?.baud ?? 9600, frame: u?.frame ?? '8N1' }), fidelity: TERMINAL_FIDELITY });
      return { node, terminal: terminalView(node) };
    },
  },
  { id: 'design', kind: 'design', create: null, why: 'a design is no device of the run: its project simulates it' },
  {
    // (a Zynq FPGA node's PS, its program in a Worker of its own, #4689: the plan's ps entry, its FPGA node `node`)
    id: 'zynq-ps', run: true, saves: PS_REFUSAL,
    fidelity: [{ name: 'Its processing system (PS)', notes: PS_FIDELITY }],
    create(q, ctx) {
      const n = ctx.sys.nodes.find(x => x.id === q.node);
      return { node: new AdapterNode({ make: () => new ZynqPsNode({ id: q.id, ps: nodePs(n), program: ctx.firmware?.[q.id], pl: psPl(q, ctx), emio: q.emio ?? [] }), refusal: PS_REFUSAL }), terminal: null };
    },
  },
  {
    // (the same PS, its compiled program run instruction by instruction, #4690: the plan's ps entry with `engine: 'arm'`)
    id: 'zynq-ps-arm', run: true, saves: 'replay',
    fidelity: [{ name: 'Its processing system (PS), its program compiled', notes: PS_ARM_FIDELITY }],
    create(q, ctx) {
      const n = ctx.sys.nodes.find(x => x.id === q.node);
      return { node: new AdapterNode({ make: () => new ZynqPsArmNode({ id: q.id, ps: nodePs(n), program: ctx.firmware?.[q.id], pl: psPl(q, ctx), emio: q.emio ?? [] }), fidelity: PS_ARM_FIDELITY }), terminal: null };
    },
  },
  {
    // (a processor board's USB serial port, #5885: the plan's usb entry)
    id: 'usb-terminal', run: true, saves: 'replay',
    fidelity: [{ notes: TERMINAL_FIDELITY }],
    create(u) {
      const node = new AdapterNode({ make: () => new TerminalNode({ baud: u.baud, frame: u.frame }), fidelity: TERMINAL_FIDELITY });
      return { node, terminal: terminalView(node) };
    },
  },
  {
    // (a device set to real, #9248: its board on a serial port, or its firmware in a QEMU, #9773: core/bench-real.js; the run's one wall clock)
    id: 'real', run: true, saves: EXTERNAL_REFUSAL,
    fidelity: [{ name: 'Its real firmware, in QEMU', when: n => !!n.qemu, on: b => !!b?.qemu, notes: ESP32_QEMU_FIDELITY }],   // (an ESP32 in QEMU's; the board itself, no emulation of it: no note, #5499)
    create(n, ctx) {
      const channel = ctx.real?.[n.id], p = ctx.plan.real.find(x => x.id === n.id);
      if (!channel) throw new Error(`${n.id}: its real board is not connected`);
      const node = externalContract({ baud: p.baud, frame: p.frame, volts: vio(n), fidelity: engineNotes(nodeKind('real'), n), channel, clock: ctx.clock ??= new RealTimeClock() });
      channel.join?.(node.engine);
      return { node, terminal: null };
    },
  },
];

const BY_ID = new Map(NODE_KIND_LIST.map(k => [k.id, k]));

/** A kind by its id ('fpga', 'mcu:avr', 'zynq-ps'…), or null. */
export const nodeKind = id => BY_ID.get(id) ?? null;

/** A System document node's kind (NODE_KIND_LIST's): an error for a kind or a microcontroller's architecture of none. */
export function nodeKindOf(n) {
  if (n?.real) return NODE_KIND_LIST.find(k => k.id === 'real');
  const docKinds = NODE_KIND_LIST.filter(k => !k.run && k.kind === n?.kind);
  if (!docKinds.length) throw new Error(`${n?.id}: a device of no kind Silinx knows ('${n?.kind}')`);
  if (!docKinds.some(k => k.arch)) return docKinds[0];
  const arch = nodeArch(n), k = docKinds.find(x => x.arch === arch);
  if (!k) throw new Error(`${n.id}: no simulation of the board '${n.board}'${arch ? ` (its architecture ${arch})` : ''}`);
  return k;
}

// (a kind's notes that are of the node `n`'s board)
const notesOf = (k, n) => (k.fidelity ?? []).filter(f => f.on?.(nodeMcuBoard(n)) ?? true);
const engineNotes = (k, n) => { const l = notesOf(k, n); return (l.find(f => f.when?.(n)) ?? l.find(f => !f.when))?.notes ?? []; };

/** The notes of the engine each device of the System `sys` runs on, before a run (check_drawing's on the bench): { id:
 *  notes }, a Zynq's PS with a program one of its own; a node of no kind left out. */
export function systemFidelity(sys) {
  const out = {};
  for (const n of sys.nodes) {
    try { out[n.id] = engineNotes(nodeKindOf(n), n); } catch { continue; }
    if (n.ps && !n.real && nodePs(n)) out[psNodeId(n.id)] = engineNotes(nodeKind(n.psEngine === 'arm' ? 'zynq-ps-arm' : 'zynq-ps'), n);
  }
  return out;
}

/** What the bench has of each board with a processing system (a Zynq's), by its id: its own parts (#5499), whole in its Part
 *  Info alone, its engines' notes apart. A new one's go here with it (test/i18n-fidelity.test.js: a board with none fails). */
const PL_IO = 'its LEDs, RGB LEDs, switches and buttons on the programmable logic, and its Pmods\' and headers\' pins as Silinx has them';
export const PS_BOARD_FIDELITY = {
  'zybo-z7': [
    { kind: 'models', text: PL_IO },
    { kind: 'models', text: 'its processing system\'s LED LD4, a pin of the run, not lit on the board\'s drawing' },
    { kind: 'omits', text: 'its processing system\'s buttons BTN4 and BTN5 and its Pmod JF, its HDMI ports, its audio codec, its analog inputs, its camera connector, Ethernet, USB host, the microSD card, the DDR memory and the QSPI flash' },
  ],
  'arty-z7': [
    { kind: 'models', text: PL_IO },
    { kind: 'omits', text: 'its HDMI ports, its audio output, its analog inputs, Ethernet, USB host, the microSD card, the DDR memory and the QSPI flash' },
  ],
  'pynq-z1': [
    { kind: 'models', text: PL_IO },
    { kind: 'omits', text: 'its HDMI ports, its microphone, its audio output, its analog inputs, Ethernet, USB host, the microSD card, the DDR memory and the QSPI flash' },
  ],
  'pynq-z2': [
    { kind: 'models', text: PL_IO },
    { kind: 'omits', text: 'its HDMI ports, its audio codec, its analog inputs, Ethernet, USB host, the microSD card, the DDR memory and the QSPI flash' },
  ],
  'cora-z7': [
    { kind: 'models', text: 'its two RGB LEDs and its two buttons on the programmable logic, and its Pmods\' and headers\' pins as Silinx has them' },
    { kind: 'omits', text: 'its unloaded header J1, its analog inputs, Ethernet, USB host, the microSD card and the DDR memory' },
  ],
};

/** The same of a processor board, by its id (#10123): what the bench has of the board itself, its engine's notes apart. */
export const MCU_BOARD_FIDELITY = {
  'esp32-devkit-v1': [
    { kind: 'models', text: 'its pins by their GPIO\'s number (D23 is GPIO23, VP GPIO36, RX2 GPIO16), its LED (GPIO2, on at 1), and MicroPython\'s generic build for its chip' },
    { kind: 'approximates', text: 'its size and its parts\' places, measured on a photograph of one board; its rows are 25.4 mm apart, some copies\' 22.86 mm' },
    { kind: 'omits', text: 'its EN and BOOT buttons and its EN pin, its pull-ups on GPIO5 and TX0 and its pull-down on GPIO2, its power LED and its antenna' },
  ],
  'xiao-esp32c3': [
    { kind: 'models', text: 'its pads D0 to D10, by their GPIO\'s number; in MicroPython by their name on the board too, with its default pins for this board' },
    { kind: 'omits', text: 'its BOOT and RESET buttons, its charge LED, its battery\'s charger and pads, the JTAG pads under it and its antenna' },
  ],
  'xiao-esp32s3': [
    { kind: 'models', text: 'its pads D0 to D10, by their GPIO\'s number or by their name on the board, its LED (GPIO21, on at 0), and MicroPython\'s default pins for this board' },
    { kind: 'omits', text: 'its BOOT and RESET buttons, its charge LED, its battery\'s charger and pads, the pads under it, its antenna, its PSRAM and its expansion connector (the Sense board\'s camera, microphone and microSD card)' },
  ],
  'esp32c3-supermini': [
    { kind: 'models', text: 'its pads by their GPIO\'s number, its LED (GPIO8, on at 0), and MicroPython\'s generic build for its chip, its console on GPIO21 and GPIO20 too' },
    { kind: 'omits', text: 'its BOOT and RST buttons, its pull-ups on GPIO2, GPIO8 and GPIO9, its power LED and its antenna' },
  ],
  'nano-esp32': [
    { kind: 'models', text: 'its pins by their GPIO\'s number or by their name on the board (Pin(\'D2\'), Pin(\'A0\')), its LED on D13 (GPIO48, on at 1), and MicroPython\'s default pins for this board' },
    { kind: 'omits', text: 'its RGB LED (GPIO46, GPIO0, GPIO45), its reset button and RST pin, VIN, its flash and PSRAM, its antenna and the test points under it' },
  ],
  'd1-mini': [
    { kind: 'models', text: 'its pins by their GPIO\'s number, its LED (GPIO2, on at 0) and its analog input A0, 0 to 3.2 V' },
    { kind: 'omits', text: 'its RST button and pin, its I²C connector and its antenna' },
  ],
  'nodemcu-v1': [
    { kind: 'models', text: 'its pins by their GPIO\'s number (D1 is GPIO5), its module\'s LED (GPIO2, on at 0) and its analog input A0, 0 to 3.2 V' },
    { kind: 'omits', text: 'its second LED (GPIO16), its RST and FLASH buttons, its RST and EN pins, its flash\'s pins (SD0 to SD3, CMD, CLK) and its antenna' },
  ],
  'nano-33-ble': [
    { kind: 'models', text: 'its pins by the names on the board (Pin(\'D2\'), Pin(\'A0\')) and its LED on D13 (on at 1), its 5V pin not connected, as it is made' },
    { kind: 'omits', text: 'its motion sensors (BMI270, BMM150), its RGB LED, its reset button and RST pins, AREF, VIN and its VUSB pads' },
  ],
};

/** The engines that simulate the part of definition `d` (a board, a device's own chip, an instrument): [{ name (null: its
 *  only one), notes }], a Zynq board's PS's too, a QEMU's of a board that has one (#9773), then the board's own parts (PS_BOARD_FIDELITY, MCU_BOARD_FIDELITY); [] for a part that is no device, or of no kind simulated. */
export function partFidelity(d) {
  const kind = partNodeKind({}, d);
  if (!kind) return [];
  const n = { id: 'n', kind, board: d.board ?? null };
  let k;
  try { k = nodeKindOf(n); } catch { return []; }
  const own = PS_BOARD_FIDELITY[n.board] ?? MCU_BOARD_FIDELITY[n.board];
  const engines = [...notesOf(k, n), ...(nodePs(n) ? ['zynq-ps', 'zynq-ps-arm'].flatMap(id => nodeKind(id).fidelity) : []), ...notesOf(nodeKind('real'), n), ...(own ? [{ name: 'The board', notes: own }] : [])];
  return engines.map(f => ({ name: engines.length > 1 ? f.name ?? null : null, notes: f.notes }));
}

/** The engines of the System `sys`'s nodes loaded or made here, each kind's `load` with its nodes, in the kinds' order
 *  (`esp32`: an ESP32's back end forced, 'worker' or 'jspi'). A node of no kind is skipped: its build says why. */
export async function loadKinds(sys, { esp32 = null } = {}) {
  const ofKind = new Map();
  for (const n of sys.nodes) {
    let k = null;
    try { k = nodeKindOf(n); } catch { continue; }
    if (k.load) ofKind.set(k, [...(ofKind.get(k) ?? []), n]);
  }
  for (const k of NODE_KIND_LIST) if (ofKind.has(k)) await k.load(ofKind.get(k), { esp32 });
}

/** A document node made a node of the run: { node, terminal } (its kind's create); an error for a kind not simulated. */
export function createNode(n, ctx) {
  const k = nodeKindOf(n);
  if (!k.create) throw new Error(`${n.id}: ${k.why}`);
  return k.create(n, ctx);
}
