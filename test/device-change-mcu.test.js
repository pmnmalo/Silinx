// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Change… a processor board (#7604's second part, core/device-change-mcu.js): the boards it can become (its type's; its
// program in MicroPython, the other types' that run it), its interfaces the new board's of their kind in order (core/
// bench-doc.js MCU_BOARDS' buses, the reference), its MQTT on a board with a network, its cables following, its Python
// firmware, its name its old board's default following the new one; the refusals.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as M from '../core/device-change-mcu.js';
import { mcuBoard } from '../core/bench-doc.js';
import { normalizeCircuit } from '../core/circuit.js';
import * as C from '../core/device-change.js';
import { partPins } from '../core/circuit-parts.js';

const bench = (ex) => normalizeCircuit(JSON.parse(fs.readFileSync(new URL(`../examples/${ex}/bench/bench.circ.json`, import.meta.url), 'utf8')));
const part = (m, label) => m.parts.find((p) => p.label === label);

test('#7604 a processor board\'s targets: its type\'s; a MicroPython program\'s, the other types\' that run it', () => {
  const uno = part(bench('uart-avr'), 'uno'), pico = part(bench('uart-fpga-pico'), 'pico');
  assert.equal(M.isProcessorDevice(uno), true);
  assert.equal(M.isProcessorDevice(part(bench('uart-avr'), 'fpga')), false);
  assert.equal(M.processorLanguage(uno), 'c');
  assert.deepEqual(M.processorTargets(uno, 'c').map((t) => [t.id, t.cross]), [['arduino-nano', false], ['arduino-pro-mini', false], ['arduino-pro-mini-3v3', false], ['arduino-mega', false], ['arduino-leonardo', false], ['pro-micro', false], ['pro-micro-3v3', false], ['chip:atmega328p-pdip28', false]]);   // (its bare chip too, #7675)
  assert.deepEqual(M.processorTargets(pico, 'micropython').map((t) => t.id + (t.cross ? '*' : '')), ['pico-w', 'pico2', 'pico2-w', 'esp32-devkitc*', 'esp32-devkit-v1*', 'esp32-c3-devkitm*', 'esp32-s3-devkitc*', 'xiao-esp32c3*', 'xiao-esp32s3*', 'esp32c3-supermini*', 'nano-esp32*', 'd1-mini*', 'nodemcu-v1*', 'microbit-v2*', 'nano-33-ble*', 'chip:rp2040-qfn56']);
});

test('#7604 its interfaces: the new board\'s of their kind, in order; MQTT on a network\'s; a GPIO\'s pins the new board\'s', () => {
  const pico = mcuBoard('pico'), esp = mcuBoard('esp32-devkitc'), pw = mcuBoard('pico-w');
  const u = (name) => ({ name, kind: 'uart', baud: 9600, frame: '8N1' });
  assert.deepEqual(M.remapProcessorInterfaces([u('UART0'), u('UART1')], pico, esp), { interfaces: [u(Object.keys(esp.uarts)[0])], renamed: [{ from: 'UART0', to: Object.keys(esp.uarts)[0] }], removed: ['UART1'] });
  assert.deepEqual(M.remapProcessorInterfaces([u('UART0'), { name: 'mqtt', kind: 'mqtt' }], pw, pico).removed, ['mqtt'], 'no network on the Pico');
  assert.deepEqual(M.remapProcessorInterfaces([{ name: 'mqtt', kind: 'mqtt' }], pw, mcuBoard('pico2-w')).interfaces, [{ name: 'mqtt', kind: 'mqtt' }]);
  const g = { name: 'g', kind: 'gpio', pins: ['GP2', 'GP3'] };
  assert.deepEqual(M.remapProcessorInterfaces([g], pico, mcuBoard('pico2')).interfaces, [g]);
  assert.deepEqual(M.remapProcessorInterfaces([g], pico, esp).removed, ['g'], 'no GP2 on an ESP32');
});

