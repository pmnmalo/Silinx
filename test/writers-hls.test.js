// Silinx HLS against the host's C compiler on random programs (#9760, test/corpus/writers-hls.mjs): a small fixed batch,
// and the proof that the comparison finds a fault. A long run with a new seed is the Nightly's; by hand:
// npm run test:writers -- hls --seed N --count M.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hls, checkHls } from './corpus/writers-hls.mjs';
import { runWriter } from './corpus/writers-lib.mjs';
import { noCC } from './c-helpers.js';

test('the programs: the same from a seed; integers, floats and their conversions wider than 32 bits', () => {
  const all = [...Array(120).keys()].map((s) => hls.design(s).text);
  assert.deepEqual(all, [...Array(120).keys()].map((s) => hls.design(s).text));
  for (const re of [/\bdouble top\(/, /\bfloat top\(/, /\blong long top\(/, /\(long long\)fmin\(/, /\(unsigned long long\)fmin\(/, /#pragma HLS ALLOCATION/, /for \(int k/, /switch \(/, /m\[4\]/]) assert.ok(all.some((t) => re.test(t)), String(re));
});

test('a fixed batch: the same results compiled, in the C simulation and in hardware, but for the known faults', { skip: noCC, timeout: 300000 }, async () => {
  const r = await runWriter(hls, { seed: 40, count: 10 });
  assert.deepEqual(r.results.filter((x) => x.status === 'fault' || x.status === 'invalid').map((x) => `seed ${x.seed}: ${x.reason}\n${x.reduced || x.text}`), []);
  assert.ok(r.tally.pass >= 7, JSON.stringify(r.tally));
});

const program = (body, extra = '') => ({ path: 't.c', text: `#include <stdio.h>\nint top(int a, int b, int *o) {\n  *o = a;\n  return ${body};\n}\nint main(void) {\n  int o;\n  int y = top(1000, 7, &o);\n  printf("%d %d\\n", y, o);${extra}\n  return 0;\n}\n`, smaller: function* () { if (body !== 'a + b') yield program('a + b'); } });

test('a fault put in the hardware on purpose is found, in each language, and reduced', { skip: noCC, timeout: 300000 }, async () => {
  const d = program('(a + b) ^ 3');
  assert.equal(checkHls(d).status, 'pass');
  for (const lang of ['vhdl', 'verilog']) {
    const alter = (hdl) => { const t = hdl.replace(' + ', ' - '); assert.notEqual(t, hdl); return t; };
    const { results: [r] } = await runWriter({ ...hls, design: () => d }, { count: 1, known: [], check: (x) => checkHls(x, { alter, langs: [lang] }) });
    assert.equal(r.status, 'fault');
    assert.equal(r.kind, `${lang}-value`);
    assert.equal(r.reason, `the ${lang === 'vhdl' ? 'VHDL' : 'Verilog'}, call 1, ap_return: 0x3ef in C, 0x3e1 in the hardware`);
    assert.match(r.reduced, /return a \+ b;/);
  }
  assert.equal(checkHls(d, { langs: ['verilog'], alter: () => 'module top(' }).kind, 'verilog-run');
  assert.equal(checkHls({ path: 't.c', text: 'int main(void) { return x; }\n' }).status, 'invalid');
});

test('a wrong C simulation is found: a result that the compiler and the C simulation give differently', { skip: noCC }, () => {
  // (a line that only the compiler prints: a macro of its own)
  const d = program('a + b', '\n#ifdef __STDC_HOSTED__\n#ifdef __CHAR_BIT__\n  printf("compiled\\n");\n#endif\n#endif');
  const r = checkHls(d);
  assert.equal(r.kind, 'c-value', r.reason);
  assert.match(r.reason, /^call \d+: compiled compiled, .* in the C simulation$/);
});
