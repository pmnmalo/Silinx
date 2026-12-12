// A schematic's inputs while it is tried out (web/js/sch-live-panel.js, #8214), on its live simulation (core/schlive.js):
// a marker clicked and its button in Try it's panel the same action (a bit toggled, a clock's cycle, a bidirectional one
// driven 0, 1 and released); a bus's field in the Buses' format, a value that does not fit refused, ↑ / ↓, Z releasing a
// bidirectional bus. The panel in the editor: test/ui/try-panel-inputs.test.js.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { installDom } from './dom-stub.mjs';
import { newDoc } from '../core/schdoc.js';
import { buildLiveSim } from '../core/schlive.js';

let P;
before(async () => { installDom(); P = await import('../web/js/sch-live-panel.js'); });

// a → y, d(3:0) → q(3:0), b (bidirectional, 4 bits) → z(3:0), e (bidirectional, 1 bit) → w
function doc() {
  const d = newDoc('s', 'vhdl');
  const pair = (k, a, b, w, dir = 'in') => {
    const y = 100 * k;
    d.ports.push({ id: `I${k}`, name: a, dir, width: w, x: 100, y }, { id: `O${k}`, name: b, dir: 'out', width: w, x: 300, y });
    d.wires.push({ id: `W${k}`, points: [{ x: 100, y }, { x: 300, y }] });
  };
  pair(1, 'a', 'y', 1); pair(2, 'd', 'q', 4); pair(3, 'b', 'z', 4, 'inout'); pair(4, 'e', 'w', 1, 'inout');
  return d;
}
function mount(radix = 'dec') {
  const D = doc(), r = buildLiveSim(D, { modules: {}, sources: [], lang: 'vhdl' });
  assert.ok(r.ok, JSON.stringify(r.errors));
  const log = [], ticked = new Map();
  const live = r.live, act = (f) => { f(); log.push('repaint'); };
  const m = P.mountLivePanel({ live, doc: D, act, radix: () => radix, update: () => log.push('update'), ticked, TICK_MS: 300,
    openEditor: (id) => log.push(`editor ${id}`), stopClock: (id) => log.push(`stop ${id}`) });
  const out = (name) => live.portValue(D.ports.find((p) => p.name === name).id);
  return { live, m, log, ticked, out, controls: m.panelInputs() };
}
const val = (v) => (v == null ? null : v.x ? 'x' : Number(v.v));

test('#8214 a marker clicked and its panel button: one action; a bus\'s marker opens its editor; no input: false', () => {
  const { m, log, out, controls } = mount();
  const el = controls();
  const bits = Object.fromEntries(el.find('fsm-bit').map((b) => [b.attrs['data-input'], b]));
  const buses = Object.fromEntries(el.find('fsm-bus').map((b) => [b.attrs['data-input'], b]));
  assert.deepEqual([Object.keys(bits), Object.keys(buses)], [['a', 'e'], ['d', 'b']]);
  assert.equal(bits.a.textContent, 'a = 0');
  assert.equal(bits.e.attrs.title, 'Click: driven 0, driven 1, released (Z) in turn');
  bits.a.fire('click');
  assert.equal(val(out('y')), 1);
  controls();
  assert.deepEqual([bits.a.textContent, bits.a.classList.contains('on')], ['a = 1', true]);
  assert.equal(m.clickInput('I1'), true, 'its marker: the same');
  assert.equal(val(out('y')), 0);
  // a bidirectional bit: released (Z) → 0 → 1 → released
  const e = [];
  for (let i = 0; i < 3; i++) { bits.e.fire('click'); controls(); e.push(bits.e.textContent); }
  assert.deepEqual(e, ['e = 0', 'e = 1', 'e = Z']);
  // a bus's marker: its value editor on the drawing (the panel's field is its own)
  assert.equal(m.clickInput('I2'), true);
  assert.equal(log.at(-1), 'editor I2');
  assert.equal(m.clickInput('O1'), false, 'an output: no input');
  assert.equal(m.clickInput('nope'), false);
});

test('#8214 a bus\'s field: typed in the Buses\' format, one that does not fit refused, ↑ / ↓ wrapping, Z releasing a bidirectional one', () => {
  for (const [radix, typed, n, shown] of [['dec', '10', 10, '10'], ['hex', '1F', null, null], ['hex', 'C', 12, 'C'], ['dec', '0b101', 5, '5'], ['sdec', '-1', 15, '-1'], ['sdec', '-8', 8, '-8'], ['sdec', '-9', null, null], ['c1dec', '-7', 8, '-7'], ['c1dec', '-8', null, null]]) {
    const { out, controls } = mount(radix);
    const el = controls(), [d] = el.find('fsm-bus');
    d.value = typed; d.fire('change');
    if (n == null) { assert.deepEqual([val(out('q')), d.classList.contains('bad')], [0, true], `${radix} ${typed}: refused`); continue; }
    controls();
    assert.deepEqual([val(out('q')), d.value, d.classList.contains('bad')], [n, shown, false], `${radix} ${typed}`);
  }
  const { out, controls } = mount();
  const el = controls(), [d, b] = el.find('fsm-bus');
  for (const bad of ['16', 'zz', '', '-9']) { d.value = bad; d.fire('change'); assert.ok(d.classList.contains('bad'), `${JSON.stringify(bad)} refused`); }
  assert.equal(val(out('q')), 0);
  d.fire('keydown', { key: 'ArrowDown' });
  assert.equal(val(out('q')), 15, '0 - 1: 15 (its bits)');
  d.fire('keydown', { key: 'ArrowUp' });
  assert.equal(val(out('q')), 0);
  // the bidirectional bus: driven by a value, released by Z or nothing
  b.value = '9'; b.fire('change');
  assert.equal(val(out('z')), 9);
  b.value = 'Z'; b.fire('change');
  assert.deepEqual([val(out('z')), b.classList.contains('bad')], ['x', false], 'released: Z');
  b.value = '3'; b.fire('change'); b.value = ''; b.fire('change');
  assert.equal(val(out('z')), 'x');
});

test('#8214 a clock\'s button and its marker: one cycle, its run stopped, its tick shown a moment', () => {
  // (a stand-in simulation with one clock input: what it is asked)
  const log = [], ticked = new Map();
  const live = { bidir: () => null, input: (id) => (id === 'C' ? { id, clock: true, width: 1 } : null), cycle: (id) => log.push(`cycle ${id}`), portValue: () => null };
  const D = { ports: [{ id: 'C', name: 'clk', dir: 'in', width: 1 }] };
  const m = P.mountLivePanel({ live, doc: D, act: (f) => { f(); log.push('repaint'); }, radix: () => 'dec', update: () => log.push('update'), ticked, TICK_MS: 0,
    openEditor: () => log.push('editor'), stopClock: (id) => log.push(`stop ${id}`) });
  const t0 = performance.now();
  const [b] = m.panelInputs()().find('fsm-bit');
  assert.deepEqual([b.textContent, b.attrs.title], ['clk = ?', 'Click for one clock cycle']);
  b.fire('click');
  assert.deepEqual(log, ['stop C', 'cycle C', 'repaint']);
  assert.ok(ticked.get('C') >= t0);
  assert.equal(m.clickInput('C'), true);
  assert.deepEqual(log.slice(3), ['stop C', 'cycle C', 'repaint']);
});
