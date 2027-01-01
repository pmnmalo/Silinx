// A Verilog task or function that is not automatic has one set of arguments and variables, which every call uses and which stays as a call
// leaves it (#11963; IEEE 1364-2005, 10.2.3 and 10.4). The values are Icarus Verilog's
// (but the sixth test's, which it does not take: the standard's).
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { runCells } from './diff-synth.js';

const said = (body, path = 't.v') => {
  const sources = [{ path, lang: 'verilog', text: `module t;\n${body}\nendmodule\n` }];
  assert.deepEqual(hdlCheck({ path, sources, lint: false }).diags.map(d => d.message), []);
  const r = simulate(sources, 't', { until: 1e7 });
  assert.deepEqual([...(r.errors ?? []), ...r.design.diags].map(d => d.message), []);
  return r.sim.log.map(l => l.text.trim());
};
const tt = life => `task ${life} tt(input integer a); begin #2 $display("%0d", a); end endtask`;
const two = 'initial begin #1 tt(1); end initial begin #2 tt(2); end';

test('#11963 two calls of a task at once share its argument; an automatic task\'s do not', () => {
  assert.deepEqual(said(`${tt('')} ${two}`), ['2', '2']);
  assert.deepEqual(said(`${tt('automatic')} ${two}`), ['1', '2']);
  assert.deepEqual(said(`${tt('')} initial fork tt(1); tt(2); join`).length, 2);
});

test('#11963 its loop variable and its output', () => {
  assert.deepEqual(said('task tt(input integer a); integer i; begin for (i = 0; i < 3; i = i + 1) #2 $display("%0d.%0d", a, i); end endtask initial tt(1); initial #1 tt(2);'),
    ['2.0', '2.1', '2.2', '2.3']);
  assert.deepEqual(said('task o(input integer a, output integer r); begin #(a) r = a; end endtask integer x, y; initial begin o(5, x); $display("x%0d", x); end initial begin #1 o(1, y); $display("y%0d", y); end'),
    ['y1', 'x1']);
});

const f = life => `function ${life} integer f(input integer n); integer k; begin if (n == 0) k = 5; f = k; end endfunction`;
test('#11963 a function\'s variable stays from one call to the next, its arguments constant or not', () => {
  for (const [a, b] of [['0', '1'], ['q', 'q + 1']]) {
    const calls = `integer q = 0; initial begin #1 $display("%0d", f(${a})); $display("%0d", f(${b})); end`;
    assert.deepEqual(said(`${f('')} ${calls}`), ['5', '5']);
    assert.deepEqual(said(`${f('automatic')} ${calls}`), ['5', 'x']);
  }
});

test('#11963 a function that calls itself: the inner call\'s variable is the outer one\'s', () => {
  const g = life => `function ${life} integer g(input integer n); integer k; begin k = n; if (n > 0) g = g(n - 1) + k; else g = 0; end endfunction
    integer q = 3; initial begin #1 $display("%0d %0d", g(3), g(q)); end`;
  assert.deepEqual(said(g('')), ['0 0']);
  assert.deepEqual(said(g('automatic')), ['6 6']);
});

test('#11963 a call as another\'s argument, and two arguments that are calls', () => {
  assert.deepEqual(said(`function [7:0] h(input [7:0] a); h = a + 1; endfunction function [7:0] s(input [7:0] a, b); s = a - b; endfunction
    reg [7:0] q = 1; initial begin #1 $display("%0d", h(h(h(q)))); $display("%0d", s(s(q + 8, q), s(q + 2, q))); end`), ['4', '6']);
});

test('#11963 SystemVerilog: an automatic variable of a static task is each call\'s own', () => {
  assert.deepEqual(said(`task tt(input integer a); begin automatic int m = a; #2 $display("%0d", m); end endtask ${two}`, 't.sv'), ['1', '2']);
});

test('#11963 the circuit and a constant function are as they were', async () => {
  const text = `module t(input [7:0] a, output [7:0] y, z);
function [7:0] r(input [7:0] n); integer i; begin for (i = 0; i < 8; i = i + 1) r[i] = n[7-i]; end endfunction
function integer c(input integer n); integer v; begin v = n; for (c = 0; v > 0; c = c + 1) v = v >> 1; end endfunction
localparam W = c(100); assign y = r(a); assign z = r(8'h12) + W;
endmodule`;
  const lines = [], syn = await synthesizeOpen(elaborate(compile([{ path: 't.v', lang: 'verilog', text }]), 't'), { run: yosysNode, onLine: l => lines.push(l) });
  assert.deepEqual(lines.filter(l => /warning/i.test(l)), []);
  const out = runCells(readYosysJson(syn.files[`${syn.top}.json`], { top: syn.top }), { clocks: [], sim: {}, stim: [{ a: 3n }], outs: ['y', 'z'] });
  assert.deepEqual([Number(out[0].y.v), Number(out[0].z.v)], [0xc0, 0x48 + 7]);
});
