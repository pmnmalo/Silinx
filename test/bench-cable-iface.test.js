// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Cable tool on a board with no interface (#7790, core/bench-node.js): the interfaces its board takes (interfaceAdds,
// its Properties' + buttons; cableAdds, those editInterface takes, of the cable's kind), one added for the cable as its
// Properties add it (addCableInterface: its line, its refusals listing the kinds), the System seeing it before the bench is
// saved (core/circuit-cables.js withBenchInterfaces), then the cable added on it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { busTip, interfaceAdds, cableAdds, addCableInterface, addKey, noCableInterface, editInterface } from '../core/bench-node.js';
import { withBenchInterfaces, addCable } from '../core/circuit-cables.js';
import { normalizeCircuit } from '../core/circuit.js';
import { MCU_BOARDS, benchModelOf, isNodePart } from '../core/bench-doc.js';
import { partDef, partDefOf } from '../core/circuit-parts.js';

globalThis.localStorage ??= { getItem: () => null, setItem: () => {} };
const { LOCALES } = await import('../web/js/i18n.js');
const isBoard = (t) => isNodePart(partDef(t));
const bench = () => normalizeCircuit({ name: 'bench', parts: [{ id: 'F1', type: 'fpga-basys2', label: 'fpga' }, { id: 'U1', type: 'arduino-uno', label: 'uno', x: 40 },
  { id: 'P1', type: 'pico', label: 'pico', x: 80 }, { id: 'Z1', type: 'fpga-zybo-z7', label: 'zybo', x: 120 }, { id: 'E1', type: 'esp32-devkitc', label: 'esp', x: 160 },
  { id: 'W1', type: 'pico-w', label: 'picow', x: 200 }, { id: 'T1', type: 'terminal', label: 'term', x: 240 }, { id: 'D1', type: 'led', x: 280 }], wires: [] });
// (the page's Portuguese patterns of the bench)
const pt = (s) => { const p = LOCALES.pt.patterns.find(([re]) => re.test(s)); return p ? s.replace(p[0], p[1]) : s; };
const keys = (list) => list.map(addKey);
const part = (m, id) => m.parts.find((p) => p.id === id);

test('the interfaces each board takes: an FPGA\'s four (a Zynq\'s PS UART too), a microcontroller\'s GPIO, MQTT and buses; none but a board\'s', () => {
  const m = bench(), adds = (id) => keys(interfaceAdds(part(m, id), partDefOf(part(m, id))));
  assert.deepEqual(adds('F1'), ['uart', 'gpio', 'spi', 'i2c']);
  assert.deepEqual(adds('Z1'), ['uart', 'gpio', 'spi', 'i2c', 'ps_uart']);
  assert.deepEqual(adds('U1'), ['gpio', 'spi', 'i2c']);
  assert.deepEqual(adds('E1'), ['gpio', 'spi', 'i2c']);
  // (a Pico's buses, #9095; a Pico W's MQTT its own already)
  assert.deepEqual(adds('P1'), ['gpio', 'spi', 'i2c']);
  assert.deepEqual(adds('W1'), ['gpio', 'spi', 'i2c']);
  assert.deepEqual([adds('T1'), adds('D1')], [[], []]);
  // (an STM32's SPI1 and I2C1, #9039)
  const st = normalizeCircuit({ name: 'bench', parts: [{ id: 'NU1', type: 'nucleo-f401re', label: 'nu' }, { id: 'BP1', type: 'bluepill', label: 'bp', x: 40 }], wires: [] });
  assert.deepEqual(['NU1', 'BP1'].map((id) => keys(interfaceAdds(part(st, id), partDefOf(part(st, id))))), [['gpio', 'spi', 'i2c'], ['gpio', 'spi', 'i2c']]);
  assert.deepEqual(keys(cableAdds(st, 'NU1', { kind: 'spi' })), ['spi']);
  assert.deepEqual(keys(cableAdds(st, 'BP1', { kind: 'i2c' })), ['i2c']);
  // (a Zynq's PS UART added: no second)
  const z = editInterface(m, 'Z1', { add: { kind: 'uart', ps: true } }).model;
  assert.deepEqual(keys(interfaceAdds(part(z, 'Z1'), partDefOf(part(z, 'Z1')))), ['uart', 'gpio', 'spi', 'i2c']);
});

