// Silinx - an overvoltage on the bench (#5498): an output's level above that of the input it drives, on a cable and on a
// circuit's net, a warning that the real board may be damaged (core/bench-ports.js, bench-check.js, bench-circuit.js); the
// exact warnings, one a net, in English and in Portuguese. And the other way: a high its input may not read, by their data
// sheets; a pin that takes 5 V, silent; a cable through a level shifter, no levels compared.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSystem, systemCheckLines, wiringLines } from '../core/bench-check.js';
import fs from 'node:fs';
import { overvoltage, OVERVOLTAGE, notHigh } from '../core/bench-ports.js';
import { boardDescription, takes5V } from '../core/board-description.js';
import { icVih } from '../core/part-datasheet.js';
import { readBenchModel, MCU_BOARDS } from '../core/bench-doc.js';
import { setCableShifter } from '../core/circuit-cables.js';
import { normalizeCircuit } from '../core/circuit.js';
import { BOARD_PARTS } from '../core/circuit-boards.js';
import { partDef } from '../core/circuit-parts.js';
import './ui/core-hooks.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

const DAMAGE = 'the real board may be damaged; use a level shifter or a divider', DANO = 'a placa real pode ficar danificada; use um conversor de nível ou um divisor';
const LEVELS = [1.35, 1.5, 1.8, 2.5, 3.3, 5];

test('#5498 an overvoltage: an output above its input, each pair of levels; one not known says nothing; a warning, the maintainer\'s decision', () => {
  for (const [i, a] of LEVELS.entries()) for (const [j, b] of LEVELS.entries()) assert.equal(overvoltage(a, b), i > j, `${a} V on ${b} V`);
  for (const [a, b] of [[null, 1.8], [5, null], [null, null], [undefined, 3.3]]) assert.equal(overvoltage(a, b), false);
  assert.equal(OVERVOLTAGE, 'warning');
});

// a device of the bench on `board`, its pin `pin` (an FPGA's: its port x on it)
const FPGA_PORTS = (dir) => ({ out_: [{ name: 'x', dir: 'out', width: 1 }], in_: [{ name: 'x', dir: 'in', width: 1 }] }[`${dir}_`]);
const device = (id, board, pin, dir, fpga) => (fpga
  ? { id, kind: 'fpga', board, module: `m_${dir}`, pins: { x: pin }, interfaces: [{ kind: 'gpio', name: 'g', dir, pins: ['x'] }] }
  : { id, kind: 'mcu', board, firmware: `${id}/${/^arduino/.test(board) ? 'a.hex' : 'main.py'}`, interfaces: [{ kind: 'gpio', name: 'g', dir, pins: [pin] }] });
const modules = { m_out: FPGA_PORTS('out'), m_in: FPGA_PORTS('in') };

test('#5498 a cable: every pair of an output and an input, an FPGA\'s or a processor\'s, exactly; none on an input of its level or above', () => {
  const said = (a, b) => {
    const r = analyzeSystem({ nodes: [device('a', ...a.slice(0, 2), 'out', a[2]), device('b', ...b.slice(0, 2), 'in', b[2])], links: [{ id: 'w', kind: 'gpio', a: 'a.g', b: 'b.g' }] }, { modules });
    return { lines: systemCheckLines('bench.circ.json', r.diags), wires: wiringLines(r.wires) };
  };
  const UNO = ['arduino-uno', 'D2', false], PICO = ['pico', 'GP2', false], NEXYS18 = ['nexys-a7', 'T8', true], NEXYS33 = ['nexys-a7', 'J15', true];
  for (const [a, b, out, input, of] of [
    [UNO, NEXYS33, 'D2, a 5 V', 'x (pin J15), a 3.3 V', 'FPGA (LVCMOS33)'], [UNO, NEXYS18, 'D2, a 5 V', 'x (pin T8), a 1.8 V', 'FPGA (LVCMOS18)'],
    [PICO, NEXYS18, 'GP2, a 3.3 V', 'x (pin T8), a 1.8 V', 'FPGA (LVCMOS18)'], [NEXYS33, NEXYS18, 'x (pin J15), a 3.3 V', 'x (pin T8), a 1.8 V', 'FPGA (LVCMOS18)'],
    [['de2-115', 'PIN_AB28', true], NEXYS18, 'x (pin PIN_AB28), a 2.5 V', 'x (pin T8), a 1.8 V', 'FPGA (LVCMOS18)'], [UNO, PICO, 'D2, a 5 V', 'GP2, a 3.3 V', 'Raspberry Pi Pico'],
  ]) {
    const r = said(a, b);
    assert.deepEqual(r.lines, [`WARNING: w: a's ${out} output, drives b's ${input} input of the ${of}: ${DAMAGE}`, 'Process "Check Bench" of bench.circ.json completed successfully with 1 warning(s).']);
    assert.match(r.wires[0], new RegExp(`, ${/([\d.]+) V$/.exec(out)[1]} V → ${/([\d.]+) V$/.exec(input)[1]} V$`));
  }
  // (no overvoltage: the input's own level, or a lower output)
  for (const [a, b] of [[PICO, NEXYS33], [NEXYS33, PICO], [NEXYS18, NEXYS33], [NEXYS18, PICO], [PICO, UNO], [NEXYS33, UNO], [UNO, ['arduino-nano', 'D3', false]]])
    assert.deepEqual(said(a, b).lines, ['Process "Check Bench" of bench.circ.json completed successfully.'], `${a[0]} ${a[1]} → ${b[0]} ${b[1]}`);
});

