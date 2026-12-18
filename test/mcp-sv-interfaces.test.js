// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// SystemVerilog's interfaces through the MCP (#8034, phase 6, the maintainer's D6): a project whose modules talk through
// an interface's modports, checked with no warning, simulated (its test bench's prints), its pins assigned and built by
// the Silinx toolchain to its bitstream with no warning; a class (SystemVerilog's verification language) refused by
// Check Syntax with its message.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { refusedMessage } from '../packages/silinx-hdl/src/verilog/parser-refuse.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-sv-interfaces-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

const FILES = {
  'basys2/src/bus_if.sv': `interface bus_if #(parameter W = 8) (input logic clk);
  logic [W-1:0] data;
  logic valid, ready;
  modport master (output data, valid, input ready, clk);
  modport slave (input data, valid, clk, output ready);
endinterface
`,
  'basys2/src/parts.sv': `module producer (bus_if.master b, input logic rst);
  always_ff @(posedge b.clk)
    if (rst) begin b.data <= '0; b.valid <= 1'b0; end
    else if (b.ready) begin b.data <= b.data + 1; b.valid <= 1'b1; end
endmodule
module consumer (bus_if.slave b, output logic [7:0] last);
  assign b.ready = 1'b1;
  always_ff @(posedge b.clk) if (b.valid) last <= b.data;
endmodule
`,
  'basys2/src/top.sv': `module top (input logic clk, input logic rst, output logic [7:0] led);
  bus_if bus (.clk(clk));
  producer p (.b(bus), .rst(rst));
  consumer c (.b(bus.slave), .last(led));
endmodule
`,
  'basys2/sim/tb.sv': `module tb;
  logic clk = 0, rst = 1;
  logic [7:0] led;
  always #5 clk = ~clk;
  top dut (.clk(clk), .rst(rst), .led(led));
  initial begin
    #12 rst = 0;
    repeat (3) begin @(negedge clk); $display("led=%0d", led); end
    $finish;
  end
endmodule
`,
};

test('#8034 an interface\'s project: checked with no warning, simulated, built to its bitstream with no warning', { timeout: 600000 }, async () => {
  await ok('new_project', { name: 'ifc', board: 'basys2', language: 'systemverilog' });
  for (const [path, text] of Object.entries(FILES)) await ok('write_file', { project: 'ifc', path, text });
  await ok('set_top', { project: 'ifc', top: 'top', sim_top: 'tb' });
  assert.equal((await ok('check_syntax', { project: 'ifc' })).text, 'Process "Check Syntax" of <top> completed successfully (7 signals, 4 processes).');
  const sim = await ok('simulate', { project: 'ifc', time_ns: 200, signals: [] });
  assert.deepEqual([sim.data.failed, sim.data.warnings], [false, []]);
  assert.match(sim.text, /led=x\n[\s\S]*led=1\n[\s\S]*led=2\n/);
  await ok('pin_planning', { project: 'ifc', auto: true });
  const r = await ok('run_process', { project: 'ifc', process: 'bitstream' });
  const lines = r.text.split('\n');
  assert.deepEqual(lines.filter(l => /WARNING|ERROR/.test(l)), []);
  assert.ok(lines.includes('All signals are completely routed.'), r.text.slice(-2000));
  assert.match(r.text, /Bitstream: build\/top\.bit \(\d+ bytes, every feature in the bit database\)/);
  assert.match(r.text, /Number of Slice Flip Flops: 17 out of 4896/);
});

test('#8034 a SystemC DPI import in a source: Check Syntax\'s error, its message (a C function\'s, "DPI-C", taken since #8852)', async () => {
  await ok('write_file', { project: 'ifc', path: 'basys2/src/stim.sv', text: 'import "DPI-SC" function int f(input int a);\n' });
  const r = await call('check_syntax', { project: 'ifc' });
  assert.equal(r.text, [`ERROR:HDLCompiler - "basys2/src/stim.sv" Line 1: ${refusedMessage('import', 'import "DPI-SC"')}`,
    'Process "Check Syntax" of <top> failed (1 error(s), 0 warning(s)).'].join('\n'));
});

// a virtual interface (#8836): a driver class reaches the design's interface; simulated, with no warning
test('#8836 simulate: a class drives an interface through a virtual interface', async () => {
  await ok('new_project', { name: 'vif' });
  await ok('write_file', { project: 'vif', path: 'sim/tb.sv', text: `interface bus_if (input logic clk);
  logic [7:0] data;
endinterface
class Driver;
  virtual bus_if vif;
  function new(virtual bus_if v); vif = v; endfunction
  task put(bit [7:0] d); @(posedge vif.clk); vif.data <= d; endtask
endclass
module tb;
  logic clk = 0;
  always #5 clk = ~clk;
  bus_if bus (clk);
  Driver drv;
  initial begin
    drv = new(bus);
    drv.put(3); drv.put(4);
    #1 $display("data=%0d", bus.data);
    $finish;
  end
endmodule
` });
  await ok('set_top', { project: 'vif', sim_top: 'tb' });
  const r = await ok('simulate', { project: 'vif', time_ns: 100 });
  // (put(3) at the edge at 5 ns, put(4) at 15: 4 at 16 ns)
  assert.deepEqual(r.data.log.map(l => `${l.kind}: ${l.text}`), ['print: data=4', 'note: simulation finished ($finish) at 16 ns']);
});

