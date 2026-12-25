// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The waits of a Zynq's PS program passed by the C interpreter without running each of their turns (#10589, core/c-interp-wait.js):
// which loops are looked at; the bytes, the pins' changes, the steps and the reads that remain against a run of every turn,
// alone and in the engine beside a bench that moves its lines.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkC } from '../core/c-check.js';
import { simulateC, Stop } from '../core/c-interp.js';
import { countPass } from '../core/c-interp-count.js';
import { waitingLoop } from '../core/c-interp-wait.js';
import { modelWatch, psModel } from '../core/zynq-ps-sim.js';
import { psOfBoard } from '../core/zynq-ps.js';
import { setZynqPsSpawner } from '../core/bench-sim-zynq.js';
import { zynqPsSpawner } from '../server/zynq-ps-spawn.js';
import { folderBench, loopBench, randomProgram } from './zynq-run-ahead-lib.mjs';

const EXAMPLES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'examples');
const PS = psOfBoard('zybo-z7', '20');
after(() => setZynqPsSpawner(zynqPsSpawner()));
const HEAD = '#include <stdint.h>\n#define R(a) (*(volatile uint32_t *)(a))\n#define U(o) R(0xE0001000u + (o))\n#define G(o) R(0xE000A000u + (o))\n';

test('#10589 the loops that may wait: registers at constant addresses, nothing else changed, no call', () => {
  const of = (text) => waitingLoop(checkC(`${HEAD}int f(void); int a[4]; int f(void) { return 1; }\nint main(void) { int i = 0, n = 9; volatile uint32_t *p = (volatile uint32_t *)0xE0001000u; ${text} return i + n + (int)*p; }`, 'main.c', { program: true }).funcs.get('main').body.items.find((s) => ['for', 'while', 'do'].includes(s.kind)));
  for (const yes of ['for (;;) { }', 'while (U(0x2C) & 16u) { }', 'while (!(U(0x2C) & 8u)) ;', 'while (n) { }', 'for (;;) { if (G(0x68) & (1u << 1)) G(0x48) |= 1u; else G(0x48) &= ~1u; }', 'for (;; G(0x40) = n) { }', 'while (1) { { } if (n > 2 && U(0) == 3) { G(0x40) = 1; } }']) assert.equal(of(yes), true, yes);
  for (const no of ['while (i < 5) i++;', 'for (;;) i = 1;', 'while (f()) { }', 'for (;;) { f(); }', 'for (;;) { *p = 1; }', 'while (*p & 1) { }', 'for (;;) a[1] = 2;', 'for (;;) { break; }', 'for (;;) { int k = 1; }', 'do { } while (n);', 'for (;;) { while (n) { } }', 'for (;;) R(n) = 1;', 'while (--n) { }']) assert.equal(of(no), false, no);
});

/** The program run on the PS's model for `steps`: its bytes, its pins, its steps, how many registers it read. */
function run(main, steps, pass) {
  const m = psModel(PS), watch = modelWatch(m), clock = { every: 100, fn: (s) => { if (s >= steps) throw new Stop('its time'); } };
  let reads = 0;
  // (as the engine's: never past the check that would stop it)
  if (pass) clock.pass = countPass((s, per, most) => Math.max(0, Math.min(most, Math.floor((steps - 1 - s) / per))), watch);
  const mmio = { read: (a, b, s) => { reads++; const v = m.read(a, b, s); watch.read(a, s); return v; }, write: m.write };
  const r = simulateC(`${HEAD}int main(void) { ${main} }\n`, { program: true, mmio, clock, maxSteps: Infinity });
  return { same: { steps: r.steps, stopped: r.stopped, error: r.error, diagnostics: r.diagnostics, bytes: m.uart.bytes, gpio: m.gpio, emio: m.emio, pl: m.pl }, reads };
}
const SET = 'U(0) = 0x28; U(4) = 0x20; U(0x18) = 124; U(0x34) = 6; U(0) = 0x14; G(0x204) = 0x80; G(0x208) = 0x80;';

test('#10589 the UART\'s waits and an end that does nothing: the same bytes, pins and steps, a hundredth of the reads', () => {
  const main = `${SET} for (int k = 0; k < 90; k++) { while (U(0x2C) & 16u) { } U(0x30) = 'a' + k % 26; }
    while (!(U(0x2C) & 8u)) { } G(0x40) = 0x80; for (int k = 0; k < 3; k++) { U(0x30) = 'z'; while (!(U(0x2C) & 8u)) { } } for (;;) { }`;
  const every = run(main, 7e6, false), some = run(main, 7e6, true);
  assert.deepEqual(some.same, every.same);
  assert.deepEqual([some.same.bytes.length, some.same.gpio.length, some.same.stopped, some.same.diagnostics], [93, 1, 'its time', []]);
  assert.ok(some.reads < every.reads / 100, `${some.reads} of ${every.reads}`);
});

test('#10589 a loop that does something at each turn is run: a pin toggled, there and back, a byte sent, the PL\'s registers', () => {
  for (const [what, loop] of [['toggled', 'for (;;) { G(0x40) ^= 0x80; }'], ['there and back', 'for (;;) { G(0x40) = 0x80; G(0x40) = 0; }'], ['a byte', 'for (;;) { U(0x30) = 65; }'],
    ['the PL read', 'while (R(0x40000000) == 0) { }'], ['the PL written', 'for (;;) { R(0x40000000) = 1; }']]) {
    const every = run(`${SET} ${loop}`, 60000, false), some = run(`${SET} ${loop}`, 60000, true);
    assert.deepEqual(some, every, what);
  }
});

test('#10589 a loop entered again is looked at anew: its turn before is not the one that left it', () => {
  // (the pin as the loop left it last time, the first turn of the second time another way)
  const main = `${SET} for (int k = 0; k < 6; k++) { G(0x40) = 0; while (U(0x2C) & 16u) { if (G(0x40) & 0x80) G(0x40) = 0x80; else G(0x40) = 0x80; } for (int j = 0; j < 64; j++) U(0x30) = 'a' + k; } return 0;`;
  assert.deepEqual(run(main, 9e6, true).same, run(main, 9e6, false).same);
});

test('#10589 the engine beside a bench: random programs and gpio-zynq, its switch moved, as with every turn run', { timeout: 300000 }, async () => {
  const both = async (fn) => { const out = []; for (const pass of [false, true]) { setZynqPsSpawner(zynqPsSpawner({ pass })); out.push(await fn()); } assert.deepEqual(out[1], out[0]); return out[1]; };
  for (let seed = 61; seed <= 72; seed++) for (const breaks of [false, true]) await both(() => loopBench(randomProgram(seed), 3e9, { breaks }));
  const drive = [[1.0003, 'zybo_ps', 'emio_1', 1], [2.31, 'zybo_ps', 'emio_1', 0], [2.3105, 'zybo_ps', 'emio_1', 1]];
  const r = await both(() => folderBench(path.join(EXAMPLES, 'gpio-zynq'), 3, { drive }));
  assert.deepEqual([r.report.warnings, r.report.errors], [[], []]);
  assert.ok(Object.values(r.levels).some((l) => l.length / 3 - 1 >= 3), 'LD0 changes three times');
});
