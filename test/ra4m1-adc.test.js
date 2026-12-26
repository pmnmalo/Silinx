// The RA4M1's 14-bit A/D converter in the Cortex-M emulator (#10124; packages/silinx-cortexm/src/ra4m1-adc.js) against the
// figures of its hardware manual (R01UH0887, section 35): its registers after a reset, the codes and the data formats
// (35.2.1, 35.2.2), the scan's times (table 35.10), the scan modes, the sum and the mean, the self-diagnosis, the internal
// channels, the reference, ACE, the event; what is not modelled or is prohibited, said once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRa4m1 } from '../packages/silinx-cortexm/src/index.js';
import { runRa } from './ra4m1-lib.mjs';

const BASE = 0x4005c000, MSTPCRD = 0x40047008, PWPR = 0x40040d03;
const O = { CSR: 0, ANSA0: 4, ANSA1: 6, ADS0: 8, ADS1: 10, ADC: 12, CER: 14, STRGR: 16, EXICR: 18, ANSB0: 20, DBLDR: 24, TSDR: 26, OCDR: 28, RD: 30, DISCR: 0x7a, GSPCR: 0x80,
  HVREFCNT: 0x8a, WINMON: 0x8c, CMPCR: 0x90, SSTRL: 0xdd, SSTRT: 0xde, SSTRO: 0xdf };
const BYTE = new Set(['ADC', 'DISCR', 'HVREFCNT', 'WINMON', 'SSTRL', 'SSTRT', 'SSTRO']);
const ADST = 0x8000, BITS14 = 6;
const log = (soc) => soc.cpu.log.map((l) => l.message);

/** The part at `b .` on HOCO, 48 MHz, PCLKB 24 MHz and PCLKC (ADCLK) 48 MHz, the ADC's module on, `pins` analog. */
function adc({ div = 0x10010100, pins = ['P014', 'P000', 'P001', 'P101'] } = {}) {
  const soc = createRa4m1(), words = new Uint32Array([0x20008000, 9, 0xe7fee7fe]);
  soc.load({ segments: [{ address: 0x404, bytes: Uint8Array.of(0xff, 0xce, 0xff, 0xff) }, { address: 0, bytes: new Uint8Array(words.buffer) }] });
  const w = (a, size, v) => soc.bus.write(a, size, v);
  w(0x4001e3fe, 2, 0xa503); w(0x4001e0a0, 1, 0); w(0x4001e031, 1, 1); w(0x4001e020, 4, div); w(0x4001e026, 1, 0);
  w(MSTPCRD, 4, 0xfffeffff);
  w(PWPR, 1, 0); w(PWPR, 1, 0x40);
  for (const pin of pins) w(0x40040800 + 0x40 * Number(pin[1]) + 4 * Number(pin.slice(2)), 4, 0x8000);
  const at = (r) => [BASE + (O[r] ?? 0x20 + 2 * r), BYTE.has(r) ? 1 : 2];
  const t = { soc, events: 0, set: (regs) => { for (const [r, v] of Object.entries(regs)) w(...at(r), v); }, get: (r) => soc.bus.read(...at(r)) };
  const event = soc.icu.event.bind(soc.icu);
  soc.icu.event = (n) => { if (n === 0x29) t.events++; event(n); };
  /** The core's cycles, one by one, until `done`. */
  t.until = (done) => { let n = 0; while (!done()) { soc.adc.tick(1); assert.ok(++n < 1e6, 'it ends'); } return n; };
  t.scan = (csr = 0) => { t.set({ CSR: ADST | csr }); return t.until(() => !(soc.adc.r[0] & ADST)); };
  return t;
}

test('#10124 the ADC after a reset: its registers (35.2); stopped, said; its data registers read only', () => {
  const t = adc();
  assert.deepEqual(['CSR', 'ANSA0', 'ANSA1', 'ADC', 'CER', 'STRGR', 'EXICR', 'RD', 'HVREFCNT', 0, 9, 25].map(t.get), Array(12).fill(0));
  assert.deepEqual([t.get('SSTRL'), t.get('SSTRT'), t.get('SSTRO'), t.soc.bus.read(BASE + 0xe0, 1), t.soc.bus.read(BASE + 0xee, 1)], [13, 13, 13, 13, 13]);
  t.set({ 9: 0x1234, ANSA0: 0xffff, ANSA1: 0xffff, CER: 0xffff, CSR: 0x7fdf & ~0x600 });
  assert.deepEqual([t.get(9), t.get('ANSA0'), t.get('ANSA1'), t.get('CER'), t.get('CSR')], [0, 0x7fff, 0x3ff, 0x8f26, 0x61df]);
  assert.deepEqual(log(t.soc), []);
  t.soc.bus.write(MSTPCRD, 4, 0xffffffff);
  assert.equal(t.get('ANSA0'), 0);
  assert.deepEqual(log(t.soc), ['ADC0 read while its module is stopped (MSTPCRD\'s bit 16 is 1): it reads 0']);
});

