// The dsPIC33EP512MU810's A/D converters (#5506, packages/silinx-pic24/src/dspic/adc.js): the codes in each format, the times, the
// triggers, the scan, the buffers' halves, the interrupts, what is not emulated said. The figures are DS70616G's section 23.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMu810 } from '../packages/silinx-pic24/src/dspic/index.js';

const A1 = 0x320, A2 = 0x360, US = 1e6, ADON = 0x8000;
// at 1 MHz (ADCS 0: TAD 1 us), the watchdog off, NOPs
function chip() {
  const d = createMu810({ program: new Array(0x8000).fill(0), config: new Map([[0xf8000a, 0x7f]]), fcy: 1e6 });
  const w = (a, v) => d.cpu.wr(a, v, 0), r = (a) => d.cpu.rd(a, 0);
  return { ...d, w, r, wait: (us) => d.mcu.runTo(d.mcu.time + us * US), texts: () => d.cpu.log.map((l) => l.text),
    irq: (n) => (r(0x800 + 2 * (n >> 4)) >> (n & 15)) & 1, clear: (n) => w(0x800 + 2 * (n >> 4), 0), bufs: (at, n) => Array.from({ length: n }, (_, i) => r(at + 2 * i)) };
}
// sampled and converted by the program
const manual = (d, con, con1 = 0) => { d.w(con, ADON | con1); d.w(con, ADON | con1 | 2); d.wait(5); d.w(con, ADON | con1); d.wait(20); };

test('#5506 each format in 10 and 12 bits; ADC2 has 10 bits only', () => {
  const code = (con1, v, con = A1) => { const d = chip(); d.analog.set('AN5', v); d.w(con + 8, 5); manual(d, con, con1); assert.deepEqual(d.texts(), []); return d.r(con - 0x20); };
  const V = 3.3 * 0.75;
  assert.deepEqual([0, 1, 2, 3].map((f) => code(f << 8, V)), [768, 256, 0xc000, 0x4000]);
  assert.deepEqual([0, 1, 2, 3].map((f) => code(0x400 | (f << 8), V)), [3072, 1024, 0xc000, 0x4000]);
  assert.deepEqual([1, 3].map((f) => code(f << 8, 0)), [0xfe00, 0x8000]);
  assert.deepEqual([code(0, 3.3), code(0x400, 3.3), code(0, 0)], [1023, 4095, 0]);
  assert.equal(code(0x400, V, A2), 768);
});

test('#5506 the conversion by the program: 12 TADs or 14, DONE kept through the next sampling until the conversion, cleared by the program, never set by it', () => {
  for (const [con1, tads] of [[0, 12], [0x400, 14]]) {
    const d = chip();
    d.w(A1, ADON | con1); d.w(A1, ADON | con1 | 2); d.w(A1, ADON | con1);
    d.wait(tads - 1); assert.deepEqual([d.r(A1) & 1, d.irq(13)], [0, 0]);
    d.wait(2); assert.deepEqual([d.r(A1) & 1, d.irq(13)], [1, 1]);
    d.w(A1, ADON | con1 | 3); assert.equal(d.r(A1) & 3, 3, 'sampling, DONE still set');
    d.w(A1, ADON | con1 | 1); assert.equal(d.r(A1) & 3, 0, 'converting');
    d.wait(20); d.w(A1, ADON | con1); assert.equal(d.r(A1) & 1, 0);
    d.w(A1, ADON | con1 | 1); assert.equal(d.r(A1) & 1, 0);
  }
});

test('#5506 the pins: AN16 to AN31 on their own ports, on ADC1 alone; a digital level; CH0NA against AN1; an input that is not there', () => {
  const pins = { 0: 'RB0', 15: 'RB15', 16: 'RC1', 19: 'RC4', 20: 'RE8', 21: 'RE9', 22: 'RA6', 23: 'RA7', 24: 'RE0', 31: 'RE7' };
  for (const [n, pin] of Object.entries(pins)) {
    const d = chip(); d.ports.setInput(pin, 1); d.w(A1 + 8, +n); manual(d, A1); assert.equal(d.r(0x300), 1023, pin);
    if (n < 16) continue;
    d.w(A2 + 8, +n); manual(d, A2); assert.equal(d.r(0x340), 0, `${pin} on ADC2`);
  }
  const d = chip(); d.analog.set('AN1', 1.1); d.analog.set('AN2', 2.75); d.w(A1 + 8, 0x82); manual(d, A1);
  assert.equal(d.r(0x300), 512);
  assert.throws(() => d.analog.set('AN32', 1), /has no analog input 'AN32' \(AN0-AN31\)/);
});

