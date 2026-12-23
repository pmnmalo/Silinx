// One description of each board (#5496, core/board-description.js): every FPGA board, each variant, and every processor board,
// against the tables it is a view of; its class and kind; its pins, each once, with a level; its clocks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardDescription } from '../core/board-description.js';
import { BOARDS, resolveBoard } from '../core/devices.js';
import { MCU_BOARDS, boardKind } from '../core/bench-doc.js';
import { DEVICE_CLASSES } from '../core/device-classes.js';

const LEVELS = [1.5, 1.8, 2.5, 3.3, 5];

test('#5496 every FPGA board, in each variant: its class and family, each pin of its resources once, named, with its standard and level', () => {
  for (const b of BOARDS) {
    for (const variant of [undefined, ...(b.variants ?? []).map((v) => v.id)]) {
      const d = boardDescription(b.id, { variant }), r = resolveBoard(b.id, { variant });
      assert.deepEqual([d.id, d.name, d.kind], [b.id, b.name, r.device.family]);
      assert.ok(Object.hasOwn(DEVICE_CLASSES[d.class].subs, d.kind), `${b.id}: ${d.class} ${d.kind}`);
      assert.deepEqual([...d.pins.keys()].sort(), [...new Set(r.resources.flatMap((x) => x.pins.map((p) => String(p).toUpperCase())))].sort(), b.id);
      for (const [id, p] of d.pins) assert.ok(p.id === id && p.label && LEVELS.includes(p.volts), `${b.id} ${id}: ${JSON.stringify(p)}`);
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
