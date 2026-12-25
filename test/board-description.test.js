// One description of each board (#5496, core/board-description.js): every FPGA board, each variant, and every processor board,
// against the tables it is a view of; its class and kind; its pins, each once, with a level; its clocks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardDescription, takes5V } from '../core/board-description.js';
import { BOARDS, resolveBoard } from '../core/devices.js';
import { checkSystem } from '../core/bench-check.js';
import { MCU_BOARDS, boardKind } from '../core/bench-doc.js';
import { BOARD_PARTS, loadBoardIo } from '../core/circuit-boards.js';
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
  assert.deepEqual(basys2.pins.get('M5'), { id: 'M5', label: 'LEDs LD0..LD7', std: 'LVCMOS33', volts: 3.3, tolerant: null, vih: 2, voh: 2.9 });
  assert.deepEqual(basys2.clocks, [{ name: 'mclk', pin: 'B8', hz: 50e6 }, { name: 'uclk', pin: 'M6', hz: null }]);
  assert.deepEqual(boardDescription('arduino-uno').pins.get('D13'), { id: 'D13', label: null, std: null, volts: 5, tolerant: null, vih: 3, voh: null });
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
  const warned = (pin, volts, std) => [['warning', `w: uno's D2, a 5 V output, drives fpga's x (pin ${pin}), a ${volts} V input of the FPGA (${std}): the real board may be damaged; use a level shifter or a divider`]];
  for (const [board, pin, volts, std] of [['nexys-a7', 'T8', 1.8, 'LVCMOS18'], ['nexys-a7', 'J15', 3.3, 'LVCMOS33'], ['certus-nx-versa', 'L10', 1.5, 'LVCMOS15H'], ['certus-nx-versa', 'E16', 1.8, 'LVCMOS18'],
    ['certus-nx-versa', 'J16', 3.3, 'LVCMOS33'], ['tangnano4k', '20', 1.8, 'LVCMOS18'], ['tangnano4k', '33', 2.5, 'LVCMOS25'], ['de2-115', 'PIN_AB28', 2.5, '2.5 V'], ['de2-115', 'PIN_AB20', 3.3, '3.3-V LVTTL'],
    ['orangecrab', 'J17', 1.35, 'SSTL135_I'], ['icebreaker', '10', 3.3, 'SB_LVCMOS'], ['s3e-starter', 'L13', 3.3, 'LVTTL']]) {
    assert.deepEqual(said(board, pin), warned(pin, volts, std), `${board} ${pin}`);
  }
  assert.deepEqual(said('gatemate-evb', 'IO_SA_A0'), []);
});

