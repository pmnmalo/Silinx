// A use of what a device's engine leaves out, said once a run (#5499): the Arduino's (core/bench-sim-avr-omits.js), the
// Pico's (core/bench-sim-rp2040-omits.js; a thread of MicroPython's on core 1, on its firmware), the PIC16F877A's
// (packages/silinx-pic24/src/pic16/omits.js), the PIC24's SPI and I²C slave modes, the MSP430FR2433's CRC and LPMx.5, an
// MQTT client's requests, an FPGA's second clock; the exact warnings, each once, and none for a use that is simulated.
// The notes as a run says them (core/bench-fidelity.js) and by kind of device (core/bench-kinds.js).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { AvrNode, AVR_FIDELITY, loadAvr8js } from '../core/bench-sim-avr.js';
import { watchOmitted } from '../core/bench-sim-rp2040-omits.js';
import { rp2040Contract, loadRp2040, RP2040_FIDELITY, CIRCUITPYTHON_FIDELITY } from '../core/bench-sim-rp2040.js';
import { RP2040_C_FIDELITY } from '../core/bench-sim-rp2040-c.js';
import { ESP32_FIDELITY } from '../core/bench-sim-esp32.js';
import { ESP32_QEMU_FIDELITY } from '../core/bench-realtime.js';
import { ESP32C3_FIDELITY } from '../core/bench-sim-esp32c3.js';
import { COMPILED_FIDELITY } from '../core/bench-sim-compiled.js';
import { PS_FIDELITY } from '../core/bench-sim-zynq.js';
import { BrokerNode } from '../core/bench-mqtt.js';
import { undrivenClocks } from '../core/bench-build.js';
import { systemFidelity, partFidelity, nodeKindOf } from '../core/bench-kinds.js';
import { loadDspic33 } from '../core/bench-sim-dspic33.js';
import { loadPic32 } from '../core/bench-sim-pic32.js';
import { loadRp2350 } from '../core/bench-sim-rp2350-emu.js';
import { MCU_BOARDS, mcuBoard } from '../core/bench-doc.js';
import { SystemSim } from '../core/bench-sim.js';
import { withRealDevices } from '../core/bench-real.js';
import { fidelityLines } from '../core/bench-fidelity.js';
import { partDef } from '../core/circuit-parts.js';
import { BOARDS } from '../core/boards.js';
import { resolveBoard } from '../core/devices.js';
import { Pic16f877a } from '../packages/silinx-pic24/src/pic16/index.js';
import { op, texts, R } from './pic24-pic16-lib.mjs';
import { deviceWith } from './pic24-lib.mjs';
import { FR2433, G2553, cpuWith } from './msp430-lib.mjs';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
await import('../server/rp2040-firmware.js');
before(() => loadAvr8js());

// (rp2040js's own log, a line each time the waiting program reads the FIFO: not kept)
const quiet = (mcu) => { mcu.logger = { debug() {}, info() {}, warn() {}, error() {} }; return mcu; };
const avr = () => new AvrNode({ firmware: { name: 'x.hex', program: new Uint16Array(0x4000) } });
const said = (node) => node.log.map((m) => `${m.kind}: ${m.text}`);

test('#5499 an Arduino: the SPI and the TWI as a peripheral, the analog comparator, timer 2\'s crystal: each said once', () => {
  const n = avr(), w = (a, v) => n.cpu.writeData(a, v);
  for (let i = 0; i < 2; i++) { w(0x4c, 0x40); w(0xba, 0x10); w(0xbc, 0x45); w(0x50, 0x08); w(0xb6, 0x20); }
  assert.deepEqual(said(n), [
    'warning: the SPI as a peripheral (SPCR\'s MSTR 0) is not simulated: it answers no master',
    'warning: the TWI (I²C) as a peripheral (its address in TWAR) is not simulated: it answers no master',
    'warning: the analog comparator is not simulated: its output (ACSR\'s ACO) stays 0, with no interrupt',
    'warning: timer 2\'s own crystal (ASSR\'s AS2) is not simulated: the timer goes on with the CPU\'s clock']);
});

