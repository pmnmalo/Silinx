// A processor board's USB serial port as a terminal (#5885, core/system-usb-serial.js) and its header pins as inputs
// (core/system-emu-pins.js): which boards have one (an Arduino's Serial, the Explorer's USB-UART; a Pico's and an ESP32's
// console their REPL's), none while a link takes the UART or another wire its pins, nor in a System of several nodes (but a single device project's board with its shield, #6172), its baud and frame the node's UART's
// when declared; its terminal in the plan and the built System, an echo firmware's bytes through it; its caption, its
// real board's peer; the header pins no wire uses, held at 0 or 1 or floating, read by the firmware (D2 copied on D7)
// and shown as held.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usbSerialOf, usbSerialPlan, isUsbTerminal, usbCaption } from '../core/system-usb-serial.js';
import { headerInputs, pinLevel } from '../core/system-emu-pins.js';
import { systemPlan, buildSystem } from '../core/system-build.js';
import { loadAvr8js } from '../core/system-sim-avr.js';
import { systemReport, termCaption } from '../core/system-run.js';
import { emulationBoards, watchBoards, boardStates, setBoardInput } from '../core/system-emu.js';
import { terminalPeer } from '../core/serial-line.js';
import { intelHex, echoProgram } from './avr-asm.mjs';

const mcu = (id, board, extra = {}) => ({ id, kind: 'mcu', board, firmware: `${id}/fw.hex`, interfaces: [], x: 0, y: 0, ...extra });
const sysOf = (nodes, links = []) => ({ format: 'silinx-system', version: 2, name: 's', nodes, links });

test('#5885 the boards with a USB serial port: the Uno\'s and the Nano\'s Serial, the Explorer\'s UART; none on a Pico, an ESP32, an FPGA', () => {
  const s = sysOf([mcu('uno', 'arduino-uno'), mcu('nano', 'arduino-nano'), mcu('pic', 'explorer-1632'), mcu('pico', 'pico'), mcu('esp', 'esp32-devkitc'), { id: 'f', kind: 'fpga', interfaces: [] }]);
  assert.deepEqual(s.nodes.map(n => usbSerialOf(s, n)), [
    { id: 'uno.usb', node: 'uno', uart: 'Serial', tx: 'D1', rx: 'D0', baud: 9600, frame: '8N1' },
    { id: 'nano.usb', node: 'nano', uart: 'Serial', tx: 'D1', rx: 'D0', baud: 9600, frame: '8N1' },
    { id: 'pic.usb', node: 'pic', uart: 'UART', tx: 'RF5', rx: 'RF4', baud: 9600, frame: '8N1' }, null, null, null]);
  assert.equal(usbSerialOf(s, null), null);
  assert.deepEqual([isUsbTerminal('uno.usb'), isUsbTerminal('uno.repl'), isUsbTerminal('usb')], [true, false, false]);
});

test('#5885 its baud and frame the node\'s UART\'s when it declares one unlinked; none while a link takes the UART', () => {
  const f = { name: 'Serial', kind: 'uart', baud: 115200, frame: '8E1' };
  const s = sysOf([mcu('uno', 'arduino-uno', { interfaces: [f] }), { id: 't', kind: 'terminal', interfaces: [{ name: 'uart', kind: 'uart', baud: 115200, frame: '8E1' }] }]);
  assert.deepEqual(usbSerialOf(s, s.nodes[0]), { id: 'uno.usb', node: 'uno', uart: 'Serial', tx: 'D1', rx: 'D0', baud: 115200, frame: '8E1' });
  assert.equal(usbCaption(usbSerialOf(s, s.nodes[0])), 'uno · Serial (USB) · 115200 8E1');
  const linked = { ...s, links: [{ id: 'l1', kind: 'uart', a: 't.uart', b: 'uno.Serial' }] };
  assert.equal(usbSerialOf(linked, linked.nodes[0]), null);
  assert.deepEqual(systemPlan(linked).usb, []);
});