test('a cable\'s kinds: those editInterface takes, of the other end\'s kind; an Uno\'s buses all added: none', () => {
  const m = bench();
  assert.deepEqual(keys(cableAdds(m, 'F1')), ['uart', 'gpio', 'spi', 'i2c']);
  assert.deepEqual(keys(cableAdds(m, 'f1', { kind: 'uart' })), ['uart']);
  assert.deepEqual(keys(cableAdds(m, 'Z1', { kind: 'uart' })), ['uart', 'ps_uart']);
  assert.deepEqual(keys(cableAdds(m, 'F1', { kind: 'mqtt' })), []);
  assert.deepEqual(keys(cableAdds(m, 'P1', { kind: 'spi' })), ['spi']);
  // (a Pico's two SPI buses added, #9095: no third)
  const p = editInterface(editInterface(m, 'P1', { add: { kind: 'spi' } }).model, 'P1', { add: { kind: 'spi' } }).model;
  assert.deepEqual(part(p, 'P1').interfaces.filter((f) => f.kind === 'spi').map((f) => f.name), ['SPI0', 'SPI1']);
  assert.deepEqual(keys(cableAdds(p, 'P1', { kind: 'spi' })), []);
  // (an Uno's one SPI bus and one I²C bus, added: no second)
  const u = editInterface(editInterface(m, 'U1', { add: { kind: 'spi' } }).model, 'U1', { add: { kind: 'i2c' } }).model;
  assert.deepEqual(keys(cableAdds(u, 'U1')), ['gpio']);
  assert.deepEqual([cableAdds(m, 'T1'), cableAdds(m, 'D1'), cableAdds(m, 'X9')], [[], [], []]);
});

test('an interface added for the cable, as its Properties add it: on the part, its line; the System sees it unsaved; the cable on it', () => {
  const m = bench(), r = addCableInterface(m, 'F1', 'uart', { kind: 'uart' });
  assert.equal(r.end, 'fpga.uart1');
  assert.equal(r.line, 'fpga.uart1: a UART interface added to fpga, for the cable');
  assert.deepEqual(r.model, editInterface(m, 'F1', { add: { kind: 'uart' } }).model);
  assert.deepEqual(part(r.model, 'F1').interfaces, [{ name: 'uart1', kind: 'uart', baud: 9600, frame: '8N1' }]);
  // (the System of the bench as saved, its FPGA with none: its bench's interfaces over it)
  const saved = benchModelOf(m, { defOf: partDef }), now = withBenchInterfaces(saved, r.model, { defOf: partDef });
  assert.deepEqual(now.nodes.find((n) => n.id === 'fpga').interfaces, [{ name: 'uart1', kind: 'uart', baud: 9600, frame: '8N1' }]);
  assert.deepEqual(now.nodes.find((n) => n.id === 'uno'), saved.nodes.find((n) => n.id === 'uno'));
  assert.equal(withBenchInterfaces(saved, m, { defOf: partDef }), saved);
  // (#11102: the interface saved, then taken off by an Undo not saved yet: none, no cable on it; the other nodes as saved)
  const kept = benchModelOf(r.model, { defOf: partDef }), undone = withBenchInterfaces(kept, m, { defOf: partDef });
  assert.equal(kept.nodes.find((n) => n.id === 'fpga').interfaces.length, 1);
  assert.deepEqual(undone, saved);
  assert.equal(addCable(m, undone, { a: 'uno.Serial', b: 'fpga.uart1' }, { isBoard }).error, 'fpga: no interface \'uart1\'');
  assert.equal(addCable(r.model, saved, { a: 'uno.Serial', b: 'fpga.uart1' }, { isBoard }).error, 'fpga: no interface \'uart1\'');
  assert.deepEqual(addCable(r.model, now, { a: 'uno.Serial', b: 'fpga.uart1' }, { isBoard }).model.cables, [{ id: 'c1', a: 'uno.Serial', b: 'fpga.uart1' }]);
  // (the others' lines: an SPI, an I²C, GPIO, a Zynq's PS UART)
  assert.equal(addCableInterface(m, 'F1', 'spi').line, 'fpga.spi1: an SPI interface added to fpga, for the cable');
  assert.equal(addCableInterface(m, 'F1', 'I2C').line, 'fpga.i2c1: an I²C interface added to fpga, for the cable');
  assert.equal(addCableInterface(m, 'P1', 'i2c').line, 'pico.I2C0: an I²C interface added to pico, for the cable');
  assert.equal(addCableInterface(m, 'U1', 'gpio').line, 'uno.gpio1: a GPIO interface added to uno, for the cable');
  assert.equal(addCableInterface(m, 'Z1', 'ps_uart', { kind: 'uart' }).line, 'zybo.PS_UART1: its PS UART added to zybo, for the cable');
});

