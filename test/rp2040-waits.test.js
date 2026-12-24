// A Raspberry Pi Pico's busy waits in a C program passed without running each turn (#10395, core/bench-sim-rp2040-wait.js,
// core/bench-sim-rp2040-c.js): the same programs with the pass and without it, in windows of every width, have the same
// registers, flags, memory, pins, times and messages; the instructions the core runs counted, not timed, so that a slow
// machine sees the same. The ranges' arithmetic against rp2040js's own core, every value of the ranges. The call stack
// kept only while it is debugged.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { loadRp2040 } from '../core/bench-sim-rp2040.js';
import { rp2040CContract } from '../core/bench-sim-rp2040-c.js';
import { operate, taken, uses } from '../core/bench-sim-rp2040-wait.js';
import { uartFrameBits, parseFrame } from '../core/bench-decode.js';
import { buildRp2040Node } from '../core/rp2040-device-build.js';
import { picoCStarter } from '../core/processor-board.js';
import { clangRun } from './stm32-lib.mjs';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
const MS = 1e9, US = 1e6;   // (ps)
const BIT = 0.542535 * US;  // (a sixteenth of a bit at 115200 baud: the USB port's windows)
let rp2040js;
before(async () => { await import('../server/rp2040-firmware.js'); rp2040js = await loadRp2040([]); });

const built = new Map();
/** A maker of the program's engines, built as the Build builds it. */
async function maker(text) {
  if (!built.has(text)) {
    const r = await buildRp2040Node({ id: 'pico', kind: 'mcu', board: 'pico', lang: 'c' }, { part: 'rp2040', sources: ['pico/main.c'], hex: 'pico/build/pico.hex', led: 25 }, async () => text, clangRun);
    assert.deepEqual([r.ok, r.warnings], [true, 0], r.lines.join('\n'));
    built.set(text, r.hex);
  }
  return () => rp2040CContract({ board: 'pico', program: { name: 'pico/build/pico.hex', data: built.get(text) } }).engine;
}
const program = (body, { before: top = '', setup = '' } = {}) => `#include <stdio.h>
#include "pico.h"
#define MEM(a) (*(volatile uint32_t *) (a))
${top}
int main(void) {
  gpio_init(25); gpio_set_dir(25, GPIO_OUT);
  gpio_init(2); gpio_set_dir(2, GPIO_OUT);
  gpio_init(9);
${setup}  for (;;) { ${body} }
}
`;
const LED = 'gpio_xor_mask(1u << 25);';

const plain = (e) => { e.wait.enter = () => false; return e; };
/** The instructions the core runs from now on: { n }. */
function counted(e) { const c = { n: 0 }, run = e.execute.bind(e); e.execute = () => { c.n++; return run(); }; return c; }
function state(e) {
  const { mcu } = e, { core, clock } = mcu, alarms = [];
  for (let a = clock.nextAlarm; a; a = a.next) alarms.push(a.nanos);
  return { r: [...core.registers], flags: [core.N, core.Z, core.C, core.V], cycles: core.cycles, nanos: clock.nanos, cycleNs: e.cycleNs,
    waiting: core.waiting, pending: [core.pendingInterrupts, core.interruptsUpdated, core.pendingSystick, e.entered], alarms,
    sram: Buffer.from(mcu.sram).toString('latin1'), pins: mcu.gpio.map(g => [g.value, g.inputValue]), sio: [mcu.sio.gpioValue, mcu.sio.gpioOutputEnable],
    uarts: e.uarts.map(s => [s.u.interruptStatus, s.u.rxFIFO.itemCount, s.tx.end, s.tx.bits.length, e.txCount(s), s.ends?.length]) };
}
// the same numbers on every run
const random = (seed) => () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

/** The program with the pass and without it, `until` ps in windows of `widths`, its inputs' `events` ({ pin, t, value }),
 *  the state compared at every `look`th window; `start(engine)` first: { ran (the instructions run with it), all (those
 *  of the program), passed, outputs }. */
async function same(text, { until, widths = [BIT], events = [], look = 50, seed = 1, start = () => {} }) {
  const make = await maker(text), a = make(), b = plain(make()), next = random(seed), outs = [[], []], left = [...events];
  start(a); start(b);
  const ran = counted(a), all = counted(b);
  for (let t = 0, k = 0; t < until;) {
    t = Math.min(until, t + widths[Math.floor(next() * widths.length)], left[0]?.t ?? Infinity);
    [a, b].forEach((e, i) => outs[i].push(...e.advanceTo(t)));
    assert.equal(a.time, b.time, `the time at ${t}`);
    while (left.length && left[0].t <= t) { const { pin, value } = left.shift(); a.setPin(pin, value); b.setPin(pin, value); }
    if (++k % look === 0) assert.deepEqual(state(a), state(b), `at ${t}`);
  }
  assert.deepEqual(state(a), state(b));
  assert.deepEqual(outs[0], outs[1]);
  assert.deepEqual(a.messages(), b.messages());
  return { ran: ran.n, all: all.n, passed: a.wait.passed, outputs: outs[0] };
}
const changes = (r, pin) => r.outputs.filter(o => o.pin === pin).length;

