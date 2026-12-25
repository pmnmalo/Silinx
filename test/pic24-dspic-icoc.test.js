// The dsPIC33EP512MU810's output compares and input captures (#5506, packages/silinx-pic24/src/icoc.js with dspic/mu810.js's table): each of
// the sixteen at its own registers, with its own interrupt and its pins through the pin select; their sync sources. The figures are DS70616G's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMu810 } from '../packages/silinx-pic24/src/dspic/index.js';

const US = 1e6, OC_IRQ = [2, 6, 25, 26, 41, 42, 43, 44, 92, 124, 126, 128, 134, 136, 138, 140], IC_IRQ = [1, 5, 37, 38, 39, 40, 22, 23, 93, 125, 127, 129, 135, 137, 139, 141];
// at 1 MHz, the watchdog off, NOPs
function chip() {
  const d = createMu810({ program: new Array(0x10000).fill(0), config: new Map([[0xf8000a, 0x7f]]), fcy: 1e6 });
  const w = (a, v) => d.cpu.wr(a, v, 0), r = (a) => d.cpu.rd(a, 0);
  return { ...d, w, r, wait: (us) => d.mcu.runTo(d.mcu.time + us * US), texts: () => d.cpu.log.map((l) => l.text), irq: (n) => (r(0x800 + 2 * (n >> 4)) >> (n & 15)) & 1 };
}
// the edges of RD0 (RP64) with an output function on it
function watch(d, code) {
  const at = [];
  d.w(0x680, code);
  d.ports.onChange((p, v) => { if (p === 'RD0' && v != null) at.push([Math.round(d.mcu.eventTime / US), v]); });
  return at;
}

test('#5506 OC1 to OC16: a PWM of its own period on the pin its code maps, its interrupt', () => {
  for (let n = 1; n <= 16; n++) {
    const d = chip(), at = watch(d, n <= 8 ? 15 + n : 28 + n), b = 0x900 + 10 * (n - 1);
    d.w(b + 4, 99); d.w(b + 6, 25); d.w(b + 2, 0x1f); d.w(b, 0x1c06);
    d.wait(320);
    const up = at.filter(([, v]) => v === 1).map(([t]) => t), down = at.filter(([, v]) => v === 0).map(([t]) => t).filter((t) => t > up[0]);
    assert.deepEqual([up.slice(1).map((t, i) => t - up[i]), down.slice(0, 3).map((t, i) => t - up[i]), d.irq(OC_IRQ[n - 1]), d.texts()], [[100, 100, 100], [25, 25, 25], 1, []], `OC${n}`);
  }
});

test('#5506 an output compare\'s period from Timer5, and from OC9\'s; a source that is not emulated said', () => {
  const d = chip(), at = watch(d, 16);
  d.w(0x11c, 199); d.w(0x120, 0x8000);
  d.w(0x906, 50); d.w(0x902, 0x0f); d.w(0x900, 0x1c06);
  d.wait(900);
  const up = at.filter(([, v]) => v === 1).map(([t]) => t).slice(1);
  assert.deepEqual(up.slice(1).map((t, i) => t - up[i]).slice(0, 2), [200, 200]);
  const e = chip(), at9 = watch(e, 16);
  e.w(0x954, 149); e.w(0x956, 10); e.w(0x952, 0x1f); e.w(0x950, 0x1c06);
  e.w(0x906, 50); e.w(0x902, 0x09); e.w(0x900, 0x1c06);
  e.wait(700);
  const up9 = at9.filter(([, v]) => v === 1).map(([t]) => t).slice(1);
  assert.deepEqual(up9.slice(1).map((t, i) => t - up9[i]).slice(0, 2), [150, 150]);
  assert.deepEqual([d.texts(), e.texts()], [[], []]);
  e.w(0x902, 0x1b);
  assert.deepEqual(e.texts(), ['OC1\'s sync source (SYNCSEL 11011) is not emulated: free-running']);
});

test('#5506 IC1 to IC16: the time between two rising edges of the pin mapped, its interrupt', () => {
  for (let n = 1; n <= 16; n++) {
    const d = chip(), b = 0x140 + 8 * (n - 1), k = (n - 1) % 8, reg = 0x6a0 + 2 * ((n <= 8 ? 7 : 33) + (k >> 1));
    d.ports.setInput('RF4', 0);
    d.w(reg, 100 << (8 * (k & 1)));             // (RP100: RF4)
    d.w(b + 2, 0); d.w(b, 0x1c03);
    for (const us of [40, 160]) { d.wait(us); d.ports.setInput('RF4', 1); d.wait(5); d.ports.setInput('RF4', 0); }
    assert.equal(d.r(b) & 8, 8);
    const [first, second] = [d.r(b + 4), d.r(b + 4)];
    assert.ok(Math.abs(second - first - 165) <= 1, `IC${n}: ${second - first}`);
    assert.deepEqual([d.r(b) & 8, d.irq(IC_IRQ[n - 1]), d.texts()], [0, 1, []], `IC${n}`);
  }
});