// a bench whose boards ([id, board, x's pin and way, null a processor's]) have their pins ([id, pin's name]) on one net
function onNet(boards, names, interfaces = {}) {
  const parts = boards.map(([id, board], i) => ({ id: `P${i + 1}`, type: BOARD_PARTS.find((d) => d.board === board).type, x: 0, y: i * 60, label: id }));
  const at = ([id, name]) => { const i = boards.findIndex((b) => b[0] === id), q = BOARD_PARTS.find((d) => d.type === parts[i].type).pins.find((x) => x.name === name); assert.ok(q, `${id} ${name}`); return [q.dx, i * 60 + q.dy]; };
  const pts = names.map(at);
  const circuit = normalizeCircuit({ name: 'bench', parts, wires: pts.slice(1).map((p, i) => ({ id: `w${i}`, points: [pts[i], p] })) });
  const nodes = [...boards.map(([id, board, pin, dir]) => (dir ? { id, kind: 'fpga', board, module: `m_${dir}`, pins: { x: pin }, interfaces: [] } : { id, kind: 'mcu', board, firmware: `${id}/${/^arduino/.test(board) ? 'a.hex' : 'main.py'}`, interfaces: interfaces[id] ?? [] })),
    { id: 'bench', kind: 'circuit', circuit: 'bench.circ.json', interfaces: [] }];
  return analyzeSystem({ nodes, links: [] }, { modules, circuits: { 'bench.circ.json': circuit } }).diags.map((d) => [d.severity, d.message]);
}

test('#5498 a circuit\'s net: a processor\'s pin or an FPGA\'s output above an input on it, one warning a net, its lowest input\'s; a pin that takes 5 V, none', () => {
  // (their ways not known: said with the condition)
  const said = (a, b) => [['warning', `bench: ${a} and ${b}) are on one net: if ${a.split(' (')[0]} drives it, ${DAMAGE}`]];
  assert.deepEqual(onNet([['uno', 'arduino-uno'], ['pico', 'pico']], [['uno', 'D2'], ['pico', 'GP2']]), said("uno D2 (uno's, 5 V)", "pico GP2 (pico's, a 3.3 V input"));
  assert.deepEqual(onNet([['uno', 'arduino-uno'], ['fpga', 'basys2', 'C6', 'in']], [['uno', 'D2'], ['fpga', 'JB1']]), said("uno D2 (uno's, 5 V)", "fpga JB1 (fpga's x, pin C6, a 3.3 V input"));
  // (three boards on one net: said once)
  assert.deepEqual(onNet([['uno', 'arduino-uno'], ['pico', 'pico'], ['esp', 'esp32-devkitc']], [['uno', 'D2'], ['pico', 'GP2'], ['esp', 'GPIO4']]).length, 1);
  // (a pin that takes 5 V: nothing; with one that does not on the net, that one said)
  assert.deepEqual(onNet([['uno', 'arduino-uno'], ['p2', 'pico2']], [['uno', 'D2'], ['p2', 'GP1']]),
    []);
  assert.deepEqual(onNet([['uno', 'arduino-uno'], ['p2', 'pico2'], ['pico', 'pico']], [['uno', 'D2'], ['p2', 'GP1'], ['pico', 'GP2']]), said("uno D2 (uno's, 5 V)", "pico GP2 (pico's, a 3.3 V input"));
  // (one level)
  assert.deepEqual(onNet([['pico', 'pico'], ['esp', 'esp32-devkitc']], [['pico', 'GP2'], ['esp', 'GPIO4']]), []);
});

test('#5498 a circuit\'s net, which way a processor\'s pin goes: its interfaces\' (a UART\'s, a GPIO\'s, an SPI bus\'s), a board\'s input only; two that do not agree, not known', () => {
  const two = [['uno', 'arduino-uno'], ['pico', 'pico']], uart = (name) => [{ kind: 'uart', name, baud: 9600, frame: '8N1' }];
  const gpio = (pin, dir, name = 'g') => ({ kind: 'gpio', name, dir, pins: [pin] });
  const A = "bench: uno D2 (uno's, 5 V) and pico GP2 (pico's, a 3.3 V input) are on one net: ", known = [['warning', A + DAMAGE]], maybe = [['warning', `${A}if uno D2 drives it, ${DAMAGE}`]];
  const d2 = (interfaces) => onNet(two, [['uno', 'D2'], ['pico', 'GP2']], interfaces);
  assert.deepEqual(d2({}), maybe);
  assert.deepEqual(d2({ uno: [gpio('D2', 'out')] }), known);
  assert.deepEqual(d2({ uno: [gpio('D2', 'in')] }), []);
  assert.deepEqual(d2({ pico: [gpio('GP2', 'in')] }), maybe);
  assert.deepEqual(d2({ pico: [gpio('GP2', 'out')] }), []);   // (the Pico drives: no input of 3.3 V on the net)
  assert.deepEqual(d2({ uno: [gpio('D2', 'in'), gpio('D2', 'out', 'h')] }), maybe);
  // (the UARTs: a Pico's TX into an Uno's RX nothing, the Uno's TX into the Pico's RX a warning)
  const uarts = { uno: uart('Serial'), pico: uart('UART0') };
  assert.deepEqual(onNet(two, [['pico', 'GP0'], ['uno', 'D0']], uarts), []);
  assert.deepEqual(onNet(two, [['uno', 'D1'], ['pico', 'GP1']], uarts), [['warning', `bench: uno D1 (uno's, 5 V) and pico GP1 (pico's, a 3.3 V input) are on one net: ${DAMAGE}`]]);
  assert.deepEqual(onNet(two, [['uno', 'D12'], ['pico', 'GP2']], { uno: [{ kind: 'spi', name: 'SPI', hz: 125000, mode: 0 }] }), []);   // (MISO)
  // (an ESP32's GPIO34, an input only: of an Uno's pin that may drive it)
  assert.deepEqual(onNet([['uno', 'arduino-uno'], ['esp', 'esp32-devkitc']], [['uno', 'D2'], ['esp', 'GPIO34']]), [['warning', `bench: uno D2 (uno's, 5 V) and esp GPIO34 (esp's, a 3.3 V input) are on one net: if uno D2 drives it, ${DAMAGE}`]]);
});