test('#10395 a delay on the timer: the same state in windows of every width, few instructions run', { timeout: 180000 }, async () => {
  const text = program(`${LED} sleep_us(700);`);
  for (const widths of [[BIT], [3000, 40000, 0.3 * US, 7 * US], [100 * US]]) {
    const r = await same(text, { until: 4 * MS, widths, look: 97 });
    assert.ok(changes(r, 'GP25') >= 5, `${changes(r, 'GP25')}`);
    assert.ok(r.passed > 1000, `${r.passed}`);
  }
  // (the state not looked at: nothing but the ends of the waits is run)
  const r = await same(text, { until: 20 * MS, look: Infinity });
  assert.ok(r.ran < r.all / 50, `${r.ran} of ${r.all}`);
});

test('#10395 the starter\'s 750 ms, in the scheduler\'s windows and in the USB port\'s: thousands of instructions run, not millions', { timeout: 180000 }, async () => {
  const make = await maker(picoCStarter('pico'));
  for (const width of [100 * US, 6.51 * US]) {
    const e = make(), ran = counted(e), out = [];
    for (let t = 0; t < 750 * MS; t += width) out.push(...e.advanceTo(t));
    assert.deepEqual(out.filter(o => o.pin === 'GP25' && o.value !== null).slice(-2).map(o => [o.value, Math.round(o.t / MS)]), [[1, 0], [0, 500]]);
    assert.ok(ran.n < 20000, `${ran.n}`);
    assert.ok(e.mcu.core.cycles > 80e6, `${e.mcu.core.cycles}`);
    assert.deepEqual(e.messages(), []);
  }
});

test('#10395 the low word alone compared by its difference, a signed one, a bit of it; an end past 32 bits', { timeout: 180000 }, async () => {
  for (const [name, body] of Object.entries({
    difference: `${LED} uint32_t t = time_us_32(); while (time_us_32() - t < 300) { }`,
    signed: `${LED} uint32_t e = time_us_32() + 300; while ((int32_t) (time_us_32() - e) < 0) { }`,
    bit: `while (!(time_us_32() & 256)) { } ${LED} while (time_us_32() & 256) { } ${LED}`,
    signedOrder: `${LED} int32_t e = (int32_t) time_us_32() + 300; while ((int32_t) time_us_32() < e) { }`,
  })) {
    const r = await same(program(body), { until: 3 * MS, widths: [0.5 * US, 13 * US], look: 61, seed: 7 });
    assert.ok(changes(r, 'GP25') >= 8, name);
    assert.ok(r.passed > 1000, `${name}: ${r.passed}`);
  }
  // (the timer 1.5 ms short of 2^32 µs)
  const start = e => { e.mcu.clock.nanosCounter = (2 ** 32 - 1500) * 1000; e.now = e.time; };
  const make = await maker(program(`${LED} sleep_us(700);`)), a = make(), b = plain(make());
  for (const e of [a, b]) start(e);
  const outs = [[], []];
  for (let t = a.now; t < (2 ** 32 + 2500) * US; t += 31 * US) [a, b].forEach((e, i) => outs[i].push(...e.advanceTo(t)));
  assert.deepEqual(state(a), state(b));
  assert.deepEqual(outs[0], outs[1]);
  assert.ok(a.wait.passed > 1000 && outs[0].filter(o => o.pin === 'GP25').length >= 5);
});

test('#10395 a delay that divides the time in its loop, run turn by turn or in part: the same state and times', { timeout: 180000 }, async () => {
  for (const [name, body] of Object.entries({
    words64: `${LED} uint64_t e = time_us_64() / 1000 + 1; while (time_us_64() / 1000 < e) { }`,
    word32: `${LED} uint32_t e = time_us_32() / 1000 + 1; while (time_us_32() / 1000 < e) { }`,
  })) {
    const r = await same(program(body), { until: 5 * MS, widths: [0.5 * US, 13 * US], look: 61, seed: 9 });
    assert.ok(changes(r, 'GP25') >= 4, `${name}: ${changes(r, 'GP25')}`);
  }
});