test('#10124 the codes: the voltage over 5 V in 14 and 12 bits, to the nearest, held to the range; a level with no voltage; to the left (35.2.1)', () => {
  const t = adc();
  t.set({ ANSA0: 1 << 9 });
  for (const [bits, cer] of [[14, BITS14], [12, 0]]) {
    const full = 2 ** bits;
    for (const [v, code] of [[0, 0], [2.5, full / 2], [1.25, full / 4], [5, full - 1], [6, full - 1], [-0.2, 0], [(5 / full) * 100.4, 100], [(5 / full) * 100.6, 101]]) {
      t.soc.setAnalog('P014', v);
      t.set({ CER: cer });
      t.scan();
      assert.equal(t.get(9), code, `${v} V in ${bits} bits`);
      t.set({ CER: cer | 0x8000 });
      t.scan();
      assert.equal(t.get(9), code << (16 - bits), `${v} V, left`);
    }
  }
  t.soc.setAnalog('P014', null);
  t.set({ CER: BITS14 });
  for (const [level, code] of [[1, 16383], [0, 0], [null, 0]]) { t.soc.setInput('P014', level); t.scan(); assert.equal(t.get(9), code, `level ${level}`); }
  assert.deepEqual(log(t.soc), []);
});

test('#10124 a single scan\'s time (table 35.10): 4 ADCLK, each channel its sampling + 0.5 and 37.5, 31.5, 46.5 or 40.5, then 3 ADCLK and 1 or 2 PCLKB; ADST cleared and one event at its end', () => {
  const end = 3 + 2 * 2;   // (PCLKB at half ADCLK: 2 PCLKB)
  for (const [cer, low, sam] of [[BITS14, 0, 37.5], [0, 0, 31.5], [BITS14, 0x400, 46.5], [0, 0x400, 40.5]]) {
    // (the low-power mode: 24 MHz at most, ADCLK at PCLKB's 24 MHz, 1 PCLKB to end, 2 core cycles a state)
    const t = adc(low ? { div: 0x10010110 } : {}), per = low ? 2 : 1;
    if (low) { t.set({ HVREFCNT: 0x80 }); t.set({ CSR: low }); t.set({ HVREFCNT: 0 }); }
    t.set({ CER: cer, ANSA0: 1 << 9 });
    assert.equal(t.scan(low), per * (4 + 13.5 + sam + (low ? 4 : end)), `${cer ? 14 : 12} bits${low ? ', low power' : ''}`);
    assert.equal(t.events, 1);
    assert.deepEqual(log(t.soc), []);
  }
  // three channels, one with a sampling time of its own
  const t = adc();
  t.set({ CER: BITS14, ANSA0: (1 << 9) | 3 });
  t.soc.bus.write(BASE + 0xe1, 1, 100);
  assert.equal(t.scan(), 4 + 2 * (13.5 + 37.5) + (100.5 + 37.5) + end);
  // 0.79 us a channel at 64 MHz, the data sheet's (table 2.42), 1.13 us in 12 bits with 40 states
  assert.deepEqual([Math.floor(((13.5 + 37.5) / 64) * 100) / 100, Math.round(((40.5 + 31.5) / 64) * 100) / 100], [0.79, 1.13]);
  assert.deepEqual(log(t.soc), []);
});