test('#7604 the bench\'s processor board changed: in place, its program kept, its cables following, its name its board\'s default following', () => {
  const m = bench('uart-avr'), uno = part(m, 'uno');
  const r = M.changedProcessorPart(m, uno.id, 'arduino-nano', { taken: ['fpga'] });
  const p = r.model.parts.find((x) => x.id === uno.id);
  assert.deepEqual([p.type, p.label, p.firmware, p.lang], ['arduino-nano', 'uno', uno.firmware, uno.lang], 'its label renamed by the caller (renameNode), its folder with it');
  assert.equal(r.name, 'nano');
  assert.deepEqual(r.lines, ['uno: its Arduino Uno the Arduino Nano now, where it was']);
  assert.deepEqual(r.model.cables, m.cables);
  // (a Pico in CircuitPython: on a Pico W, MicroPython, said; on an ESP32 its UART renamed, its cable following, its pins said)
  const q = bench('uart-fpga-pico'), pico = part(q, 'pico');
  const w = M.changedProcessorPart(q, pico.id, 'pico-w');
  assert.deepEqual(w.lines, ['pico: its Raspberry Pi Pico the Raspberry Pi Pico W now, where it was', 'pico: its Python firmware MicroPython now (the Raspberry Pi Pico W has no CircuitPython)']);
  assert.equal(w.model.parts.find((x) => x.id === pico.id).runtime, undefined);
  const e = M.changedProcessorPart(q, pico.id, 'esp32-devkitc');
  assert.deepEqual(e.lines, ['pico: its Raspberry Pi Pico the ESP32 DevKitC now, where it was', 'pico: its Python firmware MicroPython now (the ESP32 DevKitC has no CircuitPython)',
    'WARNING: pico: its program\'s pins are the Raspberry Pi Pico\'s: check them on the ESP32 DevKitC (ESP32)', 'pico: its UART0 the ESP32 DevKitC\'s UART2 now']);
  assert.deepEqual(e.model.cables, [{ id: 'serial', a: 'pico.UART2', b: 'fpga.uart' }]);
  assert.equal(e.name, 'esp32');
  // (its Python firmware alone: CircuitPython kept on a Pico 2, MicroPython chosen)
  assert.equal(M.changedProcessorPart(q, pico.id, 'pico2').model.parts.find((x) => x.id === pico.id).runtime, 'circuitpython');
  assert.deepEqual(M.changedProcessorPart(q, pico.id, 'pico', { runtime: 'micropython' }).lines, ['pico: its Python firmware MicroPython now']);
});

test('#10121 a supply called VCC, a Pro Mini\'s: the wires of its pins\' own supply on the other board\'s, else on one of its voltage, else removed; no VCC, by its name alone', () => {
  for (const [from, to, want] of [['arduino-uno', 'arduino-pro-mini', { '5V': 'VCC', '3V3': null }], ['arduino-pro-mini', 'arduino-uno', { VCC: '5V' }],
    ['arduino-uno', 'arduino-pro-mini-3v3', { '5V': 'VCC', '3V3': 'VCC' }], ['arduino-pro-mini-3v3', 'arduino-uno', { VCC: '5V' }], ['arduino-pro-mini', 'pro-micro-3v3', { VCC: 'VCC' }],
    ['arduino-pro-mini', 'nano-33-ble', { VCC: '3V3' }], ['arduino-uno', 'nano-33-ble', { '5V': null, '3V3': '3V3' }]]) {
    const old = { id: 'A1', type: from, x: 0, y: 0 }, now = { ...old, type: to }, pins = partPins(now), at = (n) => partPins(old).find((q) => q.name === n);
    for (const [name, on] of Object.entries(want)) {
      const q = at(name), r = C.movedWires({ wires: [{ id: 'w', points: [[q.x, q.y], [q.x, q.y + 40]] }] }, old, now), end = r.wires[0]?.points[0];
      assert.deepEqual([r.removed, end ? pins.find((x) => x.x === end[0] && x.y === end[1])?.name : null], [on ? 0 : 1, on], `${from}'s ${name} on ${to}`);
    }
  }
});