test('#5885 the plan: its terminal\'s two wires; none when a wire or a held pin uses D0 or D1 (a shield\'s, a GPIO link\'s), nor with other nodes', () => {
  const s = sysOf([mcu('uno', 'arduino-uno')]);
  const plan = systemPlan(s);
  assert.deepEqual([plan.errors, plan.usb.map(u => u.id), plan.wires, plan.idle], [[], ['uno.usb'], [
    { name: 'uno_usb_rx', kind: 'uart', link: 'uno.usb', baud: 9600, frame: '8N1', from: 'uno.D1', to: 'uno_usb.rx' },
    { name: 'uno_usb_tx', kind: 'uart', link: 'uno.usb', baud: 9600, frame: '8N1', from: 'uno_usb.tx', to: 'uno.D0' }], []]);
  for (const w of [{ from: 'shield.x', to: 'uno.D0' }, { from: 'uno.D1', to: 'shield.y' }]) assert.deepEqual(usbSerialPlan(s, [w]), []);
  assert.deepEqual(usbSerialPlan(s, [], ['uno.D0']), []);
  assert.deepEqual(usbSerialPlan(s, [{ from: 'uno.D5', to: 'x.y' }]).map(u => u.id), ['uno.usb']);
  // (a board with other nodes, a System's: none, its outputs as before)
  const two = sysOf([mcu('uno', 'arduino-uno'), mcu('nano', 'arduino-nano')]);
  assert.deepEqual([systemPlan(two).usb, systemPlan(two).wires], [[], []]);
});

test('#6172 a board with its shield (a single device project\'s, #5898): its terminal, unless the shield\'s wires take D0 or D1; none with a third node', () => {
  const shield = { id: 'bench', kind: 'circuit', circuit: 'bench/bench.circ.json', interfaces: [], x: 320, y: 0 };
  for (const [board, id, tx, rx] of [['arduino-uno', 'uno', 'D1', 'D0'], ['arduino-nano', 'nano', 'D1', 'D0']]) {
    const s = sysOf([mcu(id, board), shield]);
    assert.deepEqual(usbSerialPlan(s, []).map(u => [u.id, u.tx, u.rx]), [[`${id}.usb`, tx, rx]], board);
    assert.deepEqual(usbSerialPlan(s, [{ from: `${id}.D5`, to: 'shield.p1' }]).map(u => u.id), [`${id}.usb`], board);
    for (const w of [{ from: 'shield.p1', to: `${id}.${rx}` }, { from: `${id}.${tx}`, to: 'shield.p2' }]) assert.deepEqual(usbSerialPlan(s, [w]), [], board);
  }
  // (the plan of the Uno and its shield, its circuit not read: the circuit's error, the terminal's wires)
  const plan = systemPlan(sysOf([mcu('uno', 'arduino-uno'), shield]));
  assert.deepEqual([plan.errors, plan.usb.map(u => u.id), plan.wires.map(w => w.name)], [['bench: its circuit bench/bench.circ.json not read'], ['uno.usb'], ['uno_usb_rx', 'uno_usb_tx']]);
  // (a third node, a System's; two boards and a circuit: none)
  assert.deepEqual(usbSerialPlan(sysOf([mcu('uno', 'arduino-uno'), shield, { id: 'f', kind: 'fpga', interfaces: [] }]), []), []);
  assert.deepEqual(usbSerialPlan(sysOf([mcu('uno', 'arduino-uno'), mcu('nano', 'arduino-nano'), shield]), []), []);
});

