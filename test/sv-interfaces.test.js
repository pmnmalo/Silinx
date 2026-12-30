// SystemVerilog's interfaces and modports (#8034, phase 6, the maintainer's D6: parsed, elaborated, simulated and
// synthesized; packages/silinx-hdl/src/verilog/sv-interfaces.js flattens them as the sources are compiled), and its
// verification language refused by Check Syntax with one clear message each (verilog/parser-refuse.js). The reference:
// the same design written by hand with no interface, simulated with the same prints and proved equivalent by Yosys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { compile, elaborate, simulate } from '../core/compile.js';
import { parse } from '../core/verilog/parser.js';
import { svInVerilogFiles } from '../core/hdl-check.js';
import { verifyEquivalence } from '../core/verify.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { flattenInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces.js';
import { refusedMessage } from '../packages/silinx-hdl/src/verilog/parser-refuse.js';
import { loadPrimitives } from '../core/unisim-lazy.js';
import { interfacesLoaded } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

const IFACE = `interface bus_if #(parameter W = 8) (input logic clk);
  logic [W-1:0] data;
  logic valid, ready;
  modport master (output data, valid, input ready, clk);
  modport slave (input data, valid, clk, output ready);
endinterface : bus_if
`;
const PARTS = `module producer (bus_if.master b, input logic rst);
  always_ff @(posedge b.clk)
    if (rst) begin b.data <= '0; b.valid <= 1'b0; end
    else if (b.ready) begin b.data <= b.data + 1; b.valid <= 1'b1; end
endmodule
module consumer (bus_if.slave b, output logic [7:0] last);
  assign b.ready = 1'b1;
  always_ff @(posedge b.clk) if (b.valid) last <= b.data;
endmodule
`;
const TOP = `module top (input logic clk, input logic rst, output logic [7:0] led, output logic v);
  bus_if bus (.clk(clk));
  producer p (.b(bus), .rst(rst));
  consumer c (.b(bus.slave), .last(led));
  assign v = bus.valid;
endmodule
`;
// the same design with no interface: the reference
const PLAIN = `module producer (output logic [7:0] data, output logic valid, input logic ready, input logic clk, input logic rst);
  always_ff @(posedge clk)
    if (rst) begin data <= '0; valid <= 1'b0; end
    else if (ready) begin data <= data + 1; valid <= 1'b1; end
endmodule
module consumer (input logic [7:0] data, input logic valid, input logic clk, output logic ready, output logic [7:0] last);
  assign ready = 1'b1;
  always_ff @(posedge clk) if (valid) last <= data;
endmodule
module top (input logic clk, input logic rst, output logic [7:0] led, output logic v);
  logic [7:0] data; logic valid, ready;
  producer p (.data(data), .valid(valid), .ready(ready), .clk(clk), .rst(rst));
  consumer c (.data(data), .valid(valid), .clk(clk), .ready(ready), .last(led));
  assign v = valid;
endmodule
`;
const TB = `module tb;
  logic clk = 0, rst = 1;
  logic [7:0] led; logic v;
  always #5 clk = ~clk;
  top dut (.clk(clk), .rst(rst), .led(led), .v(v));
  initial begin
    #12 rst = 0;
    repeat (6) begin @(negedge clk); $display("%0t led=%0d v=%b", $time, led, v); end
    $finish;
  end
endmodule
`;
const sv = (path, text) => ({ path, text, lang: 'verilog' });
const DESIGN = [sv('bus_if.sv', IFACE), sv('parts.sv', PARTS), sv('top.sv', TOP)];
const errorsOf = srcs => compile(srcs).errors.map(e => `${e.file}:${e.line} ${e.severity}: ${e.message}`);
const prints = (srcs, top = 'tb') => {
  const r = simulate(srcs, top, { until: 1e6 });
  assert.deepEqual(r.errors, []);
  return r.sim.log.map(e => e.text);
};

test('#8034 the interfaces\' flattening out of the start-up: given by the primitives\' libraries, awaited by loadPrimitives; not loaded, an error at each interface', async () => {
  await loadPrimitives();
  assert.equal(interfacesLoaded(), true);
  // (not loaded yet, as in a page before its background load: an error at the interface's line, no other)
  const KEY = Symbol.for('silinx.svInterfaces'), mod = globalThis[KEY];
  delete globalThis[KEY];
  try {
    assert.equal(interfacesLoaded(), false);
    assert.deepEqual(errorsOf(DESIGN), ["bus_if.sv:1 error: SystemVerilog's interfaces are not loaded yet: check the design again"]);
    assert.deepEqual(errorsOf([sv('plain.sv', `// an interface in a comment\n${PLAIN}`)]), []);   // (no interface: nothing to load)
  } finally { globalThis[KEY] = mod; }
  assert.deepEqual(errorsOf(DESIGN), []);
});

