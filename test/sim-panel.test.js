// The inputs' controls of Try it's panel (#8214, web/js/sim-panel.js simInputControls), every editor's: a bit's button
// toggling it, a held button's press, a clock source's level shown, a vector's field (hex, binary or decimal typed, ↑ / ↓,
// a value that is none refused); made once per set of inputs and kept (#240). The editors: test/ui/try-panel.test.js.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { installDom } from './dom-stub.mjs';

let C;
before(async () => {
  installDom();
  C = await import('../web/js/sim-panel.js');
});

test('#8214 typedNumber: hex, binary and decimal of a width; null when it is none or too wide', () => {
  const n = (s, w = 8) => C.typedNumber(s, w);
  assert.deepEqual(['0x1F', '1fh', '0b101', '101b', '42', ' 2_5 ', '255', '0'].map((s) => n(s)), [31, 31, 5, 5, 42, 25, 255, 0]);
  assert.deepEqual(['', 'x', '0x', '0b2', '-1', '1.5', '256', '0x100'].map((s) => n(s)), Array(8).fill(null));
  assert.equal(n('15', 4), 15);
  assert.equal(n('16', 4), null);
});

test('#8214 values() inputs (the state diagram\'s, the ASM chart\'s, the Petri net\'s): a bit toggled, a vector typed, stepped, refused', () => {
  const vals = { go: 0, n: 3 };
  let changes = 0;
  const controls = C.simInputControls({ inputs: () => [{ name: 'go', width: 1 }, { name: 'n', width: 4 }], values: () => vals, changed: () => changes++ });
  const el = controls();
  const [bit] = el.find('fsm-bit'), [field] = el.find('fsm-bus');
  assert.equal(bit.textContent, 'go = 0');
  assert.equal(bit.attrs.title, 'Click to toggle the input');
  assert.equal(field.value, '3');
  assert.equal(field.attrs.title, '4 bits: hex 0x1F, binary 0b101 or decimal; ↑ / ↓ add / subtract 1');
  bit.fire('click');
  assert.equal(vals.go, 1);
  assert.equal(controls(), el, 'kept: the same element');
  assert.equal(bit.textContent, 'go = 1');
  assert.ok(bit.classList.contains('on'));
  field.value = '0xA'; field.fire('change');
  assert.deepEqual([vals.n, field.classList.contains('bad')], [10, false]);
  field.value = '0b11'; field.fire('keydown', { key: 'Enter' });
  assert.equal(vals.n, 3);
  field.fire('keydown', { key: 'ArrowUp' });
  assert.deepEqual([vals.n, field.value], [4, '4']);
  vals.n = 15; field.fire('keydown', { key: 'ArrowUp' });
  assert.equal(vals.n, 15, 'at most 2^width - 1');
  vals.n = 0; field.fire('keydown', { key: 'ArrowDown' });
  assert.equal(vals.n, 0, 'at least 0');
  // a value that is none: the field red, the input as it was; Esc: its value again
  const n0 = changes;
  field.value = '16'; field.fire('change');
  assert.deepEqual([vals.n, field.classList.contains('bad'), changes], [0, true, n0]);
  field.fire('keydown', { key: 'Escape' });
  assert.deepEqual([field.value, field.classList.contains('bad')], ['0', false]);
  // (a field being typed in is not overwritten by a redraw)
  globalThis.document.activeElement = field; field.value = '0x'; vals.n = 7; controls();
  assert.equal(field.value, '0x');
  globalThis.document.activeElement = null; controls();
  assert.equal(field.value, '7');
  // other inputs: other controls
  assert.notEqual(C.simInputControls({ inputs: () => [{ name: 'go', width: 2 }], values: () => vals, changed() {} })(), el);
});

test('#8214 an editor\'s own inputs: its toggle, a held button\'s press and release, a clock source\'s level disabled, its set and step', () => {
  const log = [];
  let lv = { a: '0', b: false, clk: true }, bus = 5n;
  const inputs = () => [
    { name: 'a', width: 1, text: () => lv.a, on: () => lv.a === '1', toggle: () => { log.push('toggle a'); lv.a = lv.a === '1' ? '0' : '1'; } },
    { name: 'b', width: 1, text: () => (lv.b ? '1' : '0'), on: () => lv.b, press: (down) => { log.push(`press b ${down}`); lv.b = down; } },
    { name: 'clk', width: 1, fixed: true, text: () => (lv.clk ? '1' : '0'), on: () => lv.clk, title: 'A clock source: its level changes by itself' },
    { name: 'd', width: 8, text: () => bus.toString(16), set: (s) => { if (!/^[0-9a-f]+$/i.test(s)) return false; bus = BigInt(`0x${s}`); return true; }, step: (d) => { bus += BigInt(d); } },
  ];
  const controls = C.simInputControls({ inputs, values: () => ({}), changed: () => log.push('changed') });
  const el = controls();
  const [a, b, clk] = el.find('fsm-bit'), [d] = el.find('fsm-bus');
  assert.deepEqual([a, b, clk].map((x) => x.textContent), ['a = 0', 'b = 0', 'clk = 1']);
  assert.deepEqual([b.classList.contains('fsm-press'), b.attrs.title, clk.disabled, clk.classList.contains('on')], [true, 'Press and hold to press the button', true, true]);
  a.fire('click');
  b.fire('pointerdown');
  assert.ok(b.classList.contains('held'));
  b.fire('pointerup'); b.fire('lostpointercapture');
  clk.fire('click');
  assert.deepEqual(log, ['toggle a', 'changed', 'press b true', 'changed', 'press b false', 'changed'], 'pressed once, released once; the clock not clicked');
  b.fire('keydown', { key: ' ' }); b.fire('keyup', { key: ' ' });
  assert.deepEqual(log.slice(-4), ['press b true', 'changed', 'press b false', 'changed'], 'Space presses it too');
  controls();
  assert.equal(a.textContent, 'a = 1');
  assert.equal(d.value, '5');
  d.value = '1f'; d.fire('change');
  assert.equal(bus, 31n);
  d.value = 'zz'; d.fire('change');
  assert.deepEqual([bus, d.classList.contains('bad')], [31n, true]);
  d.fire('keydown', { key: 'ArrowDown' });
  assert.deepEqual([bus, d.value, d.classList.contains('bad')], [30n, '1e', false]);
  // (the handlers of the last call: an input's closures made again keep their controls)
  lv = { a: '0', b: false, clk: false };
  controls();
  assert.deepEqual([a.textContent, clk.classList.contains('on')], ['a = 0', false]);
});
