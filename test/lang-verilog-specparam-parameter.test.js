// Verilog: the value of a parameter or a localparam cannot use a specparam (#11232, IEEE 1800-2017 6.20.5); a specparam may use both.
import test from 'node:test';
import assert from 'node:assert/strict';
import { diags, outW } from './lang-util.js';
import { hdlCheck } from '../core/hdl-check.js';
import { flowFrontEnd } from '../core/synth-front.js';

const all = src => diags(src).map(d => `${d.severity} ${d.line} ${d.message}`);
const refused = name => `'${name}' is a specparam: the value of a parameter or a localparam cannot use it`;
const tb = body => `module tb;\nspecparam delay = 1;\n${body}\nendmodule`;

test('#11232 a parameter or a localparam whose value names a specparam is one error, at its line', () => {
  assert.deepEqual(all(tb('parameter p = delay;')), [`error 3 ${refused('delay')}`]);
  assert.deepEqual(all(tb('localparam p = delay;')), [`error 3 ${refused('delay')}`]);
  assert.deepEqual(all(tb('parameter p = delay + 1;')), [`error 3 ${refused('delay')}`]);
  assert.deepEqual(all(tb('localparam p = 2 * (delay + delay);')), [`error 3 ${refused('delay')}`], 'named twice, said once');
  assert.deepEqual(all(tb('parameter [3:0] p = delay ? 4 : 5;')), [`error 3 ${refused('delay')}`]);
  assert.deepEqual(all(tb('localparam p = 1 ? delay : 5;')), [`error 3 ${refused('delay')}`]);
  assert.deepEqual(all(tb('localparam p = {2{delay[0]}};')), [`error 3 ${refused('delay')}`]);
  assert.deepEqual(all(tb('localparam p = tb.delay;')), [`error 3 ${refused('tb.delay')}`]);
  assert.deepEqual(all(tb('specparam b = delay; localparam p = b;')), [`error 3 ${refused('b')}`]);
});

test('#11232 what uses the refused parameter says nothing more', () => {
  assert.deepEqual(all(tb('localparam p = delay; parameter q = p + 1; reg [q:0] r; initial r = p;')), [`error 3 ${refused('delay')}`]);
});

test('#11232 a function\'s, a block\'s and a generate block\'s localparam, and a parameter the instance gives', () => {
  assert.deepEqual(all(tb('initial begin : b\nlocalparam q = delay; $display("%0d", q); end')), [`error 4 ${refused('delay')}`]);
  assert.deepEqual(all(tb('generate if (1) begin : g\nlocalparam q = delay; end endgenerate')), [`error 4 ${refused('delay')}`]);
  assert.deepEqual(all(tb('function integer f(input integer x);\nlocalparam q = delay; f = x + q; endfunction\ninitial $display("%0d", f(1));')), [`error 4 ${refused('delay')}`]);
  assert.deepEqual(all('module m; specparam delay = 1;\nparameter p = delay; endmodule\nmodule tb; m #(.p(3)) u(); endmodule'), [`error 2 ${refused('delay')}`]);
});

test('#11232 a specparam declared after the parameter, one of the header included, is not declared yet, as before', () => {
  assert.deepEqual(diags('module tb #(parameter p = delay)(); specparam delay = 1; endmodule').map(d => d.message), ["'delay' is not declared"]);
  assert.deepEqual(diags('module tb; localparam p = delay; specparam delay = 1; endmodule').map(d => d.message), ["'delay' is not declared"]);
});

test('#11232 a specparam of a parameter, of another specparam, and as a delay: no warnings', () => {
  assert.deepEqual(outW(`module tb; parameter w = 2; localparam k = w + 1; parameter n = k + 1;
  specparam a = w, b = a + k; reg r = 0;
  initial begin #b r = 1; $display("%0d %0d %0d %0d %b", $time, a, b, n, r); end
endmodule`), ['5 2 5 4 1']);
});

test('#11232 a local name that hides a specparam\'s is no specparam: no warnings', () => {
  assert.deepEqual(outW(`module tb; specparam delay = 1;
  function integer f(input integer delay); f = delay; endfunction
  parameter p = f(3);
  generate if (1) begin : g localparam delay = 5; localparam q = delay; initial #1 $display("%0d", q); end endgenerate
  initial begin : b localparam delay = 7; localparam q = delay; $display("%0d %0d", p, q); end
endmodule
module other; localparam delay = 2; localparam p = delay; endmodule`), ['3 7', '5']);
});

test('#11232 a struct member of the specparam\'s name, as a pattern\'s key and selected, is no specparam; one in a pattern\'s value is', () => {
  const src = value => ({ 't.sv': `module tb; specparam d = 3;
  typedef struct packed { logic [3:0] d; logic [3:0] e; } st;
  localparam st q = ${value};
  localparam p = q.d;
  initial #1 $display("%0d %0d", q, p);
endmodule` });
  assert.deepEqual(outW(src("'{d: 4'd5, e: 4'd1}")), ['81 5']);
  assert.deepEqual(all(src("'{e: d, d: 1}")), [`error 3 ${refused('d')}`]);
});

test('#11232 Check Syntax and the synthesis say it as the simulation does', () => {
  const text = 'module m(output [3:0] y);\nspecparam delay = 1;\nparameter p = delay;\nassign y = p;\nendmodule\n';
  const source = { path: 'm.v', lang: 'verilog', text };
  assert.deepEqual(hdlCheck({ path: 'm.v', sources: [source] }).diags.map(d => `${d.severity} ${d.line} ${d.message}`), [`error 3 ${refused('delay')}`]);
  assert.deepEqual(flowFrontEnd([source], 'm').errors, [`m.v:3 ${refused('delay')}`]);
  const good = { ...source, text: text.replace('p = delay', 'p = 1') };
  assert.deepEqual(hdlCheck({ path: 'm.v', sources: [good] }).diags, []);
  assert.deepEqual(flowFrontEnd([good], 'm').errors, []);
});