test('#6477 a board on its bench (a bench-only single device project\'s, its bench completed by Add Bench, #6539): its terminal, as with its shield', () => {
  const bench = { id: 'bench', kind: 'circuit', circuit: 'bench/bench.circ.json', bench: true, interfaces: [], x: 0, y: 200 };
  assert.deepEqual(usbSerialPlan(sysOf([mcu('uno', 'arduino-uno'), bench]), []).map(u => u.id), ['uno.usb']);
  // (a System's bench with another board: none)
  assert.deepEqual(usbSerialPlan(sysOf([mcu('uno', 'arduino-uno'), { id: 'f', kind: 'fpga', interfaces: [] }, bench]), []), []);
});

test('#5885 an Arduino\'s echo firmware through its USB serial terminal: its hello, a line typed echoed plus one; its caption, its real board\'s peer', async () => {
  await loadAvr8js();
  const s = sysOf([mcu('uno', 'arduino-uno')]);
  const run = buildSystem(s, systemPlan(s), { firmware: { uno: { name: 'uno/fw.hex', data: intelHex(echoProgram()) } } });
  assert.deepEqual([...run.terminals.keys()], ['uno.usb']);
  run.terminals.get('uno.usb').send([...new TextEncoder().encode('ab')]);
  run.sim.run(20e9);
  const r = systemReport(run);
  assert.deepEqual([r.terminals, r.warnings, r.errors], [{ 'uno.usb': 'Hibc' }, [], []]);
  assert.deepEqual(r.lines, ['Simulate Bench: 20 ms simulated.', 'uno_usb_rx (uno.D1 → uno_usb.rx, 9600 8N1): 4 byte(s), the first at 1.625 µs: "Hibc"',
    'uno_usb_tx (uno_usb.tx → uno.D0, 9600 8N1): 2 byte(s), the first at 0.000 µs: "ab"', 'terminal uno.usb: "Hibc"']);
  assert.equal(termCaption('uno.usb', undefined, s), 'uno · Serial (USB) · 9600 8N1');
  assert.deepEqual(terminalPeer(s, 'uno.usb'), { node: s.nodes[0], link: null });
});

test('#5885 the header pins no wire uses; a control\'s level; D2 held at 0 read by the firmware (copied on D7), let float again', async () => {
  await loadAvr8js();
  const s = sysOf([mcu('uno', 'arduino-uno')]);
  const plan = systemPlan(s);
  const [b] = emulationBoards(s, { plan, netlists: {} });
  assert.deepEqual(b.inputs.map(x => x.pin), ['D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5']);
  assert.deepEqual(headerInputs({ id: 'n' }, { pins: ['A', 'B', 'C'] }, new Set(['n.A']), ['C']), [{ pin: 'B', kind: 'pin' }]);
  assert.deepEqual([pinLevel({ on: true }), pinLevel({}), pinLevel({ value: 0 }), pinLevel({ value: '1' }), pinLevel({ value: 'Z' })], [1, 0, 0, 1, null]);
  assert.throws(() => pinLevel({ value: 'high' }), { message: 'its value: 0, 1 or \'z\' (floating)' });
  const run = buildSystem(s, plan, { firmware: { uno: { name: 'uno/fw.hex', data: intelHex(echoProgram()) } } });
  watchBoards(run.sim, [b]);
  run.sim.run(2e9);
  assert.equal(boardStates(run.sim, [b], 0, 2e9).uno.pins.D7, 1);
  setBoardInput(run.sim, b, 'D2', 0);
  run.sim.run(4e9);
  const held = boardStates(run.sim, [b], 2e9, 4e9).uno;
  assert.deepEqual([held.pinsIn, held.pins.D2, held.pins.D7], [{ D2: 0 }, 0, 0]);
  setBoardInput(run.sim, b, 'D2', null);
  run.sim.run(6e9);
  const free = boardStates(run.sim, [b], 4e9, 6e9).uno;
  assert.deepEqual([free.pinsIn, free.pins.D2, free.pins.D7], [undefined, 1, 1]);
  assert.throws(() => setBoardInput(run.sim, b, 'D0', 1), { message: '\'D0\' is not a switch or a button of uno\'s board' });
});
