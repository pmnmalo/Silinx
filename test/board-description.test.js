// One description of each board (#5496, core/board-description.js): every FPGA board, each variant, and every processor board,
// against the tables it is a view of; its class and kind; its pins, each once, with a level; its clocks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardDescription } from '../core/board-description.js';
import { BOARDS, resolveBoard } from '../core/devices.js';
import { checkSystem } from '../core/bench-check.js';
import { MCU_BOARDS, boardKind } from '../core/bench-doc.js';
import { BOARD_PARTS } from '../core/circuit-boards.js';
import { DEVICE_CLASSES } from '../core/device-classes.js';

const LEVELS = [1.35, 1.5, 1.8, 2.5, 3.3];

test('#5496 every FPGA board, in each variant: its class and family, each pin of its resources once, named, with its standard and level', () => {
  for (const b of BOARDS) {
    for (const variant of [undefined, ...(b.variants ?? []).map((v) => v.id)]) {
      const d = boardDescription(b.id, { variant }), r = resolveBoard(b.id, { variant });
      assert.deepEqual([d.id, d.name, d.kind], [b.id, b.name, r.device.family]);
      assert.ok(Object.hasOwn(DEVICE_CLASSES[d.class].subs, d.kind), `${b.id}: ${d.class} ${d.kind}`);
      assert.deepEqual([...d.pins.keys()].sort(), [...new Set(r.resources.flatMap((x) => x.pins.map((p) => String(p).toUpperCase())))].sort(), b.id);
      for (const [id, p] of d.pins) assert.ok(p.id === id && p.label && (p.std ? LEVELS.includes(p.volts) : p.volts === null), `${b.id} ${id}: ${JSON.stringify(p)}`);
    }
  }
});

test('#5496 every processor board: its kind, each pin of its row once, at its board\'s level, its chip\'s clock', () => {
  for (const b of MCU_BOARDS) {
    const d = boardDescription(b.id);
    assert.deepEqual([d.id, d.name, d.class, d.kind], [b.id, b.name, 'mcu', boardKind(b)]);
    assert.deepEqual([...d.pins.keys()], b.pins, `${b.id}: a pin twice, or another`);
    assert.ok([...d.pins.values()].every((p) => p.volts === b.vio && p.std === null && p.label === null), b.id);
    assert.deepEqual(d.clocks, [{ name: b.mcu, pin: null, hz: b.clockHz }]);
  }
});

test('#5496 a board as it is: the Basys2\'s clock, LED and socket; the Uno\'s 5 V; the Zybo Z7 a co-design device', () => {
  const basys2 = boardDescription('basys2');
  assert.deepEqual(basys2.pins.get('M5'), { id: 'M5', label: 'LEDs LD0..LD7', std: 'LVCMOS33', volts: 3.3 });
  assert.deepEqual(basys2.clocks, [{ name: 'mclk', pin: 'B8', hz: 50e6 }, { name: 'uclk', pin: 'M6', hz: null }]);
  assert.deepEqual(boardDescription('arduino-uno').pins.get('D13'), { id: 'D13', label: null, std: null, volts: 5 });
  assert.equal(boardDescription('zybo-z7').class, 'codesign');
  assert.equal(boardDescription('certus-nx-versa').pins.size > 0, true);
});

test('#5496 no board, no description', () => {
  for (const none of ['nope', '', null, undefined, '__proto__']) assert.equal(boardDescription(none), null);
});

test('#9910 each pin\'s own level, and none guessed: the Nexys A7\'s, the Certus-NX Versa\'s, the Tang Nano 4K\'s, the DE2-115\'s, the OrangeCrab\'s, the GateMate\'s; the iCE40\'s 3.3 V', () => {
  const levels = (board, ...pins) => pins.map((p) => boardDescription(board).pins.get(p).volts);
  assert.deepEqual(levels('nexys-a7', 'T8', 'U8', 'J15'), [1.8, 1.8, 3.3]);
  for (const b of ['certus-nx-versa', 'certus-nx-versa-vga']) assert.deepEqual(levels(b, 'L10', 'L11', 'R3', 'E16', 'J16', 'G4'), [1.5, 1.5, 1.5, 1.8, 3.3, 1.8]);
  assert.deepEqual(levels('tangnano4k', '20', '21', '22', '23', '33', '14'), [1.8, 1.8, 1.8, 1.8, 2.5, 1.8]);
  assert.deepEqual(levels('tangnano4k-vga', '10', '39', '20', '33'), [3.3, 3.3, 1.8, 2.5]);
  assert.deepEqual(levels('de2-115', 'PIN_AB28', 'PIN_AB20', 'PIN_Y19'), [2.5, 3.3, 3.3]);
  assert.deepEqual([...levels('orangecrab', 'J17'), ...levels('orangecrab-vga', 'J17')], [1.35, 1.35]);
  for (const b of BOARDS) {
    const pins = [...boardDescription(b.id).pins.values()];
    // (no level: the boards whose description gives no standard, the GateMate's alone)
    assert.equal(pins.some((p) => p.volts === null), /^gatemate-evb/.test(b.id), b.id);
    if (resolveBoard(b.id).device.family === 'ice40') assert.ok(pins.every((p) => p.volts === 3.3), b.id);
  }
});