// a Pico (its GP2 to `y`, a pin of the part U1), U1's supply pin `vcc` on `rail` ([part's id, pin's name]); more parts and wires
function icBench(type, y, vcc, rail, { board = 'pico', pin = 'GP2', more = [], wires = [] } = {}) {
  const parts = [{ id: 'P1', type: board, x: 0, y: 0, label: 'b' }, { id: 'U1', type, x: 0, y: 60 }, { id: 'S1', type: 'supply', x: 40, y: 60 }, ...more];
  const at = ([id, name]) => { const p = parts.find((x) => x.id === id), q = partDef(p.type).pins.find((x) => x.name === name); assert.ok(q, `${id} ${name}`); return [p.x + q.dx, p.y + q.dy]; };
  const pairs = [[['P1', pin], ['U1', y]], ...(rail ? [[['U1', vcc], rail]] : []), ...wires];
  const circuit = normalizeCircuit({ name: 'bench', parts, wires: pairs.map((w, i) => ({ id: `w${i}`, points: w.map(at) })) });
  const nodes = [{ id: 'b', kind: 'mcu', board, firmware: 'b/main.py', interfaces: [] }, { id: 'bench', kind: 'circuit', circuit: 'bench.circ.json', interfaces: [] }];
  return analyzeSystem({ nodes, links: [] }, { modules, circuits: { 'bench.circ.json': circuit } }).diags.map((d) => [d.severity, d.message]);
}

test('#5498 an IC\'s output at its supply\'s level on a board\'s input, 74LS and 4000, and a supply\'s rail; what has no level known says nothing', () => {
  const said = (a) => [['warning', `bench: ${a} and b GP2 (b's, a 3.3 V input) are on one net: ${DAMAGE}`]];
  // (from the bench's supply and from the board's own 5 V)
  assert.deepEqual(icBench('7404', '1Y', 'VCC', ['S1', '+']), said('U1 1Y (powered at 5 V)'));
  assert.deepEqual(icBench('4069', '1Y', 'VDD', ['P1', 'VBUS']), said('U1 1Y (powered at 5 V)'));
  assert.deepEqual(icBench('74125', '1Y', 'VCC', ['S1', '+']), said('U1 1Y (powered at 5 V)'));
  assert.deepEqual(icBench('supply', '+', null, null), said('U1 + (a supply, 5 V)'));
  // (powered at 3.3 V, not powered, an open-collector output, a level shifter of two supplies, a switch, the board driving the IC)
  assert.deepEqual(icBench('4069', '1Y', 'VDD', ['P1', '3V3']), []);
  assert.deepEqual(icBench('7404', '1Y', 'VCC', null), []);
  assert.deepEqual(icBench('7405', '1Y', 'VCC', ['S1', '+']), []);
  assert.deepEqual(icBench('4504', '1Y', 'VDD', ['P1', '3V3'], { wires: [[['U1', 'VCC'], ['S1', '+']]] }), []);
  assert.deepEqual(icBench('logic-switch', 'out', null, null), []);
  assert.deepEqual(icBench('7404', '1A', 'VCC', ['S1', '+']), []);
  // (a pin that takes 5 V: nothing)
  assert.deepEqual(icBench('supply', '+', null, null, { board: 'pico2', pin: 'GP1' }),
    []);
});

test('#5498 the overvoltages in Portuguese, exactly', () => {
  for (const [en, pt] of [
    [`w: a's GP2, a 3.3 V output, drives b's x (pin T8), a 1.8 V input of the FPGA (LVCMOS18): ${DAMAGE}`, `w: GP2 de a, uma saída de 3.3 V, conduz x de b (pino T8), uma entrada de 1.8 V da FPGA (LVCMOS18): ${DANO}`],
    [`bench: uno D2 (uno's, 5 V) and pico GP2 (pico's, a 3.3 V input) are on one net: ${DAMAGE}`, `bench: uno D2 (de uno, 5 V) e pico GP2 (de pico, uma entrada de 3.3 V) estão numa só rede: ${DANO}`],
    [`bench: uno D2 (uno's, 5 V) and fpga JB1 (fpga's x, pin C6, a 3.3 V input) are on one net: ${DAMAGE}`, `bench: uno D2 (de uno, 5 V) e fpga JB1 (porto x de fpga, pino C6, uma entrada de 3.3 V) estão numa só rede: ${DANO}`],
    [`bench: uno D2 (uno's, 5 V) and pico GP2 (pico's, a 3.3 V input) are on one net: if uno D2 drives it, ${DAMAGE}`, `bench: uno D2 (de uno, 5 V) e pico GP2 (de pico, uma entrada de 3.3 V) estão numa só rede: se uno D2 a conduzir, ${DANO}`],
    [`bench: U1 1Y (powered at 5 V) and b GP2 (b's, a 3.3 V input) are on one net: ${DAMAGE}`, `bench: U1 1Y (alimentado a 5 V) e b GP2 (de b, uma entrada de 3.3 V) estão numa só rede: ${DANO}`],
    ["w: a's x (pin B2), a 3.3 V output, drives b's D2, a 5 V input of the Arduino Uno: the input may not read it high (at least 2.9 V, it needs 3 V); use a level shifter",
      'w: x de a (pino B2), uma saída de 3.3 V, conduz D2 de b, uma entrada de 5 V da Arduino Uno: a entrada pode não o ler como 1 (no mínimo 2.9 V, precisa de 3 V); use um conversor de nível'],
    ["bench: fpga JB1 (fpga's, 3.3 V) and uno D2 (uno's, a 5 V input) are on one net: the input may not read it high (at least 2.9 V, it needs 3 V); use a level shifter",
      'bench: fpga JB1 (de fpga, 3.3 V) e uno D2 (de uno, uma entrada de 5 V) estão numa só rede: a entrada pode não o ler como 1 (no mínimo 2.9 V, precisa de 3 V); use um conversor de nível'],
    ["bench: b GP2 (b's, 3.3 V) and U1 1A (a 5 V input) are on one net: if b GP2 drives it, the input may not read it high (at most 3.3 V, it needs 3.5 V); use a level shifter",
      'bench: b GP2 (de b, 3.3 V) e U1 1A (uma entrada de 5 V) estão numa só rede: se b GP2 a conduzir, a entrada pode não o ler como 1 (no máximo 3.3 V, precisa de 3.5 V); use um conversor de nível'],
    ['takes 5 V only as a digital input', 'só aceita 5 V como entrada digital'],
    ['takes 5 V only while its board is powered', 'só aceita 5 V com a sua placa alimentada'],
    ['takes 5 V only while its board is powered, with its internal pull-up and pull-down off', 'só aceita 5 V com a sua placa alimentada, com o pull-up e o pull-down internos desligados'],
    ['takes 5 V only not in analog mode, with its internal pull-up and pull-down off', 'só aceita 5 V fora do modo analógico, com o pull-up e o pull-down internos desligados'],
    [`bench: S1 + (a supply, 5 V) and b GP2 (b's, a 3.3 V input) are on one net: ${DAMAGE}`, `bench: S1 + (uma alimentação, 5 V) e b GP2 (de b, uma entrada de 3.3 V) estão numa só rede: ${DANO}`],
  ]) assert.equal(t(en), pt);
});

