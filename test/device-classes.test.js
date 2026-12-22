// Unit tests (#7899): the device classes' registry (core/device-classes.js): every family, every microcontroller's
// architecture and every board in one class, no sub-class of two; the membership tests that read it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEVICE_CLASSES, PLACES, classOf } from '../core/device-classes.js';
import { FAMILIES, BOARDS, resolveBoard } from '../core/devices.js';
import { deviceFamily } from '../packages/silinx-fpga/src/parts.js';
import { MCU_BOARDS, NODE_KINDS, nodeArch } from '../core/bench-doc.js';
import { DEVICE_SOURCES, deviceKind } from '../core/source-types.js';
import { isMsp430, isStm32, isRp2040C } from '../core/bench-plan.js';
import { isPic24 } from '../core/xc16-compile.js';
import { interfaceAdds } from '../core/bench-node.js';
import { partDef } from '../core/circuit-parts.js';
import '../core/mcu-chips.js';

test('#7899 the classes: each its name, its node kind and its sub-classes, none in two', () => {
  assert.deepEqual(Object.keys(DEVICE_CLASSES), ['fpga', 'mcu', 'codesign']);
  for (const [id, c] of Object.entries(DEVICE_CLASSES)) {
    assert.deepEqual(Object.keys(c), ['name', 'node', 'subs'], id);
    assert.ok(c.name && NODE_KINDS.includes(c.node), id);
    for (const s of Object.keys(c.subs)) assert.equal(classOf(s), id, s);
  }
  const subs = Object.values(DEVICE_CLASSES).flatMap((c) => Object.keys(c.subs));
  assert.equal(new Set(subs).size, subs.length);
  for (const none of ['fpga', 'mcu', 'nope', 'toString', '__proto__', '', null, undefined]) assert.equal(classOf(none), null, String(none));
});

test('#7899 every family of Silinx\'s devices is an FPGA\'s or a co-design device\'s, every architecture of its boards a microcontroller\'s, and no row is left over', () => {
  const families = FAMILIES.map((f) => f.id), archs = [...new Set(MCU_BOARDS.map((b) => b.arch))];
  assert.deepEqual([...Object.keys(DEVICE_CLASSES.fpga.subs), ...Object.keys(DEVICE_CLASSES.codesign.subs)].sort(), families.sort());
  assert.deepEqual(Object.keys(DEVICE_CLASSES.mcu.subs).sort(), archs.sort());
});

test('#7899 every board in its class: the boards with a processing system are the co-design devices, no other', () => {
  const classOfBoard = (b) => { const r = resolveBoard(b.id); return classOf(deviceFamily(r.device)); };
  assert.deepEqual(BOARDS.filter((b) => classOfBoard(b) === 'codesign').map((b) => b.id), ['zybo-z7', 'arty-z7']);
  for (const b of BOARDS) assert.equal(classOfBoard(b), resolveBoard(b.id).board.ps ? 'codesign' : 'fpga', b.id);
  for (const b of MCU_BOARDS) assert.equal(classOf(b.arch), 'mcu', b.id);
});

test('#7899 a node\'s architecture and the tests that ask it; a node of no microcontroller\'s board has none', () => {
  const n = (board, more = {}) => ({ id: 'n', kind: 'mcu', board, ...more });
  assert.deepEqual(MCU_BOARDS.filter((b) => isStm32(n(b.id))).map((b) => b.id), ['nucleo-f401re', 'bluepill']);
  assert.deepEqual(MCU_BOARDS.filter((b) => isMsp430(n(b.id))).map((b) => b.id), ['msp-exp430g2et', 'msp-exp430fr2433']);
  assert.deepEqual(MCU_BOARDS.filter((b) => isPic24(n(b.id))).map((b) => b.id), ['explorer-1632']);
  assert.deepEqual(MCU_BOARDS.filter((b) => isRp2040C(n(b.id, { lang: 'c' }))).map((b) => b.id), ['pico', 'pico-w']);
  assert.deepEqual(MCU_BOARDS.filter((b) => isRp2040C(n(b.id, { lang: 'micropython' }))), []);
  for (const x of [n('basys2'), n('nope'), n(null), {}, null, undefined]) {
    assert.equal(nodeArch(x), null);
    for (const is of [isStm32, isMsp430, isPic24, isRp2040C]) assert.equal(is(x), false);
  }
});

test('#7899 the places are no classes: a node that is one takes its place\'s sources, whatever its kind', () => {
  assert.deepEqual(PLACES, ['bench', 'library']);
  for (const p of PLACES) {
    assert.equal(classOf(p), null);
    assert.equal(deviceKind({ kind: 'circuit', [p]: true }), p);
    assert.ok(DEVICE_SOURCES[p].length);
  }
});

test('#7899 a PS UART is given to the boards with a processing system, asked of the board, not of its name', () => {
  const adds = (type) => interfaceAdds({ id: 'U1', type, x: 0, y: 0 }, partDef(type));
  const drawn = BOARDS.filter((b) => partDef(`fpga-${b.id}`)?.kind === 'board');
  assert.ok(drawn.length > 30, `${drawn.length} boards on the bench`);
  for (const b of drawn) {
    assert.equal(adds(`fpga-${b.id}`).some((a) => a.ps), !!resolveBoard(b.id).board.ps, b.id);
  }
  assert.equal(adds('fpga-zybo-z7').some((a) => a.ps), true);
  assert.equal(adds('pico').some((a) => a.ps), false);
});