test('refused: a kind its board does not take (those it takes listed), none of the cable\'s kind, no kind, no part', () => {
  const m = bench();
  assert.deepEqual(addCableInterface(m, 'F1', null), { error: 'fpga has no interface to join: add one of the kinds its board takes (uart, gpio, spi, i2c)' });
  assert.deepEqual(addCableInterface(m, 'F1', 'mqtt'), { error: 'fpga has no interface to join: add one of the kinds its board takes (uart, gpio, spi, i2c), not \'mqtt\'' });
  assert.deepEqual(addCableInterface(m, 'Z1', 'spi', { kind: 'uart' }), { error: 'zybo has no interface to join: add one of the kinds its board takes for this cable (uart, ps_uart), not \'spi\'' });
  assert.deepEqual(addCableInterface(m, 'F1', 'mqtt', { kind: 'mqtt' }), { error: 'fpga has no interface to join, and its board takes no MQTT interface a cable could join' });
  assert.deepEqual(addCableInterface(m, 'T1', 'uart'), { error: 'term has no interface to join, and its board takes no interface a cable could join' });
  assert.deepEqual(addCableInterface(m, 'X9', 'uart'), { error: 'no part X9 in the circuit' });
  assert.equal(noCableInterface('pico', 'i2c'), 'pico has no interface to join, and its board takes no I²C interface a cable could join');
});

