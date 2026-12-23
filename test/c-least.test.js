// Silinx HLS (#10171): what the report says is the least possible is proved (core/c-least.js). Each reason by hand (the II
// of 1, a memory's ports, a variable, a memory's element, the exit), an II asked for not claimed, nothing claimed where
// the bound falls short; on the classic kernels and on random loops, against the exact schedules of core/c-ilp-*.js
// (#6625, the independent reference): an II or a depth claimed the least is the optimum's; and the lines of the report.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cToHdl } from '../core/c-hdl.js';
import { cReportLines } from '../core/c-report.js';
import { leastCycles, leastDepth, leastII } from '../core/c-least.js';
import { chainInstance, exactChain } from '../core/c-ilp-chain.js';
import { moduloInstance, exactModulo } from '../core/c-ilp-modulo.js';
import { highsSolver } from '../core/c-ilp-lp.js';

// (a read whose value nothing uses: no node of the exact model's)
const usedOnly = (inst) => { const ids = new Set(inst.nodes.map((n) => n.id)); for (const a of inst.accesses) a.q = a.q.filter((q) => ids.has(q)); return inst; };
const made = (src, opts = {}) => {
  const seen = [];
  const r = cToHdl(src, { file: 't.c', lang: 'vhdl', clock: 10, ...opts, observe: (x) => {
    if (x.kind === 'chain' && x.plan?.n > 1) seen.push({ kind: 'chain', n: x.plan.n, least: leastCycles(x.g, x.roots, x), inst: chainInstance(x) });
    if (x.kind === 'modulo') seen.push({ kind: 'modulo', ii: x.ii, plan: x.plan, least: leastII(x, x), at: leastDepth(x, x.ii), below: x.ii > 1 ? leastDepth(x, x.ii - 1) : null, inst: usedOnly(moduloInstance(x)) });
  } });
  assert.ok(r.ok, JSON.stringify(r.diagnostics));
  return { r, seen, lines: cReportLines(r, { path: 't.c', lang: 'vhdl', clock: 10, clockFrom: 'the default' }).lines };
};
const loop = (args, body, { before = '', n = 100, ii = 1, ret = '0' } = {}) =>
  `int f(${args}) {\n  ${before}\n  for (int i = 0; i < ${n}; i++) {\n#pragma HLS PIPELINE II=${ii}\n    ${body}\n  }\n  return ${ret};\n}\n`;
const kernel = (name) => fs.readFileSync(new URL(`./hls-ilp/${name}.c`, import.meta.url), 'utf8');

test('#10171 each reason an II is the least: 1, a memory\'s one port, its two ports, a variable, an element of a memory', () => {
  const least = (src) => made(src).r.report.loops[0];
  const pick = (l) => [l.ii, l.least?.ii, l.least?.why, !!l.least?.clock];
  assert.deepEqual(pick(least(loop('int a[100]', 's += a[i];', { before: 'int s = 0;', ret: 's' }))), [1, 1, null, false]);
  assert.deepEqual(pick(least(loop('int a[103]', 's += a[i] + a[i + 1] + a[i + 2];', { before: 'int s = 0;', ret: 's' }))), [3, 3, 'the memory \'a\' is accessed 3 times an iteration, once a cycle at most', false]);
  // (two ports: 4 reads, two a cycle)
  const two = least(loop('int a[104]', 's += a[i] + a[i + 1] + a[i + 2] + a[i + 3];', { before: '#pragma HLS BIND_STORAGE variable=a type=ram_t2p\n  int s = 0;', ret: 's' }));
  assert.deepEqual(pick(two), [2, 2, 'the memory \'a\' is accessed 4 times an iteration, twice a cycle at most', false]);
  // (y from the y before: a multiplication and an addition too long for one cycle at 10 ns, not at 40)
  const y = loop('int a[100]', 'y = y * 5 * a[i] + 7;', { before: 'int y = 1;', ret: 'y' });
  const l = least(y);
  assert.ok(l.ii > 1);
  assert.deepEqual(pick(l), [l.ii, l.ii, 'the next iteration needs this one\'s value of \'y\'', true]);
  assert.equal(made(y, { clock: 100 }).r.report.loops[0].ii, 1);
  // (the element the iteration before wrote, read back: whatever the clock)
  const h = least(loop('int h[128], int k[100]', 'h[k[i]] += 1;'));
  assert.ok(h.ii > 1);
  assert.equal(h.least.ii, h.ii);
});