const LOW = (at, v, needs) => `the input may not read it high (at ${at} ${v} V, it needs ${needs} V); use a level shifter`;

test('#5498 a high its input may not read: the output\'s least high, else its supply, under what the input needs; one not known says nothing', () => {
  assert.equal(notHigh({ volts: 3.3, voh: 2.9 }, { volts: 5, vih: 3 }), LOW('least', 2.9, 3));
  assert.equal(notHigh({ volts: 1.8, voh: null }, { volts: 5, vih: 3 }), LOW('most', 1.8, 3));
  for (const [out, input] of [[{ volts: 3.3, voh: 3 }, { volts: 5, vih: 3 }], [{ volts: 3.3, voh: null }, { volts: 5, vih: 3 }], [{ volts: 3.3, voh: 2.9 }, { volts: 5, vih: null }],
    [{ volts: null, voh: 2.9 }, { volts: 5, vih: 3 }], [{ volts: 5, voh: 2.7 }, { volts: 5, vih: 3 }], [{ volts: 5, voh: 2.7 }, { volts: 3.3, vih: 3 }], [null, { volts: 5, vih: 3 }]]) assert.equal(notHigh(out, input), null);
  // (what the data sheets say: DS312's LVCMOS33, DS40002061B's 0.6 VCC; a board whose chip's was not read, not known)
  const at = (id, pin) => { const p = boardDescription(id).pins.get(pin); return [p.vih, p.voh]; };
  assert.deepEqual([at('basys2', 'B2'), at('nexys2', 'G18'), at('arduino-uno', 'D2'), at('arduino-nano', 'D2'), at('pico', 'GP2'), at('nexys-a7', 'J15')], [[2, 2.9], [2, 2.9], [3, null], [3, null], [null, null], [null, null]]);
  assert.deepEqual([icVih('ttl', 5), icVih('cmos', 5), icVih('cmos', 3.3), icVih('ttl', 3.3), icVih('cmos', 2), icVih('drawn', 5)], [2, 3.5, 2.31, null, null, null]);
});

test('#5498 a cable: a 3.3 V or a lower output on a 5 V input, exactly; through a level shifter, no levels compared, its line says it', () => {
  const run = (a, b, more) => analyzeSystem({ nodes: [device('a', ...a.slice(0, 2), 'out', a[2]), device('b', ...b.slice(0, 2), 'in', b[2])], links: [{ id: 'w', kind: 'gpio', a: 'a.g', b: 'b.g', ...more }] }, { modules });
  const said = (...x) => run(...x).diags.map((d) => [d.severity, d.message]);
  const UNO = ['arduino-uno', 'D2', false], S3E = ['basys2', 'B2', true];
  assert.deepEqual(said(S3E, UNO), [['warning', `w: a's x (pin B2), a 3.3 V output, drives b's D2, a 5 V input of the Arduino Uno: ${LOW('least', 2.9, 3)}`]]);
  assert.deepEqual(wiringLines(run(S3E, UNO).wires), ['w 0: a x (pin B2) → b D2, 3.3 V → 5 V']);
  assert.deepEqual(said(['nexys-a7', 'T8', true], UNO), [['warning', `w: a's x (pin T8), a 1.8 V output, drives b's D2, a 5 V input of the Arduino Uno: ${LOW('most', 1.8, 3)}`]]);
  assert.deepEqual(said(['pico', 'GP2', false], UNO), []);
  assert.deepEqual(said(S3E, ['pico', 'GP2', false]), []);
  // (through a level shifter, both ways)
  const over = [UNO, S3E];
  assert.equal(said(...over).length, 1);
  for (const [a, b] of [over, [S3E, UNO]]) { assert.deepEqual(said(a, b, { shifter: true }), []); assert.deepEqual(run(a, b, { shifter: true }).wires[0].warnings, []); }
  // (a Pico 2's pin that takes 5 V: no warning, its condition on the wire's end, its tip)
  const p2 = run(UNO, ['pico2', 'GP1', false]);
  assert.deepEqual([p2.diags, p2.wires[0].to.takes5V], [[], 'while its board is powered']);
  assert.deepEqual([takes5V('bluepill', 'PB6') !== null, takes5V('bluepill', 'PA0'), takes5V('pico', 'GP1'), takes5V('basys2', 'B2'), takes5V('pico2', 'nopin')], [true, null, null, null, null]);
});