test('#8034 an interface with a parameter, an input port and two modports: compiled with no message, its signals named <instance>.<signal>', () => {
  assert.deepEqual(errorsOf(DESIGN), []);
  const d = elaborate(compile(DESIGN), 'top');
  assert.deepEqual(d.diags, []);
  const names = d.signals.map(s => s.name);
  for (const n of ['bus.clk', 'bus.data', 'bus.valid', 'bus.ready']) assert.ok(names.some(x => x.endsWith(n)), `${n}: ${names.join(' ')}`);
  // (its width the parameter's default)
  assert.equal(d.signals.find(s => s.name.endsWith('bus.data')).t.w, 8);
});

test('#8034 an interface simulated: the prints of the same design written with no interface', () => {
  const mine = prints([...DESIGN, sv('tb.sv', TB)]);
  assert.deepEqual(mine, prints([sv('plain.sv', PLAIN), sv('tb.sv', TB)]));
  assert.deepEqual(mine.slice(0, 3), ['20 led=x v=1', '30 led=1 v=1', '40 led=2 v=1']);
});

test('#8034 an interface synthesized: proved equivalent to the design with no interface (Yosys)', { timeout: 300000 }, async () => {
  const r = await verifyEquivalence(DESIGN, { top: 'top', reference: 'top', referenceSources: [sv('plain.sv', PLAIN)], depth: 4, run: yosysNode });
  assert.equal(r.status, 'proved', JSON.stringify(r.errors || r.differs));
});

test('#8034 an instance\'s parameter, by name and by position: its signals\' widths; a port with no modport: its signals the module assigns outputs, the others inputs', () => {
  const srcs = [sv('i.sv', IFACE), sv('m.sv', `module drv (bus_if b);
  assign b.data = 16'hbeef;
  always_comb b.valid = b.ready;
endmodule
module top2 (input logic clk, output logic [15:0] d, output logic [3:0] e);
  bus_if #(.W(16)) wide (clk);
  bus_if #(4) narrow (.clk(clk));
  assign d = wide.data;
  assign e = narrow.data;
  assign wide.ready = 1'b1;
  assign narrow.data = 4'd9;
endmodule
`)];
  assert.deepEqual(errorsOf(srcs), []);
  const d = elaborate(compile(srcs), 'top2');
  const w = n => d.signals.find(s => s.name === n)?.t.w;
  assert.deepEqual([w('wide.data'), w('narrow.data'), w('wide.valid')], [16, 4, 1]);
  const drv = compile(srcs).modules.get('drv');
  assert.deepEqual(drv.ports.map(p => `${p.dir} ${p.name}`), ['in b.clk', 'out b.data', 'out b.valid', 'in b.ready']);
});

