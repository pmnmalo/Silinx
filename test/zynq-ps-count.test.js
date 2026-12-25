// A Zynq PS program's delay that only counts, passed without running its turns (#10589; core/c-interp-count.js, the engine's
// core/zynq-ps-engine.js): the reference is always the same program with every turn run. The counter after the loop, the time,
// the checks of the time, at the counts' edges and at the ends of their types; what is no such loop, run; the C
// simulation of Silinx HLS as it was. Then the engine itself in the scheduler, beside one that passes nothing: every change
// at its time in windows of several widths, a change of an input in the middle of a delay, the commands between the two.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { simulateC, Stop } from '../core/c-interp.js';
import { countingLoop, countPass, turnsWhile } from '../core/c-interp-count.js';
import { checkC } from '../core/c-check.js';
import { prepareZynqPs, setZynqPsSpawner, ZynqPsNode } from '../core/bench-sim-zynq.js';
import { psOfBoard } from '../core/zynq-ps.js';
import { zynqPsSpawner } from '../server/zynq-ps-spawn.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PS = psOfBoard('zybo-z7', '20');
const EVERY = 100;

/** `body` run in main() to its end: what it writes to OUT with the steps before each, its steps, its error, and the checks of the time really
 *  made. `pass`: the delays passed, `room` turns at most at once (the engine's part, a check of the time's worth or more). */
function run(body, { pass = false, room = Infinity, maxSteps = 5e6, globals = '' } = {}) {
  const out = [];
  let checks = 0, passed = 0;
  const clock = { every: EVERY, fn: () => { checks++; } };
  if (pass) clock.pass = countPass((steps, per, most) => { const n = Math.min(most, room); passed += n; return n; });
  const mmio = { read: (a, n, steps) => { out.push(['read', a, steps]); return a === 0x44 ? 7n : 0n; }, write: (a, n, v, steps) => out.push([v, steps]) };
  const r = simulateC(`#include <stdint.h>\n#define OUT (*(volatile uint32_t *)0x40)\n#define IN (*(volatile uint32_t *)0x44)\n${globals}\nint main(void) { ${body} }`, { program: true, mmio, clock, maxSteps });
  return { same: { out, steps: r.steps, exit: r.exitCode, error: r.error, diagnostics: r.diagnostics, ok: r.ok }, checks, passed };
}

/** `body` with its delays passed, the same as with every turn run; the turns passed. */
function same(body, o = {}) {
  const ref = run(body, o), all = run(body, { ...o, pass: true });
  assert.deepEqual(all.same, ref.same, body);
  assert.deepEqual(run(body, { ...o, pass: true, room: 3 }).same, ref.same, `${body}, three turns at once`);
  return all.passed;
}

test('#10589 a delay\'s end: 0, 1, 2, 3 and 1000 turns, up and down, by 1 and by more: the same counter, steps and time after it, no warning', () => {
  for (const n of [0, 1, 2, 3, 1000]) {
    for (const loop of [`for (volatile uint32_t i = 0; i < ${n}u; i++) { }`, `for (int i = 0; i != ${n}; ++i) ;`, `for (int i = ${n}; i > 0; i--) { ; }`,
      `for (int i = ${n}; i >= 1; i -= 1) { { } }`, `for (uint32_t i = 0; ${n}u > i; i += 1) { }`, `for (int i = 0; i < ${n}; i += 7) { }`, `for (int i = 0; i <= ${n}; i = i + 3) { }`]) {
      const passed = same(`${loop} OUT = 1; return 0;`);
      if (n === 1000) assert.ok(passed >= 140, `${loop}: ${passed} passed`);
    }
    for (const loop of ['while (k--) { }', 'while (--k) { }', 'while (k) k--;', 'while (k > 0) { k -= 1; }', 'while (0 < k--) ;']) {
      if (n === 0 && loop.includes('--k')) continue;   // (4294967295 turns)
      const passed = same(`uint32_t k = ${n}; ${loop} OUT = k; return 0;`);
      if (n === 1000) assert.ok(passed >= 990, `${loop}: ${passed} passed`);
    }
  }
  assert.deepEqual(run('for (volatile uint32_t i = 0; i < 1000u; i++) { } return 0;', { pass: true }).same.diagnostics, []);
});