test('#10124 a scan of several channels, from the lowest: each result as it comes, the voltage that of its sampling\'s end; ADST at 0 stops it', () => {
  const t = adc();
  t.soc.setAnalog('P000', 1); t.soc.setAnalog('P014', 2); t.soc.setAnalog('P101', 3);
  t.set({ CER: BITS14, ANSA0: 1 | (1 << 9), ANSA1: 1 << 5 });
  t.set({ CSR: ADST });
  const code = (v) => Math.round((v / 5) * 16384), at = {};
  let n = 0;
  while (t.soc.adc.r[0] & ADST) {
    t.soc.adc.tick(1); n++;
    if (n === 10) t.soc.setAnalog('P000', 1.5);   // (before its sampling ends, at 17.5)
    if (n === 20) t.soc.setAnalog('P000', 4);     // (after it)
    for (const k of [0, 9, 21]) if (at[k] === undefined && t.soc.adc.r[0x20 + 2 * k]) at[k] = n;
  }
  assert.deepEqual(at, { 0: 55, 9: 106, 21: 157 });
  assert.deepEqual([t.get(0), t.get(9), t.get(21)], [code(1.5), code(2), code(3)]);
  t.soc.setAnalog('P000', 2.5);
  t.set({ CSR: ADST });
  for (let k = 0; k < 60; k++) t.soc.adc.tick(1);
  t.set({ CSR: 0 });
  for (let k = 0; k < 500; k++) t.soc.adc.tick(1);
  assert.deepEqual([t.get(0), t.get(9), t.events, t.get('CSR')], [8192, code(2), 1, 0]);
  assert.deepEqual(log(t.soc), []);
});

test('#10124 the continuous scan: its channels again and again, an event a scan, ADST kept; the time from the second on the conversions\' alone', () => {
  const t = adc(), ends = [];
  t.set({ CER: BITS14, ANSA0: 3, CSR: 0x4000 });
  t.set({ CSR: ADST | 0x4000 });
  for (let n = 1; n <= 520; n++) { const was = t.events; t.soc.adc.tick(1); if (t.events > was) ends.push(n); }
  assert.deepEqual(ends, [106, 208, 310, 412, 514]);
  assert.equal(t.get('CSR'), ADST | 0x4000);
  t.set({ CSR: 0x4000 });
  for (let n = 0; n < 300; n++) t.soc.adc.tick(1);
  assert.equal(t.events, 5);
  assert.deepEqual(log(t.soc), []);
});

test('#10124 the sum and the mean (35.2.1, 35.2.10): of the channels chosen, 2, 3, 4 or 16 conversions, their time; the formats; a prohibited setting said', () => {
  const code14 = 5000, v = (5 / 16384) * code14, code12 = 1250;
  for (const [cer, add, stored, left] of [[BITS14, 1, 2 * code14, 0], [BITS14, 2, 3 * code14, 0], [BITS14, 3, 4 * code14, 0], [0, 3, 4 * code12, 2], [0, 5, 16 * code12, 0], [BITS14, 0x83, code14, 2], [0, 0x81, code12, 4]]) {
    const t = adc(), n = [1, 2, 3, 4, 0, 16][add & 7];
    t.soc.setAnalog('P014', v); t.soc.setAnalog('P000', v);
    t.set({ CER: cer, ADC: add, ADS0: 1 << 9, ANSA0: (1 << 9) | 1 });
    assert.equal(t.scan(), 4 + (n + 1) * (13.5 + (cer ? 37.5 : 31.5)) + 7, `${add}: its time`);
    assert.deepEqual([t.get(9), t.get(0)], [stored, cer ? code14 : code12], `${add}`);
    t.set({ CER: cer | 0x8000 });
    t.scan();
    assert.equal(t.get(9), (stored << left) & 0xffff, `${add}, left`);
    assert.deepEqual(log(t.soc), []);
  }
  for (const [cer, add] of [[BITS14, 5], [0, 4], [0, 0x82]]) {
    const t = adc();
    t.set({ CER: cer, ADC: add, ADS0: 1 << 9, ANSA0: 1 << 9 });
    t.scan(); t.scan();
    assert.deepEqual(log(t.soc), [`ADC0's ADADC at 0x${add.toString(16).toUpperCase().padStart(2, '0')} is prohibited (a mean of 2 or 4 conversions; a sum of 16 in 12 bits only)`]);
  }
});