test('#9910 Check Bench: an Uno\'s 5 V output on each of them, its level and its standard said; a level not known, not compared', () => {
  const said = (board, pin) => checkSystem({
    nodes: [{ id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'uno/a.hex', interfaces: [{ kind: 'gpio', name: 'g', dir: 'out', pins: ['D2'] }] },
      { id: 'fpga', kind: 'fpga', board, module: 'top', pins: { x: pin }, interfaces: [{ kind: 'gpio', name: 'i', dir: 'in', pins: ['x'] }] }],
    links: [{ id: 'w', kind: 'gpio', a: 'uno.g', b: 'fpga.i' }],
  }, { modules: { top: [{ name: 'x', dir: 'in', width: 1 }] } }).map((d) => [d.severity, d.message]);
  const warned = (pin, volts, std) => [['warning', `w: uno's D2, a 5 V output, drives fpga's x (pin ${pin}), a ${volts} V input of the FPGA (${std}): a level shifter or a divider on the real boards`]];
  for (const [board, pin, volts, std] of [['nexys-a7', 'T8', 1.8, 'LVCMOS18'], ['nexys-a7', 'J15', 3.3, 'LVCMOS33'], ['certus-nx-versa', 'L10', 1.5, 'LVCMOS15H'], ['certus-nx-versa', 'E16', 1.8, 'LVCMOS18'],
    ['certus-nx-versa', 'J16', 3.3, 'LVCMOS33'], ['tangnano4k', '20', 1.8, 'LVCMOS18'], ['tangnano4k', '33', 2.5, 'LVCMOS25'], ['de2-115', 'PIN_AB28', 2.5, '2.5 V'], ['de2-115', 'PIN_AB20', 3.3, '3.3-V LVTTL'],
    ['orangecrab', 'J17', 1.35, 'SSTL135_I'], ['icebreaker', '10', 3.3, 'SB_LVCMOS'], ['s3e-starter', 'L13', 3.3, 'LVTTL']]) {
    assert.deepEqual(said(board, pin), warned(pin, volts, std), `${board} ${pin}`);
  }
  assert.deepEqual(said('gatemate-evb', 'IO_SA_A0'), []);
});

// the connectors (#5496): each board's, from its drawing
const conns = (id) => Object.fromEntries(boardDescription(id).connectors.map((c) => [c.name, c]));

test('#5496 every board\'s connectors: each drawn pin of one once, its number once, its signals the board\'s own pins, its supplies\' volts', () => {
  for (const b of [...BOARDS, ...MCU_BOARDS]) {
    const d = boardDescription(b.id), drawn = (BOARD_PARTS.find((p) => p.board === b.id)?.pins ?? []).filter((p) => !p.onboard);
    const all = d.connectors.flatMap((c) => c.pins);
    assert.equal(new Set(d.connectors.map((c) => c.name)).size, d.connectors.length, b.id);
    // (a board's connectors all named, or none is; but the DE10-Lite's Arduino header, beside its JP1, and
    // the PICDEM 2 Plus's +5V and GND, holes of its prototype area)
    const unnamed = b.id === 'de10-lite' ? drawn.filter((p) => /^(D\d+|SCL|SDA|RESET)$/.test(p.name) || (p.supply && !p.conn)).length : b.id === 'picdem2plus' ? drawn.filter((p) => p.supply && !p.conn).length : 0;
    if (b.id === 'de10-lite') assert.equal(unnamed, 24);
    if (b.id === 'picdem2plus') assert.equal(unnamed, 2);
    assert.equal(all.length, d.connectors.length ? drawn.length - unnamed : 0, `${b.id}: a header's pin in no connector`);
    for (const c of d.connectors) {
      const nos = c.pins.map((p) => p.no).filter((n) => n !== null);
      assert.equal(new Set(nos).size, nos.length, `${b.id} ${c.name}: a number twice`);
      assert.ok(nos.length === 0 || nos.length === c.pins.length, `${b.id} ${c.name}: some of its pins with no number`);
      for (const p of c.pins) {
        if (p.supply !== null) assert.ok(p.pin === null && [0, 2.5, 3.3, 5].includes(p.supply), `${b.id} ${c.name} ${p.name}`);
        else if (p.pin !== null && d.class === 'mcu') assert.ok(d.pins.has(p.pin), `${b.id} ${c.name} ${p.name}: ${p.pin}`);
      }
    }
  }
});

