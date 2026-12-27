// A for loop whose variable is a reg of a few bits (#11314): its start, condition and step given to Yosys with their operators,
// never as tables of their values (functions, which Yosys does not take there). The simulation against the netlist, no warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toVerilog } from '../core/synth-verilog.js';
import { designOf } from './compiled-diff.js';
import { diffSynth } from './diff-synth.js';

const sv = (decl, body) => [{ path: 't.sv', lang: 'verilog', text: `module t(input clk, input [3:0] a, c, output reg [3:0] b);\n${decl}\n${body}\nendmodule\n` }];
const CK = 'always @(posedge clk)';
const LOOPS = [
  ['up', sv('reg [2:0] i;', `${CK} for (i = 0; i < 4; i = i + 1) b[i] <= a[i] ^ c[3 - i];`)],
  ['down, by two, to a value', sv('reg [2:0] i;', `always @* begin b = c; for (i = 6; i != 0; i = i - 2) b[i / 2] = a[i / 2]; end`)],
  ['signed, two conditions', sv('reg signed [3:0] i;', `${CK} for (i = 3; i >= 0 && i > -2; i = i - 1) b[i] <= a[i] & c[i];`)],
  ['left early', sv('logic [2:0] i;', `always @* begin b = 0; for (i = 0; i < 4; i = i + 1) begin if (a[i]) break; b[i] = c[i]; end end`)],
  ['in a function', sv('function [2:0] ones(input [3:0] x); reg [2:0] k; begin ones = 0; for (k = 0; k < 4; k = k + 1) ones = ones + x[k]; end endfunction', `${CK} b <= ones(a) + ones(c);`)],
  ['a table beside it', sv('reg [2:0] i; reg [1:0] n;', `${CK} begin n = a[1:0] * c[1:0] + 1; for (i = 0; i < 4; i = i + 1) b[i] <= a[i] ^ n[i / 2]; end`)],
];

test('#11314 a loop on a reg of a few bits: no table in its head, elsewhere as before', () => {
  for (const [name, files] of LOOPS) {
    const { text, warnings } = toVerilog(designOf(files, 't')), heads = text.match(/for \(.*/g);
    assert.equal(heads.length, 1, name);
    assert.doesNotMatch(heads[0], /tab\d/, name);
    assert.deepEqual(warnings, [], name);
  }
  assert.match(toVerilog(designOf(LOOPS.at(-1)[1], 't')).text, /= .*tab\d+\(/);
});

test('#11314 simulated against its netlist, with no warnings', { timeout: 600000 }, async () => {
  for (const [name, sources] of LOOPS) {
    const r = await diffSynth({ name, sources, top: 't', sim: { cycles: 100 } });
    assert.deepEqual([r.status, r.mismatch ?? null, r.warnings, r.idle ?? null], ['pass', null, [], null], `${name}: ${r.reason ?? ''}`);
  }
});