test('#8034 an interface\'s errors: each at its line, the rest of the design read', () => {
  const at = (text, extra = []) => errorsOf([sv('i.sv', IFACE), ...extra, sv('x.sv', text)]).filter(e => e.startsWith('x.sv') || e.startsWith('j.sv'));
  assert.deepEqual(at('module a (bus_if.master b);\n  assign b.nope = 1\'b0;\nendmodule'), [
    "x.sv:2 error: 'nope' is not a signal of interface bus_if's modport master"]);
  assert.deepEqual(at('module a (bus_if.boss b);\nendmodule'), ["x.sv:1 error: 'boss' is not a modport of interface bus_if"]);
  // (an instance as a value: a virtual interface's, #8836; assigned to a vector, the elaboration's error)
  const lib = compile([sv('i.sv', IFACE), sv('x.sv', 'module a (input logic clk, output logic [7:0] y);\n  bus_if bus (clk);\n  assign y = bus;\nendmodule')]);
  assert.deepEqual(lib.errors, []);
  assert.deepEqual(elaborate(lib, 'a').diags.map(d => `${d.line}: ${d.message}`), [
    "3: interface bus_if's 'bus' assigned to a value: assign it to a virtual interface (virtual bus_if v), or use one of its signals (bus.<signal>)"]);
  assert.deepEqual(at('module a (input logic clk);\n  bus_if bus[2] (clk);\nendmodule'), ['x.sv:2 error: interface bus_if: an array of interfaces (bus[…]) is not supported']);
  // (by its position: connected as by its name, #9090; to a value that is not an interface, the same error)
  assert.deepEqual(at('module s (bus_if.slave b); endmodule\nmodule a (input logic clk);\n  bus_if bus (clk);\n  s u (bus);\nendmodule'), []);
  assert.deepEqual(at('module s (bus_if.slave b); endmodule\nmodule a (input logic clk, input logic w);\n  s u (w);\nendmodule'), [
    "x.sv:3 error: module s: its port 'b' (interface bus_if) connected to 'w': connect it to an interface of bus_if"]);
  assert.deepEqual(at('module s (bus_if.slave b); endmodule\nmodule a (input logic clk, input logic w);\n  s u (.b(w));\nendmodule'), [
    "x.sv:3 error: module s: its port 'b' (interface bus_if) connected to 'w': connect it to an interface of bus_if"]);
  assert.deepEqual(at('interface j_if;\n  logic a;\n  assign a = 1\'b1;\n  modport m (output b);\nendinterface\nmodule a; endmodule'), [
    "x.sv:3 error: interface j_if: 'assign' in an interface is not supported: an interface holds its signals, parameters and modports",
    "x.sv:4 error: interface j_if: modport m: 'b' is not a signal of the interface"]);
  assert.deepEqual(at('interface k_if (output logic o);\n  logic a = 1\'b0;\nendinterface'), [
    "x.sv:1 error: interface k_if: its port 'o' is not an input (an interface's ports are its inputs)",
    'x.sv:2 error: interface k_if: a signal with a value given in its declaration is not supported (assign it in a module)']);
  assert.deepEqual(errorsOf([sv('x.sv', 'module a (nope_if.m b);\nendmodule')]), ["x.sv:1 error: module a: its port 'b' is of interface 'nope_if', which no source defines"]);
});

test('#8034 an interface in a .v file: Check Syntax\'s warning, rename it .sv; a file read alone (the editor\'s lint) has no error', () => {
  const lib = compile([sv('i.v', IFACE), sv('parts.v', PARTS)]);
  assert.deepEqual(lib.errors, []);
  assert.deepEqual(svInVerilogFiles(lib).map(w => `${w.file}:${w.line} ${w.message}`), [
    "i.v:1 SystemVerilog construct 'interface' in a Verilog file: rename it .sv",   // (its declarations' logic not said again)
    "parts.v:1 SystemVerilog construct 'logic' in a Verilog file: rename it .sv",
    "parts.v:1 SystemVerilog construct 'modport' in a Verilog file: rename it .sv",
    "parts.v:2 SystemVerilog construct 'always_ff' in a Verilog file: rename it .sv",
    "parts.v:3 SystemVerilog construct ''0' in a Verilog file: rename it .sv",
  ]);
  for (const [f, text] of [['i.sv', IFACE], ['parts.sv', PARTS], ['top.sv', TOP]]) assert.deepEqual(parse(text, f).errors, [], f);
});

test('#8034 flattenInterfaces: sources with no interface are the same objects; a definition blanked with its lines kept', () => {
  const plain = [sv('plain.sv', PLAIN)];
  assert.equal(flattenInterfaces(plain).sources, plain);
  const r = flattenInterfaces(DESIGN);
  assert.deepEqual(r.errors, []);
  assert.equal(r.sources[0].text.split('\n').length, IFACE.split('\n').length);
  assert.match(r.sources[0].text, /^\s*$/);
  assert.equal(r.sources[1].text.split('\n').length, PARTS.split('\n').length);
  assert.match(r.sources[1].text, /^module producer \(output logic \[\(8\)-1:0\] \\b\.data , output logic \\b\.valid , input logic \\b\.ready , input logic \\b\.clk , input logic rst\);/);
});