// the pins that take 5 V (#5496), by the data sheets' tables, told here again: the others of each board do not, or are not known
const PULLS = 'with its internal pull-up and pull-down off';
const TAKES_5V = {
  'explorer-1632': ['as a digital input', 'RA0 RA1 RA2 RA3 RA4 RA5 RA14 RA15 RC1 RC2 RC3 RD0 RD1 RD2 RD3 RD4 RD5 RD8 RD9 RD10 RD11 RD12 RD13 RD14 RD15 RE0 RE1 RE2 RE3 RE5 RE6 RE7 RE8 RF0 RF1 RF2 RF3 RF4 RF5 RF7 RF8 RF12 RF13 RG0 RG1 RG12 RG13 RG14 RG15', 'RC12'],
  'explorer-1632-pic32': ['while its board is powered', 'RA0 RA1 RA2 RA3 RA4 RA5 RA6 RA7 RA14 RA15 RC1 RC2 RC3 RC4 RD0 RD1 RD2 RD3 RD4 RD5 RD6 RD7 RD8 RD9 RD10 RD11 RD12 RD13 RD14 RD15 RE0 RE1 RE2 RE3 RE4 RE5 RE6 RE7 RE8 RE9 RF0 RF1 RF2 RF3 RF4 RF5 RF6 RF7 RF8 RF12 RF13 RG0 RG1 RG2 RG3 RG6 RG7 RG8 RG9 RG12 RG13 RG14 RG15', ''],
  'explorer-1632-dspic33': ['while its board is powered', 'RA0 RA1 RA2 RA3 RA4 RA5 RA14 RA15 RD0 RD1 RD2 RD3 RD4 RD5 RD8 RD9 RD10 RD11 RD12 RD13 RD14 RD15 RF0 RF1 RF2 RF3 RF4 RF5 RF8 RF12 RF13 RG0 RG1 RG12 RG13 RG14 RG15', ''],
  bluepill: [`while its board is powered, ${PULLS}`, 'PA8 PA9 PA10 PA11 PA12 PA15 PB3 PB4 PB6 PB7 PB8 PB9 PB10 PB11 PB12 PB13 PB14 PB15', ''],
  'nucleo-f401re': [`not in analog mode, ${PULLS}`, '*', ''],
  blackpill: [`not in analog mode, ${PULLS}`, 'PA1 PA2 PA3 PA4 PA5 PA6 PA7 PA8 PA9 PA10 PA11 PA12 PA15 PB0 PB1 PB2 PB3 PB4 PB6 PB7 PB8 PB9 PB10 PB12 PB13 PB14 PB15 PC13 PC14 PC15', ''],
  'nucleo-f446re': [`not in analog mode, ${PULLS}`, 'PA0 PA1 PA2 PA3 PA6 PA7 PA8 PA9 PA10 PA11 PA12 PA15 PB0 PB1 PB2 PB3 PB4 PB5 PB6 PB7 PB8 PB9 PB10 PB12 PB13 PB14 PB15 PC0 PC1 PC2 PC3 PC4 PC5 PC6 PC7 PC8 PC9 PC10 PC11 PC12 PC13 PD2', ''],
  pico2: ['while its board is powered', 'GP0 GP1 GP2 GP3 GP4 GP5 GP6 GP7 GP8 GP9 GP10 GP11 GP12 GP13 GP14 GP15 GP16 GP17 GP18 GP19 GP20 GP21 GP22 GP25', ''],
};
TAKES_5V['pico2-w'] = [TAKES_5V.pico2[0], TAKES_5V.pico2[1].replace(' GP25', ''), ''];   // (its LED its wireless chip's, #9711)
const NONE_5V = ['esp32-devkitc', 'esp32-devkit-v1', 'esp32-c3-devkitm', 'esp32-s3-devkitc', 'msp-exp430g2et', 'msp-exp430fr2433', 'xiao-esp32c3', 'xiao-esp32s3', 'd1-mini', 'nodemcu-v1', 'nano-33-ble', 'esp32c3-supermini', 'nano-esp32', 'arduino-pro-mini-3v3', 'pro-micro-3v3'];

test('#5496 the pins that take 5 V, pin by pin, their condition and their source; not known: said by no source, an FPGA\'s among them', () => {
  for (const b of MCU_BOARDS) {
    const d = boardDescription(b.id), at = (v) => [...d.pins.values()].filter((p) => p.tolerant === v).map((p) => p.id).join(' ');
    const [when, yes, unknown] = TAKES_5V[b.id] ?? [null, '', NONE_5V.includes(b.id) ? '' : b.pins.join(' ')];
    assert.deepEqual([at(true), at(null)], [yes === '*' ? b.pins.join(' ') : yes, unknown], b.id);
    if (unknown === b.pins.join(' ')) assert.equal(d.tolerance, null, b.id);
    else assert.ok(d.tolerance.when === when && /(table|ratings)/.test(d.tolerance.source), `${b.id}: ${JSON.stringify(d.tolerance)}`);
  }
  for (const b of BOARDS) { const d = boardDescription(b.id); assert.ok(d.tolerance === null && [...d.pins.values()].every((p) => p.tolerant === null), b.id); }
});

test('#5496 the Arduinos, 5 V boards all: every pin at 5 V, no 3.3 V chip\'s tolerance; from one to another no warning, each one\'s output on a 3.3 V board warned of', () => {
  const five = MCU_BOARDS.filter((b) => b.vio === 5).map((b) => b.id);
  for (const id of ['arduino-uno', 'arduino-nano', 'arduino-mega', 'arduino-leonardo', 'uno-r4-minima', 'uno-r4-wifi']) assert.ok(five.includes(id), id);
  const wire = (from, to, pin) => checkSystem({ nodes: [{ id: 'a', kind: 'mcu', board: from, firmware: 'a/a.hex', interfaces: [{ kind: 'gpio', name: 'g', dir: 'out', pins: ['D2'] }] },
    { id: 'b', kind: 'mcu', board: to, firmware: 'b/b.hex', interfaces: [{ kind: 'gpio', name: 'g', dir: 'in', pins: [pin] }] }], links: [{ id: 'w', kind: 'gpio', a: 'a.g', b: 'b.g' }] }).map((x) => x.message).filter((m) => /\d V/.test(m));
  for (const id of five) {
    const d = boardDescription(id);
    assert.equal(d.tolerance, null, id);
    assert.ok([...d.pins.values()].every((p) => p.volts === 5 && p.tolerant === null), id);
    if (!/^(arduino|uno)-/.test(id)) continue;
    for (const to of ['arduino-uno', 'arduino-mega', 'arduino-leonardo', 'uno-r4-minima', 'uno-r4-wifi']) assert.deepEqual(wire(id, to, 'D3'), [], `${id} to ${to}`);
    assert.deepEqual(wire(id, 'pico', 'GP3'), ['w: a\'s D2, a 5 V output, drives b\'s GP3, a 3.3 V input of the Raspberry Pi Pico: the real board may be damaged; use a level shifter or a divider'], id);
  }
});

