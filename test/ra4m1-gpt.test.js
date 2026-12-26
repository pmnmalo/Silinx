// The RA4M1's general PWM timers in the Cortex-M emulator (#10124; packages/silinx-cortexm/src/ra4m1-gpt.js) against the
// figures of its hardware manual (R01UH0887, section 22): a saw wave's period of GTPR + 1 counts, a triangle's of 2 x GTPR
// (22.2.20), the prescalers, table 22.5's outputs, the buffers of 22.3.2 and 22.3.3, the duties of 0 % and 100 % and table
// 22.6, the direction's change (figure 22.45), the events of table 13.4; what is not modelled, said once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRa4m1 } from '../packages/silinx-cortexm/src/index.js';
import { runRa } from './ra4m1-lib.mjs';

const MSTPCRD = 0x40047008, PWPR = 0x40040d03;
const O = { WP: 0, STR: 4, STP: 8, CLR: 0xc, SSR: 0x10, PSR: 0x14, CSR: 0x18, UPSR: 0x1c, DNSR: 0x20, ICASR: 0x24, ICBSR: 0x28, CR: 0x2c, UDDTYC: 0x30, IOR: 0x34, INTAD: 0x38,
  ST: 0x3c, BER: 0x40, CNT: 0x48, A: 0x4c, B: 0x50, C: 0x54, E: 0x58, D: 0x5c, F: 0x60, PR: 0x64, PBR: 0x68, DTCR: 0x88, DVU: 0x8c };
const PS = 1e12 / 48e6;
const PINS = { 3: ['P111', 'P112'], 0: ['P107', 'P106'], 7: ['P304', 'P303'] };

/** The part at `b .` on HOCO, 48 MHz, PCLKD the same; GPT `n`'s registers by set and get, its two pins given to it. */
function gpt(n = 3) {
  const soc = createRa4m1(), words = new Uint32Array([0x20008000, 9, 0xe7fee7fe]);
  soc.load({ segments: [{ address: 0x404, bytes: Uint8Array.of(0xff, 0xce, 0xff, 0xff) }, { address: 0, bytes: new Uint8Array(words.buffer) }] });
  const w = (a, size, v) => soc.bus.write(a, size, v), base = 0x40078000 + 0x100 * n;
  w(0x4001e3fe, 2, 0xa503); w(0x4001e0a0, 1, 0); w(0x4001e031, 1, 1); w(0x4001e020, 4, 0x10010100); w(0x4001e026, 1, 0);
  w(MSTPCRD, 4, 0xffffff9f);
  w(PWPR, 1, 0); w(PWPR, 1, 0x40);
  for (const pin of PINS[n]) w(0x40040800 + 0x40 * Number(pin[1]) + 4 * Number(pin.slice(2)), 4, 0x03010000);
  const t = { soc, base, set: (regs) => { for (const [r, v] of Object.entries(regs)) w(base + O[r], 4, v >>> 0); }, get: (r) => soc.bus.read(base + O[r], 4) };
  /** Its pins' changes, [its signal, its level, the count of `per` core cycles they come at], for `counts` from now. */
  t.edges = (counts, per = 1, go = () => t.set({ CR: t.get('CR') | 1 })) => {
    const seen = [], from = soc.ps;
    let on = true;
    soc.onChange((pin, v, at) => { if (on) seen.push([PINS[n][0] === pin ? 'A' : 'B', v, Math.round(((at - from) / PS / per) * 1000) / 1000]); });
    go();
    soc.runTo(from + (counts + 0.5) * per * PS);
    soc.cpu.catchUp();
    on = false;
    return seen;
  };
  return t;
}
const log = (soc) => soc.cpu.log.map((l) => l.message);
/** GTIOR: A's and B's functions (table 22.5), their outputs on. */
const io = (a, b = null) => 0x100 | a | (b === null ? 0 : (0x100 | b) << 16);