// SystemVerilog's verification language: one error each, the module after it read
const REFUSED = [
  ['constraint', 'module k;\n  constraint c { x < 4; }\nendmodule\n'],   // (in a class: randomization, #8821)
  ['import "DPI-SC"', 'import "DPI-SC" function int f(input int a);\n'],   // ("DPI-C": C functions, simulated, #8852)
  ['rand', 'module r;\n  rand bit [3:0] x;\nendmodule\n'],
];
// (a virtual interface, #8836: taken; one of a name no interface has, its error, the next module read)
test('#8836 a virtual interface of a name no interface has: one error, the next module read', () => {
  const lib = compile([sv('v.sv', 'module vi;\n  virtual bus_if vif;\nendmodule\nmodule after (output logic y);\n  assign y = 1\'b1;\nendmodule\n')]);
  assert.deepEqual(lib.errors.map(e => `${e.line}: ${e.message}`), ["2: 'bus_if' is not an interface: a virtual interface names one (interface bus_if … endinterface)"]);
  assert.ok(lib.modules.has('after'));
});
for (const [word, text] of REFUSED) {
  test(`#8034 SystemVerilog's verification language refused: '${word}', one error, the next module read`, () => {
    const lib = compile([sv('v.sv', `${text}module after (output logic y);\n  assign y = 1'b1;\nendmodule\n`)]);
    const w = word.split(' ')[0];
    assert.deepEqual(lib.errors.map(e => `${e.line}: ${e.message}`), [`${text.split('\n').findIndex(l => l.includes(w)) + 1}: ${refusedMessage(w, word)}`]);
    assert.ok(lib.modules.has('after'));
  });
}

test('#8034 the refusals\' message names the construct and says what to write instead', () => {
  assert.equal(refusedMessage('import', 'import "DPI-SC"'), "'import \"DPI-SC\"': a SystemC function imported (Silinx imports C functions: import \"DPI-C\"), of SystemVerilog's verification language, which Silinx does not support: it simulates and synthesizes the design constructs (modules, interfaces, always_ff / always_comb, packages); write a test bench as a module with initial blocks, tasks and $display");
  // (rand as a module's name, an instance of it: no refusal)
  assert.deepEqual(errorsOf([sv('r.v', 'module rand (input a); endmodule\nmodule t; wire w; rand u (w); endmodule')]), []);
});

test('#10599 an interface\'s refused signal in its clocking block, used through a virtual interface: the refusal alone, no internal error', () => {
  const bus = (decl, cb) => `interface bus_if (input logic clk);\n  logic x; ${decl}\n  clocking cb @(posedge clk); ${cb} endclocking\nendinterface\n`;
  const tb = (use) => `class D; virtual bus_if v;\n  task go; ${use} endtask\nendclass\nmodule tb; logic clk = 0; bus_if b (clk); D d;\n  initial begin d = new; d.v = b; d.go(); end\nendmodule`;
  const errors = (text) => simulate([sv('x.sv', text)], 'tb', { until: 20 }).errors.map((e) => `${e.line}: ${e.message}`);
  const refused = '2: interface bus_if: a signal with a value given in its declaration is not supported (assign it in a module)';
  for (const use of ['v.cb.y <= 1;', '$display("%b", v.cb.y);', 'v.y = 1;']) assert.deepEqual(errors(bus('logic y = 0;', 'input x; output y;') + tb(use)), [refused], use);
  assert.deepEqual(errors(bus('logic y;', 'input x; output y;') + tb('v.cb.y <= 1;')), []);
  // (one the interface does not have: each error said in words)
  assert.deepEqual(errors(bus('', 'input x; output z;') + tb('v.cb.z <= 1;')).filter((e) => /internal error|undefined/.test(e)), []);
});

test('#11935 regression: the background load waits for the modules in evaluation (Firefox refuses one of their graph), then is made', async () => {
  // (a process of its own, where nothing has loaded it: its timer held, no load; let go, the load)
  const code = `const held = [], timer = globalThis.setTimeout;
    globalThis.setTimeout = (f) => { held.push(f); };
    const { interfacesLoaded } = await import(process.argv[1]);
    globalThis.setTimeout = timer;
    const wait = (ms) => new Promise((ok) => timer(ok, ms));
    await wait(500);
    const before = interfacesLoaded();
    held.forEach((f) => f());
    for (let k = 0; k < 400 && !interfacesLoaded(); k++) await wait(25);
    console.log(JSON.stringify([held.length, before, interfacesLoaded()]));`;
  const url = new URL('../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js', import.meta.url).href;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code, url], { encoding: 'utf8', timeout: 60000 });
  assert.equal(r.stderr, '');
  assert.deepEqual(JSON.parse(r.stdout), [1, false, true]);
});