test('#5498 a Mega 2560 and a Leonardo, 5 V boards of their own chips: their outputs warned of as an Uno\'s, on a cable and on a net; what each reads high its own data sheet\'s, 3 V and 1.9 V', () => {
  const said = (a, b) => analyzeSystem({ nodes: [device('a', ...a.slice(0, 2), 'out', a[2]), device('b', ...b.slice(0, 2), 'in', b[2])], links: [{ id: 'w', kind: 'gpio', a: 'a.g', b: 'b.g' }] }, { modules }).diags.map((d) => [d.severity, d.message]);
  const S3E = ['basys2', 'B2', true];
  // (DS40002211A, section 31.1: 0.6 VCC; Atmel-7766J, table 29-1: 0.2 VCC + 0.9 V)
  for (const [id, name, pins, vih, low] of [['arduino-mega', 'Arduino Mega 2560', ['D2', 'D50', 'A15'], 0.6 * 5, true], ['arduino-leonardo', 'Arduino Leonardo', ['D2', 'D13', 'MOSI'], 0.2 * 5 + 0.9, false]]) {
    const d = boardDescription(id);
    assert.ok([...d.pins.values()].every((p) => p.volts === 5 && p.vih === vih && p.voh === null && takes5V(id, p.id) === null), id);
    for (const pin of pins) {
      assert.deepEqual(said([id, pin, false], S3E), [['warning', `w: a's ${pin}, a 5 V output, drives b's x (pin B2), a 3.3 V input of the FPGA (LVCMOS33): ${DAMAGE}`]], `${id} ${pin}`);
      assert.deepEqual(said([id, pin, false], ['pico2', 'GP1', false]), [], 'a pin that takes 5 V');
      assert.deepEqual(said([id, pin, false], ['arduino-uno', 'D2', false]), [], 'both at 5 V');
      const into = (out, volts, why) => [['warning', `w: a's x (pin ${out}), a ${volts} V output, drives b's ${pin}, a 5 V input of the ${name}: ${why}`]];
      assert.deepEqual(said(S3E, [id, pin, false]), low ? into('B2', 3.3, LOW('least', 2.9, vih)) : [], `a Basys2's 3.3 V into the ${name}`);
      assert.deepEqual(said(['nexys-a7', 'T8', true], [id, pin, false]), into('T8', 1.8, LOW('most', 1.8, vih)), `1.8 V into the ${name}`);
      assert.deepEqual(said(['pico', 'GP2', false], [id, pin, false]).filter(([, m]) => /read it high/.test(m)), [], 'a Pico\'s 3.3 V at most: enough');
    }
    const out = { a: [{ kind: 'gpio', name: 'g', dir: 'out', pins: ['D4'] }] };
    assert.deepEqual(onNet([['a', id], ['pico', 'pico']], [['a', 'D4'], ['pico', 'GP2']], out), [['warning', `bench: a D4 (a's, 5 V) and pico GP2 (pico's, a 3.3 V input) are on one net: ${DAMAGE}`]], id);
    assert.deepEqual(onNet([['a', id], ['fpga', 'basys2', 'C6', 'out']], [['a', 'D4'], ['fpga', 'JB1']]), low ? [['warning', `bench: fpga JB1 (fpga's, 3.3 V) and a D4 (a's, a 5 V input) are on one net: ${LOW('least', 2.9, vih)}`]] : [], id);
  }
});

test('#5498 one chip at two voltages: an ATmega328P\'s and an ATmega32U4\'s levels are their board\'s, 5 V or 3.3 V, exactly; at 3.3 V no pin takes 5 V; a voltage no data sheet\'s figure is for, not known', (t) => {
  // (made-up boards: an Uno's and a Leonardo's rows at 3.3 V, and rows at voltages out of the tables')
  const row = (id, of, vio) => ({ ...MCU_BOARDS.find((b) => b.id === of), id, name: id, vio });
  const rows = [row('arduino-x328', 'arduino-uno', 3.3), row('arduino-x32u4', 'arduino-leonardo', 3.3), row('arduino-low', 'arduino-uno', 1.8), row('arduino-low4', 'arduino-leonardo', 2.5),
    row('x-pic', 'picdem2plus', 3.3), row('x-nrf', 'nano-33-ble', 1.8), row('x-none', 'arduino-uno', undefined)];
  const n = MCU_BOARDS.length;
  t.after(() => MCU_BOARDS.splice(n));
  MCU_BOARDS.push(...rows);
  const pins = (id) => [...boardDescription(id).pins.values()], all = (id, want) => assert.deepEqual([...new Set(pins(id).map((p) => JSON.stringify([p.volts, p.vih, p.voh, p.tolerant])))], [JSON.stringify(want)], id);
  all('arduino-uno', [5, 3, null, null]); all('arduino-leonardo', [5, 1.9, null, null]);
  all('arduino-x328', [3.3, 1.98, null, false]); all('arduino-x32u4', [3.3, 1.56, null, false]);
  assert.ok(['arduino-x328', 'arduino-x32u4'].every((id) => /VCC \+ 0\.5 V/.test(boardDescription(id).tolerance.source) && takes5V(id, 'D2') === null));
  assert.deepEqual([boardDescription('arduino-uno').tolerance, boardDescription('arduino-leonardo').tolerance], [null, null]);
  for (const id of ['arduino-low', 'arduino-low4', 'x-pic', 'x-nrf', 'x-none']) assert.ok(pins(id).every((p) => p.vih === null && p.voh === null), id);
  const said = (a, b) => analyzeSystem({ nodes: [device('a', ...a.slice(0, 2), 'out', a[2]), device('b', ...b.slice(0, 2), 'in', b[2])], links: [{ id: 'w', kind: 'gpio', a: 'a.g', b: 'b.g' }] }, { modules }).diags.map((d) => [d.severity, d.message]);
  const UNO = ['arduino-uno', 'D2'], X328 = ['arduino-x328', 'D2'], X32U4 = ['arduino-x32u4', 'D2'], V18 = ['nexys-a7', 'T8', true];
  // (the 5 V one beside the 3.3 V one: its output an overvoltage there; the other way at most 3.3 V, enough for its 3 V)
  for (const x of [X328, X32U4]) {
    assert.deepEqual(said(UNO, x), [['warning', `w: a's D2, a 5 V output, drives b's D2, a 3.3 V input of the ${x[0]}: ${DAMAGE}`]]);
    assert.deepEqual([said(x, UNO), said(x, ['basys2', 'B2', true]), said(['basys2', 'B2', true], x), said(X328, X32U4)], [[], [], [], []], x[0]);
  }
  // (1.8 V into each: under 3 V, 1.9 V and 1.98 V, over 1.56 V)
  for (const [id, v, vih] of [['arduino-uno', 5, 3], ['arduino-leonardo', 5, 1.9], ['arduino-x328', 3.3, 1.98]])
    assert.deepEqual(said(V18, [id, 'D2']), [['warning', `w: a's x (pin T8), a 1.8 V output, drives b's D2, a ${v} V input of the ${boardDescription(id).name}: ${LOW('most', 1.8, vih)}`]], id);
  assert.deepEqual(said(V18, X32U4), []);
});