test('#7604 a processor board\'s refusals', () => {
  const m = bench('uart-avr'), q = bench('uart-fpga-pico');
  assert.deepEqual(M.changedProcessorPart(m, 'F1', 'arduino-nano'), { error: 'fpga (Digilent Basys2) is no processor board' });
  assert.deepEqual(M.changedProcessorPart(m, 'M1', 'arduino-uno'), { error: 'uno is already the Arduino Uno' });
  assert.deepEqual(M.changedProcessorPart(m, 'M1', 'pico'), { error: 'uno: its program in C does not run on the Raspberry Pi Pico (Raspberry Pi Pico): a board of its type, Arduino (arduino-nano, arduino-pro-mini, arduino-pro-mini-3v3, arduino-mega, arduino-leonardo, pro-micro, pro-micro-3v3, chip:atmega328p-pdip28), or a MicroPython program on another type' });
  assert.deepEqual(M.changedProcessorPart(q, 'M1', 'arduino-uno'), { error: 'pico: its program in MicroPython does not run on the Arduino Uno (Arduino): a board of its type, Raspberry Pi Pico (pico-w, pico2, pico2-w, chip:rp2040-qfn56)' });
  assert.deepEqual(M.changedProcessorPart(q, 'M1', 'pico-w', { runtime: 'circuitpython' }), { error: 'the Raspberry Pi Pico W\'s Python firmware is none to choose, not circuitpython' });
  assert.deepEqual(M.changedProcessorPart(q, 'M1', 'zz'), { error: '\'zz\' is no processor board of the bench (list_devices)' });
});

// (#7675) a microcontroller's bare chip a processor device: its board and back, its wire on the pin its board names the
// same (its PB5 the Uno's D13), its name its part's following (atmega328p → uno; uno → atmega328p); an FPGA chip's name too
test('#7675 a microcontroller chip changed: to its board and back, its wire, its name following', async () => {
  await import('../core/mcu-chips.js');
  const chip = { id: 'X1', type: 'chip:atmega328p-pdip28', x: 80, y: 30, label: 'atmega328p' };
  const m = { parts: [chip, { id: 'D1', type: 'led', x: 89, y: 23 }], wires: [{ id: 'w', points: [[89, 27], [89, 23]] }] };
  assert.equal(M.isProcessorDevice(chip), true);
  assert.deepEqual(M.processorTargets(chip, 'c').map((t) => t.id), ['arduino-uno', 'arduino-nano', 'arduino-pro-mini', 'arduino-pro-mini-3v3', 'arduino-mega', 'arduino-leonardo', 'pro-micro', 'pro-micro-3v3']);
  const r = M.changedProcessorPart(m, 'X1', 'arduino-uno');
  assert.deepEqual([r.part.type, r.name, r.lines], ['arduino-uno', 'uno', ['atmega328p: its ATMEGA328P PDIP28 the Arduino Uno now, where it was', 'atmega328p: 1 wire(s) moved to the Arduino Uno\'s pins of the same names']]);
  const d13 = partPins({ ...r.part }).find((q) => q.name === 'D13');
  assert.deepEqual(r.model.wires[0].points[0], [d13.x, d13.y]);
  const back = M.changedProcessorPart({ ...r.model, parts: r.model.parts.map((p) => (p.id === 'X1' ? { ...p, label: 'uno' } : p)) }, 'X1', 'chip:atmega328p-pdip28');
  assert.deepEqual([back.part.type, back.name, back.model.wires[0].points[0]], ['chip:atmega328p-pdip28', 'atmega328p', [89, 27]]);
  assert.deepEqual(M.changedProcessorPart(m, 'X1', 'chip:atmega328p-pdip28'), { error: 'atmega328p is already the ATMEGA328P PDIP28' });
  // (another name kept; an FPGA chip's default name, its part's, following its board)
  assert.equal(M.changedProcessorPart({ ...m, parts: [{ ...chip, label: 'ctrl' }] }, 'X1', 'arduino-uno').name, 'ctrl');
  assert.equal(C.followName('xc3s250e', C.nameBase({ type: 'chip:xc3s250e-cp132' }), 'nexys2'), 'nexys2');
  assert.equal(C.followName('basys2', C.nameBase({ type: 'fpga-basys2' }), 'xc3s250e'), 'xc3s250e');
  assert.equal(C.isFpgaDevice(chip), false);
  assert.equal(C.isFpgaDevice({ type: 'chip:xc3s250e-cp132' }), true);
});

