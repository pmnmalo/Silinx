// Silinx HLS (#10187): a pipelined loop that reads an element of a memory before and after a `break` or a `continue`. The two
// reads are made one, and that one waited for the condition of the second, a value read after it: the schedule then took
// that value a cycle before it was there, and the module returned another value than the C. Each loop co-simulated with the C,
// in VHDL and in Verilog, with its exact warnings; and the check of every plan before its HDL is written.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cToHdl } from '../core/c-hdl.js';
import { cosimulate } from '../core/c-cosim.js';
import { tooEarly } from '../core/c-pipe-sched.js';

const HEAD = 'int f(int a[128], int b[32], int m[16], int x, int y, int z) {\n';
const loop = (body) => `${HEAD}  for (int i = 0; i < 32; i++) {\n#pragma HLS PIPELINE II=1\n    ${body}\n  }\n  return x ^ y ^ z;\n}\n`;
// (small values, so that the exits are taken)
const TB = `
int main() {
  static int a[128], b[32], m[16];
  unsigned r = 7;
  for (int k = 0; k < 20; k++) {
    for (int i = 0; i < 128; i++) { r = r * 1664525u + 1013904223u; a[i] = (r >> 16) & 127; }
    for (int i = 0; i < 32; i++) { r = r * 1664525u + 1013904223u; b[i] = (r >> 16) & 15; }
    for (int i = 0; i < 16; i++) m[i] = i * 3;
    f(a, b, m, k, k * 5, k * 7);
    f(a, b, m, k & ~1, k & 3, k + 1);
  }
  return 0;
}
`;
const said = (r) => r.gen.diagnostics.map((d) => `${d.severity}: ${d.message}`);
const plans = (src) => {
  const out = [];
  assert.ok(cToHdl(src, { file: 't.c', lang: 'vhdl', clock: 7, observe: (x) => { if (x.kind === 'modulo') out.push(x); } }).ok);
  return out;
};
const CASES = {
  'the issue\'s loop': [`${HEAD}  int t[128];
  int w[4] = {1, 2, 3, 4};
  for (int i = 0; i < 128; i++) t[i] = i;
  for (int i = 0; i < 64; i++) {
#pragma HLS PIPELINE II=1
    if (z == 36) break;
    if (x & 1) x = ((w[1] - z) ^ (t[b[i & 31] & 15] ^ w[2]));
    else z = ((a[i + 1] >> 1 & 48) < w[2]);
    if (z == 37) break;
    w[2] = (a[b[i & 31] & 15] ^ w[1]);
  }
  return x ^ y ^ z;
}
`, ['warning: #pragma HLS PIPELINE II=1: II=2 made (the memory \'a\' has one port, accessed 2 times an iteration)']],
  'a break on the element read again after it': [loop('if (z == 36) break; if (b[i] == 11) break; y += b[i];'), []],
  'two continues': [loop('x += 1; if (x == 5) continue; z = a[i] >> 1 & 48; if (z == 48) continue; y += a[i];'), []],
  'a continue on another memory\'s value': [loop('if (x == 5) continue; x += b[i]; z = a[i] >> 1 & 48; if (z == 48) continue; y += b[i] * 3;'),
    ['warning: #pragma HLS PIPELINE II=1: II=2 made (a dependence: the next iteration reads \'x_reg\' before this one has written it)']],
  // (right before too: no exit, or none that depends on what is read)
  'no exit': [loop('if (x & 1) z = b[i]; else z = a[i]; if (z > 9) y += b[i]; x += 1;'), []],
};

for (const [name, [src, warnings]] of Object.entries(CASES)) {
  test(`#10187 ${name}: the module returns what the C does, in VHDL and in Verilog; its warnings`, () => {
    for (const x of plans(src)) assert.equal(tooEarly(x, x.plan), null);
    for (const lang of ['vhdl', 'verilog']) {
      const r = cosimulate(src + TB, { file: 't.c', top: 'f', lang, clock: 7 });
      assert.deepEqual([r.ok, r.pass, r.calls, r.mismatches], [true, true, 40, []], lang);
      assert.deepEqual(said(r), warnings, lang);
    }
  });
}

test('#10187 the check of a plan: an operation before its operand, an access before its address, a memory\'s value before its cycle, each said', () => {
  const [x] = plans(CASES['two continues'][0]), { g, plan } = x;
  const moved = (f) => { const p = { ...plan, stage: new Map(plan.stage), opStage: [...plan.opStage] }; f(p); return tooEarly(x, p); };
  const q = x.ops[0].q, reader = g.needed(x.updates.map((u) => u[1])).find((n) => n.args.includes(q));
  assert.equal(moved(() => {}), null);
  assert.match(moved((p) => p.stage.set(reader.id, 0)), /^\w+ in stage 0, its operand \(\w+\) in 1$/);
  assert.match(moved((p) => p.stage.set(q, 0)), /^the value of a in stage 0, its access in 0$/);
  const addr = x.ops[0].roots.find((r) => g.get(r).args.length);
  assert.match(moved((p) => { p.stage.set(addr, 5); for (const n of g.needed([addr])) if (n.id !== addr) p.stage.set(n.id, 0); for (const n of g.needed(x.updates.map((u) => u[1]))) if (n.args.includes(addr)) p.stage.set(n.id, 9); }), /in 5$/);
});
