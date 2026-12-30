// SystemVerilog's always_comb and always_latch (#11908; IEEE 1800-2017, 9.2.2.2.1): they wait for what the functions they call read too,
// not for what a task reads, and run first at time 0 after every initial and always has started. An
// always_comb that called a void function never ran again: the simulation and the circuit differed. The values are Icarus Verilog 13's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { designChecks } from '../core/lint.js';
import { hintText } from '../core/hints.js';
import { translateSource } from '../core/translate.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';
import { hdlText } from '../web/js/i18n-hdl.js';
import { diffSynth } from './diff-synth.js';

const FN = 'function automatic void p; y = c; endfunction', TASK = 'task p; y = c; endtask', F = 'function f(input z); f = c; endfunction';
// (a, c) = 00, 01, 11, 10, y read after each
const bench = body => `module t;\n  logic a, c, y;\n  ${body}\n  initial begin a = 0; c = 0; #10 $display("%b", y); c = 1; #10 $display("%b", y); a = 1; #10 $display("%b", y); c = 0; #10 $display("%b", y); end\nendmodule\n`;
function run(text) {
  const lib = compile([{ path: 't.sv', lang: 'verilog', text }]), design = elaborate(lib, 't'), sim = new Simulator(design);
  sim.run(1e6);
  assert.deepEqual([...lib.errors, ...design.diags].map(d => d.message), []);
  return sim.log.map(l => l.text).join(' ');
}
const table = forms => { for (const [name, [body, want]] of Object.entries(forms)) assert.deepEqual([name, run(bench(body))], [name, want]); };

test('#11908 always_comb and always_latch wait for what the functions they call read', () => table({
  'a void function': [`${FN} always_comb p();`, '0 1 1 0'],
  'a static one': ['function void p; y = c; endfunction always_comb p();', '0 1 1 0'],
  'declared after': [`always_comb p(); ${FN}`, '0 1 1 0'],
  'always_latch': [`${FN} always_latch p();`, '0 1 1 0'],
  'a latch in the function': ['function void p; if (a) y = c; endfunction always_latch p();', 'x x 1 0'],
  'through another void function': [`${FN} function void q; p(); endfunction always_comb q();`, '0 1 1 0'],
  'through a function of an expression': [`${F} function void p; y = f(1'b0); endfunction always_comb p();`, '0 1 1 0'],
  'one that calls itself': ['function automatic logic f(input int n); if (n == 0) f = c; else f = f(n - 1); endfunction function automatic void p; y = f(3); endfunction always_comb p();', '0 1 1 0'],
  'in a case and an if': [`${FN} always_comb case (a) 1'b0: p(); default: if (!a) y = 0; else p(); endcase`, '0 1 1 0'],
  'in a loop': [`${FN} always_comb for (int i = 0; i < 2; i++) p();`, '0 1 1 0'],
  'in a generate block': [`generate if (1) begin : g ${FN} always_comb p(); end endgenerate`, '0 1 1 0'],
  'an element of an array, of another block': ['logic [1:0] m [0:1]; always_comb begin m[0] = {a, c}; m[1] = 0; end function automatic void p; y = m[0][0]; endfunction always_comb p();', '0 1 1 0'],
  'a function of an expression, as before': [`${F} always_comb y = f(1'b0);`, '0 1 1 0'],
}));

test("#11908 a hierarchical name, a package's function and a class's", async () => {
  await loadInterfaces();
  const sub = `${bench('sub s(); assign s.k = c; function automatic void p; y = s.k; endfunction always_comb p();')}module sub; wire k; endmodule\n`;
  assert.equal(run(sub), '0 1 1 0');
  const drive = 'initial begin c = 0; #10 $display("%b", y); c = 1; #10 $display("%b", y); end endmodule\n';
  // (Icarus is not asked these two: the same values as its own of the forms above)
  assert.equal(run(`package pk; logic c, y; ${FN} endpackage\nmodule t; import pk::*; always_comb pk::p(); ${drive}`), '0 1');
  assert.equal(run(`module t; logic c, y; class k; static function void p(); y = c; endfunction endclass always_comb k::p(); ${drive}`), '0 1');
});

test("#11908 a task's reads are not waited for, nor a function's that a task calls, but its arguments are", () => table({
  'a task': [`${TASK} always_comb p();`, '0 0 0 0'],
  'a task that calls a void function': [`${FN} task q; p(); endtask always_comb q();`, '0 0 0 0'],
  'a task that calls a function': [`${F} task q; y = f(1'b0); endtask always_comb q();`, '0 0 0 0'],
  "a task's argument": ['task k(input z); y = z; endtask always_comb k(c);', '0 1 1 0'],
  "a task's argument, a function's result": [`${F} task k(input z); y = z; endtask always_comb k(f(1'b0));`, '0 1 1 0'],
}));