test('#9231 a Pico\'s C program: changed for a Pico W, kept; refused on a Pico 2 (no C there yet) and on another type; no Python firmware to choose', () => {
  const m = normalizeCircuit({ name: 'bench', parts: [{ id: 'A1', type: 'pico', label: 'pico', lang: 'c', firmware: 'pico/build/pico.hex' }], wires: [] });
  assert.deepEqual(M.processorTargets(m.parts[0], 'c').map((t) => t.id), ['pico-w', 'chip:rp2040-qfn56']);
  const w = M.changedProcessorPart(m, 'A1', 'pico-w');
  assert.deepEqual([w.error, w.part.type, w.part.lang, 'runtime' in w.part], [undefined, 'pico-w', 'c', false]);
  const why = (b, n, t) => ({ error: `pico: its program in C does not run on the ${n} (${t}): a board of its type, Raspberry Pi Pico (pico-w, chip:rp2040-qfn56), or a MicroPython program on another type` });
  assert.deepEqual(M.changedProcessorPart(m, 'A1', 'pico2'), why('pico2', 'Raspberry Pi Pico 2', 'Raspberry Pi Pico'));
  assert.deepEqual(M.changedProcessorPart(m, 'A1', 'arduino-uno'), why('arduino-uno', 'Arduino Uno', 'Arduino'));
  assert.deepEqual(M.changedProcessorPart(m, 'A1', 'pico', { runtime: 'circuitpython' }), { error: 'pico: its program is in C: no Python firmware to choose (its Base language, in its Properties)' });
});

// (#10124) the Uno R4 is an Arduino by its Board Type, its RA4M1 no AVR: a C program written for one's registers is not the
// other's, so neither is offered for the other, nor the ATmega328P's bare chip
test('#10124 an Uno R4 and an Uno: neither changed for the other, their C written for their own registers', () => {
  const m = bench('uart-avr'), r4 = normalizeCircuit({ name: 'bench', parts: [{ id: 'A1', type: 'uno-r4-minima', label: 'unor4', firmware: 'unor4/build/unor4.hex' }], wires: [] });
  for (const lang of ['c', 'cpp']) assert.ok(!M.processorTargets(part(m, 'uno'), lang).some((t) => t.id === 'uno-r4-minima'), lang);
  assert.deepEqual(M.processorTargets(r4.parts[0], 'c').map((t) => t.id), ['uno-r4-wifi'], 'the same RA4M1');
  assert.deepEqual(M.changedProcessorPart(m, 'M1', 'uno-r4-minima'), { error: 'uno: its program in C does not run on the Arduino Uno R4 Minima (Arduino): a board of its type, Arduino (arduino-nano, arduino-pro-mini, arduino-pro-mini-3v3, arduino-mega, arduino-leonardo, pro-micro, pro-micro-3v3, chip:atmega328p-pdip28), or a MicroPython program on another type' });
  assert.deepEqual(M.changedProcessorPart(r4, 'A1', 'arduino-uno'), { error: 'unor4: its program in C does not run on the Arduino Uno (Arduino): a board of its type, Arduino (uno-r4-wifi), or a MicroPython program on another type' });
});