test('#10395 a clock whose cycle is no whole number of ns, 133 MHz: its times summed as the core sums them', { timeout: 180000 }, async () => {
  const r = await same(program(`${LED} sleep_us(700);`, { setup: '  PLL_SYS_FBDIV_INT = 133u;\n' }), { until: 5 * MS, widths: [BIT, 9.7 * US], look: 83 });
  assert.ok(changes(r, 'GP25') >= 6 && r.passed > 1000, `${changes(r, 'GP25')}, ${r.passed}`);
  const f = await same(program(`${LED} sleep_us(700);`, { setup: '  PLL_SYS_FBDIV_INT = 133u;\n' }), { until: 20 * MS, look: Infinity });
  assert.ok(f.ran < f.all / 20, `${f.ran} of ${f.all}`);
});

test('#10395 a pin waited for, or copied to an output for ever; an input at its time ends the wait', { timeout: 180000 }, async () => {
  const events = [...Array(12)].map((_, i) => ({ pin: 'GP9', t: (500 + i * 77.3) * US, value: i & 1 }));
  for (const [name, body] of Object.entries({
    waited: `while (gpio_get(9)) { } ${LED} while (!gpio_get(9)) { }`,
    copied: 'gpio_put(25, gpio_get(9));',
  })) {
    const r = await same(program(body), { until: 2 * MS, widths: [0.5 * US, 21 * US], look: 47, events });
    assert.ok(changes(r, 'GP25') >= 5, `${name}: ${changes(r, 'GP25')}`);
    assert.ok(r.passed > 500, `${name}: ${r.passed}`);
  }
});

const TICK = 'volatile uint32_t ticks;\nvoid SysTick_Handler(void) { ticks++; gpio_xor_mask(1u << 2); }\n';
const SYSTICK = '  MEM(0xE000E014) = 11236; MEM(0xE000E018) = 0; MEM(0xE000E010) = 7;\n';

test('#10395 an interrupt in the middle of a delay, at its time; a count it changes waited for; a sleep before a delay', { timeout: 180000 }, async () => {
  for (const [name, body] of Object.entries({
    delay: `${LED} sleep_us(700);`,
    count: `uint32_t n = ticks; while (ticks - n < 3) { } ${LED}`,
    // (woken off the cycles' grid when a window ends in the sleep)
    sleep: `__asm volatile ("wfi"); sleep_us(33); ${LED}`,
  })) {
    const r = await same(program(body, { before: TICK, setup: SYSTICK }), { until: 3 * MS, widths: [BIT, 21 * US], look: 53 });
    assert.ok(changes(r, 'GP2') >= 25, `${name}: ${changes(r, 'GP2')}`);
    assert.ok(r.passed > 300, `${name}: ${r.passed}`);
  }
});

test('#10395 a UART: its FIFO\'s room and its end waited for, its bytes sent the same; a byte that comes ends the wait', { timeout: 180000 }, async () => {
  const sent = await same(program('printf("%d bottles standing on the wall, no more no less\\n", n++); uart_tx_wait_blocking(uart0); ' + LED, { setup: '  stdio_init_all(); int n = 0;\n' }), { until: 14 * MS, widths: [BIT, 21 * US], look: 211 });
  assert.ok(changes(sent, 'GP0') > 200 && changes(sent, 'GP25') >= 2, `${changes(sent, 'GP0')}, ${changes(sent, 'GP25')}`);
  assert.ok(sent.passed > 1000, `${sent.passed}`);
  const bytes = [...Array(8)].flatMap((_, i) => uartFrameBits(0x41 + i, parseFrame('8N1')).map((value, k) => ({ pin: 'GP1', t: (1000 + i * 173.137 + k * 1e6 / 115200) * US, value })));
  const got = await same(program(`uart_getc(uart0); ${LED}`, { setup: '  stdio_init_all();\n' }), { until: 3 * MS, widths: [BIT, 21 * US], look: 53, events: [{ pin: 'GP1', t: 900 * US, value: 1 }, ...bytes] });
  assert.equal(changes(got, 'GP25'), 8);
  assert.ok(got.passed > 500, `${got.passed}`);
});