test('#10589 a counter past its type\'s end, or below zero: the same as with its turns run, for every type and comparison', () => {
  const ends = { uint8_t: [0, 1, 200, 254, 255], int8_t: [-128, -127, -3, -1, 0, 1, 100, 127], uint16_t: [0, 65000, 65535], int16_t: [-32768, -300, 0, 32767] };
  let loops = 0, passed = 0;
  for (const [type, from] of Object.entries(ends)) {
    for (const v of from) for (const op of ['<', '<=', '>', '>=', '!=']) for (const step of ['i++', 'i--', 'i += 5', 'i -= 3']) for (const limit of ['0', '100u', '-2', '255', '40000']) {
      // (an endless one stopped by its steps, the same ones)
      passed += same(`${type} i = ${v}; for (; i ${op} ${limit}; ${step}) { } OUT = i; return 0;`, { maxSteps: 3000 });
      loops++;
    }
  }
  assert.ok(loops === 2000 && passed > 100000, `${loops} loops, ${passed} turns passed`);
  // (32 and 64 bits, near their ends)
  for (const body of ['uint32_t i = 4294967000u; while (i++) { } OUT = i;', 'int32_t i = -500; for (; i; i++) ; OUT = i;', 'int32_t i = -500; for (; i > 300u; i++) ; OUT = i;',
    'uint64_t i = 18446744073709551000u; for (; i != 5; i++) ; OUT = i;', 'int32_t i = 2147483000; for (; i > 0; i++) ; OUT = i;']) {
    assert.ok(same(`${body} return 0;`) > 0, body);
  }
});

test('#10589 a limit in variables, a count in a global, a delay in a loop and in a function called again', () => {
  assert.ok(same('uint32_t ms = 3, i; for (i = 0; i < ms * 200u + 1; i++) { } OUT = i; return 0;') > 590);
  assert.ok(same('for (n = 0; n < 500; n++) { } OUT = n; return 0;', { globals: 'volatile int n;' }) > 490);
  assert.ok(same('for (int k = 0; k < 5; k++) { delay(k * 100); OUT = k; } return 0;', { globals: 'static void delay(uint32_t n) { while (n--) { } }' }) > 980);
  assert.ok(same('for (int j = 0; j < 4; j++) for (volatile int i = 0; i < 200; i++) ; OUT = 1; return 0;') > 780);
});

test('#10589 what does more than count is run, every turn of it', () => {
  for (const body of [
    'uint32_t n = 0; for (int i = 0; i < 300; i++) { n++; } OUT = n;',             // (another variable)
    'for (int i = 0; i < 300; i++) { OUT = i; }',                                  // (a register written)
    'for (int i = 0; i < 300; i++) { IN; }',                                       // (a register read)
    'for (uint32_t i = 0; i < IN; i++) { }',                                       // (its limit a register)
    'for (OUT = 0; OUT < 1; OUT++) { if (1) break; }',
    'int a[1] = { 0 }; for (; a[0] < 300; a[0]++) { } OUT = a[0];',                // (an element)
    'int v = 0; int *p = &v; for (; *p < 300; (*p)++) { } OUT = v;',               // (what a pointer points to)
    'for (int i = 0; i < 300; i++) { if (i == 100) break; }',                      // (a way out)
    'for (int i = 0; i < 300; i++) i++;',                                          // (counted twice)
    'for (int i = 0, j = 0; i < 300 && j < 9; i++) { }',
    'int i = 0; for (; i == 0; i++) { } OUT = i;',
    'int n = 300; for (int i = 0; i < n--; i++) { } OUT = n;',                     // (its limit changed)
    'int i = 300; do { i--; } while (i > 0); OUT = i;',
    'for (float f = 0; f < 300; f++) { }',
  ]) assert.equal(same(`${body} return 0;`), 0, body);
  // (the variable's own address taken: nothing in the loop goes through it)
  assert.ok(same('int i = 0; int *p = &i; for (; i < 300; i++) { } OUT = *p; return 0;') > 290);
});

