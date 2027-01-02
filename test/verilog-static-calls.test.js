// A Verilog task or function that is not automatic has one set of arguments and variables, which every call uses and which stays as a call
// leaves it (#11963; IEEE 1364-2005, 10.2.3 and 10.4). The values are Icarus Verilog's,
// but: the SystemVerilog test's, which it does not take; and a return value that a call does not give, where the simulators do not agree
// (the last test says whose each value is). Those are the standard's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { flowFrontEnd, synthesizeOpen } from '../core/synth-front.js';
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

const shared = (what, line = 2) => `${line}: warning: ${what} calls itself and is not automatic: all its calls share its variables, so the circuit may not do as the simulation; declare it automatic`;
const g = life => `function ${life} integer g(input integer n); integer k; begin k = n; if (n > 0) g = g(n - 1) + k; else g = 0; end endfunction`;
// the values of `body`, and each flow's warnings: Check Syntax's, the simulation's and the synthesis's
const warned = (body, ports = '') => {
  const sources = [{ path: 't.v', lang: 'verilog', text: `module t${ports};\n${body}\nendmodule\n` }], of = ds => [...new Set(ds.map(d => `${d.line}: ${d.severity}: ${d.message}`))];
  const check = of(hdlCheck({ path: 't.v', sources, lint: false }).diags), r = simulate(sources, 't', { until: 1e7 }), front = flowFrontEnd(sources, 't');
  assert.deepEqual([r.errors ?? [], front.errors], [[], []]);
  assert.deepEqual(of(r.design.diags), check);
  assert.deepEqual(front.warnings.map(w => w.replace(/^"t\.v" line (\d+): /, '$1: warning: ')), check);
  return { said: r.sim.log.map(l => l.text.trim()), check };
};

test('#11963 a function that calls itself: the inner call\'s variable is the outer one\'s, and a warning in every flow', () => {
  const use = 'integer q = 3; initial begin #1 $display("%0d %0d", g(3), g(q)); end';
  assert.deepEqual(warned(`${g('')} ${use}`), { said: ['0 0'], check: [shared("function 'g'")] });
  assert.deepEqual(warned(`${g('automatic')} ${use}`), { said: ['6 6'], check: [] });
});

test('#11963 the warning: through another function, of a task, once for two instances; none on one that does not call itself', () => {
  const a = life => `function ${life} integer a(input integer n); a = n > 0 ? b(n - 1) + 1 : 0; endfunction
function ${life} integer b(input integer n); if (n > 0) b = a(n - 1) + 1; else b = 0; endfunction
initial $display("%0d", a(3));`;
  assert.deepEqual(warned(a('')).check, [shared("function 'a'")]);
  assert.deepEqual(warned(a('automatic')).check, []);
  const k = life => `task ${life} k(input integer n); if (n > 0) begin $display("%0d", n); k(n - 1); end endtask initial k(2);`;
  assert.deepEqual(warned(k('')), { said: ['2', '1'], check: [shared("task 'k'")] });
  assert.deepEqual(warned(k('automatic')), { said: ['2', '1'], check: [] });
  assert.deepEqual(warned('function [7:0] h(input [7:0] n); h = n + 1; endfunction function [7:0] d(input [7:0] n); d = h(h(n)); endfunction initial $display("%0d", d(h(d(1))));'), { said: ['6'], check: [] });
  const sources = [{ path: 't.v', lang: 'verilog', text: `module m(output [7:0] y);\n${g('')}\nassign y = g(3);\nendmodule\nmodule t(output [7:0] a, b); m u(a); m v(b); endmodule` }];
  assert.deepEqual(simulate(sources, 't', { until: 10 }).design.diags.map(d => `${d.line}: ${d.severity}: ${d.message}`), [shared("function 'g'")]);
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

test('#11963 the warning in Portuguese', async () => {
  const { hdlText } = await import('../web/js/i18n-hdl.js'), text = what => shared(what).replace('2: warning: ', '');
  assert.match(hdlText(text("function 'g'")), /^a função 'g' chama-se a si própria e não é automatic: .*; declare-a automatic$/);
  assert.match(hdlText(text("task 'k'")), /^a tarefa 'k' chama-se a si própria e não é automatic: /);
});

const lg = 'function integer lg; input integer v; lg = v <= 1 ? 0 : 1 + lg(v / 2); endfunction';
test('#11963 no warning of one that calls itself in constant expressions only: each is worked out alone, in the circuit too', () => {
  const only = `${lg} parameter W = lg(200); wire [lg(16)-1:0] q; reg [7:0] m = lg(64); m #(.N(lg(32))) u();
genvar i; generate for (i = 0; i < lg(4); i = i + 1) begin : b wire [lg(8):0] z; end endgenerate`;
  const more = 'endmodule module m; parameter N = 1; initial #1 $display("%0d", N);';
  assert.deepEqual(warned(`${only} initial $display("%0d %0d %0d", W, $bits(q), m); ${more}`), { said: ['7 4 6', '5'], check: [] });
  assert.deepEqual(warned(`${only} reg [7:0] x = 9; wire [7:0] y = lg(x); initial #1 $display("%0d", y); ${more}`).check, [shared("function 'lg'")]);
  assert.deepEqual(warned(`${lg} initial $display("%0d", lg(200));`), { said: ['7'], check: [shared("function 'lg'")] });
});

// f(5) then f(1), where the second gives no value. The return value is a variable that the function declares (IEEE 1364-2005, 10.4.1), static
// as the others (10.4), so it stays: 5, 5, which is Silinx's reading. Icarus 13 gives 5, x, and Verilator 5.054 5, 0: they start it anew at
// each call. A variable of the function's own, k, stays in Icarus too: 5, 5.
test('#11963 a return value that a call does not give is the earlier call\'s, as the standard declares it; not what Icarus and Verilator do', () => {
  const r = life => `function ${life} [3:0] f(input [3:0] a); if (a > 3) f = a; endfunction`;
  const v = life => `function ${life} [3:0] f(input [3:0] a); reg [3:0] k; begin if (a > 3) k = a; f = k; end endfunction`;
  for (const f of [r, v]) for (const [a, b] of [['5', '1'], ['q', 'q - 4']]) {
    const calls = `reg [3:0] q = 5; initial begin #1 $display("%0d", f(${a})); $display("%0d", f(${b})); end`;
    assert.deepEqual(said(`${f('')} ${calls}`), ['5', '5']);
    assert.deepEqual(said(`${f('automatic')} ${calls}`), ['5', 'x']);
  }
});