test('#10124 the self-diagnosis (35.2.2, 35.2.11): 0 V, half the reference, the reference, in turn or the one chosen, before the channels, its time', () => {
  const t = adc();
  t.set({ CER: BITS14 | 0x800, ANSA0: 1 << 9 });
  assert.equal(t.scan(), 6 + (13.5 + 37.5) + 2 + (13.5 + 37.5) + 7);
  const seen = [t.get('RD')];
  for (let k = 0; k < 3; k++) { t.scan(); seen.push(t.get('RD')); }
  assert.deepEqual(seen, [0x4000, 0x8000 | 8192, 0xc000 | 16383, 0x4000]);
  t.set({ CER: BITS14 | 0x8c00 | 0x200 });
  t.scan(); t.scan();
  assert.equal(t.get('RD'), (8192 << 2) | 2);
  t.set({ CER: 0x800 });   // (in turn again: from the one fixed)
  t.scan();
  assert.equal(t.get('RD'), 0x8000 | 2048);
  // for ever: 2 ADCLK more before each scan's
  const c = adc(), ends = [];
  c.set({ CER: BITS14 | 0x800, ANSA0: 1 << 9, CSR: 0x4000 });
  c.set({ CSR: ADST | 0x4000 });
  for (let n = 1; n <= 330; n++) { const was = c.events; c.soc.adc.tick(1); if (c.events > was) ends.push(n); }
  assert.deepEqual(ends, [110, 216, 322]);
  assert.deepEqual([...log(t.soc), ...log(c.soc)], []);
});

test('#10124 the temperature sensor and the internal reference, alone, 15 ADCLK of discharge before; their sampling under 5 us said; the references', () => {
  const t = adc();
  t.set({ CER: BITS14, EXICR: 0x100, SSTRT: 250, SSTRO: 250 });
  assert.equal(t.scan(), 4 + 15 + 250.5 + 37.5 + 7);
  t.set({ EXICR: 0x200 });
  t.scan();
  assert.deepEqual([t.get('TSDR'), t.get('OCDR')], [Math.round((1.05 / 5) * 16384), Math.round((1.43 / 5) * 16384)]);
  assert.deepEqual(log(t.soc), []);
  t.set({ SSTRO: 13 });
  t.scan(); t.scan();
  assert.deepEqual(log(t.soc), ['ADC0\'s temperature sensor or internal reference sampled for 0.27 µs: at least 5 µs (ADSSTRT, ADSSTRO)']);
  // VREFH0 is AVCC0's 5 V on the boards; the internal reference 1.45 V, at 2 MHz at most; none
  const r = adc();
  r.soc.setAnalog('P014', 1);
  r.set({ CER: BITS14, ANSA0: 1 << 9, HVREFCNT: 1 });
  r.scan();
  assert.equal(r.get(9), Math.round(16384 / 5));
  r.set({ HVREFCNT: 2 });
  r.scan();
  assert.equal(r.get(9), Math.round(16384 / 1.45));
  r.set({ HVREFCNT: 3 });
  r.scan();
  assert.equal(r.get(9), 0);
  assert.deepEqual(log(r.soc), ['ADC0\'s clock (PCLKC) at 48 MHz, out of its range, 1 to 2 MHz', 'ADC0 started with no reference (ADHVREFCNT\'s HVSEL is 3): its results are 0']);
});

test('#10124 ACE: a data register read is cleared, a debugger\'s look is not a read', () => {
  const t = adc();
  t.soc.setAnalog('P014', 2.5);
  t.set({ CER: BITS14 | 0x20, ANSA0: 1 << 9 });
  t.scan();
  assert.equal(t.soc.adc.load(0x32, 2, true), 8192);
  assert.deepEqual([t.get(9), t.get(9)], [8192, 0]);
  assert.deepEqual(log(t.soc), []);
});

