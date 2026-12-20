// Verilog conformance: SystemVerilog's DPI (#8852, #8664 phase 7; IEEE 1800-2017 35): imported C functions
// (import "DPI-C" [pure|context] [c_name =] function …) run on the project's C by Silinx's C interpreter (core/sv-dpi-c.js):
// integral (64 bits or fewer), real and string arguments and results, a void function, the C's globals kept from call to
// call and reset with the run, its printf in the console; their errors. The reference: the values computed by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diags } from './lang-util.js';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { dpiEngine } from '../core/sv-dpi-c.js';
import { dpiMachine } from '../core/c-interp.js';
import { hdlCheck } from '../core/hdl-check.js';
import { frontEnd } from './diff-synth.js';
import { toVerilog } from '../core/synth-verilog.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

await loadInterfaces();   // (the DPI is loaded with the interfaces and the classes, as the app's compiles await them)

// a test bench run with the files (Map path -> text) as the simulation's, the DPI on their C: its log
function run(sv, files, until = 1e6) {
  const lib = compile([{ path: 'tb.sv', text: sv }]);
  const d = elaborate(lib, 'tb');
  assert.deepEqual([...lib.errors, ...d.diags].map(x => `${x.line}: ${x.message}`), [], 'no diagnostics');
  const dpi = dpiEngine(files);
  const sim = new Simulator(d, { files, ...(dpi ? { dpi } : {}) });
  sim.run(until);
  return { sim, log: sim.log.map(e => (e.kind === 'print' ? e.text : `${e.kind}: ${e.text}`)) };
}
const errs = text => diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`);

const C = `#include <stdio.h>
#include "util.h"
int count = 0;
int add(int a, int b) { count++; printf("add %d\\n", count); return a + b; }
double half(double x) { return x / 2; }
const char *greet(const char *n) { static char b[32]; sprintf(b, "hi %s", n); return b; }
long long big(long long x) { return x * TIMES; }
void note(int k) { printf("note %d", k); }
signed char low(unsigned char v) { return v; }
int div10(int a) { return 10 / a; }
`;
const FILES = new Map([['sim/model.c', C], ['sim/util.h', '#define TIMES 3\n']]);

test('imported C functions: integral, real and string arguments and results, a void one, the C\'s globals and printf', () => {
  const sv = `import "DPI-C" function int add(int a, int b);