test('#11908 a signal that the block or its functions write', () => table({
  'its function writes it first': ['logic k; function void p; k = c; y = k; endfunction always_comb p();', '0 1 1 0'],
  'it writes, its function reads': ['logic k; function void p; y = k; endfunction always_comb begin k = c; p(); end', '0 1 1 0'],
  'a loop\'s own variable': ['integer i; function void p; y = 0; for (i = 0; i < 1; i = i + 1) y = y ^ c; endfunction always_comb p();', '0 1 1 0'],
  'an integer that the loops of two functions share': ['integer i; logic u; function void p; y = 0; for (i = 0; i < 2; i = i + 1) y = y ^ (c & (i == 0)); endfunction function void q; u = 0; for (i = 0; i < 3; i = i + 1) u = u ^ a; endfunction always_comb p(); always_comb q();', '0 1 1 0'],
  'one part of its own from another': ['logic [1:0] m; always_comb begin m[0] = c; m[1] = m[0]; y = m[1]; end', '0 1 1 0'],
}));
// (the block waits for k too, so y is c, as in the circuit; the standard leaves k out, and Icarus gives x 0 0 1)
test('#11908 a signal given with <= in an always_comb and read in it: as before', () => assert.equal(run(bench('logic k; always_comb begin k <= c; y <= k; end')), '0 1 1 0'));
test('#11908 a part of a vector that another block writes wakes it (Icarus Verilog 13 leaves the whole vector out: 0 0 0 0)', () => table({
  'read by the block': ['logic [1:0] m; always_comb m[0] = c; always_comb begin m[1] = m[0]; y = m[1]; end', '0 1 1 0'],
  'read by its function': ['logic [1:0] m; always_comb m[0] = c; function void p; m[1] = m[0]; y = m[1]; endfunction always_comb p();', '0 1 1 0'],
}));

test('#11908 the run at time 0: with no signal read, and after every initial and always has started', () => {
  table({
    'no signal': ["always_comb y = 1'b1;", '1 1 1 1'],
    'no signal, in a function': ["function void p; y = 1'b1; endfunction always_comb p();", '1 1 1 1'],
    'a value an initial gives, read by a task': ['logic k = 1; task p; y = k; endtask always_comb p(); initial k = 0;', '0 0 0 0'],
  });
  const seen = 'initial #0 $write("%b ", y);';   // (at time 0 too, after what wakes there)
  table({
    'an initial before it': [`logic k; initial k = 1; always_comb y = k; ${seen}`, '1 1 1 1 1'],
    'an initial after it': [`logic k; always_comb y = k; initial k = 1; ${seen}`, '1 1 1 1 1'],
    'one that reads the other, in order': [`logic k, m; always_comb m = k; always_comb y = m; initial k = 1; ${seen}`, '1 1 1 1 1'],
    'one that reads the other, before it': [`logic k, m; always_comb y = m; always_comb m = k; initial k = 1; ${seen}`, '1 1 1 1 1'],
    'by functions, before it': [`logic k, m; function automatic void p; y = m; endfunction function automatic void q; m = k; endfunction always_comb p(); always_comb q(); initial k = 1; ${seen}`, '1 1 1 1 1'],
    // (an initial that reads y at once, before the block has run)
    'read with no delay': ['logic k; initial k = 1; always_comb y = k; initial $write("%b ", y);', 'x 1 1 1 1'],
  });
  // (one change of z, from x to its value: the block does not run before the initial that gives c its value)
  const edges = 'logic z; integer e = 0; always_comb z = ~c; always @(posedge z) e = e + 1; always_comb y = e[0];';
  assert.equal(run(bench(edges)), '1 1 1 0');
  assert.equal(run('module t; logic c, y; always_comb y = c; initial begin c = 1; $write("%b ", y); #0 $display("%b", y); end endmodule\n'), 'x 1');
});