test('#10565 + SPI and + I²C say their own board\'s buses, their names and pins', () => {
  assert.deepEqual(['arduino-uno', 'arduino-mega', 'arduino-leonardo'].map((b) => busTip(b, 'spi')), ['SCK D13, MOSI D11, MISO D12, SS D10', 'SCK D52, MOSI D51, MISO D50, SS D53', 'SCK SCK, MOSI MOSI, MISO MISO, SS D10'].map((x) => `Add the board's SPI bus (SPI), the master: ${x}`));
  assert.equal(busTip('esp32-devkitc', 'spi'), "Add one of the board's SPI buses, the master: SPI1 (SCK GPIO14, MOSI GPIO13, MISO GPIO12, SS GPIO15) or SPI2 (GPIO18, GPIO23, GPIO19, GPIO5)");
  assert.equal(busTip('esp32-c3-devkitm', 'spi'), "Add the board's SPI bus (SPI1), the master: SCK GPIO6, MOSI GPIO7, MISO GPIO2, SS GPIO10");
  assert.equal(busTip('pico', 'i2c'), "Add one of the board's I²C buses, the master: I2C0 (SCL GP5, SDA GP4) or I2C1 (GP7, GP6)");
  assert.equal(busTip('explorer-1632', 'spi'), "Add one of the board's SPI buses, the master: mikroBUS_A (SCK RG6, MOSI RG8, MISO RG7, SS RG9) or mikroBUS_B (RB0, RF8, RD2, RB2), where the program maps an SPI module");
  assert.deepEqual([busTip('picdem2plus', 'spi'), busTip('basys2', 'spi'), busTip('pico', 'gpio')], [null, null, null]);
  // (every bus of every board in its tip, which has a Portuguese translation)
  for (const b of MCU_BOARDS) for (const [k, key] of [['spi', 'spis'], ['i2c', 'i2cs']]) {
    const tip = busTip(b.id, k), all = Object.entries(b[key]);
    assert.equal(tip != null, all.length > 0, `${b.id} ${k}`);
    for (const [name, pins] of all) for (const x of [name, ...Object.values(pins)]) assert.ok(tip.includes(x), `${b.id}: ${x}`);
    if (tip) assert.match(pt(tip), /^Acrescentar (o barramento|um dos barramentos) [^,]+, o mestre: (?!.* or )/, tip);
  }
});

test('#10565 an MSP430 LaunchPad takes its SPI and its I²C bus, one module one of them at a time', () => {
  const m = normalizeCircuit({ name: 'bench', parts: [{ id: 'G1', type: 'msp-exp430g2et', label: 'g2' }, { id: 'R1', type: 'msp-exp430fr2433', label: 'fr', x: 60 }], wires: [] });
  for (const id of ['G1', 'R1']) assert.deepEqual(keys(interfaceAdds(part(m, id), partDefOf(part(m, id)))), ['gpio', 'spi', 'i2c']);
  const iface = (r) => [r.error, r.node?.interfaces.at(-1).name, r.node?.interfaces.at(-1).kind], spi = editInterface(m, 'G1', { add: { kind: 'spi' } });
  assert.deepEqual([iface(spi), iface(editInterface(m, 'R1', { add: { kind: 'i2c' } }))], [[undefined, 'UCB0', 'spi'], [undefined, 'UCB0', 'i2c']]);
  // (the G2553's USCI_B0 its SPI, then not its I²C too)
  const no = (n, x, is, first) => `${n}: ${x} is its ${is} already, and one module is one of them at a time: remove its ${first} first`;
  assert.equal(editInterface(spi.model, 'G1', { add: { kind: 'i2c' } }).error, no('g2', 'UCB0', 'SPI bus', 'interface'));
  // (the FR2433's eUSCI_A1 its UART: it gives way, and is back when the bus is removed; with a cable on it, refused)
  const names = (r) => r.node.interfaces.map((f) => `${f.name} ${f.kind}`), fr = editInterface(m, 'R1', { add: { kind: 'spi' } });
  assert.deepEqual([names(fr), names(editInterface(fr.model, 'R1', { remove: 'UCA1' }))], [['UCA0 uart', 'UCA1 spi'], ['UCA0 uart', 'UCA1 uart']]);
  const cabled = addCable(m, benchModelOf(m, { defOf: partDef }), { a: 'fr.UCA1', b: 'g2.UCA0' }, { isBoard });
  assert.equal(cabled.error, undefined);
  assert.equal(editInterface(cabled.model, 'R1', { add: { kind: 'spi' } }).error, no('fr', 'UCA1', 'UART', 'cable'));
  assert.equal(pt(no('fr', 'UCA1', 'UART', 'cable')), 'fr: UCA1 já é a UART dela, e um módulo é um só de cada vez: retire primeiro o seu cabo');
  assert.deepEqual([keys(cableAdds(m, 'R1', { kind: 'spi' })), keys(cableAdds(cabled.model, 'R1', { kind: 'spi' }))], [['spi'], []]);   // (the Cable tool's menu)
});