test('#5499 an Arduino: a master\'s SPI and TWI (Wire.begin() sets TWEA), the comparator turned off: nothing said; its output polled, said', () => {
  const n = avr(), w = (a, v) => n.cpu.writeData(a, v);
  w(0x4c, 0x50); w(0xbc, 0x45); w(0xba, 0); w(0xb6, 0); w(0x7b, 0);
  // (ACSR |= _BV(ACD): read, then written)
  for (let i = 0; i < 3; i++) w(0x50, n.cpu.readData(0x50) | 0x80);
  assert.deepEqual(said(n), []);
  assert.deepEqual([n.cpu.data[0x4c], n.cpu.data[0x50]], [0x50, 0x80], 'its registers hold what is written');
  n.cpu.readData(0x50); n.cpu.readData(0x50);
  assert.deepEqual(said(n), ['warning: the analog comparator is not simulated: its output (ACSR\'s ACO) stays 0, with no interrupt']);
});

test('#5499 a Pico: SPI and I²C as a peripheral, core 1, a C program\'s USB: each once; the masters\' set-up, nothing', async () => {
  const { RP2040 } = await import('rp2040js');
  const make = (runtime) => { const n = { mcu: quiet(new RP2040()), log: [], time: 0, runtime }; watchOmitted(n); return n; };
  const uses = (n) => { for (let i = 0; i < 2; i++) { for (const [a, v] of [[0x4003c004, 6], [0x40048000, 0x80], [0xd0000054, 1], [0x50110040, 1]]) n.mcu.writeUint32(a, v); } };
  const all = ['warning: SPI0 as a peripheral (SSPCR1\'s MS) is not simulated: it answers no master',
    'warning: I2C1 as a peripheral (IC_CON\'s MASTER_MODE and IC_SLAVE_DISABLE) is not simulated: it answers no master',
    'warning: the second core is not simulated: a program that starts it (_thread, multicore_launch_core1) waits for it for ever',
    'warning: the USB port of a C program is not simulated: no computer is connected to it'];
  const c = make('c'), py = make('micropython'), master = make('c');
  uses(c); uses(py);
  assert.deepEqual(said(c), all);
  assert.deepEqual(said(py), all.slice(0, 3), 'MicroPython\'s USB is its console\'s');
  for (const [a, v] of [[0x4003c004, 2], [0x40044000, 0x65], [0x40010004, 1 << 16], [0x40010004, 0]]) master.mcu.writeUint32(a, v);
  assert.deepEqual(said(master), []);
});

test('#5499 a Pico\'s MicroPython: _thread.start_new_thread said; the REPL\'s soft reset (Ctrl-D) not', async () => {
  await loadRp2040(['micropython']);
  const make = (data) => { const n = rp2040Contract({ program: { name: 'pico/main.py', data } }); quiet(n.engine.mcu); return n; };
  const two = make('import _thread\n_thread.start_new_thread(lambda: None, ())\n');
  // (run until it says it, then on a little: once)
  const heard = [];
  let t = 0;
  while (!heard.length && t < 400e9) { two.run(t += 5e9); heard.push(...two.messages()); }
  two.run(t + 5e9);
  heard.push(...two.messages());
  assert.deepEqual(heard.map((m) => m.text), ['the second core is not simulated: a program that starts it (_thread, multicore_launch_core1) waits for it for ever']);
  const one = make('print("hello")\n');
  one.run(400e9);
  one.engine.send([4]);
  one.run(700e9);
  assert.deepEqual(one.messages().map((m) => m.text), []);
});