test('#10124 the GPTs after a reset: their registers (table 22.4), 32 bits for two and 16 for six; a stopped module said', () => {
  for (const n of [0, 3]) {
    const t = gpt(n), full = n ? 0xffff : 0xffffffff;
    assert.deepEqual(['STR', 'STP', 'CR', 'UDDTYC', 'IOR', 'ST', 'BER', 'CNT', 'A', 'F', 'PR', 'PBR', 'DTCR', 'DVU'].map(t.get), [0, 0xffffffff, 0, 1, 0, 0x8000, 0, 0, full, full, full, full, 0, full]);
    t.set({ PR: 0x12345678 });
    assert.equal(t.get('PR'), n ? 0x5678 : 0x12345678);
    assert.deepEqual(log(t.soc), []);
    t.soc.bus.write(MSTPCRD, 4, n ? 0xffffffdf : 0xffffffbf);
    assert.equal(t.get('PR'), 0);
    assert.deepEqual(log(t.soc), [`GPT${n} read while its module is stopped (MSTPCRD's bit ${n ? 6 : 5} is 1): it reads 0`]);
  }
});

test('#10124 a saw wave: GTPR + 1 counts, high GTCCRA + 1 of them, by each prescaler; an output at 0 until it is given and enabled', () => {
  [1, 4, 16, 64, 256, 1024].forEach((per, tpcs) => {
    const t = gpt();
    t.set({ CR: tpcs << 24, PR: 9, A: 2, B: 6, IOR: io(0b11001, 0b00110) });   // A: high, low at its match; B: low, high at its match
    assert.deepEqual(t.edges(23, per), [['A', 1, 0], ['A', 0, 3], ['B', 1, 7], ['A', 1, 10], ['B', 0, 10], ['A', 0, 13], ['B', 1, 17], ['A', 1, 20], ['B', 0, 20], ['A', 0, 23]], `/ ${per}`);
    if (per > 1) assert.equal(t.get('CNT'), 3);   // (the core stops at an instruction's end)
    assert.deepEqual(log(t.soc), []);
  });
});

test('#10124 table 22.5: each of the 32 functions, over two cycles, against its text', () => {
  for (let f = 0; f < 32; f++) {
    const t = gpt();
    t.set({ PR: 9, A: 3, IOR: io(f) });
    const seen = t.edges(20), after = (how, v) => [v, 0, 1, 1 - v][how];
    const want = [];
    let v = f >> 4;
    if (v) want.push(['A', 1, 0]);
    for (const start of [0, 10]) for (const [how, at] of [[f & 3, start + 4], [(f >> 2) & 3, start + 10]]) { const now = after(how, v); if (now !== v) want.push(['A', now, at]); v = now; }
    assert.deepEqual(seen, want, f.toString(2).padStart(5, '0'));
  }
});

test('#10124 a match on the cycle\'s end: the end\'s function alone in the saw-wave PWM mode (table 22.5, note 2); GTCCRA past GTPR never matches', () => {
  const t = gpt();
  t.set({ PR: 9, A: 9, B: 10, IOR: io(0b11001, 0b11001) });
  assert.deepEqual(t.edges(25), [['A', 1, 0], ['B', 1, 0]]);
  assert.equal(t.get('ST') & 0xff, 0x41, 'TCFA and TCFPO');
});

test('#10124 the triangle waves: 2 x GTPR counts, symmetrical; the match at the trough before its cycle\'s end', () => {
  for (const mode of [4, 5, 6]) {
    const t = gpt();
    t.set({ CR: (mode << 16) | (1 << 24), PR: 10, A: 4, C: 4, D: 4, IOR: io(0b00011) });
    if (mode === 6) t.set({ BER: 1 << 22 });
    assert.deepEqual(t.edges(41, 4), [['A', 1, 5], ['A', 0, 17], ['A', 1, 25], ['A', 0, 37]], `mode ${mode}`);
    assert.equal(t.get('CNT'), 1);
    assert.equal(t.get('ST') & 0xc0, 0xc0);
    assert.deepEqual(log(t.soc), []);
  }
});