// a clocking block (#8836 part 2): a test bench drives and samples a counter through one; simulated, with no warning
test('#8836 simulate: a clocking block drives a design and samples it', async () => {
  await ok('new_project', { name: 'clk' });
  await ok('write_file', { project: 'clk', path: 'sim/tb.sv', text: `module tb;
  logic clk = 0, en = 0;
  logic [3:0] count = 0;
  always #5 clk = ~clk;
  always_ff @(posedge clk) if (en) count <= count + 1;
  default clocking cb @(posedge clk);
    input count;
    output en;
  endclocking
  initial begin
    @(cb) cb.en <= 1;
    ##3 $display("count=%0d", cb.count);
    $finish;
  end
endmodule
` });
  await ok('set_top', { project: 'clk', sim_top: 'tb' });
  const r = await ok('simulate', { project: 'clk', time_ns: 100 });
  // (en 1 from the edge at 5 ns: counted at 15, 25 and 35; sampled at 35 before that edge's: 2)
  assert.deepEqual(r.data.log.map(l => `${l.kind}: ${l.text}`), ['print: count=2', 'note: simulation finished ($finish) at 35 ns']);
});

// an interface's clocking block (#8836 part 3): a test bench drives a counter through its modport's clocking block and
// reads it through a virtual interface's; simulated, with no warning
test('#8836 simulate: an interface\'s clocking block, through a modport and a virtual interface', async () => {
  await ok('new_project', { name: 'clkif' });
  await ok('write_file', { project: 'clkif', path: 'sim/tb.sv', text: `interface cnt_if (input logic clk);
  logic en;
  logic [3:0] count;
  clocking cb @(posedge clk);
    input count;
    output en;
  endclocking
  modport tb (clocking cb);
endinterface
module stim (cnt_if.tb c);
  initial @(c.cb) c.cb.en <= 1;
endmodule
module tb;
  logic clk = 0;
  always #5 clk = ~clk;
  cnt_if c (clk);
  initial begin c.en = 0; c.count = 0; end
  always_ff @(posedge clk) if (c.en) c.count <= c.count + 1;
  stim s (.c(c));
  virtual cnt_if v = c;
  initial begin
    repeat (4) @(v.cb);
    $display("count=%0d", v.cb.count);
    $finish;
  end
endmodule
` });
  await ok('set_top', { project: 'clkif', sim_top: 'tb' });
  const r = await ok('simulate', { project: 'clkif', time_ns: 100 });
  // (en 1 from the edge at 5 ns: counted at 15, 25 and 35; sampled at 35 before that edge's: 2)
  assert.deepEqual(r.data.log.map(l => `${l.kind}: ${l.text}`), ['print: count=2', 'note: simulation finished ($finish) at 35 ns']);
});

// the DPI (#8852): a test bench calls a C function of the project, its printf in the log; simulated, with no warning
test('#8852 simulate: a test bench calls the project\'s C through the DPI', async () => {
  await ok('new_project', { name: 'dpi' });
  await ok('write_file', { project: 'dpi', path: 'sim/model.c', text: '#include <stdio.h>\nint calls = 0;\nint model(int a) { calls++; printf("model call %d\\n", calls); return a * a; }\n' });
  await ok('write_file', { project: 'dpi', path: 'sim/tb.sv', text: `module tb;
  import "DPI-C" function int model(int a);
  initial begin
    for (int k = 2; k <= 3; k++) $display("model(%0d)=%0d", k, model(k));
    $finish;
  end
endmodule
` });
  await ok('set_top', { project: 'dpi', sim_top: 'tb' });
  const r = await ok('simulate', { project: 'dpi', time_ns: 100 });
  assert.deepEqual(r.data.log.map(l => `${l.kind}: ${l.text}`), ['print: model call 1', 'print: model(2)=4', 'print: model call 2', 'print: model(3)=9', 'note: simulation finished ($finish) at 0 ns']);
});

