// A Verilog for whose body changes the loop's own variable (#11780): Yosys unrolls it as if the body did not, with no word. Where
// every change is known at the synthesis, the circuit does what the source does, each one simulated beside its source; one that the
// inputs decide is an error at its line. A loop that leaves its variable alone is written as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { primitiveSources } from '../core/unisim.js';
import { synthesisInput, synthesizeOpen } from '../core/synth-front.js';
import { postSynthesisModels } from '../core/sim-model.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const module = (decl, body, head = 'always @(d)') => ({ path: 'e.sv', lang: 'verilog', text: `module e(input clk, input [5:0] d, output reg [3:0] q, output reg [3:0] p);
integer i, j, n;
${decl}
${head} begin
${body}
end
endmodule
` });
const design = src => elaborate(compile([src]), 'e');
// the source and the circuit's model for each d, over two clock edges: the values that differ
async function differ(src) {
  const r = await synthesizeOpen(design(src), { family: 'spartan3e', run: yosysNode });
  assert.deepEqual(r.warnings, []);
  assert.equal(Object.values(JSON.parse(r.files['e.json']).modules.e.cells).filter(c => /^LD/.test(c.type)).length, 0);
  const model = { path: 'm.v', lang: 'verilog', text: postSynthesisModels(r, { top: 'e' }).verilog.replace(/\be\b/g, 'made') };
  const tb = { path: 'tb.v', lang: 'verilog', text: `module tb; reg clk = 0; reg [5:0] d = 6'h3f; wire [3:0] q, p, mq, mp; integer k, bad = 0, seen = 0;
  e a (.clk(clk), .d(d), .q(q), .p(p)); made b (.clk(clk), .d(d), .q(mq), .p(mp));
  initial begin #200 for (k = 0; k < 64; k = k + 1) begin
    d = k; #50 clk = 1; #50 clk = 0; #50 if ({q, p} !== {mq, mp}) bad = bad + 1; if (q != 0) seen = seen + 1;
  end $display("%0d %0d", bad, seen > 8); end
endmodule
` }, all = [src, model, tb], sim = new Simulator(elaborate(compile([...primitiveSources(all), ...all]), 'tb'));
  sim.run(1e8);
  return sim.log.map(x => x.text);
}

const KNOWN = {
  // (no value before the loop: each bit is given at a turn's constant index, no latch and no warning of one, #11936)
  'a part-select at it, no value before (#11936)': module('', 'p = 0; for (i = 0; i < 4; i = i + 1) begin q[i +: 2] = d[i +: 2]; i = i + 1; end'),
  'the index counted from the end, two bits a turn (#11936)': module('', 'p = 0; for (i = 0; i < 4; i = i + 1) begin q[3 - i] = d[i]; q[2 - i] = d[i + 1]; i = i + 1; end'),
  'a concatenation, on both sides of an if (#11936)': module('', 'p = 0; for (i = 0; i < 4; i = i + 1) begin if (d[5]) {q[i + 1], q[i]} = d[i +: 2]; else q[i +: 2] = ~d[i +: 2]; i = i + 1; end'),
  'a loop inside it that leaves its own alone (#11936)': module('', 'p = 0; for (i = 0; i < 4; i = i + 1) begin for (j = 0; j < 2; j = j + 1) q[i + j] = d[i + j]; i = i + 1; end'),
  'by a constant, each turn': module('', 'q = 0; p = 0; for (i = 0; i < 4; i = i + 1) begin q[i] = d[i]; i = i + 1; end'),
  'under a condition on the variable': module('', 'q = 0; p = 0; for (i = 0; i < 4; i = i + 1) begin q[i] = d[i]; if (i == 1) i = i + 1; else p[i] = d[4]; end'),
  'in a case of it, down': module('', 'q = 0; p = 0; for (i = 3; i >= 0; i = i - 1) begin q[i] = d[i]; case (i) 3: i = 2; 0: p = d[3:0]; default: p[i] = d[5]; endcase end'),
  'by another variable, known too': module('', 'q = 0; p = 0; for (i = 0; i < 4; i = i + 1) begin q[i] = d[i]; n = i * 2; if (n == 2) begin n = n - 1; i = i + n; end end'),
  'by a task of the module': module('task skip; input integer by; i = i + by; endtask', 'q = 0; p = 0; for (i = 0; i < 4; i = i + 1) begin q[i] = d[i]; if (i == 0) skip(2); end'),
  'through a task\'s argument': module('task next(inout integer v); v = v + 1; endtask', 'q = 0; p = 0; for (i = 0; i < 4; i = i + 1) begin q[i] = d[i]; next(i); end'),
  'the variable read after the loop': module('', 'q = 0; for (i = 0; i < 4; i = i + 1) begin q[i] = d[i]; i = i + 2; end p = i + d[1:0];'),
  'in a loop inside another, by the outer\'s': module('', 'q = 0; p = 0; for (j = 0; j < 2; j = j + 1) for (i = 0; i < 4; i = i + 1) begin if (j == 0) q[i] = d[i]; else p[i] = d[i + 2 > 5 ? 5 : i + 2]; if (j == 1) i = i + 1; end'),
  'the outer\'s, in a loop inside it': module('', 'q = 0; p = 0; for (i = 0; i < 4; i = i + 1) begin for (j = 0; j < 2; j = j + 1) begin q[i] = q[i] ^ d[i + j]; if (j == 1) p[i] = d[j]; end if (i == 0) for (j = 0; j < 2; j = j + 1) i = i + 1; end'),
  'the outer\'s, the bound of a loop inside it': module('', 'q = 0; p = 0; for (i = 1; i < 4; i = i + 1) begin for (j = 0; j < i; j = j + 1) q[j] = q[j] ^ d[i + j - 1]; if (i == 1) i = i + 1; p[i] = d[0]; end'),
  'with a break that the inputs decide': module('', 'q = 0; p = 0; for (i = 0; i < 4; i = i + 1) begin if (d[i]) break; q[i] = d[4]; i = i + 1; q[i] = d[5]; end p = i;'),
  'with a continue after the change': module('', 'q = 0; p = 0; for (int k = 0; k < 4; k++) begin q[k] = d[k]; if (k == 1) k++; if (d[5]) continue; p[k] = d[4]; end'),
  'in a function\'s own loop': module('function [3:0] f(input [5:0] v); integer k; begin f = 0; for (k = 0; k < 4; k = k + 1) begin f[k] = v[k] ^ v[5]; k = k + 1; end end endfunction', 'q = f(d); p = ~f(~d);'),
  'in a clocked process': module('', 'q <= 0; p <= d[3:0]; for (i = 0; i < 4; i = i + 1) begin q[i] <= d[i]; i = i + 1; end', 'always @(posedge clk)'),
  'one variable of two processes': module('always @(d) begin p = 0; for (i = 0; i < 4; i = i + 1) p[i] = d[i] ^ d[4]; end', 'q = 0; for (n = 0; n < 4; n = n + 1) begin q[n] = d[n]; n = n + 1; end'),
};
for (const [name, src] of Object.entries(KNOWN)) {
  test(`#11780 the loop's variable changed ${name}: the circuit does what the source does, no warning`, { timeout: 60000 }, async () => {
    assert.deepEqual(await differ(src), ['0 1']);
  });
}

