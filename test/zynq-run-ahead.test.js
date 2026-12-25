// A Zynq's PS program run ahead of its bench (#10198; core/zynq-ps-engine.js, core/bench-sim-zynq.js ZynqPsNode.ahead): the run is
// the one in lockstep (ahead 0: a hand-over at each window's end), every pin's changes and times, the terminal's bytes, the
// messages, the stops. On random programs beside a stub of the PL and an Arduino whose interrupt answers them, with and without a
// breakpoint in its routine; on the examples, with a register read in a loop and with a function in the PL; a program that ends
// or stops ahead of the bench's time says so at its own; far fewer hand-overs. And wrap (core/c-types.js) by its definition.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loopBench, folderBench, randomProgram } from './zynq-run-ahead-lib.mjs';
import { prepareZynqPs, ZynqPsNode } from '../core/bench-sim-zynq.js';
import { psOfBoard } from '../core/zynq-ps.js';
import { moveToPl } from '../core/zynq-partition.js';
import { wrap } from '../core/c-types.js';

const EXAMPLES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'examples');
const changes = (r) => Object.values(r.levels).reduce((n, l) => n + l.length / 3 - 1, 0);

test('#10198 random programs, a bench whose interrupt answers them, with a breakpoint in its routine: the same run ahead as in lockstep', { timeout: 300000 }, async () => {
  const seen = { stops: 0, error: 0, info: 0, warning: 0, changes: 0 };
  for (let seed = 1; seed <= 12; seed++) for (const breaks of [false, true]) {
    const src = randomProgram(seed), one = await loopBench(src, 3e9, { ahead: 0, breaks });
    for (const ahead of [7.3e6, undefined]) assert.deepEqual(await loopBench(src, 3e9, { ahead, breaks }), one, `seed ${seed}, ahead ${ahead ?? 'as it is'}${breaks ? ', a breakpoint' : ''}\n${src}`);
    seen.stops += one.stops.length;
    seen.changes += changes(one);
    for (const m of one.log) seen[m.kind]++;
  }
  // (the programs do what is to be proved)
  for (const [k, n] of Object.entries(seen)) assert.ok(n > 0, k);
});

test('#10198 the examples, a register read in a loop, a function in the PL: the same run ahead as in lockstep, no warning', { timeout: 300000 }, async () => {
  const HELLO = (s) => s.replace(/20000000u/g, '20000u');
  const POLL = () => '#include <stdint.h>\n#define R(o) (*(volatile uint32_t *)(0x40000000u + (o)))\nint main(void) { R(4) = 5000; R(0) = 1; for (;;) { R(4) = 5000 + (R(8) & 1); } }\n';
  const GCD = `#include <stdint.h>
#define UART(o) (*(volatile uint32_t *)(0xE0001000u + (o)))
uint32_t gcd(uint32_t a, uint32_t b) { while (b) { uint32_t t = a % b; a = b; b = t; } return a; }
int main(void) { UART(0) = 0x28; UART(4) = 0x20; UART(0x18) = 124; UART(0x34) = 6; UART(0) = 0x14; for (uint32_t i = 1; ; i++) UART(0x30) = 'a' + gcd(i * 6, 84) % 26; }
`;
  const m = moveToPl(GCD, 'gcd', { lang: 'vhdl' });
  assert.deepEqual(m.errors, []);
  const cases = [['uart-zynq', 5, { edit: HELLO }], ['regs-zynq', 4, {}], ['regs-zynq', 0.3, { edit: POLL }], ['uart-zynq', 1, { edit: () => m.program, node: { psFn: 'zybo/gcd.c' }, files: { 'zybo/gcd.c': m.hls } }]];
  for (const [name, ms, o] of cases) {
    const one = await folderBench(path.join(EXAMPLES, name), ms, { ...o, ahead: 0 });
    assert.deepEqual([one.report.warnings, one.report.errors], [[], []], name);
    assert.ok(changes(one) > 0, name);
    assert.deepEqual(await folderBench(path.join(EXAMPLES, name), ms, o), one, name);
  }
});

const DELAY = (then) => `#include <stdint.h>\nint main(void) { for (volatile int i = 0; i < 3000; i++) { } ${then} }\n`;
test('#10198 what the program does ahead of the bench is not said before its time: its end, an address with no register', async () => {
  for (const [then, kind, text] of [['return 3;', 'info', /returned 3$/], ['*(volatile uint32_t *)0xF8000000u = 1; return 0;', 'error', /writes 0xF8000000/]]) {
    const before = await loopBench(DELAY(then), 10e6), after = await loopBench(DELAY(then), 200e6);
    assert.deepEqual([before.log, before.finished, before.now], [[], null, 10e6]);
    assert.deepEqual(after.log.map((m) => [m.node, m.kind]), [['ps', kind]]);
    assert.match(after.log[0].text, text);
    assert.ok(after.log[0].time > 10e6 && after.log[0].time <= 200e6, `${after.log[0].time}`);
  }
});

test('#10198 the hand-overs: one each 100 µs of a program that reads nothing from the PL, one a read of one that does, or a window for a register that holds in it (#10589)', async () => {
  const count = async (source, access = 'ro') => {
    await prepareZynqPs(['ps']);
    const node = new ZynqPsNode({ id: 'ps', ps: psOfBoard('zybo-z7', '20'), program: { name: 'main.c', data: source }, pl: { regs: [{ name: 'count', addr: 0, width: 4, access }], fclkHz: 50e6 } });
    let n = 0, reads = 0;
    const link = node.link, command = link.command;
    link.command = (t, cmd) => { n++; const r = command(t, cmd); if (r.out.read) reads++; return r; };
    try { for (let t = 5e5; t <= 1e9; t += 5e5) node.advanceTo(t); } finally { node.dispose(); }
    return { n, reads };
  };
  const quiet = await count('int main(void) { for (;;) { } }\n');
  assert.deepEqual([quiet.reads, quiet.n <= 12], [0, true], `${quiet.n} hand-overs in 1 ms, 2000 windows`);
  const READS = `#include <stdint.h>\nint main(void) { uint32_t s = 0; for (int i = 0; i < 50; i++) s += *(volatile uint32_t *)0x40000000u; for (;;) { } }\n`;
  const reader = await count(READS, 'rw');
  assert.deepEqual([reader.reads, reader.n <= 62], [50, true], `${reader.n} hand-overs`);
  // (one the PL alone writes changes between two windows only: the 50 reads, of two windows, ask twice)
  const held = await count(READS, 'ro');
  assert.deepEqual([held.reads, held.n <= 14], [2, true], `${held.n} hand-overs`);
});

test('#10198 wrap: a value cut to a type\'s width and read by its sign, by the definition, at every width', () => {
  const byDefinition = (v, { w, s }) => {
    const m = 1n << BigInt(w), x = ((v % m) + m) % m;
    return s && w > 0 && x >= m / 2n ? x - m : x;
  };
  let x = 1n;
  for (const w of [0, 1, 2, 7, 8, 16, 31, 32, 33, 63, 64, 65, 128, 1024]) for (const s of [true, false]) {
    const edge = 1n << BigInt(w), near = [0n, 1n, edge / 2n, edge].flatMap((e) => [e - 1n, e, e + 1n]);
    const random = Array.from({ length: 40 }, () => { x = (x * 6364136223846793005n + 1442695040888963407n) % (1n << 1100n); return x >> BigInt(Number(x % 1000n)); });
    for (const v of [...near, ...random].flatMap((y) => [y, -y])) assert.equal(wrap(v, { w, s }), byDefinition(v, { w, s }), `${v} in ${s ? 'int' : 'uint'}${w}`);
  }
});