test('#10395 what is no wait is run: a count, a count in the memory, the time kept in it, SysTick\'s count, a toggled pin', { timeout: 180000 }, async () => {
  const top = 'volatile uint32_t m; volatile uint32_t kept;\n';
  for (const [name, body, setup = ''] of [
    ['count', 'for (uint32_t i = 0; i < 100000000u; i++) __asm volatile ("nop");'],
    ['memory', 'm++;'],
    ['kept', 'kept = time_us_32();'],
    ['systick', 'while (MEM(0xE000E018) > 5) { }', '  MEM(0xE000E014) = 0xffffff; MEM(0xE000E018) = 0; MEM(0xE000E010) = 5;\n'],
    ['toggled', LED],
  ]) {
    // (its start's waits, the crystal's and the PLL's, over)
    const make = await maker(program(body, { before: top, setup })), a = make(), b = plain(make());
    for (const e of [a, b]) e.advanceTo(0.5 * MS);
    const { passed } = a.wait;
    for (const e of [a, b]) for (let t = 0.5 * MS; t < 0.8 * MS; t += 5 * US) e.advanceTo(t);
    assert.equal(a.wait.passed, passed, name);
    assert.deepEqual(state(a), state(b), name);
  }
});

test('#10395 run instruction by instruction, as Try it runs it, it is never left in a wait; its core asked for is its program\'s', { timeout: 180000 }, async () => {
  const make = await maker(program(`${LED} sleep_us(700);`)), a = make(), b = plain(make());
  for (const e of [a, b]) for (let k = 0; k < 60000; k++) e.run(e.time + 1);
  assert.deepEqual(state(a), state(b));
  assert.equal(a.wait.parked, null);
  for (const e of [a, b]) e.advanceTo(2 * MS + 300 * US);
  assert.ok(a.wait.parked, 'in a delay');
  assert.deepEqual([a.registers(), a.wait.parked], [b.registers(), null]);
});

test('#10395 its call stack is kept while it is debugged alone; watched or paused in a delay, its state and its times the same', { timeout: 180000 }, async () => {
  const make = await maker(program(`${LED} sleep_us(700);`)), a = make(), b = plain(make()), calls = [0, 0];
  [a, b].forEach((e, i) => { const { after } = e.dbg; e.dbg.after = (...x) => { calls[i]++; after.apply(e.dbg, x); }; });
  for (const e of [a, b]) e.advanceTo(MS);
  assert.deepEqual(calls, [0, 0]);
  // (its registers watched for a while, then no more: in a delay)
  const seen = [[], []];
  [a, b].forEach((e, i) => { e.watchRegs((n, t, x) => seen[i].push([n, t, x])); e.advanceTo(1.2 * MS); e.watchRegs(null); e.advanceTo(1.9 * MS); });
  assert.deepEqual(seen[0], seen[1]);
  assert.ok(seen[0].length > 1000);
  assert.deepEqual(calls, [0, 0]);
  const hits = [a, b].map(e => { e.pause(); e.advanceTo(2 * MS); return e.takeBreak(); });
  assert.ok(hits[0]);
  assert.deepEqual(hits[0], hits[1]);
  // (a step: its stack kept from then on)
  for (const e of [a, b]) { e.resume({ mode: 'out' }); e.advanceTo(2.1 * MS); }
  assert.ok(calls[0] > 10);
  assert.equal(calls[0], calls[1]);
  assert.deepEqual(a.dbg.frames, b.dbg.frames);
  assert.deepEqual(state(a), state(b));
});