test('#10589 the C simulation of Silinx HLS runs every turn: no clock asks for a pass; nor does the steps\' limit move', () => {
  const src = 'int main() { volatile int i; for (i = 0; i < 1000; i++) { } return 0; }';
  assert.equal(simulateC(src).steps, simulateC(src, { program: true }).steps);
  // (the limit met at the same step, inside a delay)
  const body = 'for (volatile int i = 0; i < 1000000; i++) { } return 0;';
  same(body, { maxSteps: 12345 });
  assert.match(run(body, { pass: true, maxSteps: 12345 }).same.error.message, /stopped after 12,345 steps/);
  // (a clock without `pass`, as runPs's: its Stop at the same check)
  let at = 0;
  const r = simulateC(src, { program: true, clock: { every: 100, fn: (s) => { if (s >= 900) { at = s; throw new Stop('its time'); } } } });
  assert.deepEqual([at, r.steps, r.stopped], [900, 900, 'its time']);
});

test('#10589 countingLoop and turnsWhile alone: what a loop is, and its turns against counting them', () => {
  const loopOf = (text) => countingLoop(checkC(`int main(void) { int i = 0, n = 9; ${text} return 0; }`, 'main.c', { program: true }).funcs.get('main').body.items.find((s) => s.kind === 'for' || s.kind === 'while'));
  assert.deepEqual({ ...loopOf('for (; i < n; i += 2) ;'), limit: null }, { name: 'i', d: 2n, pre: false, op: '<', limit: null, names: ['n'] });
  assert.deepEqual({ ...loopOf('while (5 >= ++i) { }'), limit: null }, { name: 'i', d: 1n, pre: true, op: '<=', limit: null, names: [] });
  assert.deepEqual(loopOf('for (;; i--) ;'), { name: 'i', d: -1n, pre: false, op: null, limit: null, names: [] });
  assert.equal(loopOf('for (;;) ;'), null);
  assert.equal(loopOf('for (; i < 5; i += 0) ;'), null);
  const holds = { '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b, '!=': (a, b) => a !== b };
  for (const [op, ok] of Object.entries(holds)) for (let x = -7n; x <= 7n; x++) for (const d of [-3n, -2n, -1n, 1n, 2n, 3n]) for (const limit of [-4n, 0n, 5n]) {
    let n = 0n;
    while (n < 50n && ok(x + n * d, limit)) n++;
    assert.equal(turnsWhile(op, x, d, limit), n === 50n ? null : n, `${x} ${op} ${limit} by ${d}`);
  }
  assert.equal(turnsWhile(null, 0n, 1n, 0n), null);
});

// ---- the engine, in its Worker, beside one that passes nothing

const made = [];
after(() => { for (const n of made) n.dispose(); });
async function node(source, { pass, ...o }) {
  setZynqPsSpawner(zynqPsSpawner({ pass }));
  await prepareZynqPs(['zybo_ps']);
  const n = new ZynqPsNode({ id: 'zybo_ps', ps: PS, program: { name: 'zybo/ps/main.c', data: source }, ...o });
  n.commands = [];
  const command = n.link.command;
  n.link.command = (t, cmd) => { const r = command(t, cmd); n.commands.push([t, cmd.value ?? null, r]); return r; };
  made.push(n);
  return n;
}
/** The node run to `until` in windows of `width`, `each(n, t)` before each: its changes, its messages, the commands and their answers. */
function drive(n, until, width, each = () => {}) {
  const out = [];
  for (let t = width, k = 0; t <= until; t += width, k++) { each(n, t); out.push(...n.advanceTo(t)); }
  return { out, log: n.messages(), commands: n.commands, finished: n.finished };
}
const example = (id, turns) => {
  const text = fs.readFileSync(path.join(ROOT, `examples/${id}/zybo/ps/main.c`), 'utf8');
  assert.ok(text.includes('20000000u'), `${id}'s delay`);
  return text.replace(/20000000u/g, turns);
};

test('#10589 uart-zynq in the engine, its delays passed: every change, message, command and answer the same, in windows of 1, 37 and 250 µs', async () => {
  const source = example('uart-zynq', '20000u');
  for (const width of [1e6, 37e6 + 1, 250e6]) {
    const until = width === 1e6 ? 5e9 : 8e9;
    const ref = drive(await node(source, { pass: false }), until, width), got = drive(await node(source, { pass: true }), until, width);
    assert.deepEqual(got, ref, `${width} ps`);
    assert.deepEqual(got.log, []);
    assert.ok(got.out.filter((c) => c.pin === 'LD4').length >= 2);
  }
});

test('#10589 an input that changes in the middle of a delay: read after it at the same time, the same value; a register written between two delays', async () => {
  const regs = [{ name: 'go', access: 'ro', width: 4, addr: 0 }, { name: 'led', access: 'rw', width: 4, addr: 4, strobe: true }];
  const source = `#include <stdint.h>
#define R(a) (*(volatile uint32_t *)(0x40000000 + (a)))
int main(void) { uint32_t k = 0; for (;;) { for (volatile uint32_t i = 0; i < 9001u; i++) { } R(4) = R(0) + k; for (uint32_t n = 777; n--;) ; R(4) = k++; } }`;
  const pl = { regs, fclkHz: 50e6 };
  // (every 41 µs, in no step with the delays, of 67.5 µs)
  const each = (n, t) => { const v = Math.floor(t / 41e6); for (let b = 0; b < 4; b++) n.setPin(n.regIn[b], (v >> b) & 1); };
  for (const width of [1e6, 13e6]) {
    const ref = drive(await node(source, { pass: false, pl }), 2e9, width, each), got = drive(await node(source, { pass: true, pl }), 2e9, width, each);
    assert.deepEqual(got, ref, `${width} ps`);
    assert.deepEqual(got.log, []);
    assert.ok(got.out.length > 60, `${got.out.length} changes`);
  }
});

test('#10589 a program that ends, or stops at an address with no register, after a delay: said at the same time', async () => {
  for (const end of ['return 3;', '*(volatile uint32_t *)0xE0002000 = 1; return 0;']) {
    const source = `#include <stdint.h>\nint main(void) { for (volatile uint32_t i = 0; i < 50000u; i++) { } ${end} }`;
    const ref = drive(await node(source, { pass: false }), 1e9, 10e6), got = drive(await node(source, { pass: true }), 1e9, 10e6);
    assert.deepEqual(got, ref);
    assert.equal(got.log.length, 1);
    assert.match(got.log[0].text, end.startsWith('return') ? /^its program returned 3$/ : /where the PS's model has no register/);
  }
});

test('#10589 the interpreter\'s engine has no debugger, whose stops a passed turn could miss: no breakpoint, step, pause or watched variable', async () => {
  const n = await node('int main(void) { return 0; }', { pass: true });
  for (const what of ['debuggable', 'breakAt', 'resume', 'pause', 'takeBreak', 'watchVars', 'watchRegs']) assert.equal(n[what], undefined, what);
});

test('#10589 the work: a delay of 20 million turns run in a few thousand evaluations, not 100 million steps', () => {
  const body = 'for (volatile uint32_t i = 0; i < 20000000u; i++) { } OUT = 1; return 0;';
  const r = run(body, { pass: true, maxSteps: Infinity });
  // (5 steps a turn: 100 million, the time of the turns run)
  assert.ok(r.same.steps > 100e6 && r.same.steps < 100e6 + 20, `${r.same.steps} steps`);
  assert.equal(r.checks, 0);
  // (in the engine: at most about 13 000 turns a hand-over, 100 µs apart, and two or so run at each)
  const each = run(body, { pass: true, room: 13000, maxSteps: Infinity });
  assert.ok(20e6 - each.passed < 4000, `${20e6 - each.passed} turns run`);
  assert.equal(each.same.steps, r.same.steps);
});
