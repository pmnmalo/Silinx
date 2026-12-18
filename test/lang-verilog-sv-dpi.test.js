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
  assert.deepEqual(errs(M('import "DPI-C" function void f(output string s);\n  string x;', 'f(x)')),
    ["error 2: import \"DPI-C\" function f: its output argument 's' is a string: an output of the DPI is an integral value or a real (a string not supported yet)"]);
  assert.deepEqual(errs(M('export "DPI-C" task t;')), ['error 2: an exported task (export "DPI-C" task) is not supported: C calls SystemVerilog functions (a task may wait, a C function cannot)']);
  const X = (exp, fn) => M(`import "DPI-C" function int f(int a);\n  ${exp}\n  ${fn}`, '$display(f(1))');
  assert.deepEqual(errs(X('export "DPI-C" function g;', '')), ['error 3: export "DPI-C" function g: no function g where the import is declared (export a function of the module or the file that imports)']);
  assert.deepEqual(errs(X('export "DPI-C" function g;', 'task g; endtask')), ['error 3: export "DPI-C" function g: g is a task: C calls SystemVerilog functions (a task may wait, a C function cannot)']);
  assert.deepEqual(errs(X('export "DPI-C" function g;', 'function int g(output int o); o = 1; return 0; endfunction')),
    ["error 3: export \"DPI-C\" function g: its output argument 'o' is not supported: C gets the function's result"]);
  assert.deepEqual(errs(X('export "DPI-C" function g;', 'function logic [99:0] g(int a); return a; endfunction')),
    ['error 3: export "DPI-C" function g: it returns a 100-bit value: the DPI takes integral values of 64 bits or fewer, real and string (others not supported yet)']);
  assert.deepEqual(errs(M('import "DPI-C" function int f(logic [99:0] a);', '$display(f(1))')),
    ["error 2: import \"DPI-C\" function f: its argument 'a' is a 100-bit value: the DPI takes integral values of 64 bits or fewer, real and string (others not supported yet)"]);
  assert.deepEqual(errs(M('import "DPI-C" function logic [99:0] f(int a);', '$display(f(1))')),
    ['error 2: import "DPI-C" function f: it returns a 100-bit value: the DPI returns integral values of 64 bits or fewer, real and string (others not supported yet)']);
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