test('#5499 a PIC16F877A: each peripheral not emulated said once when it is turned on; its reset and its pins made digital, nothing', () => {
  const program = Array.from({ length: 0x2000 }, () => op('NOP')), mcu = new Pic16f877a({ program, config: 0x3f3a });
  const w = (name, v) => mcu.cpu.wr(R[name], v);
  // (a usual start: the comparators off, PORTD a port; the A/D converter, the I²C master and a PWM, emulated, turned on)
  w('CMCON', 0x07); w('TRISE', 0x07); w('ADCON0', 0x81); w('CCP1CON', 0x0c); w('SSPCON', 0x28); w('T1CON', 0x01); w('T1CON', 0xfe); w('CVRCON', 0);
  assert.deepEqual(texts(mcu.cpu), []);
  for (let i = 0; i < 2; i++) for (const [r, v] of [['CCP1CON', 0x05], ['CCP2CON', 0x08], ['SSPCON', 0x20], ['EECON1', 0x81], ['CMCON', 0x02], ['CVRCON', 0x80], ['TRISE', 0x17], ['T1CON', 0x0b]]) w(r, v);
  assert.deepEqual(texts(mcu.cpu), [
    'warning: CCP1 in the capture mode (CCP1M 0101) is not emulated: RC2 stays a port',
    'warning: CCP2 in the compare mode (CCP2M 1000) is not emulated: RC1 stays a port',
    'warning: the MSSP as SPI (SSPM 0000) is not emulated: RC3, RC4 and RC5 stay ports',
    'warning: the program memory\'s access (EECON1\'s RD and WR with EEPGD 1) is not emulated: nothing is read or written',
    'warning: the comparators (CMCON\'s CM) are not emulated: their outputs stay 0',
    'warning: the comparators\' voltage reference (CVRCON\'s CVREN) is not emulated',
    'warning: the Parallel Slave Port (TRISE\'s PSPMODE) is not emulated: PORTD and PORTE stay ports',
    'warning: Timer1\'s own crystal (T1CON\'s T1OSCEN) is not emulated: its clock is RC1\'s level, given from outside']);
  assert.equal(mcu.get('ADCON0'), 0x81, 'its registers hold what is written');
});

test('#5499 a PIC24\'s SPI and I²C slave modes said once; a master\'s set-up, nothing', async () => {
  const { cpu } = await deviceWith(['bra $'], { config: { FWDT: 0xffff9f }, fcy: 16e6 });
  cpu.wr(0x03f4, 0x8020, 0); cpu.wr(0x049a, 0x8000, 0);
  assert.deepEqual(texts(cpu), []);
  cpu.wr(0x03f4, 0, 0);
  for (let i = 0; i < 2; i++) { cpu.wr(0x03f4, 0x8000, 0); cpu.wr(0x049a + 6, 0x50, 0); }
  assert.deepEqual(texts(cpu).map((x) => x.replace(/^(warning: )(SPI1|I2C1)/, '$1$2')), [
    'warning: SPI1: the slave mode (SPIxCON1L\'s MSTEN 0) is not emulated: it shifts nothing',
    'warning: I2C1: the slave mode (its address in I2CxADD) is not emulated: it answers no master']);
});

test('#5499 an MSP430FR2433\'s CRC and LPMx.5 said once, their registers read back; the G2553 has neither', () => {
  const { cpu } = cpuWith(FR2433, '\tjmp $');
  for (let i = 0; i < 2; i++) { cpu.bus.write16(0x01c4, 0xffff); cpu.bus.write16(0x0120, 0xa510); }
  assert.deepEqual(cpu.log, ['the CRC module (CRCDI, CRCINIRES) is not emulated: no checksum is computed',
    'LPM3.5 and LPM4.5 (PMMCTL0\'s PMMREGOFF) are not emulated: the device goes into LPM3 or LPM4']);
  assert.equal(cpu.bus.read16(0x01c4), 0xffff);
  const { cpu: g } = cpuWith(G2553, '\tjmp $');
  assert.deepEqual([g.device.crc, g.device.pmmctl0], [undefined, undefined]);
});