test('#5498 a PICDEM 2 Plus\'s inputs, pin by pin (DS39582C: TTL 2 V, Schmitt trigger 4 V, RC3 and RC4 3.5 V), its outputs; the five small boards\' levels, by their chips\' data sheets', () => {
  const said = (a, b) => analyzeSystem({ nodes: [device('a', ...a), device('b', ...b)].map((n, i) => ({ ...n, interfaces: [{ ...n.interfaces[0], dir: i ? 'in' : 'out' }], ...(n.board === 'picdem2plus' ? { firmware: `${n.id}/a.hex` } : {}) })), links: [{ id: 'w', kind: 'gpio', a: 'a.g', b: 'b.g' }] }, { modules }).diags.map((d) => [d.severity, d.message]);
  const pic = boardDescription('picdem2plus'), by = (k, v) => [...pic.pins.values()].filter((p) => p[k] === v).map((p) => p.id).join(' ');
  assert.deepEqual([by('vih', 2), by('vih', 3.5), by('vih', 4), by('vih', null), by('voh', null)],
    ['RA0 RA1 RA2 RA3 RA5 RB0 RB1 RB2 RB3 RB4 RB5 RB6 RB7', 'RC3 RC4', 'RA4 RC0 RC1 RC2 RC5 RC6 RC7 RD0 RD1 RD2 RD3 RD4 RD5 RD6 RD7 RE0 RE1 RE2', '', 'RA4']);
  assert.ok([...pic.pins.values()].every((p) => p.volts === 5 && (p.id === 'RA4' || p.voh === 4.3)));
  const S3E = ['basys2', 'B2', 'out', true], low = (from, volts, pin, board, why) => [['warning', `w: a's ${from}, a ${volts} V output, drives b's ${pin}, a 5 V input of the ${board}: ${why}`]];
  for (const [pin, vih] of [['RB1', null], ['RA0', null], ['RD0', 4], ['RC3', 3.5], ['RA4', 4]]) {
    assert.deepEqual(said(S3E, ['picdem2plus', pin, 'in']), vih ? low('x (pin B2)', 3.3, pin, 'PICDEM 2 Plus', LOW('least', 2.9, vih)) : [], pin);
    assert.deepEqual(said(['arduino-uno', 'D2', 'out'], ['picdem2plus', pin, 'in']), [], `an Uno's into ${pin}`);
  }
  assert.deepEqual(said(['picdem2plus', 'RB1', 'out'], ['basys2', 'B2', 'in', true]), [['warning', `w: a's RB1, a 5 V output, drives b's x (pin B2), a 3.3 V input of the FPGA (LVCMOS33): ${DAMAGE}`]]);
  assert.deepEqual(said(['picdem2plus', 'RB1', 'out'], ['arduino-uno', 'D2', 'in']), []);
  // (each 3.3 V board: its output on an Uno's input, which needs 3 V; an Uno's on it; 1.8 V on it; another's on it, enough)
  for (const [id, pin, vih, voh] of [['xiao-esp32c3', 'GPIO3', 2.475, 2.64], ['xiao-esp32s3', 'GPIO3', 2.475, 2.64], ['esp32-c3-devkitm', 'GPIO3', 2.475, 2.64], ['esp32-s3-devkitc', 'GPIO3', 2.475, 2.64],
    ['d1-mini', 'GPIO5', 2.475, 2.64], ['nodemcu-v1', 'GPIO5', 2.475, 2.64], ['nano-33-ble', 'P43', 2.31, 2.9]]) {
    const { name, pins } = boardDescription(id);
    assert.ok([...pins.values()].every((p) => p.volts === 3.3 && p.tolerant === false && takes5V(id, p.id) === null && (p.id === 'A0' ? p.vih === null && p.voh === null : p.vih === vih && p.voh === voh)), id);
    assert.deepEqual(said([id, pin, 'out'], ['arduino-uno', 'D2', 'in']), low(pin, 3.3, 'D2', 'Arduino Uno', LOW('least', voh, 3)), id);
    assert.deepEqual(said(['arduino-uno', 'D2', 'out'], [id, pin, 'in']), [['warning', `w: a's D2, a 5 V output, drives b's ${pin}, a 3.3 V input of the ${name}: ${DAMAGE}`]], id);
    assert.deepEqual(said(['nexys-a7', 'T8', 'out', true], [id, pin, 'in']), [['warning', `w: a's x (pin T8), a 1.8 V output, drives b's ${pin}, a 3.3 V input of the ${name}: ${LOW('most', 1.8, vih)}`]], id);
    assert.deepEqual([said([id, pin, 'out'], ['arduino-leonardo', 'D2', 'in']), said(S3E, [id, pin, 'in'])], [[], []], id);
  }
});

test('#10123 an ESP32 DevKit V1\'s pins have the DevKitC\'s levels: 3.3 V, none takes 5 V; a 5 V output on one said', () => {
  const kit = boardDescription('esp32-devkitc').pins, { name, pins } = boardDescription('esp32-devkit-v1');
  assert.equal(pins.size, 25);
  for (const [id, p] of pins) {
    assert.deepEqual([p, takes5V('esp32-devkit-v1', id)], [kit.get(id), takes5V('esp32-devkitc', id)], id);
    assert.deepEqual([p.volts, p.tolerant], [3.3, false], id);
  }
  const said = (a, b) => analyzeSystem({ nodes: [device('a', ...a), device('b', ...b)], links: [{ id: 'w', kind: 'gpio', a: 'a.g', b: 'b.g' }] }, { modules }).diags.map((d) => [d.severity, d.message]);
  assert.deepEqual(said(['arduino-uno', 'D2', 'out'], ['esp32-devkit-v1', 'GPIO4', 'in']), [['warning', `w: a's D2, a 5 V output, drives b's GPIO4, a 3.3 V input of the ${name}: ${DAMAGE}`]]);
  assert.deepEqual(said(['esp32-devkitc', 'GPIO4', 'out'], ['esp32-devkit-v1', 'GPIO4', 'in']), []);
});