test('#10124 the buffers of a saw wave (figure 22.22): GTCCRC and GTPBR taken at the overflow, GTCCRD a cycle later; BD holds them', () => {
  const t = gpt();
  t.set({ PR: 9, PBR: 19, A: 2, C: 4, D: 6, BER: (1 << 20) | (2 << 16), IOR: io(0b11001) });
  assert.deepEqual(t.edges(35), [['A', 1, 0], ['A', 0, 3], ['A', 1, 10], ['A', 0, 15], ['A', 1, 30]]);
  assert.deepEqual(['A', 'C', 'PR'].map(t.get), [6, 6, 19]);
  t.set({ BER: (1 << 20) | (2 << 16) | 3, PBR: 9, D: 1 });
  t.soc.runTo(t.soc.ps + 40 * PS);
  assert.deepEqual(['A', 'C', 'PR'].map(t.get), [6, 6, 19]);
});

test('#10124 the triangle\'s buffers: at the trough in mode 1, at the crest too in mode 2, GTCCRD at the crest in mode 3', () => {
  const run = (mode, regs) => { const t = gpt(); t.set({ CR: mode << 16, PR: 10, IOR: io(0b00011), ...regs }); return t.edges(38); };
  assert.deepEqual(run(4, { A: 4, C: 7, BER: 1 << 16 }), [['A', 1, 5], ['A', 0, 17], ['A', 1, 28], ['A', 0, 34]]);
  assert.deepEqual(run(5, { A: 4, C: 7, BER: 1 << 16 }), [['A', 1, 5], ['A', 0, 14], ['A', 1, 28], ['A', 0, 34]]);
  assert.deepEqual(run(6, { C: 4, D: 7, BER: 1 << 22 }), [['A', 1, 5], ['A', 0, 14], ['A', 1, 25], ['A', 0, 34]]);
});

test('#10124 the one-shot pulses (figure 22.31): GTCCRC and GTCCRD the two changes of a cycle, forced in before the start, then each cycle\'s', () => {
  const t = gpt();
  t.set({ CR: 1 << 16, PR: 19, C: 3, D: 8, E: 5, F: 11, IOR: io(0b00011, 0b10011) });
  t.set({ BER: 1 << 22 });
  t.set({ C: 9, D: 14 });
  assert.deepEqual(t.edges(38), [['B', 1, 0], ['A', 1, 4], ['B', 0, 6], ['A', 0, 9], ['B', 1, 12], ['B', 0, 26], ['A', 1, 30], ['B', 1, 32], ['A', 0, 35]]);
});

test('#10124 down, and the direction\'s change at the cycle\'s end (figure 22.45): from GTPR after an overflow, from 0 after an underflow', () => {
  const t = gpt();
  t.set({ PR: 9, CNT: 9, UDDTYC: 2 });
  t.set({ UDDTYC: 0, A: 6, IOR: io(0b11001) });
  assert.equal(t.get('ST') & 0x8000, 0);
  assert.deepEqual(t.edges(14), [['A', 1, 0], ['A', 0, 4], ['A', 1, 10], ['A', 0, 14]]);
  assert.equal(t.get('ST') & 0xc0, 0x80, 'an underflow, no overflow');
  t.set({ UDDTYC: 1 });
  t.soc.runTo(t.soc.ps + 8 * PS);   // (22.5 counts from the start: 2 past the underflow)
  assert.deepEqual([t.get('CNT') < 5, t.get('ST') & 0x8000], [true, 0x8000]);
  // UD changed while it is stopped, UDF at 0: up still, then down from the overflow
  const u = gpt();
  u.set({ PR: 9, UDDTYC: 0, CR: 1 });
  u.soc.runTo(u.soc.ps + 5.5 * PS);
  const early = [u.get('CNT') > 3, u.get('ST') & 0x8000];
  u.soc.runTo(u.soc.ps + 8 * PS);
  assert.deepEqual([early, u.get('ST') & 0x8040], [[true, 0x8000], 0x40]);
});