test('#10171 an II asked for over 1 and made is not said the least; a loop not pipelined says nothing', () => {
  assert.equal(made(loop('int a[100]', 's += a[i];', { before: 'int s = 0;', ret: 's', ii: 3 })).r.report.loops[0].least, undefined);
  const off = made('int f(int a[8]) {\n  int s = 0;\n  for (int i = 0; i < 8; i++) {\n#pragma HLS PIPELINE off\n    s += a[i];\n  }\n  return s;\n}\n');
  assert.equal(off.r.report.loops[0].least, undefined);
  assert.ok(!off.lines.some((l) => /least/.test(l)));
});

test('#10171 the report\'s lines: a biquad\'s II and what keeps it, a state\'s cycles; Horner\'s rule with two blocks, over its bound, not claimed', () => {
  const lines = (name, opts) => made(kernel(name), { file: `${name}.c`, ...opts }).lines.filter((l) => /least|fewest|several/.test(l));
  assert.deepEqual(lines('biquad'), ['            the least II possible at this clock: the next iteration needs this one\'s value of \'y1\'; an iteration in the fewest cycles possible at this clock']);
  assert.deepEqual(lines('fir16_pipe'), ['            the least II there is, an iteration in the fewest cycles possible at this clock']);
  assert.deepEqual(lines('diffeq'), ['Operations over several cycles: 1 state, in the fewest cycles possible at this clock']);
  assert.deepEqual(lines('horner', { mults: 2 }), ['Operations over several cycles: 1 state']);
  // (several states, some of them proved)
  const r = { ok: true, top: 't', ports: [], report: { sequential: true, states: 9, registerBits: 1, chains: [{ least: true }, { least: false }, { least: true }] } };
  const text = () => cReportLines(r, { path: 't.c', lang: 'vhdl', clock: 10, clockFrom: 'x' }).lines.at(-1);
  assert.equal(text(), 'Operations over several cycles: 3 states, 2 of them in the fewest cycles possible at this clock');
  r.report.chains[1].least = true;
  assert.equal(text(), 'Operations over several cycles: 3 states, each in the fewest cycles possible at this clock');
});

// (a claim false would be here: an II said the least over the optimum's, a bound over it)
async function against(seen, solver, at) {
  let claims = 0;
  for (const x of seen) {
    if (x.kind === 'chain') {
      assert.ok(x.least <= x.n, at);
      const o = await exactChain(x.inst, solver);
      if (o.status === 'optimal') assert.ok(x.least <= o.latency, `${at}: ${x.least} cycles, ${o.latency} the optimum`);
      continue;
    }
    const o = await exactModulo(x.inst, solver);
    if (o.status !== 'optimal') continue;
    if (x.below === null && x.ii > 1) assert.equal(o.ii, x.ii, `${at}: II ${x.ii - 1} refused`);
    if (x.least) { claims++; assert.equal(o.ii, x.ii, `${at}: II ${x.ii} said the least`); }
    if (o.ii === x.ii) {
      assert.ok(x.at !== null && x.at <= o.depth, `${at}: ${x.at} stages at least, ${o.depth} the optimum`);
      if (x.least?.depth) assert.equal(o.depth, x.plan.depth, at);
    }
  }
  return claims;
}

test('#10171 the classic kernels against the exact schedules: every pipeline\'s II claimed, and it is the optimum', async () => {
  const solver = await highsSolver({ timeLimit: 5 });
  for (const name of ['biquad', 'diffeq', 'diffeq_pipe', 'fir16_pipe']) for (const clock of [10, 5]) {
    const { seen } = made(kernel(name), { file: `${name}.c`, clock });
    assert.equal(await against(seen, solver, `${name} at ${clock} ns`), seen.filter((x) => x.kind === 'modulo').length);
  }
});

// (found by the review of #10185: a round of dependences at 20 ns, 14.6 ns long to a rounding, fits its cycle)
const EXACT_FIT = `int f(int a[128], int b[32], int m[16], int x, int y, int z) {
  int t[128];
  int w[4] = {1, 2, 3, 4};
  for (int i = 0; i < 128; i++) t[i] = i;
  for (int i = 0; i < 64; i++) {
#pragma HLS PIPELINE II=1
#pragma HLS DEPENDENCE variable=t inter false
    if (x & 4) { if (x & 1) { w[1] = (z + 21); } else { x = ((x >> 1 & t[b[i & 31] & 15 & 127]) - (w[1] * m[z & 15 & 15])); } } else { if (y == 46) continue; }
    if (x & 2) { y = w[0]; } else { if (x & 8) { t[i + 1 & 127] = 4; } else { z = ((y ^ x) + (x >> 1 & 34)); } }
  }
  return x ^ y ^ z ^ t[5] ^ w[1];
}
`;
test('#10171 a path exactly as long as the period fits it: II=2, which exists, is not refused for a rounding', async () => {
  const solver = await highsSolver({ timeLimit: 10 });
  const { seen } = made(EXACT_FIT, { clock: 20 });
  await against(seen, solver, 'at 20 ns');
  const last = seen.filter((x) => x.kind === 'modulo').at(-1);
  assert.equal((await exactModulo(last.inst, solver)).ii, 2);
  assert.notEqual(last.ii > 2 ? last.below : last.at, null);
});