const OWN = 'the for loop\'s variable \'i\' is changed in its body by a value or a condition that is not constant';
const REFUSED = [
  ['under a condition of the inputs', module('', 'q = 0;\nfor (i = 0; i < 4; i = i + 1) begin\nq[i] = d[i];\nif (d[4]) i = i + 1;\nend'), `${OWN} (line 8)`],
  ['by a value of the inputs', module('', 'q = 0;\nfor (i = 0; i < 4; i = i + 1) begin\ni = i + d[0];\nend'), `${OWN} (line 7)`],
  ['in a case of the inputs', module('', 'q = 0;\nfor (i = 0; i < 4; i = i + 1) begin\ncase (d[1:0])\n0: q[i] = 1;\n1: i = 3;\nendcase\nend'), `${OWN} (line 9)`],
  ['through a task, under its argument', module('task m(input c); if (c)\ni = i + 1; endtask', 'q = 0;\nfor (i = 0; i < 4; i = i + 1) begin q[i] = d[i];\nm(d[4]); end'), `${OWN} (line 4)`],
  ['by a function', module('function f(input c); begin i = i + c; f = c; end endfunction', 'q = 0;\nfor (i = 0; i < 4; i = i + 1)\nq[i] = f(d[i]);'), `${OWN} (line 7)`],
  ['after a continue that the inputs decide', module('', 'q = 0;\nfor (i = 0; i < 4; i = i + 1) begin\nif (d[i]) continue;\ni = i + 1;\nend'), `${OWN} (line 8)`],
  ['by a variable given before the loop', module('', 'q = 0; n = 1;\nfor (i = 0; i < 4; i = i + 1)\ni = i + n;'), `${OWN} (line 7)`],
  ['in a function\'s own loop, by its argument', module('function f(input [5:0] v); integer k; begin f = 0;\nfor (k = 0; k < 4; k = k + 1)\nif (v[k]) k = k + 1; end endfunction', 'q = f(d);'), `${OWN.replace('i\'', 'k\'')} (line 5)`],
  ['a loop with no end', module('', 'q = 0;\nfor (i = 0; i < 4; i = i + 1)\ni = i - 1;'), 'a for loop of more than 10000 turns (line 6)'],
  ['its bound not constant', module('', 'q = 0;\nfor (i = 0; i < d; i = i + 1)\ni = i + 1;'), 'a loop whose bounds are not constant (line 6)'],
];
for (const [name, src, message] of REFUSED) {
  test(`#11780 the loop's variable changed ${name}: an error at its line; no syntax error`, () => {
    const d = design(src);
    let said = null;
    try { synthesisInput(d); } catch (e) { said = e.message; }
    assert.equal(said, message);
  });
}

test('#11780 a loop that leaves its variable alone, a write to another one of the same name or in another loop: written as a for', () => {
  const text = synthesisInput(design(module('task t(input c); integer i; begin i = c; end endtask', 'q = 0; p = 0; for (i = 0; i < 4; i = i + 1) begin q[i] = d[i]; t(d[0]); end for (j = 0; j < 4; j = j + 1) p[j] = d[j]; i = 0;'))).text;
  assert.equal(text.match(/\bfor \(/g).length, 2);
});