test('#10124 the duties of 0 % and 100 %: at the cycle\'s end, or at the start with OADTYF; table 22.6 as they are left', () => {
  const t = gpt();
  t.set({ PR: 9, A: 4, IOR: io(0b11001), UDDTYC: 1 | (2 << 16) });
  assert.deepEqual(t.edges(14), [['A', 1, 0], ['A', 0, 5]], '0 % from the first cycle\'s end');
  t.set({ UDDTYC: 1 | (3 << 16) });
  assert.deepEqual(t.edges(20, 1, () => {}).map(([, v]) => v), [1]);
  assert.ok(t.get('ST') & 1, 'the matches go on');
  const forced = gpt();
  forced.set({ PR: 9, A: 4, IOR: io(0b11001), UDDTYC: 1 | (6 << 16) });
  assert.deepEqual(forced.edges(9), []);
  // [GTIOA's bits 3 and 2, the hidden level, OADTYR, the duty (2: 0 %, 3: 100 %), the output after]
  for (const [end, hidden, r, duty, want] of [[0, 0, 0, 2, 0], [0, 0, 1, 2, 0], [0, 0, 0, 3, 1], [0, 0, 1, 3, 0], [0, 1, 0, 2, 0], [0, 1, 1, 2, 1], [0, 1, 0, 3, 1], [0, 1, 1, 3, 1],
    [1, 1, 0, 3, 0], [2, 0, 0, 2, 1], [3, 0, 0, 2, 1], [3, 0, 1, 2, 1], [3, 0, 0, 3, 0], [3, 0, 1, 3, 1], [3, 1, 0, 2, 1], [3, 1, 1, 2, 0], [3, 1, 0, 3, 0], [3, 1, 1, 3, 0]]) {
    const x = gpt();
    x.set({ PR: 9, A: 4, IOR: io((end << 2) | 1 + hidden), UDDTYC: 1 | ((duty | 4 | (r << 3)) << 16) });
    x.set({ CR: 1, UDDTYC: 1 | ((r << 3) << 16) });
    x.soc.runTo(x.soc.ps + 11.5 * PS);
    assert.equal(x.soc.pinLevel('P111'), want, `end ${end}, hidden ${hidden}, OADTYR ${r}, duty ${duty}`);
  }
});

test('#10124 stopped: OADFLT\'s level, changed at once; OAHLD keeps the level at the start and the stop; OAE off frees the pin', () => {
  const t = gpt(), P = 'P111';
  t.set({ PR: 9, A: 4, IOR: io(0b10001) });
  assert.equal(t.soc.pinLevel(P), 0);
  t.set({ IOR: io(0b10001) | 0x40 });
  assert.equal(t.soc.pinLevel(P), 1);
  t.set({ CR: 1 });
  t.soc.runTo(t.soc.ps + 7 * PS);
  assert.equal(t.soc.pinLevel(P), 0);
  t.set({ CR: 0 });
  assert.equal(t.soc.pinLevel(P), 1);
  t.set({ IOR: io(0b00001) | 0x80, CR: 1 });
  assert.equal(t.soc.pinLevel(P), 1, 'held at the start');
  t.set({ IOR: 0 });
  assert.equal(t.soc.pinLevel(P), null);
});

test('#10124 GTSTR, GTSTP and GTCLR: several channels at once, those whose GTSSR, GTPSR and GTCSR let the software; a clear ends a saw\'s cycle', () => {
  const t = gpt(), at = (n, r, v) => t.soc.bus.write(0x40078000 + 0x100 * n + O[r], 4, v >>> 0), cnt = (n) => t.soc.bus.read(0x40078048 + 0x100 * n, 4);
  for (const n of [2, 3]) for (const r of ['SSR', 'PSR', 'CSR']) at(n, r, 0x80000000);
  for (const n of [2, 3, 4]) at(n, 'PR', 99);
  t.set({ A: 4, IOR: io(0b11001) });
  t.set({ STR: 0x1c });
  assert.deepEqual([t.get('STR'), t.get('STP')], [0xc, 0xfffffff3]);
  t.soc.runTo(t.soc.ps + 20 * PS);
  assert.ok(cnt(2) === cnt(3) && cnt(2) >= 20);
  assert.deepEqual([cnt(4), t.soc.pinLevel('P111')], [0, 0]);
  t.set({ CLR: 0xc });
  assert.deepEqual([cnt(2), cnt(3), t.soc.pinLevel('P111')], [0, 0, 1]);
  assert.equal(t.get('ST') & 0x40, 0, 'no overflow');
  t.set({ STP: 8 });
  assert.equal(t.get('STR'), 4);
  assert.deepEqual(log(t.soc), []);
});