test('#10395 the ranges: every value of an operation, and its flags, are in its result\'s; a branch goes one way for all of them', () => {
  const next = random(11), { core } = new rp2040js.RP2040(), bus = { op: 0, readUint16: () => bus.op };
  core.rp2040 = bus;
  const run = (op, x, y, c) => {
    bus.op = op;
    core.registers.set([x, y, 0, 0, 0, 0, 0, 0]);
    core.registers[15] = 0x20000000;
    Object.assign(core, { N: false, Z: false, C: c, V: false });
    core.executeInstruction();
    return core;
  };
  const pick = () => { const l = [0, 1, 4090, 0x7ffffff8, 0x80000000, 0xfffffff0, Math.floor(next() * 2 ** 32)][Math.floor(next() * 7)]; return [l, Math.min(2 ** 32 - 1, l + Math.floor(next() * 14))]; };
  const given = (fn) => { try { return fn(); } catch (e) { assert.equal(e.message, 'no wait'); return null; } };
  // (R0 and R1 the ranges, the result in R0, but the high registers' in R0 too)
  const data = [...Array(16)].map((_, k) => 0x4000 | (k << 6) | (1 << 3));
  const ops = () => [...data, 0x4408, 0x4508, 0x4608, 0xb288, 0xb2c8, 0x1840, 0x1a40, 0x1c00 | (5 << 6), 0x1e00 | (3 << 6),
    0x3000 | Math.floor(next() * 256), 0x3800 | Math.floor(next() * 256), 0x2800 | Math.floor(next() * 256), ...[0, 1, 2].map(k => (k << 11) | (Math.floor(next() * 32) << 6))];
  let known = 0, flags = 0, branches = 0;
  for (let i = 0; i < 3000; i++) {
    const a = pick(), b = next() < 0.5 ? pick() : (v => [v, v])([0, 1, 4, 31, 0xfff, 0xf0000000][Math.floor(next() * 6)]), c = next() < 0.5;
    for (const op of ops()) {
      const o = given(() => operate(op, k => [a, b][k] ?? [0, 0], () => (c ? 1 : 0)));
      if (!o) continue;
      known++;
      const [, w] = uses(op, 0), ways = ['N', 'Z', 'C', 'V'].filter((_, k) => w & (1 << (16 + k)));
      assert.deepEqual(Object.keys(o).filter(k => k !== 'r').sort(), [...ways].sort(), `${op.toString(16)}: its flags`);
      assert.equal(!!o.r, !!(w & 0xffff), `${op.toString(16)}: its result`);
      const goes = [...Array(14)].map((_, k) => given(() => taken(k, f => { if (!(f in o)) return { C: c }[f] ?? false; if (o[f] === null) throw Error('no wait'); return o[f]; })));
      for (let x = a[0]; x <= a[1]; x++) for (let y = b[0]; y <= b[1]; y++) {
        const s = run(op, x, y, c), v = s.registers[0], at = `${op.toString(16)}: ${x}, ${y}, ${c}`;
        if (o.r) assert.ok(v >= o.r[0] && v <= o.r[1], `${at} is ${v}, not in ${o.r}`);
        for (const f of ways) if (o[f] !== null) { flags++; assert.equal(s[f], o[f], `${at}: ${f}`); }
        for (let k = 0; k < 14; k++) if (goes[k] !== null) { branches++; if (s.checkCondition(k) !== goes[k]) assert.fail(`${at}: the condition ${k}`); }
      }
    }
  }
  assert.ok(known > 20000 && flags > 1e6 && branches > 1e6, `${known}, ${flags}, ${branches}`);
});

test('#10395 what an instruction reads and writes: the registers rp2040js changes are among those written, and what is not read does not matter', () => {
  const next = random(5), mcu = new rp2040js.RP2040(), { core } = mcu, w32 = () => Math.floor(next() * 2 ** 32);
  let op = 0, op2 = 0;
  // (its loads a value of their address)
  core.rp2040 = { logger: { info() {}, warn() { throw Error('none'); } }, readUint16: a => ((a >>> 0) === 0x10000100 ? op : (a >>> 0) === 0x10000102 ? op2 : 7), readUint32: () => 0x1234, readUint8: () => 5, writeUint32() {}, writeUint16() {}, writeUint8() {} };
  const F = ['N', 'Z', 'C', 'V'];
  const run = (regs, fl) => { core.registers.set(regs); core.registers[15] = 0x10000100; F.forEach((f, k) => { core[f] = fl[k]; }); core.executeInstruction(); return [...core.registers].slice(0, 16).concat(F.map(f => Number(core[f]))); };
  let seen = 0;
  for (let i = 0; i < 40000; i++) {
    op = Math.floor(next() * 65536); op2 = 0xf800 | Math.floor(next() * 2048);
    let u;
    try { u = uses(op, op2); } catch (e) { assert.equal(e.message, 'no wait'); continue; }
    const regs = [...Array(16)].map(w32), fl = F.map(() => next() < 0.5);
    let one;
    try { one = run(regs, fl); } catch (e) { if (e.message === 'none') continue; throw e; }   // (no instruction)
    seen++;
    const start = [...regs, ...fl.map(Number)], bit = k => (k < 15 ? 1 << k : k === 15 ? 0 : 1 << k);
    // (the stack pointer's low bits, which a move clears, are the PC's and SP's own)
    for (let k = 0; k < 20; k++) if (k !== 15 && !(u[1] & bit(k))) assert.equal(one[k], start[k], `${op.toString(16)} writes ${k}`);
    // (every register and flag it does not read changed: what it writes is the same)
    const other = run(regs.map((v, k) => (u[0] & bit(k) ? v : w32())), fl.map((v, k) => (u[0] & bit(16 + k) ? v : !v)));
    for (let k = 0; k < 20; k++) if (k === 15 || u[1] & bit(k)) if (k !== 14 || !(op >> 8 === 0x47)) assert.equal(other[k], one[k], `${op.toString(16)} reads more: ${k}`);
  }
  assert.ok(seen > 25000, `${seen}`);
});