test('#5496 a Pmod: its eight signals its resource\'s pins in their order, 5 and 11 GND, 6 and 12 at 3.3 V', () => {
  // (the Basys2's JA: two of its pins its UART's in its description, #2537)
  const OWN = { 'basys2 JA': ['B2', 'A3', 'J3', 'B5'] };
  let n = 0;
  for (const b of BOARDS) for (const c of boardDescription(b.id).connectors) {
    const res = b.resources.find((r) => r.name === c.name.toLowerCase());
    if (!/^J([A-D]|XADC)$/.test(c.name) || !res) continue;
    const by = new Map(c.pins.map((p) => [p.no, p]));
    assert.ok(c.pmod, `${b.id} ${c.name}`);
    assert.deepEqual([1, 2, 3, 4, 7, 8, 9, 10].filter((k) => by.has(k)).map((k) => by.get(k).pin), (OWN[`${b.id} ${c.name}`] ?? res.pins).map((p) => p.toUpperCase()), `${b.id} ${c.name}`);
    assert.deepEqual([5, 6].map((k) => by.get(k).supply), [0, 3.3]);
    n++;
  }
  assert.ok(n >= 30, `${n} Pmods`);
});

test('#5496 the connectors as the boards\' documents have them, and none named or numbered where no source does', () => {
  const nucleo = conns('nucleo-f401re'), names = (id) => Object.keys(conns(id));
  assert.deepEqual([nucleo.CN10.pins[10], nucleo.CN7.pins[15]].map((p) => [p.no, p.name, p.pin, p.supply]), [[11, 'PA5', 'PA5', null], [16, '3V3', null, 3.3]]);
  assert.deepEqual(conns('explorer-1632').J46.pins.slice(0, 2).map((p) => [p.no, p.name]), [[1, 'P77'], [2, 'P76']]);
  // (Nologo Tech's schematic: H1 from GPIO5, at the socket, H2 from GPIO0, at the antenna)
  assert.deepEqual([conns('esp32c3-supermini').H1.pins[0], conns('esp32c3-supermini').H2.pins[0]].map((p) => [p.no, p.name]), [[1, 'GPIO5'], [1, 'GPIO0']]);
  assert.deepEqual(conns('msp-exp430g2et').J2.pins.map((p) => p.no), [20, 19, 18, 17, 16, 15, 14, 13, 12, 11]);
  for (const id of ['arduino-uno', 'arduino-nano', 'arduino-mega', 'arduino-leonardo', 'xiao-esp32c3', 'xiao-esp32s3', 'd1-mini', 'nodemcu-v1', 'nano-33-ble', 'pico', 'bluepill', 'microbit-v2', 'cmod-a7', 's3e-starter']) assert.deepEqual(names(id), [], id);
  assert.deepEqual([names('esp32-devkitc'), names('orangecrab'), names('papilio-one'), names('nexys2')], [['J2', 'J3'], ['J2', 'J1'], ['A', 'B', 'C'], ['JA', 'JB', 'JC']]);
  for (const [id, c] of [['esp32-devkitc', 'J2'], ['orangecrab', 'J1'], ['msp-exp430g2et', 'J3'], ['ulx3s', 'J1']]) assert.ok(conns(id)[c].pins.every((p) => p.no === null), `${id} ${c}`);
});

test('#5506 the PICDEM 2 Plus\'s connectors: its five ports\' headers, numbered from 0 as its silkscreen (DS51275D, figure A-1), none a Pmod', () => {
  const d = boardDescription('picdem2plus');
  assert.deepEqual(d.connectors.map((c) => [c.name, c.pmod, c.pins.map((p) => p.no)]), [['RA', 6], ['RB', 8], ['RC', 8], ['RD', 8], ['RE', 3]]
    .map(([port, n]) => [`${port} PORT`, false, Array.from({ length: n }, (_, k) => k)]));
  for (const c of d.connectors) for (const p of c.pins) assert.deepEqual([p.name, p.pin, p.supply], [`${c.name.slice(0, 2)}${p.no}`, `${c.name.slice(0, 2)}${p.no}`, null]);
  assert.equal(d.connectors.reduce((n, c) => n + c.pins.length, 0), d.pins.size, 'every pin of its PIC16F877A on a header, once');
});

test('#10068 the PICDEM 4\'s connector: its prototype area\'s J15, numbered 1 to 18 as its schematic (DS51337B, figure A-7), its OSC2 RA6 and its OSC1 RA7', () => {
  const d = boardDescription('picdem4'), [j15, ...more] = d.connectors, by = [...j15.pins].sort((a, b) => a.no - b.no);
  assert.deepEqual([j15.name, j15.pmod, more], ['J15', false, []]);
  const pins = ['RB0', 'RB1', 'RB2', 'RB3', 'RB4', 'RB5', 'RB6', 'RB7', 'RA0', 'RA1', 'RA2', 'RA3', 'RA4', 'RA5', 'RA6', 'RA7'];
  assert.deepEqual(by.map((p) => [p.no, p.pin, p.supply]), [...pins.map((p, i) => [i + 1, p, null]), [17, null, 5], [18, null, 0]]);
  assert.equal(d.pins.size, 16, 'every pin of its PIC16F628A on it, once');
});