// (random loops, the same at each run: variables, two memories, a local one of one or two ports, an array of registers; if and
// else around the accesses, break, continue, a DEPENDENCE said false; the generator is mulberry32)
function randomLoop(rnd) {
  const V = ['x', 'y', 'z'], v = () => V[rnd(3)];
  const idx = () => ['i', 'i + 1', '(i * 2) & 31', `${v()} & 15`, 'b[i & 31] & 15', 'i & 15'][rnd(6)];
  const at = () => [`a[${idx()}]`, `m[(${idx()}) & 15]`, `t[(${idx()}) & 127]`, `w[${rnd(4)}]`][rnd(4)];
  const expr = (d) => (d === 0 || rnd(4) === 0 ? [v(), v(), at(), at(), String(rnd(90) + 3)][rnd(5)] : `(${expr(d - 1)} ${['+', '-', '*', '^', '>> 1 &', '<'][rnd(6)]} ${expr(d - 1)})`);
  const stmt = (d) => {
    const k = rnd(d > 0 ? 9 : 6);
    if (k < 3) return `${v()} = ${expr(2)};`;
    if (k < 4) return `m[(${idx()}) & 15] = ${expr(1)};`;
    if (k < 5) return `t[(${idx()}) & 127] = ${expr(1)};`;
    if (k < 6) return `w[${rnd(4)}] = ${expr(1)};`;
    if (k < 8) return `if (${v()} & ${1 << rnd(4)}) { ${stmt(d - 1)} } else { ${stmt(d - 1)} }`;
    return `if (${v()} == ${rnd(50)}) ${rnd(2) ? 'continue' : 'break'};`;
  };
  const body = Array.from({ length: 1 + rnd(4) }, () => stmt(2)).join('\n    ');
  const ports = ['', '', '#pragma HLS BIND_STORAGE variable=t type=ram_2p', '#pragma HLS BIND_STORAGE variable=t type=ram_t2p'][rnd(4)];
  const dep = rnd(4) === 0 ? `#pragma HLS DEPENDENCE variable=${['m', 't'][rnd(2)]} inter false\n` : '';
  return `int f(int a[128], int b[32], int m[16], int x, int y, int z) {\n  int t[128];\n  int w[4] = {1, 2, 3, 4};\n${ports}\n  for (int i = 0; i < 128; i++) t[i] = i;\n  for (int i = 0; i < 64; i++) {\n#pragma HLS PIPELINE II=1\n${dep}    ${body}\n  }\n  return x ^ y ^ z ^ t[5] ^ w[1];\n}\n`;
}
const mulberry32 = (seed) => (n) => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
};
test('#10171 random pipelined loops (if and else, break, continue, memories of one and two ports, DEPENDENCE) against the exact schedules: no claim is false', async () => {
  const solver = await highsSolver({ timeLimit: 5 }), rnd = mulberry32(Number(process.env.SILINX_LEAST_SEED || 10171)), loops = Number(process.env.SILINX_LEAST_LOOPS || 120);
  let claims = 0, raised = 0;
  const srcs = new Set();
  for (let k = 0; k < loops; k++) {
    const src = randomLoop(rnd), clock = [4, 7, 10, 20][rnd(4)];
    srcs.add(src);
    const { seen } = made(src, { clock });
    raised += seen.filter((x) => x.kind === 'modulo' && x.ii > 1).length;
    claims += await against(seen, solver, `at ${clock} ns: ${src}`);
  }
  // (not empty: loops over II=1 among them, and most claimed)
  assert.ok(srcs.size > 0.95 * loops && raised >= loops / 4 && claims >= loops, `${srcs.size} loops, ${claims} claims, ${raised} over II=1`);
});

test('#10171 what is proved is in the report\'s data, in VHDL and in Verilog alike; no warnings', () => {
  for (const lang of ['vhdl', 'verilog']) {
    const { r } = made(kernel('fir16_pipe'), { file: 'fir16_pipe.c', lang });
    assert.deepEqual(r.diagnostics, [], lang);
    assert.deepEqual(r.report.loops[0].least, { ii: 1, depth: true, why: null }, lang);
  }
});