test('#5496 Check Bench: an Uno\'s 5 V output on every pin of every 3.3 V processor board: a warning, but on a pin that takes 5 V, silent, its condition for its tip', () => {
  for (const b of MCU_BOARDS.filter((x) => x.vio < 5)) {
    for (const p of b.pins) {
      const d = checkSystem({ nodes: [{ id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'uno/a.hex', interfaces: [{ kind: 'gpio', name: 'g', dir: 'out', pins: ['D2'] }] },
        { id: 'n', kind: 'mcu', board: b.id, firmware: 'n/a.hex', interfaces: [{ kind: 'gpio', name: 'i', dir: 'in', pins: [p] }] }], links: [{ id: 'w', kind: 'gpio', a: 'uno.g', b: 'n.i' }] });
      const [when, yes] = TAKES_5V[b.id] ?? [null, ''], takes = yes === '*' || yes.split(' ').includes(p);
      assert.deepEqual(d.filter((x) => /5 V/.test(x.message)).map((x) => [x.severity, x.message]),
        takes ? [] : [['warning', `w: uno's D2, a 5 V output, drives n's ${p}, a 3.3 V input of the ${b.name}: the real board may be damaged; use a level shifter or a divider`]], `${b.id} ${p}`);
      assert.equal(takes5V(b.id, p), takes ? when : null, `${b.id} ${p}`);
    }
  }
});

test('#5496 what a board has on it is drawn at its own level: the description\'s, on every board; none given, the board\'s 3.3 V', async () => {
  await loadBoardIo();
  let n = 0;
  for (const part of BOARD_PARTS) {
    for (const q of part.pins.filter((x) => x.onboard)) {
      const p = boardDescription(part.board).pins.get(String(q.loc ?? q.name).toUpperCase());   // (a Pro Mini's A4 to A7, off the grid, by their names)
      assert.equal(q.volts, p.volts ?? 3.3, `${part.type} ${q.name}`);
      if (q.volts !== 3.3) n++;
    }
  }
  assert.ok(n > 100, String(n));
  const volts = (type, name) => BOARD_PARTS.find((p) => p.type === type).pins.find((q) => q.name === name).volts;
  assert.deepEqual([volts('fpga-nexys-a7', 'SW8'), volts('fpga-nexys-a7', 'SW0'), volts('fpga-de2-115', 'LED0'), volts('fpga-orangecrab', 'BTN_N')], [1.8, 3.3, 2.5, 1.35]);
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
  for (const id of ['arduino-uno', 'arduino-nano', 'arduino-pro-mini', 'arduino-pro-mini-3v3', 'arduino-mega', 'arduino-leonardo', 'pro-micro', 'pro-micro-3v3', 'xiao-esp32c3', 'xiao-esp32s3', 'd1-mini', 'nodemcu-v1', 'nano-33-ble', 'uno-r4-minima', 'uno-r4-wifi', 'pico', 'bluepill', 'microbit-v2', 'cmod-a7']) assert.deepEqual(names(id), [], id);
  // (UG230, figs. 15-8 to 15-11: #8997)
  assert.deepEqual(names('s3e-starter'), ['J1', 'J2', 'J4']);
  assert.deepEqual([names('esp32-devkitc'), names('esp32-devkit-v1'), names('orangecrab'), names('papilio-one'), names('nexys2')], [['J2', 'J3'], ['J1', 'J2'], ['J2', 'J1'], ['A', 'B', 'C'], ['JA', 'JB', 'JC']]);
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