test('#5506 auto-convert with ASAM, the scan and SMPI: three inputs in the first three buffers, an interrupt each three conversions', () => {
  const d = chip();
  [[1, 0.825], [4, 1.65], [30, 2.475]].forEach(([n, v]) => d.analog.set(`AN${n}`, v));
  d.w(A1 + 0x0e, 0x4000); d.w(A1 + 0x10, 0x0012);
  d.w(A1 + 2, 0x0400 | (2 << 2)); d.w(A1 + 4, 0x0300);
  d.w(A1, ADON | 0xe4);
  d.wait(44); assert.equal(d.irq(13), 0);
  d.wait(3); assert.deepEqual([d.irq(13), d.bufs(0x300, 4)], [1, [256, 512, 768, 0]]);
  d.clear(13); d.wait(40); assert.equal(d.irq(13), 0); d.wait(6); assert.deepEqual([d.irq(13), d.bufs(0x300, 4)], [1, [256, 512, 768, 0]]);
  assert.deepEqual(d.texts(), []);
});

test('#5506 BUFM: the halves of 8 in turn, BUFS the one being filled; ALTS: sample A, then B', () => {
  const d = chip();
  d.analog.set('AN2', 0.825); d.analog.set('AN3', 2.475);
  d.w(A2 + 8, 0x0302); d.w(A2 + 2, (1 << 2) | 3); d.w(A2 + 4, 0x0100);
  d.w(A2, ADON | 0xe4);
  d.wait(28); assert.deepEqual([d.irq(21), d.bufs(0x340, 3), d.r(A2 + 2) & 0x80], [1, [256, 768, 0], 0x80]);
  d.wait(27); assert.deepEqual([d.bufs(0x350, 3), d.r(A2 + 2) & 0x80], [[256, 768, 0], 0]);
});

test('#5506 the triggers: Timer3, Timer5 and INT0\'s edge end the sampling, each only when SSRC asks for it', () => {
  for (const [ssrc, con, pr] of [[2, 0x112, 0x10e], [4, 0x120, 0x11c]]) {
    const d = chip();
    d.w(pr, 49); d.w(A1, ADON | (ssrc << 5) | 4); d.w(A2, ADON | (1 << 5) | 4); d.w(con, 0x8000);
    d.wait(45); assert.equal(d.r(A1) & 2, 2);
    d.wait(20); assert.deepEqual([d.irq(13), d.irq(21)], [1, 0], `SSRC ${ssrc}`);
    assert.deepEqual(d.texts(), []);
  }
  const d = chip(); d.ports.setInput('RD0', 0);
  d.w(A1, ADON | 0x20 | 2); d.ports.setInput('RD0', 1); d.wait(15); assert.equal(d.irq(13), 1);
});

test('#5506 the A/D\'s limits, each said once: channels 1 to 3, a PWM trigger, the DMA; a reset stops a conversion', () => {
  const d = chip();
  for (let i = 0; i < 2; i++) { d.w(A1 + 2, 0x0200); d.w(A1 + 0x12, 0x0100); d.w(A2, ADON | 0x10); }
  assert.deepEqual(d.texts(), ['ADC1: CHPS, its channels 1 to 3: not emulated, only channel 0 is converted', 'ADC1: ADDMAEN, the DMA: not emulated, its results go to the buffers',
    'ADC2: SSRC, a trigger of the PWM\'s: not emulated, no conversion starts']);
  const e = chip(); e.w(A1, ADON | 2); e.w(A1, ADON); e.cpu.reset('MCLR'); e.wait(30);
  assert.deepEqual([e.irq(13), e.r(A1)], [0, 0]);
});