test('#5498 a PICDEM 4\'s inputs (DS40044G: RB0 to RB7 TTL 2 V, RA0 to RA7 Schmitt triggers 4 V), its outputs, RA4 and RA5 with no high of their own; a GPIO\'s output on RA5, an input only, refused', () => {
  const said = (a, b) => analyzeSystem({ nodes: [device('a', ...a), device('b', ...b)].map((n) => (n.board === 'picdem4' ? { ...n, firmware: `${n.id}/a.hex` } : n)), links: [{ id: 'w', kind: 'gpio', a: 'a.g', b: 'b.g' }] }, { modules }).diags.map((d) => [d.severity, d.message]);
  const pins = [...boardDescription('picdem4').pins.values()], by = (k, v) => pins.filter((p) => p[k] === v).map((p) => p.id).join(' ');
  assert.deepEqual([by('vih', 2), by('vih', 4), by('voh', 4.3), by('voh', null)],
    ['RB0 RB1 RB2 RB3 RB4 RB5 RB6 RB7', 'RA0 RA1 RA2 RA3 RA4 RA5 RA6 RA7', 'RA0 RA1 RA2 RA3 RA6 RA7 RB0 RB1 RB2 RB3 RB4 RB5 RB6 RB7', 'RA4 RA5']);
  assert.ok(pins.every((p) => p.volts === 5 && p.tolerant === null));
  const S3E = ['basys2', 'B2'];
  for (const pin of ['RA0', 'RA4', 'RA5', 'RA7'])
    assert.deepEqual(said([...S3E, 'out', true], ['picdem4', pin, 'in']), [['warning', `w: a's x (pin B2), a 3.3 V output, drives b's ${pin}, a 5 V input of the PICDEM 4: ${LOW('least', 2.9, 4)}`]], pin);
  assert.deepEqual([said([...S3E, 'out', true], ['picdem4', 'RB0', 'in']), said(['arduino-uno', 'D2', 'out'], ['picdem4', 'RA0', 'in']), said(['picdem4', 'RB3', 'out'], ['arduino-uno', 'D2', 'in'])], [[], [], []]);
  assert.deepEqual(said(['picdem4', 'RB3', 'out'], [...S3E, 'in', true]), [['warning', `w: a's RB3, a 5 V output, drives b's x (pin B2), a 3.3 V input of the FPGA (LVCMOS33): ${DAMAGE}`]]);
  assert.deepEqual(said(['picdem4', 'RA5', 'out'], ['arduino-uno', 'D2', 'in'])[0], ['error', 'a.g: RA5 of the PICDEM 4 is an input only']);
});

for (const [id, name] of [['uno-r4-minima', 'Arduino Uno R4 Minima'], ['uno-r4-wifi', 'Arduino Uno R4 WiFi']]) test(`#10124 an ${name}'s levels (R01DS0355EJ0110: VIH 0.8 VCC, 4 V; VOH VCC - 0.8 V, 4.2 V): a 3.3 V board's high warned of on each pin, an Uno's not; its own on 3.3 V an overvoltage`, () => {
  const said = (a, b) => analyzeSystem({ nodes: [device('a', ...a), device('b', ...b)].map((n) => (n.board === id ? { ...n, firmware: `${n.id}/a.hex` } : n)), links: [{ id: 'w', kind: 'gpio', a: 'a.g', b: 'b.g' }] }, { modules }).diags.map((d) => [d.severity, d.message]);
  const { pins } = boardDescription(id);
  assert.equal(pins.size, 20);
  assert.ok([...pins.values()].every((p) => p.volts === 5 && p.vih === 4 && p.voh === 4.2 && p.tolerant === null && takes5V(id, p.id) === null));
  const low = (from, pin, why) => [['warning', `w: a's ${from}, a 3.3 V output, drives b's ${pin}, a 5 V input of the ${name}: ${why}`]];
  for (const pin of pins.keys()) assert.deepEqual(said(['basys2', 'B2', 'out', true], [id, pin, 'in']), low('x (pin B2)', pin, LOW('least', 2.9, 4)), pin);
  // (a Pico's own high is not known: at most its 3.3 V, under these 4 V, not under an Uno's 3 V)
  assert.deepEqual([said(['pico', 'GP2', 'out'], [id, 'D2', 'in']), said(['pico', 'GP2', 'out'], ['arduino-uno', 'D2', 'in'])], [low('GP2', 'D2', LOW('most', 3.3, 4)), []]);
  assert.deepEqual([said(['arduino-uno', 'D2', 'out'], [id, 'D2', 'in']), said([id, 'D2', 'out'], ['arduino-uno', 'D2', 'in'])], [[], []]);
  assert.deepEqual(said([id, 'D2', 'out'], ['basys2', 'B2', 'in', true]), [['warning', `w: a's D2, a 5 V output, drives b's x (pin B2), a 3.3 V input of the FPGA (LVCMOS33): ${DAMAGE}`]]);
});