module tb;
  import "DPI-C" pure function real half(real x);
  import "DPI-C" greet = function string hello(string n);
  import "DPI-C" context function longint big(longint x);
  import "DPI-C" function void note(int k);
  import "DPI-C" function byte low(bit [7:0] v);
  logic [7:0] q = 8'b1010x01z;
  initial begin
    $display("%0d %0d", add(2, 3), add(-2, 1));
    $display("%f %s %0d", half(3.0), hello("bob"), big(64'd5000000000));
    note(7);
    $display(" %0d", low(q));
  end
endmodule
`;
  // (count 1 then 2; 3.0 / 2; 5e9 * 3, past 32 bits; note's printf with no newline, then $display's line; q's x and z
  // bits 0: 8'b10100010, 162, -94 as a signed char)
  assert.deepEqual(run(sv, FILES).log, ['add 1', 'add 2', '5 -1', '1.500000 hi bob 15000000000', 'note 7 -94']);
});

test('part 2: output and inout arguments (the C\'s pointers), an imported task, the exported functions C calls', () => {
  const sv = `module tb;
  import "DPI-C" function void divmod(input int a, input int b, output int q, inout int r);
  import "DPI-C" task step(input int n, output real h);
  import "DPI-C" function int twice_sv(int x);
  export "DPI-C" function scale;
  export "DPI-C" sv_name = function label;
  function int scale(int v); return v * 3; endfunction
  function string label(int v); return $sformatf("L%0d", v); endfunction
  int q, r = 5; real h;
  initial begin
    divmod(17, 5, q, r); $display("q=%0d r=%0d", q, r);
    step(3, h); $display("h=%f", h);
    $display("t=%0d", twice_sv(7));
  end
endmodule`;
  const files = new Map([['sim/m.c', `#include <stdio.h>
int scale(int v);
const char *sv_name(int v);
void divmod(int a, int b, int *q, int *r) { *q = a / b; *r = *r * 100 + a % b; }
int step(int n, double *h) { *h = n / 2.0; return 0; }
int twice_sv(int x) { printf("%s ", sv_name(x)); return scale(x) * 2; }
`]]);
  // (17 / 5 = 3, r = 5 * 100 + 17 % 5 = 502; 3 / 2.0 = 1.5; label(7) = "L7", scale(7) * 2 = 42)
  assert.deepEqual(run(sv, files).log, ['q=3 r=502', 'h=1.500000', 'L7 t=42']);
});

test('part 3: fixed-size arrays (C arrays, the left element C\'s [0]), vectors over 64 bits (svBitVecVal *, svdpi.h), an output string', () => {
  const sv = `module tb;
  import "DPI-C" function int sum(input int a[4]);
  import "DPI-C" function void fill(output int a[3:0], input real k, output real r[2]);
  import "DPI-C" function void inc128(input bit [127:0] x, output logic [127:0] y);
  import "DPI-C" function void name_of(input int n, output string s);
  int a[4]; int d[3:0]; real r[2]; bit [127:0] x = 128'h1_ffffffff_ffffffff; logic [127:0] y; string s;
  initial begin
    for (int i = 0; i < 4; i++) a[i] = i + 1;
    $display("sum=%0d", sum(a));
    fill(d, 1.5, r); $display("d=%0d %0d %0d %0d r=%f %f", d[3], d[2], d[1], d[0], r[0], r[1]);
    inc128(x, y); $display("y=%h", y);
    name_of(7, s); $display("s=%s", s);
  end
endmodule`;
  const files = new Map([['sim/m.c', `#include "svdpi.h"
int sum(const int *a) { return a[0] * 1000 + a[1] * 100 + a[2] * 10 + a[3]; }
void fill(int d[4], double k, double *r) { for (int i = 0; i < 4; i++) d[i] = i; r[0] = k; r[1] = k * 2; }
void inc128(const svBitVecVal *x, svBitVecVal *y) {
  unsigned long long c = 1;
  for (int i = 0; i < SV_PACKED_DATA_NELEMS(128); i++) { unsigned long long s = (unsigned long long)x[i] + c; y[i] = (svBitVecVal)s; c = s >> 32; }
}
void name_of(int n, const char **s) { *s = n == 7 ? "seven" : "other"; }
`]]);
  // (1234: a's elements in order; d[3:0]'s left element, d[3], C's d[0] = 0; 0x1_ffffffff_ffffffff + 1, carried across words)
  assert.deepEqual(run(sv, files).log, ['sum=1234', 'd=0 1 2 3 r=1.500000 3.000000', 'y=00000000000000020000000000000000', 's=seven']);
  // (the project's own svdpi.h read instead of Silinx's; an array whose C argument is no pointer, at the call)
  const own = new Map([...files, ['sim/svdpi.h', 'typedef unsigned int svBitVecVal;\n#define SV_PACKED_DATA_NELEMS(W) 4\n']]);
  assert.deepEqual(run(sv, own).log.slice(2, 3), ['y=00000000000000020000000000000000']);
  const bad = run('module tb;\n  import "DPI-C" function int one(input int a[2]);\n  int a[2];\n  initial $display(one(a));\nendmodule\n', new Map([['sim/m.c', 'int one(int a) { return a; }\n']]));
  assert.deepEqual(bad.log.filter(l => l.startsWith('error')).map(l => l.replace(/ \(in tb\/initial_\d+\)$/, '')),
    ["error: import \"DPI-C\" function one: the C function one's argument 'a' is the import's array: a pointer or an array (int *a)"]);
});

test('part 3b: open arrays (svOpenArrayHandle: svSize, svLow, svHigh, svGetArrElemPtr1, svGetArrayPtr), 4-state vectors (svLogicVecVal)', () => {
  const sv = `module tb;
  import "DPI-C" function int total(input int a[]);
  import "DPI-C" function void scale(inout real r[], input real k);
  import "DPI-C" function void xz(input logic [95:0] a, output logic [95:0] b);
  import "DPI-C" function int info(input int a[]);
  int q[$]; int d[]; int f[3]; real r[]; logic [95:0] a = 96'h0_0000000x_z0000001, b;
  initial begin
    q.push_back(5); q.push_back(7); q.push_back(9); d = new[2]; d[0] = 100; d[1] = 200; r = new[2]; r[0] = 1.0; r[1] = 2.5;
    f[0] = 1; f[1] = 2; f[2] = 3;
    $display("%0d %0d %0d %0d", total(q), total(d), total(f), info(q));
    scale(r, 2.0); $display("%f %f", r[0], r[1]);
    xz(a, b); $display("%h", b);
  end
endmodule`;
  const files = new Map([['sim/m.c', `#include "svdpi.h"
int total(const svOpenArrayHandle h) {
  int s = 0;
  for (int i = svLow(h, 1); i <= svHigh(h, 1); i++) s += *(int *)svGetArrElemPtr1(h, i);
  return s * 10 + svSize(h, 1);
}
int info(const svOpenArrayHandle h) { return svDimensions(h) * 1000 + svLeft(h, 1) * 100 + svRight(h, 1) * 10 + (svIncrement(h, 1) < 0) + (svGetArrElemPtr1(h, 3) == 0) * 4 + svSize(h, 2); }
void scale(const svOpenArrayHandle h, double k) { double *p = (double *)svGetArrayPtr(h); for (int i = 0; i < svSize(h, 1); i++) p[i] = p[i] * k; }
void xz(const svLogicVecVal *a, svLogicVecVal *b) { for (int i = 0; i < 3; i++) { b[i].aval = a[2 - i].aval; b[i].bval = a[2 - i].bval; } }
`]]);
  // ((5 + 7 + 9) * 10 + 3; (100 + 200) * 10 + 2; a fixed array given to an open one: 6 * 10 + 3; info: one dimension, left
  // 0, right 2, increment -1, element 3 NULL, a second dimension's size 0: 1025; the words reversed, x and z kept)
  assert.deepEqual(run(sv, files).log, ['213 3002 63 1025', '2.000000 5.000000', 'z00000010000000x00000000']);
  // (a handle that is no open array's, at its C line)
  const bad = run('module tb;\n  import "DPI-C" function int n(input int a[2]);\n  int a[2];\n  initial $display(n(a));\nendmodule\n',
    new Map([['sim/m.c', '#include "svdpi.h"\nint n(int *a) {\n  return svSize(a, 1);\n}\n']]));
  assert.deepEqual(bad.log.filter(l => l.startsWith('error')).map(l => l.replace(/ \(in tb\/initial_\d+\)$/, '')),
    ['error: import "DPI-C" function n: svSize: its handle is not an open array (an argument declared int a[] in the import) (sim/m.c:3)']);
});

test('the C\'s globals start again with the run (Restart); a C file\'s run-time error, at its line', () => {
  const sv = `module tb;
  import "DPI-C" function int add(int a, int b);
  import "DPI-C" function int div10(int a);
  initial begin $display("%0d", add(1, 1)); #5 $display("%0d", div10(0)); end
endmodule
`;
  const { sim, log } = run(sv, FILES);
  assert.deepEqual(log, ['add 1', '2', 'error: import "DPI-C" function div10: division by zero (sim/model.c:10) (in tb/initial_4)', 'note: simulation finished ($error) at 5 ns']);
  sim.reset();
  sim.run(1);
  assert.deepEqual(sim.log.map(e => e.text), ['add 1', '2'], 'count from 0 again');
});

test('the DPI\'s errors: when the design is checked, and when it runs', () => {
  const M = (imp, body = 'begin end') => `module tb;\n  ${imp}\n  initial ${body};\nendmodule\n`;
  // (part 2: an imported task and an output argument taken; an output string, an exported task, an export of no function
  // or of an output argument, or of a type the DPI does not take, their errors)
  assert.deepEqual(errs(M('import "DPI-C" task t(int a);', 't(1)')), []);
  assert.deepEqual(errs(M('import "DPI-C" function void f(output int a);\n  int x;', 'f(x)')), []);
  // (part 3: an output string, a vector over 64 bits, a fixed-size array taken; an open array, a result over 64 bits or an
  // array, their errors)
  assert.deepEqual(errs(M('import "DPI-C" function void f(output string s, input logic [99:0] w, inout int a[4]);\n  string x; int y[4];', 'f(x, 1, y)')), []);
  // (part 3b: an open array taken; one of strings, of wide values, its error)
  assert.deepEqual(errs(M('import "DPI-C" function void f(input int a[]);\n  int y[];', 'f(y)')), []);
  assert.deepEqual(errs(M('import "DPI-C" function void f(input string a[]);\n  string y[];', 'f(y)')),
    [`error 2: import "DPI-C" function f: its argument 'a' is a dynamic array: ${'the DPI takes integral values (svBitVecVal * or svLogicVecVal * over 64 bits), real, string and arrays of integral values of 64 bits or fewer or reals (fixed-size: a C array; dynamic: an open array)'}`]);
  assert.deepEqual(errs(M('import "DPI-C" function int f(input real a[2][2]);\n  real y[2][2];', 'f(y)')),
    [`error 2: import "DPI-C" function f: its argument 'a' is an array of arrays: ${'the DPI takes integral values (svBitVecVal * or svLogicVecVal * over 64 bits), real, string and arrays of integral values of 64 bits or fewer or reals (fixed-size: a C array; dynamic: an open array)'}`]);
  assert.deepEqual(errs(M('export "DPI-C" task t;')), ['error 2: an exported task (export "DPI-C" task) is not supported: C calls SystemVerilog functions (a task may wait, a C function cannot)']);
  const X = (exp, fn) => M(`import "DPI-C" function int f(int a);\n  ${exp}\n  ${fn}`, '$display(f(1))');
  assert.deepEqual(errs(X('export "DPI-C" function g;', '')), ['error 3: export "DPI-C" function g: no function g where the import is declared (export a function of the module or the file that imports)']);
  assert.deepEqual(errs(X('export "DPI-C" function g;', 'task g; endtask')), ['error 3: export "DPI-C" function g: g is a task: C calls SystemVerilog functions (a task may wait, a C function cannot)']);
  assert.deepEqual(errs(X('export "DPI-C" function g;', 'function int g(output int o); o = 1; return 0; endfunction')),
    ["error 3: export \"DPI-C\" function g: its output argument 'o' is not supported: C gets the function's result"]);
  assert.deepEqual(errs(X('export "DPI-C" function g;', 'function logic [99:0] g(int a); return a; endfunction')),
    ['error 3: export "DPI-C" function g: it returns a 100-bit value: the DPI takes integral values (svBitVecVal * or svLogicVecVal * over 64 bits), real, string and arrays of integral values of 64 bits or fewer or reals (fixed-size: a C array; dynamic: an open array)']);
  assert.deepEqual(errs(M('import "DPI-C" function logic [99:0] f(int a);', '$display(f(1))')),
    ['error 2: import "DPI-C" function f: it returns a 100-bit value: the DPI returns integral values of 64 bits or fewer, real and string (a wider value or an array: an output argument)']);
  assert.deepEqual(errs(M('import "DPI-C" module m;')), ["error 2: expected 'function' or 'task' after import \"DPI-C\" but found 'module'"]);
  // (when it runs: no C, no such function, its arguments' count, two files defining it, a file with errors)
  const runErr = (imp, body, files) => run(M(imp, body), files).log.filter(l => l.startsWith('error')).map(l => l.replace(/ \(in tb\/initial_\d+\)$/, ''));
  const ADD = 'import "DPI-C" function int add(int a, int b);';
  assert.deepEqual(runErr(ADD, '$display(add(1, 2))', new Map()), ["error: import \"DPI-C\" function add: no C file of the project defines add() (the DPI runs the project's C files on Silinx's C interpreter)"]);
  assert.deepEqual(runErr('import "DPI-C" function int sub(int a);', '$display(sub(1))', FILES), ['error: import "DPI-C" function sub: no C file of the project defines sub()']);
  assert.deepEqual(runErr('import "DPI-C" function int add(int a);', '$display(add(1))', FILES), ['error: import "DPI-C" function add: the C function add takes 2 arguments, the import 1']);
  assert.deepEqual(runErr(ADD, '$display(add(1, 2))', new Map([...FILES, ['sim/two.c', 'int add(int a, int b) { return 0; }\n']])),
    ['error: import "DPI-C" function add: the C function add is defined in two files, sim/model.c and sim/two.c']);
  assert.deepEqual(runErr('import "DPI-C" function int sub(int a);', '$display(sub(1))', new Map([['sim/bad.c', 'int f( {']])),
    ["error: import \"DPI-C\" function sub: no C file of the project defines sub(): sim/bad.c has errors (line 1: a type expected, not '{')"]);
  // (an output whose C argument is no pointer)
  assert.deepEqual(runErr('import "DPI-C" function void add(input int a, output int b);\n  int x;', 'add(1, x)', FILES),
    ["error: import \"DPI-C\" function add: the C function add's argument 'b' is the import's output: a pointer (int *b)"]);
});

test('dpiMachine: a C file\'s functions called one at a time, its globals kept; build/\'s C left out of the DPI', () => {
  const m = dpiMachine('int n = 5;\nint next(void) { return n++; }\n', { file: 'a.c' });
  assert.deepEqual([m.call('next', []).value, m.call('next', []).value], [5n, 6n]);
  assert.equal(m.has('next'), true);
  assert.equal(m.has('main'), false);
  assert.equal(dpiEngine(new Map([['build/x.c', 'int f(void) { return 1; }']])), null);
  assert.equal(dpiEngine(new Map([['tb.sv', 'module tb; endmodule']])), null);
});

test('synthesis refuses an imported function; Check Syntax names import "DPI-C" in a .v file', () => {
  const text = 'module q(input [7:0] a, output [7:0] y);\n  import "DPI-C" function byte f(byte x);\n  assign y = f(a);\nendmodule\n';
  const { design } = frontEnd([{ path: 'q.sv', lang: 'verilog', text }], 'q');
  assert.throws(() => toVerilog(design), /SystemVerilog's imported C function f \(import "DPI-C"\) cannot be synthesized: it belongs to a test bench/);
  const tb = 'module tb;\n  import "DPI-C" function integer f(integer x);\n  initial $display(f(1));\nendmodule\n';
  assert.deepEqual(hdlCheck({ path: 'tb.v', sources: [{ path: 'tb.v', text: tb }] }).diags.map(d => `${d.line}: ${d.message}`),
    ['2: SystemVerilog construct \'import "DPI-C"\' in a Verilog file: rename it .sv']);
});

test('a subroutine\'s unpacked array argument (int a[4]), as a typedef\'s: a function of the test bench too, input and inout', () => {
  const sv = `module tb;
  function int tot(input int a[4]); int s = 0; for (int i = 0; i < 4; i++) s += a[i]; return s; endfunction
  function void dbl(inout int a[4]); for (int i = 0; i < 4; i++) a[i] = 2 * a[i]; endfunction
  int x[4];
  initial begin for (int i = 0; i < 4; i++) x[i] = i; dbl(x); $display("%0d %0d", tot(x), x[3]); end
endmodule`;
  // (x doubled: 0, 2, 4, 6; their sum 12)
  assert.deepEqual(run(sv, new Map()).log, ['12 6']);
});

// #9140: a package's imported C functions (import "DPI-C" among its items, as UVM's dpi/ files declare them); the
// simulator's own C functions, UVM's command line and regular expressions, run with no C file of the project; a chandle
// declared by an import, but refused at a call to the project's C
test('#9140 a package\'s import "DPI-C"; UVM\'s C functions the simulator\'s own; a chandle to the project\'s C refused', () => {
  const sv = `package p;
  import "DPI-C" function string uvm_dpi_get_next_arg_c(int init);
  import "DPI-C" function string uvm_dpi_get_tool_name_c();
  import "DPI-C" function bit uvm_re_compexecfree(string re, string str, bit deglob, output int exec_ret);
  import "DPI-C" function chandle uvm_re_comp(string re, bit deglob);
endpackage
module tb;
  import p::*;
  initial begin
    string a; int r; bit ok;
    a = uvm_dpi_get_next_arg_c(1);
    while (a != "") begin $display("arg %s", a); a = uvm_dpi_get_next_arg_c(0); end
    ok = uvm_re_compexecfree("*.drv", "env.drv", 1, r);
    $display("%s %0d %0d", uvm_dpi_get_tool_name_c(), ok, r);
  end
endmodule`;
  const lib = compile([{ path: 'tb.sv', text: sv }]), d = elaborate(lib, 'tb');
  assert.deepEqual([...lib.errors, ...d.diags].map(x => `${x.line}: ${x.message}`), [], 'no diagnostics');
  const sim = new Simulator(d, { plusargs: ['UVM_TESTNAME=t', 'V'] });
  sim.run(1e6);
  assert.deepEqual(sim.log.map(e => (e.kind === 'print' ? e.text : `${e.kind}: ${e.text}`)), ['arg +UVM_TESTNAME=t', 'arg +V', 'Silinx 1 0']);
  const C = 'int *mk(int v) { static int x; x = v; return &x; }\n';
  const tb = `module tb;
  import "DPI-C" function chandle mk(int v);
  chandle h;
  initial h = mk(3);
endmodule`;
  assert.deepEqual(run(tb, new Map([['m.c', C]])).log.slice(0, 1),
    ['error: import "DPI-C" function mk: a chandle passed to the project\'s C or returned by it is not supported yet (in tb/initial_4)']);
});