test('#5499 an MQTT client that asks for what the broker leaves out: each thing said once a client, the message done without it', () => {
  const b = new BrokerNode({ clients: ['a', 'b'] });
  const say = (c, m) => { b.setPin(`rx_${c}`, m); return b.advanceTo(b.now); };
  say('a', { type: 'connect', client: 'a', asks: ['authentication', 'a last will'] });
  say('a', { type: 'publish', topic: 't', payload: '1', retain: false, asks: ['QoS 1'] });
  say('a', { type: 'publish', topic: 't', payload: '2', retain: false, asks: ['QoS 1'] });
  say('b', { type: 'connect', client: 'b' });
  assert.deepEqual(b.messages().map((m) => `${m.kind}: ${m.text}`), ['authentication', 'a last will', 'QoS 1'].map((x) => `warning: MQTT: a asks for ${x}, which the broker does not simulate: done without it`));
});

test('#5499 an FPGA\'s other clock inputs: on a pin of another clock of its board; its main one, a button\'s and a bus\'s not', () => {
  const b = BOARDS.map((x) => resolveBoard(x.id)).find((r) => (r?.resources ?? []).filter((x) => x.group === 'Clock' && x.dir === 'in').length > 1);
  const [c1, c2] = b.resources.filter((x) => x.group === 'Clock' && x.dir === 'in').map((x) => x.pins[0]);
  const node = { board: b.board?.id ?? b.id, pins: { clk: c1, clk2: c2 } }, ports = [{ name: 'clk', dir: 'in' }, { name: 'clk2', dir: 'in' }, { name: 'btn', dir: 'in' }, { name: 'q', dir: 'out' }];
  assert.deepEqual(undrivenClocks(node, ports, 'clk'), ['clk2']);
  assert.deepEqual(undrivenClocks({ ...node, pins: { clk: c1 } }, ports, 'clk'), []);
  assert.deepEqual(undrivenClocks({ pins: {} }, ports), []);
});

test('#5499 the notes by kind: a node\'s by the engine it runs on, a part\'s every one; the lines of a run', () => {
  const sys = { nodes: [{ id: 'uno', kind: 'mcu', board: 'arduino-uno' }, { id: 'nano', kind: 'mcu', board: 'arduino-nano' }, { id: 'mp', kind: 'mcu', board: 'pico' }, { id: 'cp', kind: 'mcu', board: 'pico', runtime: 'circuitpython' },
    { id: 'c', kind: 'mcu', board: 'pico', lang: 'c' }, { id: 'f', kind: 'fpga', board: 'basys2' }, { id: 'term', kind: 'terminal' }, { id: 'odd', kind: 'mcu', board: 'none' }] };
  const by = systemFidelity(sys);
  assert.deepEqual([by.uno, by.mp, by.cp, by.c, by.f, 'odd' in by], [AVR_FIDELITY, RP2040_FIDELITY, CIRCUITPYTHON_FIDELITY, RP2040_C_FIDELITY, COMPILED_FIDELITY, false]);
  // (a real board on the bench, #9248: nothing emulates it)
  assert.deepEqual(fidelityLines(systemFidelity(withRealDevices(sys, ['uno', 'mp']))).map((l) => l.ids), [['nano'], ['cp'], ['c'], ['f']]);
  const lines = fidelityLines(by);
  assert.deepEqual(lines.map((l) => l.ids), [['uno', 'nano'], ['mp'], ['cp'], ['c'], ['f']], 'one line an engine, none for a terminal');
  assert.equal(lines.at(-1).text, 'f: not simulated: the gates\' and wires\' delays; clocks other than the main one.');
  assert.deepEqual(fidelityLines({ a: [{ kind: 'omits', text: 'x' }, { kind: 'models', text: 'm' }, { kind: 'omits', text: 'y' }] }), [{ ids: ['a'], omits: ['x', 'y'], text: 'a: not simulated: x · y.' }]);
  assert.deepEqual(fidelityLines(undefined), []);
  assert.deepEqual(partFidelity(partDef('pico')).map((f) => f.name), ['MicroPython', 'CircuitPython', 'C']);
  assert.deepEqual(partFidelity(partDef('arduino-uno')), [{ name: null, notes: AVR_FIDELITY }]);
  // (#9232: an ESP32-C3's C on its own engine; the ESP32 and the S3, of the same kind, MicroPython's alone)
  const c3 = { id: 'c3', kind: 'mcu', board: 'esp32-c3-devkitm' };
  assert.deepEqual(systemFidelity({ nodes: [{ ...c3, lang: 'c' }, { ...c3, id: 'py' }] }), { c3: ESP32C3_FIDELITY, py: ESP32_FIDELITY });
  assert.deepEqual(partFidelity(partDef('esp32-c3-devkitm')), [{ name: 'MicroPython', notes: ESP32_FIDELITY }, { name: 'C', notes: ESP32C3_FIDELITY }, { name: 'Its real firmware, in QEMU', notes: ESP32_QEMU_FIDELITY }]);
  assert.deepEqual(partFidelity(partDef('esp32-s3-devkitc')), [{ name: null, notes: ESP32_FIDELITY }]);
  // (the DevKitC's real firmware in QEMU beside it, #9773)
  assert.deepEqual(partFidelity(partDef('esp32-devkitc')), [{ name: 'MicroPython', notes: ESP32_FIDELITY }, { name: 'Its real firmware, in QEMU', notes: ESP32_QEMU_FIDELITY }]);
  assert.deepEqual(partFidelity(partDef('7400')), []);
  assert.ok(partFidelity(partDef('fpga-zybo')).some((f) => f.notes === PS_FIDELITY) || !partDef('fpga-zybo'));
});