test('#11908 the circuit does as the simulation', { timeout: 300000 }, async () => {
  const forms = {
    'a void function': 'function automatic void p; y = c ^ a; endfunction always_comb p();',
    'through another': 'function automatic void p; y = c ^ a; endfunction function automatic void q; p(); endfunction always_comb q();',
    'a function that reads a signal': 'logic k; function automatic logic f(input logic z); return k & z; endfunction always_comb k = c; always_comb y = f(a);',
  };
  for (const [name, body] of Object.entries(forms)) {
    const text = `module t(input logic a, input logic c, output logic y);\n  ${body}\nendmodule\n`;
    const r = await diffSynth({ name, sources: [{ path: 't.sv', lang: 'verilog', text }], top: 't', sim: { cycles: 40 } });
    assert.deepEqual([name, r.status, r.mismatch ?? null, r.warnings, !!r.idle], [name, 'pass', null, [], false], r.reason ?? '');
  }
});

const MODULE = body => `module t(input logic a, input logic c, output logic y);\n  ${body}\nendmodule\n`;
const checks = body => {
  const lib = compile([{ path: 't.sv', lang: 'verilog', text: MODULE(body) }]), design = elaborate(lib, 't');
  return [...lib.errors, ...design.diags, ...designChecks(lib, design)].filter(d => d.check === 'sensitivity' || d.severity === 'error');
};
const SAID = (name, signals) => `The always block does not run when these signals change, as only '${name}', which it calls, reads them: ${signals}`;
test('#11908 Check Syntax warns of a block that waits for nothing: what it needs is read by a task or a function alone', () => {
  const said = body => checks(body).map(d => `${d.severity} ${d.line} ${d.message}`);
  const T = 'task p; y = c ^ a; endtask', V = 'function void p; y = c ^ a; endfunction';
  for (const body of [`${T} always @* p();`, `${V} always @(*) p();`, `${T} always_comb p();`, `${T} always_latch p();`]) assert.deepEqual(said(body), [`warning 2 ${SAID('p', '<c> <a>')}`], body);
  assert.deepEqual(said(`${T} task q; p(); endtask always @* q();`), [`warning 2 ${SAID('q', '<c> <a>')}`]);
  assert.deepEqual(said('wire k = a & c; task p; y = k; endtask always @* p();'), [`warning 2 ${SAID('p', '<k>')}`]);
  // (none: it waits for something, or there is nothing that changes to wait for)
  for (const body of [`${V} always_comb p();`, 'task p(input d, output q); q = d; endtask always @* p(c ^ a, y);', 'logic k = 1; task p; y = k; endtask always @* p();',
    'logic k; task p; y = k; endtask always_comb begin k = 1; p(); end', `${T} always @(a or c) p();`, "always @* y = 1'b1;"]) assert.deepEqual(said(body), [], body);
});
test('#11908 the warning in Portuguese, and its explanation', () => {
  assert.equal(hdlText(SAID('p', '<c> <a>')), "O bloco always não corre quando estes sinais mudam, porque só 'p', que ele chama, os lê: <c> <a>");
  const [d] = checks('task p; y = c ^ a; endtask always @* p();');
  assert.match(hintText(d, 'en').fix, /^Pass the signals to 'p' as arguments/);
  assert.match(hintText(d, 'pt').fix, /^Passe os sinais a 'p' como argumentos/);
});

test('#11908 translated to VHDL: the process waits for what its functions read, each an impure function', () => {
  const vhdl = body => { const r = translateSource(MODULE(body), { path: 't.sv', to: 'vhdl' }); return r.errors.length ? r.errors.map(e => e.message) : r.text.split('\n').map(l => l.trim()).filter(l => /^(impure )?function|^process|^signal/.test(l)); };
  const f = 'function f(input z); f = c ^ z; endfunction';
  assert.deepEqual(vhdl(`${f} always_comb y = f(a);`), ['impure function f (z : std_logic) return std_logic is', 'process (c, a)']);
  assert.deepEqual(vhdl(`${f} function g(input z); g = f(z); endfunction always_comb y = g(a);`),
    ['impure function f (z : std_logic) return std_logic is', 'impure function g (z : std_logic) return std_logic is', 'process (c, a)']);
  // (after the signal that it reads)
  assert.deepEqual(vhdl('function f(input z); f = k ^ z; endfunction wire k; assign k = c; always_comb y = f(a);'),
    ['signal k : std_logic;', 'impure function f (z : std_logic) return std_logic is', 'process (k, a)']);
  assert.deepEqual(vhdl('function f(input c); f = ~c; endfunction always_comb y = f(a);'), ['function f (c : std_logic) return std_logic is', 'process (a)']);
  assert.deepEqual(vhdl('logic k; function f(input z); f = k ^ z; endfunction always_comb begin k = c; y = f(a); end'),
    ["the function f, which reads 'k', assigned with = in the block that calls it, cannot be translated to VHDL"]);
});