test('#5498 a Black Pill\'s and a Nucleo-F446RE\'s levels (DS10314, DS10693: VIH 0.7 VDD, VOH VDD - 0.4 V, PC13 to PC15\'s not known), a SuperMini\'s and a Nano ESP32\'s their chips\'', () => {
  const said = (a, b) => analyzeSystem({ nodes: [device('a', ...a), device('b', ...b)].map((n) => (/^(blackpill|nucleo)/.test(n.board) ? { ...n, firmware: `${n.id}/a.hex` } : n)), links: [{ id: 'w', kind: 'gpio', a: 'a.g', b: 'b.g' }] }, { modules }).diags.map((d) => [d.severity, d.message]);
  const UNO = ['arduino-uno', 'D2'], low = (pin, why) => [['warning', `w: a's ${pin}, a 3.3 V output, drives b's D2, a 5 V input of the Arduino Uno: ${why}`]];
  const over = (pin, name) => [['warning', `w: a's D2, a 5 V output, drives b's ${pin}, a 3.3 V input of the ${name}: ${DAMAGE}`]];
  for (const [id, weak, takes, not] of [['blackpill', 'PC13 PC14 PC15', 'PB6', ['PA0', 'PB5']], ['nucleo-f446re', 'PC13', 'PB6', ['PA4', 'PA5']]]) {
    const { name, pins } = boardDescription(id);
    assert.deepEqual([[...pins.values()].filter((p) => p.voh === null).map((p) => p.id).join(' '), [...pins.values()].every((p) => p.vih === 2.31 && [2.9, null].includes(p.voh))], [weak, true], id);
    assert.deepEqual(said([id, 'PB6', 'out'], [...UNO, 'in']), low('PB6', LOW('least', 2.9, 3)), id);
    assert.deepEqual(said([id, 'PC13', 'out'], [...UNO, 'in']), [], `${id}: its high not known, at most 3.3 V`);
    assert.deepEqual(said([...UNO, 'out'], [id, takes, 'in']), [], id);
    for (const pin of not) assert.deepEqual(said([...UNO, 'out'], [id, pin, 'in']), over(pin, name), id);
  }
  for (const [id, pin] of [['esp32c3-supermini', 'GPIO3'], ['nano-esp32', 'GPIO5']]) {
    const { name, pins } = boardDescription(id);
    assert.ok([...pins.values()].every((p) => p.vih === 2.475 && p.voh === 2.64 && p.tolerant === false), id);
    assert.deepEqual([said([id, pin, 'out'], [...UNO, 'in']), said([...UNO, 'out'], [id, pin, 'in'])], [low(pin, LOW('least', 2.64, 3)), over(pin, name)], id);
  }
});

test('#5498 a circuit\'s net: an FPGA\'s 3.3 V on an Uno\'s pin, a board\'s on a 4000 at 5 V, exactly; a 74LS, an analog pin, a net pulled up, none', () => {
  const S3E = [['uno', 'arduino-uno'], ['fpga', 'basys2', 'C6', 'out']];
  assert.deepEqual(onNet(S3E, [['uno', 'D2'], ['fpga', 'JB1']]), [['warning', `bench: fpga JB1 (fpga's, 3.3 V) and uno D2 (uno's, a 5 V input) are on one net: ${LOW('least', 2.9, 3)}`]]);
  assert.deepEqual(onNet(S3E, [['uno', 'A0'], ['fpga', 'JB1']]), []);
  assert.deepEqual(onNet(S3E, [['uno', 'A0'], ['fpga', 'JB1']], { uno: [{ kind: 'gpio', name: 'g', dir: 'in', pins: ['A0'] }] }).length, 1);
  assert.deepEqual(onNet([['pico', 'pico'], ['uno', 'arduino-uno']], [['pico', 'GP2'], ['uno', 'D2']], { pico: [{ kind: 'gpio', name: 'g', dir: 'out', pins: ['GP2'] }] }), []);
  const said = [['warning', `bench: b GP2 (b's, 3.3 V) and U1 1A (a 5 V input) are on one net: if b GP2 drives it, ${LOW('most', 3.3, 3.5)}`]];
  assert.deepEqual(icBench('4069', '1A', 'VDD', ['S1', '+']), said);
  assert.deepEqual(icBench('4069', '1A', 'VDD', ['P1', '3V3']), []);
  assert.deepEqual(icBench('4069', '1A', 'VDD', null), []);
  assert.deepEqual(icBench('7404', '1A', 'VCC', ['S1', '+']), []);
  // (pulled up to 5 V by a resistor; the same resistor to GND, said)
  const R = { more: [{ id: 'R1', type: 'resistor', x: 60, y: 60 }] };
  assert.deepEqual(icBench('4069', '1A', 'VDD', ['S1', '+'], { ...R, wires: [[['R1', '1'], ['U1', '1A']], [['R1', '2'], ['S1', '+']]] }), []);
  assert.deepEqual(icBench('4069', '1A', 'VDD', ['S1', '+'], { ...R, wires: [[['R1', '1'], ['U1', '1A']], [['R1', '2'], ['S1', '-']]] }), said);
});

test('#5498 the Arduino examples: their cables through a level shifter, they check clean; the mark removed, the lesson: exactly the wires their firmware\'s text says', () => {
  const W = { 'uart-avr': ['D1 rx', 'tx D0'], 'spi-avr': ['D13 sck', 'D11 mosi', 'miso D12', 'D10 ss'], 'regs-avr': ['D13 sck', 'D11 mosi', 'miso D12', 'D10 ss'], 'i2c-avr': ['A5 scl', 'A4 sda'] };
  for (const [name, wires] of Object.entries(W)) {
    const dir = new URL(`../examples/${name}/`, import.meta.url), text = fs.readFileSync(new URL('bench/bench.circ.json', dir), 'utf8');
    const system = readBenchModel(text).system, m = normalizeCircuit(JSON.parse(text)), constraints = {};
    for (const n of system.nodes) if (n.constraints) constraints[n.constraints] = fs.readFileSync(new URL(n.constraints, dir), 'utf8');
    const run = (circuit) => analyzeSystem(system, { circuits: { [system.nodes.find((n) => n.circuit).circuit]: circuit }, constraints });
    assert.equal(m.cables.length, 1);
    assert.equal(m.cables[0].shifter, true, name);
    assert.deepEqual(run(m).diags, [], name);
    const bare = run(setCableShifter(m, m.cables[0].id, false).model);
    assert.deepEqual(bare.diags.map((d) => [d.severity, /drives/.test(d.message)]), wires.map(() => ['warning', true]), name);
    assert.deepEqual(bare.wires.map((w) => `${w.from.pin} ${w.to.pin}`), wires, name);
    for (const w of bare.wires) assert.match(w.warnings[0], w.from.node === 'uno' ? /the real board may be damaged/ : /may not read it high \(at least 2\.9 V, it needs 3 V\)/);
    const asm = fs.readdirSync(new URL('uno/', dir)).find((f) => f.endsWith('.asm'));
    assert.match(fs.readFileSync(new URL(`uno/${asm}`, dir), 'utf8'), /goes through a level shifter[^]*5 V, the FPGA's at 3\.3 V[^]*may damage the FPGA's/);
  }
});
