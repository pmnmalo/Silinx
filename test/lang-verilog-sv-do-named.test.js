// Silinx - SystemVerilog's do … while loop (IEEE 1800-2017 12.7.5) and a call's arguments by name (13.5.4), for
// Accellera's UVM (#8665): the loop's body once before its condition, the condition not evaluated then; .name(e) and
// .name() (its default) to a function, a task, a class's method, a static one and new; their errors; Check Syntax's
// warnings in a .v file; and return f(x); in a block (#9031).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

await loadInterfaces();   // (the classes' methods: loaded as the app's compiles await them)

// a SystemVerilog test bench's printed lines, no warnings nor diagnostics
function run(text) {
  const r = sim({ 't.sv': text });
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'warning').map(e => e.text), [], 'no warnings');
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.out;
}
const errs = body => simulate([{ path: 't.sv', text: `module tb;\n${body}\nendmodule\n` }], 'tb', { until: 1e9 }).errors.map(e => `${e.line}: ${e.message}`);
const vWarnings = tb => hdlCheck({ path: 'tb.v', sources: [{ path: 'tb.v', text: tb }] }).diags.map(d => `${d.severity} ${d.line}: ${d.message}`);

test('#8665 do … while: the body once, then while the condition holds; the condition not evaluated the first time', () => {
  assert.deepEqual(run(`module tb;
  int i, n;
  function automatic bit more(int k); $display("cond %0d", k); return k < 3; endfunction
  function automatic int digits(int v);
    int d = 0;
    do begin d++; v /= 10; end while (v != 0);
    return d;
  endfunction
  initial begin
    i = 0;
    do begin i++; $display("i %0d", i); end while (more(i));
    n = 5;
    do n = n - 1; while (n > 10);   // (once, though the condition never holds)
    $display("n %0d", n);
    $display("%0d %0d %0d", digits(0), digits(7), digits(12345));
    i = 0;
    do begin int j; j = 0; do j++; while (j < 2); i += j; end while (i < 6);   // (nested)
    $display("i %0d", i);
    i = 0;
    do begin i++; #1; end while ($time < 3);
    $display("%0d %0t", i, $time);
  end
endmodule
`), ['i 1', 'cond 1', 'i 2', 'cond 2', 'i 3', 'cond 3', 'n 4', '1 1 5', 'i 6', '3 3']);
  // (a Verilog-2001 name do is still one; in a .v file, the loop read with the warning that it is SystemVerilog's)
  assert.deepEqual(sim({ 't.v': 'module tb; integer do; initial begin do = 3; $display("%0d", do); end endmodule\n' }).out, ['3']);
  assert.deepEqual(vWarnings('module tb; integer i; initial begin i = 0; do i = i + 1; while (i < 2); end endmodule\n'),
    ["warning 1: SystemVerilog construct 'do … while' in a Verilog file: rename it .sv"]);
  assert.deepEqual(errs('  int i; initial do i = 1; (i < 2);'), ["2: expected 'while' but found '('"]);
});

test('#8665 arguments by name: .name(e) and .name() to functions, tasks, methods, static methods and new', () => {
  assert.deepEqual(run(`module tb;
  function automatic int f(int a, int b = 2, string s = "x");
    $display("%0d %0d %s", a, b, s); return a + b;
  endfunction
  task automatic t(int x, output int y); y = x * 2; endtask
  class c;
    int a, b;
    function new(int a = 1, int b = 2); this.a = a; this.b = b; endfunction
    function int sum(int x, int y = 10); return a + b + x + y; endfunction
    static function int twice(int v, int k = 2); return v * k; endfunction
    task automatic put(int v, output int o); o = v + a; endtask
  endclass
  int r, y; c o;
  initial begin
    r = f(.b(5), .a(1));
    r = f(.a(3), .s("z"));
    void'(f(7, .s("q")));          // (positional ones first, then by name)
    r = f(.a(4), .b());            // (.b(): its default)
    t(.y(y), .x(4)); $display("y %0d", y);
    o = new(.b(5)); $display("%0d %0d", o.a, o.b);
    $display("%0d", o.sum(.y(1), .x(2)));
    $display("%0d", c::twice(.k(3), .v(4)));
    o.put(.o(r), .v(9)); $display("%0d", r);
  end
endmodule
`), ['1 5 x', '3 2 z', '7 2 q', '4 2 x', 'y 8', '1 5', '9', '12', '10']);
});

test('#8665 arguments by name: their errors, and Check Syntax\'s warning in a .v file', () => {
  const F = '  function automatic int f(int a, int b = 2); return a + b; endfunction\n  task automatic t(int a, int b = 2); endtask\n  int r;';
  assert.deepEqual(errs(`${F}\n  initial r = f(.c(1));`), ["5: 'f' has no parameter 'c'"]);
  assert.deepEqual(errs(`${F}\n  initial r = f(.b(1));`), ["5: missing argument 'a' in call to 'f'"]);
  assert.deepEqual(errs(`${F}\n  initial r = f(.a(1), 3);`), ['5: a positional argument after a named one: the positional ones come first']);
  assert.deepEqual(errs(`${F}\n  initial r = f(1, .a(3));`), ["5: parameter 'a' of 'f' is given twice"]);
  assert.deepEqual(errs(`${F}\n  initial t(4, .a(3));`), ["5: parameter 'a' of 't' is given twice"]);
  assert.deepEqual(errs(`${F}\n  initial t(.c(3));`), ["5: 't' has no parameter 'c'"]);
  const tb = 'module tb; function integer f(input integer a, input integer b); f = a - b; endfunction\n  initial $display("%0d", f(.b(1), .a(3))); endmodule\n';
  assert.deepEqual(sim({ 't.v': tb }).out, ['2']);
  assert.deepEqual(vWarnings(tb), ["warning 2: SystemVerilog construct '.name(…) arguments' in a Verilog file: rename it .sv"]);
});

test('#9031 return f(x); inside a begin … end block is a statement, not a module instance', () => {
  // (before: "expected 'end' but found 'return'", return g (x) read as a module g's instance named return's; UVM's
  // uvm_comparer)
  assert.deepEqual(run(`module tb;
  function automatic int g(int a); return a + 1; endfunction
  function automatic int f(int size);
    int mask;
    if (size <= 64) begin
      return g(size);
    end
    mask = 3;
    mask >>= 1;
    return mask;
  endfunction
  initial $display("%0d %0d", f(3), f(100));
endmodule
`), ['4 1']);
});