// (each processor board's engine as a run has it, no program built: its firmware none, or a Python program of nothing; an
// ESP32's and a micro:bit's, made in a Worker, in test/mcp-system-esp32.test.js, a Nano 33 BLE's in test/mcp-nano-33-ble.test.js)
test('#10220 a run says what every processor board\'s engine leaves out, as Check Bench does: none dropped by the scheduler', async () => {
  await loadRp2040(['micropython', 'circuitpython']);
  await loadRp2350(['micropython', 'circuitpython']);
  await loadDspic33();
  await loadPic32();
  const nodes = MCU_BOARDS.filter((b) => !['esp32', 'nrf52', 'nrf52840'].includes(b.arch)).flatMap((b) => {
    const n = { id: b.id, kind: 'mcu', board: b.id, interfaces: [] };
    return /^rp2/.test(b.arch) ? [n, { ...n, id: `${b.id}-cp`, runtime: 'circuitpython' }, ...(b.arch === 'rp2040' ? [{ ...n, id: `${b.id}-c`, lang: 'c' }] : [])] : [n];
  });
  assert.deepEqual([...new Set(nodes.map((n) => mcuBoard(n.board).arch))].sort(), ['avr', 'dspic33', 'msp430', 'pic16', 'pic24', 'pic32', 'ra4m1', 'rp2040', 'rp2350', 'stm32']);
  const sim = new SystemSim();
  for (const n of nodes) {
    const python = /^rp2/.test(mcuBoard(n.board).arch) && n.lang !== 'c';
    sim.addNode(n.id, nodeKindOf(n).create(n, { firmware: python ? { [n.id]: { name: `${n.id}/main.py`, data: '' } } : {}, sys: { nodes, links: [] } }).node);
  }
  const run = Object.fromEntries([...sim.nodes].map(([id, a]) => [id, a.fidelity])), check = systemFidelity({ nodes });
  for (const n of nodes) {
    assert.deepEqual(run[n.id], check[n.id], n.id);
    assert.ok(fidelityLines({ [n.id]: run[n.id] })[0]?.text.startsWith(`${n.id}: not simulated: `), `${n.id}'s line`);
  }
  assert.deepEqual(fidelityLines(run), fidelityLines(check));
});