// the DPI's part 2 (#8852): an imported task with an output argument, its C calling an exported function; no warning
test('#8852 simulate: an imported task\'s output argument, the C calling the test bench\'s exported function', async () => {
  await ok('write_file', { project: 'dpi', path: 'sim/model.c', text: 'int ref_of(int a);\nint check(int a, int *got) { *got = a + 1; return 0; }\nint expect_of(int a) { return ref_of(a) * 10; }\n' });
  await ok('write_file', { project: 'dpi', path: 'sim/tb.sv', text: `module tb;
  import "DPI-C" task check(input int a, output int got);
  import "DPI-C" function int expect_of(int a);
  export "DPI-C" function ref_of;
  function int ref_of(int a); return a + 1; endfunction
  int got;
  initial begin
    check(4, got);
    $display("got=%0d expect=%0d", got, expect_of(4));
    $finish;
  end
endmodule
` });
  const r = await ok('simulate', { project: 'dpi', time_ns: 100 });
  assert.deepEqual(r.data.log.map(l => `${l.kind}: ${l.text}`), ['print: got=5 expect=50', 'note: simulation finished ($finish) at 0 ns']);
  // (the simulation's C, sim/'s, is no HLS source, #8865: its HDL never made, no error and no file left out; Check Syntax
  // checks it as the DPI's C)
  assert.deepEqual([r.data.errors ?? [], r.data.warnings], [[], []]);
  const c = await ok('check_syntax', { project: 'dpi', file: 'sim/model.c' });
  assert.deepEqual(c.text.split('\n'), ['Analyzing DPI C file "sim/model.c"', 'Process "Check Syntax" of sim/model.c completed successfully']);
});

// the DPI's part 3 (#8852): a fixed-size array, a vector over 64 bits (svdpi.h's svBitVecVal), an output string
test('#8852 simulate: a C array, a 128-bit vector as svBitVecVal words, an output string', async () => {
  await ok('write_file', { project: 'dpi', path: 'sim/model.c', text: '#include "svdpi.h"\nint sum(const int *a) { return a[0] + a[1] + a[2]; }\nvoid hi(const svBitVecVal *x, svBitVecVal *y) { for (int i = 0; i < 4; i++) y[i] = x[3 - i]; }\nvoid nm(const char **s) { *s = "dpi"; }\n' });
  await ok('write_file', { project: 'dpi', path: 'sim/tb.sv', text: `module tb;
  import "DPI-C" function int sum(input int a[3]);
  import "DPI-C" function void hi(input bit [127:0] x, output bit [127:0] y);
  import "DPI-C" function void nm(output string s);
  int a[3]; bit [127:0] y; string s;
  initial begin
    a[0] = 1; a[1] = 20; a[2] = 300;
    hi(128'h11111111_22222222_33333333_44444444, y); nm(s);
    $display("%0d %h %s", sum(a), y, s);
    $finish;
  end
endmodule
` });
  const r = await ok('simulate', { project: 'dpi', time_ns: 100 });
  // (321; the words reversed: x's most significant word y's least)
  assert.deepEqual(r.data.log.map(l => `${l.kind}: ${l.text}`), ['print: 321 44444444333333332222222211111111 dpi', 'note: simulation finished ($finish) at 0 ns']);
  // (a C file including svdpi.h is the DPI's, no HLS source: no warning)
  assert.deepEqual(r.data.warnings ?? [], []);
});

// the DPI's part 3b (#8852): an open array (svOpenArrayHandle) and a 4-state vector (svLogicVecVal)
test('#8852 simulate: an open array read by svSize and svGetArrElemPtr1, a 4-state vector\'s x and z through svLogicVecVal', async () => {
  await ok('write_file', { project: 'dpi', path: 'sim/model.c', text: '#include "svdpi.h"\nint sum(const svOpenArrayHandle h) { int s = 0; for (int i = 0; i < svSize(h, 1); i++) s += *(int *)svGetArrElemPtr1(h, i); return s; }\nvoid same(const svLogicVecVal *a, svLogicVecVal *b) { for (int i = 0; i < 3; i++) b[i] = a[i]; }\n' });
  await ok('write_file', { project: 'dpi', path: 'sim/tb.sv', text: `module tb;
  import "DPI-C" function int sum(input int a[]);
  import "DPI-C" function void same(input logic [95:0] a, output logic [95:0] b);
  int q[$]; logic [95:0] b;
  initial begin
    q.push_back(4); q.push_back(40); q.push_back(400);
    same(96'h1_xxxxxxxx_zzzzzzz2, b);
    $display("%0d %h", sum(q), b);
    $finish;
  end
endmodule
` });
  const r = await ok('simulate', { project: 'dpi', time_ns: 100 });
  // (444; the value as it was, its x and z kept)
  assert.deepEqual(r.data.log.map(l => `${l.kind}: ${l.text}`), ['print: 444 00000001xxxxxxxxzzzzzzz2', 'note: simulation finished ($finish) at 0 ns']);
  assert.deepEqual(r.data.warnings ?? [], []);
});
