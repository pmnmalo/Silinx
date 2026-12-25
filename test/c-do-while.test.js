// A do … while's condition is evaluated once a turn (#10664): by the C simulation, a Zynq PS's program in the interpreter included,
// where it was evaluated twice. The same loops on what of Silinx's runs C: the interpreter, the ARM engine on clang's code and
// the PIC16's compiler on its emulator; each kind of loop, its condition changing something, with a break and with a
// continue. The figures are clang's, written here, and checked by the host's cc where there is one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateC } from '../core/c-interp.js';
import { runPs } from '../core/zynq-ps-sim.js';
import { runPsElf } from '../core/zynq-ps-arm.js';
import { psOfBoard } from '../core/zynq-ps.js';
import { compilePs } from './zynq-ps-arm-lib.mjs';
import { values } from './pic24-pic16-cc-lib.mjs';
import { noCC, compiledRun } from './c-helpers.js';

const PS = psOfBoard('zybo-z7', '20');

const UNKNOWN = 'the number of iterations of this loop is not known: its latency is unknown (#pragma HLS LOOP_TRIPCOUNT max=N in it gives the report a bound)';
// each loop, its result n for k = 1 to 6, its loops whose count of turns is not known (a warning each)
const LOOPS = {
  'its condition counts down': ['do { n++; } while (--k);', [1, 2, 3, 4, 5, 6], 1],
  'its condition counts down after': ['do { n++; } while (k-- > 0);', [2, 3, 4, 5, 6, 7], 1],
  'a while': ['while (k--) { n++; }', [1, 2, 3, 4, 5, 6], 1],
  'a continue in it': ['int i = 0; do { i++; if (i & 1) continue; n += i; } while (i < 9 && k--);', [2, 2, 6, 6, 12, 12], 1],
  'a break in it': ['do { n++; if (n == 3) break; } while (--k);', [1, 2, 3, 3, 3, 3], 1],
  'in a for': ['for (int j = 0; j < 3; j++) { int i = k; do { n += j; } while (--i); }', [3, 6, 9, 12, 15, 18], 1],
  'in another': ['int a = 3; do { int b = k; do { n++; } while (--b); } while (--a);', [3, 6, 9, 12, 15, 18], 2],
  // (a condition that changes something, in each kind of loop, alone, with a break and with a continue)
  'do, a break': ['int i = 0; do { if (++i == 4) break; n += i; } while (k-- > 1);', [1, 3, 6, 6, 6, 6], 1],
  'do, a continue': ['int i = 0; do { if (++i == 2) continue; n += i; } while (k-- > 1);', [1, 1, 4, 8, 13, 19], 1],
  'while, a break': ['int i = 0; while (k-- > 0) { if (++i == 4) break; n += i; }', [1, 3, 6, 6, 6, 6], 1],
  'while, a continue': ['int i = 0; while (k-- > 0) { if (++i == 2) continue; n += i; }', [1, 1, 4, 8, 13, 19], 1],
  'for': ['for (int i = 1; k-- > 0; i++) { n += i; }', [1, 3, 6, 10, 15, 21], 1],
  'for, a break': ['for (int i = 1; k-- > 0; i++) { if (i == 4) break; n += i; }', [1, 3, 6, 6, 6, 6], 1],
  'for, a continue': ['for (int i = 1; k-- > 0; i++) { if (i == 2) continue; n += i; }', [1, 1, 4, 8, 13, 19], 1],
  'its condition only reads': ['do { n += k; k--; } while (k > 0);', [1, 3, 6, 10, 15, 21], 1],
};
const K = [1, 2, 3, 4, 5, 6];
const fn = (loop) => `int f(int k) {\n  int n = 0;\n  ${loop}\n  return n;\n}`;
const bench = (loop) => `#include <stdio.h>\n${fn(loop)}\nint main(void) {\n  for (int k = 1; k <= 6; k++) printf("%d ", f(k));\n  return 0;\n}\n`;
const said = (list) => `${list.join(' ')} `;

test('#10664 a do\'s condition once a turn in the C simulation: clang\'s figures, its loops\' unknown counts said, no other warning', () => {
  for (const [name, [loop, want, warned]] of Object.entries(LOOPS)) {
    const r = simulateC(bench(loop)), counts = Array(warned).fill(`4 warning: ${UNKNOWN}`);
    assert.deepEqual([r.ok, r.output, r.diagnostics.map((d) => `${d.line} ${d.severity}: ${d.message}`)], [true, said(want), counts], name);
  }
  // (a return in its body; a turn's steps a while's of the same body and condition)
  assert.equal(simulateC('int main(void) { int n = 0; do { if (++n == 4) return n; } while (n); return 9; }').exitCode, 4);
  const turn = (loop) => { const [a, b] = [10, 11].map((n) => simulateC(`int main(void) { int i = 0; ${loop(n)} return 0; }`).steps); return b - a; };
  assert.equal(turn((n) => `do { i++; } while (i < ${n});`), turn((n) => `while (i < ${n}) { i++; }`));
});

test('#10664 the figures, by the host\'s C compiler', { skip: noCC }, () => {
  for (const [name, [loop, want]] of Object.entries(LOOPS)) assert.equal(compiledRun(bench(loop)).output, said(want), name);
});

test('#10664 a Zynq\'s program, interpreted and compiled: the same results; a register in a do\'s condition read once a turn', async () => {
  const names = Object.keys(LOOPS);
  // (a register whose read takes the next value, as a FIFO's: 5, 4 … 0)
  const source = `#include <stdint.h>
#define R(a) (*(volatile uint32_t *)(0x40000000 + (a)))
${names.map((n, i) => fn(LOOPS[n][0]).replace('int f(', `static int f${i}(`)).join('\n')}
int main(void) {
  for (int k = 1; k <= 6; k++) { ${names.map((_, i) => `R(4) = (uint32_t)f${i}(k);`).join(' ')} }
  uint32_t n = 0;
  do { n++; } while (R(0) > 0);
  R(8) = n;
  for (;;) { }
}`;
  const elf = await compilePs(source);
  for (const [engine, run] of [['the interpreter', (pl) => runPs(source, { ps: PS, untilNs: 1e5, pl })], ['the ARM engine', (pl) => runPsElf(elf, { ps: PS, untilNs: 1e5, pl })]]) {
    let next = 5, reads = 0;
    const got = [], turns = [];
    const r = run({ read: () => { reads++; return BigInt(next ? next-- : 0); }, write: (off, v) => { (off === 4 ? got : turns).push(Number(v)); } });
    assert.equal(r.error, null, engine);
    assert.deepEqual(got, K.flatMap((_, i) => names.map((n) => LOOPS[n][1][i])), engine);
    assert.deepEqual([reads, turns], [6, [6]], engine);
  }
});

test('#10664 the PIC16\'s compiler: the same results on its emulator', () => {
  for (const [name, [loop, want]] of Object.entries(LOOPS)) {
    assert.deepEqual(values(K.map((k, i) => `r${i + 1} = f(${k});`).join(' '), fn(loop), { quiet: true }), want, name);
  }
});