test('#10124 the events: compare matches A to F, the overflow and the underflow by the ICU; a register that is a buffer matches no more', () => {
  const t = gpt(), link = (k, e) => t.soc.bus.write(0x40006300 + 4 * k, 4, e), ir = () => t.soc.icu.links.slice(0, 8).reduce((v, l, k) => v | ((l >>> 16) & 1) << k, 0);
  for (let k = 0; k < 8; k++) link(k, 0x6f + k);   // (GPT3's: table 13.4)
  t.set({ CR: 4 << 16, PR: 20, A: 2, B: 4, C: 6, D: 8, E: 10, F: 12, CNT: 0 });
  const seen = [];
  t.set({ CR: (4 << 16) | 1 });
  const from = t.soc.ps;
  for (let c = 0; c <= 41; c++) { t.soc.runTo(from + (c + 0.5) * PS); t.soc.cpu.catchUp(); if (ir() !== (seen.at(-1)?.[1] ?? 0)) seen.push([c, ir()]); }
  assert.equal(seen.at(-1)[1], 0xff);
  assert.deepEqual(seen.map(([, v]) => v), [1, 3, 7, 0xf, 0x1f, 0x3f, 0x7f, 0xff]);
  assert.equal(t.get('ST') & 0xff, 0xff);
  t.set({ ST: 0xffffff00 });
  assert.equal(t.get('ST') & 0xff, 0);
  const b = gpt();
  b.set({ PR: 20, A: 2, B: 4, C: 6, D: 8, E: 10, F: 12, BER: (1 << 16) | (2 << 18), CR: 1 });
  b.soc.runTo(b.soc.ps + 18 * PS);
  assert.equal(b.get('ST') & 0xff, 0b1011, 'A, B and D');
});

test('#10124 what it is written wrong: GTWP\'s protection, GTCNT and the mode while it counts, prohibited modes and prescalers', () => {
  const t = gpt();
  t.set({ WP: 1 }); t.set({ PR: 9 });
  assert.equal(t.get('PR'), 9, 'WP needs its key');
  t.set({ WP: 0xa501 }); t.set({ PR: 5, A: 1 });
  assert.equal(t.get('PR'), 9);
  t.set({ WP: 0xa500, CR: 1 }); t.set({ CNT: 5, CR: 0x10001 });
  t.set({ CR: 0 }); t.set({ CR: 0x06020000 }); t.set({ CR: 4 << 16, PR: 0 }); t.set({ CR: (4 << 16) | 1 });
  assert.deepEqual(log(t.soc), [
    'GPT3\'s register at offset 0x64 written while its GTWP protects it (WP is 1): the write is lost',
    'GPT3\'s GTCNT written while it counts: the write is lost',
    'GPT3\'s mode or prescaler (GTCR\'s MD, TPCS) changed while it counts: they are to be set while it is stopped',
    'GPT3\'s mode 2 (GTCR\'s MD) is prohibited: it counts as a saw wave',
    'GPT3\'s prescaler 6 (GTCR\'s TPCS) is prohibited: it does not count',
    'GPT3\'s GTPR is 0 in a triangle wave: it does not count',
  ]);
});