test('#10124 what the ADC does not do and what the manual forbids: said once each', () => {
  const once = (go, texts, opts) => { const t = adc(opts); t.set({ CER: BITS14, ANSA0: 1 << 9 }); go(t); go(t); assert.deepEqual(log(t.soc), texts); return t; };
  const scan = (regs, csr = 0) => (t) => { t.set({ CSR: csr }); t.set(regs); t.scan(csr); };
  assert.equal(once(scan({ ANSA0: 0 }), ['ADC0 started with no channel selected (ADANSA0, ADANSA1): nothing is converted']).events, 0);
  assert.equal(once(scan({ HVREFCNT: 0x80 }), ['ADC0 started while it is in standby (ADHVREFCNT\'s ADSLP is 1): it does not convert']).events, 0);
  once(scan({}, 0x2000), ['ADC0\'s group scan (ADCSR\'s ADCS is 1) is not modelled: group A is scanned once, as the program starts it']);
  once(scan({}, 0x6000), ['ADC0\'s scan mode 3 (ADCSR\'s ADCS) is prohibited: it scans once']);
  once(scan({}, 0x80), ['ADC0\'s double trigger mode (ADCSR\'s DBLE) is not modelled: the channels of ADANSA0 and ADANSA1 are scanned']);
  once(scan({}, 0x200), ['ADC0\'s start by a trigger (ADCSR\'s TRGE) is not modelled: only the program\'s ADST starts it']);
  once(scan({ CMPCR: 0x8000 }), ['ADC0\'s comparison with its windows (ADCMPCR) is not modelled: no event and no flag of it comes']);
  once(scan({ DISCR: 0x1f }), ['ADC0\'s disconnection detection (ADDISCR) is not modelled: it converts as without it']);
  once(scan({ CER: 2 }), ['ADC0\'s accuracy 1 (ADCER\'s ADPRC) is prohibited: it converts in 12 bits']);
  once(scan({ EXICR: 0x100, SSTRT: 250 }), ['ADC0\'s temperature sensor or internal reference (ADEXICR) is converted alone, in a single scan: its other channels are not']);
  once(scan({ ANSA0: 0, EXICR: 0x100, SSTRT: 250, HVREFCNT: 2 }), ['ADC0\'s temperature sensor or internal reference cannot be converted against the internal reference (ADHVREFCNT\'s HVSEL is 2)', 'ADC0\'s clock (PCLKC) at 48 MHz, out of its range, 1 to 2 MHz']);
  once((t) => { t.soc.bus.write(BASE + 0xe9, 1, 4); t.scan(); }, ['ADC0\'s sampling time of 4 states (its register at offset 0xE9): at least 5']);
  once(scan({ ANSA0: 1 << 9 }), ['AN009 (P014) converted while its pin is not an analog one (PmnPFS\'s ASEL is 0)'], { pins: [] });
  once(scan({ ANSA0: 0, ANSA1: 1 << 9 }), ['AN025 converted: the board\'s part has no pin for it, it reads 0']);
  once((t) => t.set({ CSR: 0x400 * !(t.get('CSR') & 0x400) }), ['ADC0\'s ADHSC changed while it is not in standby (ADHVREFCNT\'s ADSLP is 0)']);
  once((t) => { t.set({ CSR: ADST }); t.set({ ANSA0: 1 }); t.set({ ANSA0: 1 << 9 }); t.set({ CSR: 0 }); }, ['ADC0\'s register at offset 0x4 changed during a scan: it is to be set while ADST is 0']);
  once(scan({}), ['ADC0\'s PCLKB at 0.75 MHz and PCLKC at 48 MHz: their ratio is to be 8, 4, 2, 1, 1/2 or 1/4'], { div: 0x10010600 });
});

test('#10124 a program: a scan each millisecond, its end an interrupt, the core asleep between; the reset by software leaves the ADC as at power-on', async () => {
  const soc = await runRa(`volatile uint32_t n, last;
void irq0(void) { IELSR(0) &= ~(1u << 16); last = R16(0x4005C032); n++; }
void irq1(void) { IELSR(1) &= ~(1u << 16); R16(0x4005C000) = 0x8000; }
int main(void) {
  clock48(); pfs();
  MSTPCRD &= ~((1u << 16) | (1u << 3));
  PFS(0, 14) = 1u << 15;
  IELSR(0) = 0x29; IELSR(1) = 30; ISER = 3;
  R16(0x4005C00E) = 6;
  R16(0x4005C004) = 1u << 9;
  R16(AGT(0, 0)) = 24000 - 1;
  R8(AGT(0, 8)) = 1;
  for (;;) __asm__("wfi");
}`);
  soc.setAnalog('P014', 1.25);
  soc.runTo(5.5e9);
  assert.deepEqual([soc.bus.read(0x20000000, 4), soc.bus.read(0x20000004, 4)].sort((a, b) => a - b), [5, 4096]);
  soc.setAnalog('P014', 3.75);
  soc.runTo(6.5e9);
  assert.deepEqual([soc.bus.read(0x20000000, 4), soc.bus.read(0x20000004, 4)].sort((a, b) => a - b), [6, 12288]);
  assert.deepEqual(log(soc), []);
  soc.systemReset();
  assert.deepEqual([soc.adc.r[0], soc.adc.r[4], soc.adc.r[0xe0], soc.adc.next()], [0, 0, 13, Infinity]);
});
