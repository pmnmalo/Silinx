// One description of each board (#5496, core/board-description.js): every FPGA board, each variant, and every processor board,
// against the tables it is a view of; its class and kind; its pins, each once, with a level; its clocks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardDescription } from '../core/board-description.js';
import { BOARDS, resolveBoard } from '../core/devices.js';
import { checkSystem } from '../core/bench-check.js';
import { MCU_BOARDS, boardKind } from '../core/bench-doc.js';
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