test('#10124 what is not modelled, each said once: the pins\' and events\' starts, counts and captures, the dead time, the output disable, POEG, GPT_OPS', () => {
  const t = gpt();
  for (let k = 0; k < 2; k++) {
    t.set({ SSR: 1, PSR: 1, CSR: 1, UPSR: 1, DNSR: 1, ICASR: 1, ICBSR: 1, INTAD: 1 << 29 });
    t.set({ UPSR: 0, DNSR: 0, DTCR: 1, CR: 4 << 16 }); t.set({ CR: (4 << 16) | 1 }); t.set({ CR: 0 });
    t.soc.bus.write(0x40042000, 4, 0); t.soc.bus.write(0x40078ff0, 4, 0);
  }
  assert.deepEqual(log(t.soc), [
    'GPT3\'s sources in GTSSR (a pin\'s edges, events) are not modelled: only the program starts, stops and clears it',
    'GPT3\'s sources in GTPSR (a pin\'s edges, events) are not modelled: only the program starts, stops and clears it',
    'GPT3\'s sources in GTCSR (a pin\'s edges, events) are not modelled: only the program starts, stops and clears it',
    'GPT3\'s count of a pin\'s edges or of events (GTUPSR, GTDNSR) is not modelled: it does not count',
    'GPT3\'s input capture (GTICASR, GTICBSR) is not modelled: nothing is captured',
    'GPT3\'s output disable (GTINTAD\'s GRPABH and GRPABL) is not modelled: its outputs go on',
    'GPT3\'s dead time (GTDTCR\'s TDE) is not modelled: GTCCRB is as written',
    'POEG is not modelled yet: its registers read 0 and ignore writes (at 0x40042000)',
    'GPT_OPS is not modelled yet: its registers read 0 and ignore writes (at 0x40078FF0)',
  ]);
});

test('#10124 a second of a 1 kHz PWM on the eight timers, the core asleep: their events alone, three a period each, and no more steps than events', () => {
  const t = gpt(), at = (n, r, v) => t.soc.bus.write(0x40078000 + 0x100 * n + O[r], 4, v >>> 0);
  t.soc.bus.load(8, Uint8Array.of(0x30, 0xbf, 0xfd, 0xe7));   // (wfi; b its wfi)
  let events = 0, ticks = 0;
  for (const g of t.soc.gpts) { const leave = g.leave; g.leave = function () { events++; return leave.call(this); }; }
  const tick = t.soc.tick;
  t.soc.tick = function (cycles) { ticks++; return tick.call(this, cycles); };
  for (let n = 0; n < 8; n++) { at(n, 'PR', 47999); at(n, 'A', 11999 + 100 * n); at(n, 'B', 23999 + 100 * n); at(n, 'IOR', io(0b11001, 0b11001)); at(n, 'SSR', 0x80000000); }
  at(0, 'STR', 0xff);
  t.soc.runTo(t.soc.ps + 1e12 + 1e6);
  t.soc.cpu.catchUp();
  assert.equal(events, 8 * 3 * 1000);
  assert.ok(ticks < 24500, `${ticks} steps of the peripherals`);
  assert.deepEqual(log(t.soc), []);
});

test('#10124 a program: 1 kHz at 25 % on P111 by GPT3 on PCLKD / 4, its overflows counted by an interrupt; a software reset stops it', async () => {
  const soc = await runRa(`volatile uint32_t n;
#define GPT3(o) R32(0x40078300 + (o))
void irq0(void) { IELSR(0) &= ~(1u << 16); n++; }
int main(void) {
  clock48(); pfs();
  MSTPCRD &= ~(1u << 6);
  PFS(1, 11) = 0x03010000;
  IELSR(0) = 0x75; ISER = 1;
  GPT3(0x2C) = 1u << 24; GPT3(0x64) = 11999; GPT3(0x4C) = 2999; GPT3(0x34) = 0x119;
  GPT3(0x2C) |= 1;
  while (n < 10) { }
  R32(0xE000ED0C) = 0x05FA0004;
  for (;;) { }
}`);
  const seen = [];
  soc.onChange((pin, v, t) => { if (pin === 'P111') seen.push([v, t]); });
  soc.runTo(9.9e9);
  assert.equal(soc.bus.read(0x20000000, 4), 9);
  const edges = seen.slice(seen.findIndex(([v]) => v === 1)), from = edges[0][1];
  assert.deepEqual(edges.map(([v, t]) => [v, Math.round((t - from) / 1e6)]), Array.from({ length: 10 }, (_, k) => [[1, 1000 * k], [0, 1000 * k + 250]]).flat());
  soc.runTo(10.5e9);
  assert.equal(soc.pinLevel('P111'), null);
  assert.equal(soc.system.stops.MSTPCRD, 0xffffffff);
  assert.deepEqual(log(soc), []);
});
