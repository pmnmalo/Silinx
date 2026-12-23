// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// core/sv-writer.js (#8034, phase 4): a drawing's Verilog in SystemVerilog. The writer's rules on small modules, each
// output exact; then every example's drawing (each kind: schematic, ASM chart, state diagram, Boolean algebra, Petri net,
// circuit, register map) in SystemVerilog: compiled and elaborated with the same warnings as its Verilog, simulated with
// the same outputs, and proved equivalent to it by core/verify.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { verilogToSystemVerilog } from '../core/sv-writer.js';
import { viewHdl, VIEW_RE } from '../core/view-hdl.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { tbPorts } from '../core/testbench.js';
import { verifyEquivalence } from '../core/verify.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { loadCircuitHdl } from '../core/circuit-hdl-lazy.js';

await loadCircuitHdl();   // (the circuits' HDL, #9987, #10009)

const sv = verilogToSystemVerilog;

test('#8034 reg a logic; a clocked process writing with <= alone an always_ff; a combinational one with no latch an always_comb', () => {
  assert.equal(sv(`module m(input wire clk, input wire [1:0] a, output reg [1:0] q, output reg y);
  reg [1:0] n;
  always @(posedge clk) q <= n;
  always @(*) begin
    n = a;
    if (a == 2'd3) y = 1'b1; else y = 1'b0;
  end
endmodule
`), `module m(input logic clk, input logic [1:0] a, output logic [1:0] q, output logic y);
  logic [1:0] n;
  always_ff @(posedge clk) q <= n;
  always_comb begin
    n = a;
    if (a == 2'd3) y = 1'b1; else y = 1'b0;
  end
endmodule
`);
  // (@* as @(*); an asynchronous reset's process, a case with its default)
  assert.equal(sv(`module m(input clk, input rst, input [1:0] s, output reg q, output reg [3:0] d);
  always @(posedge clk or posedge rst) if (rst) q <= 0; else q <= ~q;
  always @* case (s) 2'd0: d = 4'b0001; 2'd1: d = 4'b0010; default: d = 4'b0000; endcase
endmodule
`), `module m(input clk, input rst, input [1:0] s, output logic q, output logic [3:0] d);
  always_ff @(posedge clk or posedge rst) if (rst) q <= 0; else q <= ~q;
  always_comb case (s) 2'd0: d = 4'b0001; 2'd1: d = 4'b0010; default: d = 4'b0000; endcase
endmodule
`);
});

test('#8034 what SystemVerilog would read otherwise stays: a latch, a blocking clocked write, two writers, a task, a loop', () => {
  const kept = `module m(input clk, input e, input [3:0] a, output reg l, output reg b, output reg w, output reg t, output reg [3:0] f);
  integer i;
  task clear; begin t = 0; end endtask
  always @(*) if (e) l = a[0];
  always @(posedge clk) b = a[1];
  always @(posedge clk) w <= a[2];
  always @(negedge clk) w <= a[3];
  always @(posedge clk) clear;
  always @(*) for (i = 0; i < 4; i = i + 1) f[i] = a[3 - i];
endmodule
`;
  // (each reg a logic, each process an always as it was)
  assert.equal(sv(kept), kept.replaceAll('output reg', 'output logic'));
  // (Verilog the parser refuses: as it is)
  assert.equal(sv('module m(; endmodule'), 'module m(; endmodule');
  assert.equal(sv(''), '');
});

test('#8034 a wire with one driver a logic; one with an initializer, two drivers, an inout\'s or an unknown module\'s kept', () => {
  assert.equal(sv(`module sub(input a, output y, inout z);
  assign y = a;
endmodule
module m(input a, input b, output wire y, output wire p, inout wire z);
  wire n, k;
  wire s = a & b;
  wire t;
  wire u;
  wire v;
  assign n = a;
  assign k = b;
  assign t = a;
  assign t = b;
  assign y = n ^ k ^ s ^ t;
  sub u1(.a(n), .y(u), .z(z));
  other u2(.x(v));
  assign p = u | v;
endmodule
`), `module sub(input a, output y, inout z);
  assign y = a;
endmodule
module m(input a, input b, output logic y, output logic p, inout wire z);
  logic n, k;
  wire s = a & b;
  wire t;
  logic u;
  wire v;
  assign n = a;
  assign k = b;
  assign t = a;
  assign t = b;
  assign y = n ^ k ^ s ^ t;
  sub u1(.a(n), .y(u), .z(z));
  other u2(.x(v));
  assign p = u | v;
endmodule
`);
});

test('#8034 every branch of its ifdefs (a circuit\'s simulation model and its synthesis stand-in), the directives as they are', () => {
  assert.equal(sv(`\`define SILINX_SIM_BENCH
module m(input clk, input d, output q);
\`ifdef SILINX_SIM_BENCH
  reg r;
  always @(posedge clk) r <= #1 d;
\`else
  reg r;
  always @(posedge clk) r <= d;
\`endif
  assign q = r;
endmodule
`), `\`define SILINX_SIM_BENCH
module m(input clk, input d, output q);
\`ifdef SILINX_SIM_BENCH
  logic r;
  always @(posedge clk) r <= #1 d;
\`else
  logic r;
  always_ff @(posedge clk) r <= d;
\`endif
  assign q = r;
endmodule
`);
});

// ---- the examples' drawings -------------------------------------------------------------------------------------------

const EXAMPLES = path.join(import.meta.dirname, '..', 'examples');
function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p); else yield p;
  }
}
// every example's drawings in Verilog, each text once ({ example, path, module, text }), and the example's other modules
// (its other drawings' Verilog, its HDL files that are no drawing's)
function exampleDrawings() {
  const out = [], seen = new Set();
  for (const ex of fs.readdirSync(EXAMPLES)) {
    const dir = path.join(EXAMPLES, ex);
    if (!fs.statSync(dir).isDirectory()) continue;
    const files = [...walk(dir)].map(f => path.relative(dir, f));
    const drawings = [], generated = new Set();
    for (const f of files.filter(f => VIEW_RE.test(f))) {
      const m = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      if (m.generatedFile) generated.add(m.generatedFile);
      if (m.base === 'hdl') continue;
      const r = viewHdl(f, JSON.stringify({ ...m, lang: 'verilog', generatedFile: undefined }), {});
      if (r?.text && !r.errors.length) drawings.push({ example: ex, path: f, kind: VIEW_RE.exec(f)[1], module: r.module, text: r.text });
    }
    const hdl = files.filter(f => /\.(v|vhd)$/.test(f) && !generated.has(f) && !/(^|\/)(sim|tb)[_/]|_tb\.|^tb_/.test(f))
      .map(f => ({ path: f, lang: f.endsWith('.v') ? 'verilog' : 'vhdl', text: fs.readFileSync(path.join(dir, f), 'utf8') }));
    for (const d of drawings) {
      if (seen.has(d.text)) continue;
      seen.add(d.text);
      const others = drawings.filter(o => o !== d).map(o => ({ path: `${o.path}.v`, lang: 'verilog', text: o.text }));
      out.push({ ...d, others: [...others, ...hdl] });
    }
  }
  return out;
}
const DRAWINGS = exampleDrawings();
// (a proof's verdict waited for up to the 15 minutes a test file may take in CI, not the product's 60 s, #8562)
const PROOF_TIME = 900;

test('#8034 the examples\' drawings, every kind', () => {
  assert.deepEqual([...new Set(DRAWINGS.map(d => d.kind))].sort(), ['asm', 'bool', 'circ', 'fsm', 'pn', 'regs', 'sch']);
});

const diags = (sources, top) => {
  const lib = compile(sources);
  const d = lib.errors.some(e => e.severity === 'error') ? { diags: [] } : elaborate(lib, top);
  return [...lib.errors, ...d.diags].map(e => `${e.severity} ${e.line}: ${e.message}`);
};
// a test bench of the module: its clocks (a 1-bit input named clk, clock…) toggled every 5 ns, its other inputs a 31-bit
// LFSR's bits every 10 ns, its outputs printed after each step, for 40 steps
function bench(top, ports) {
  const ins = ports.filter(p => p.dir === 'in'), outs = ports.filter(p => p.dir === 'out');
  const clock = p => p.width === 1 && /^(clk|clock|.*_clk|clk_.*|clock_.*)$/i.test(p.name);
  const decl = p => `  ${p.dir === 'in' ? 'reg' : 'wire'} [${p.width - 1}:0] ${p.name};`;
  let bit = 0;
  const drive = ins.filter(p => !clock(p)).map(p => `    ${p.name} = {${Array.from({ length: p.width }, () => `lfsr[${bit++ % 31}]`).join(', ')}};`);
  return `module tb;
${ports.filter(p => p.dir !== 'inout').map(decl).join('\n')}
  reg [30:0] lfsr = 31'h1234567;
  integer k;
  ${top} uut(${ports.filter(p => p.dir !== 'inout').map(p => `.${p.name}(${p.name})`).join(', ')});
${ins.filter(clock).map(p => `  initial ${p.name} = 0;\n  always #5 ${p.name} = ~${p.name};`).join('\n')}
  initial begin
    for (k = 0; k < 40; k = k + 1) begin
${drive.join('\n')}
      #10;
      $display("${outs.map(() => '%b').join(' ')}"${outs.map(p => `, ${p.name}`).join('')});
      lfsr = {lfsr[29:0], lfsr[30] ^ lfsr[27]};
    end
    $finish;
  end
endmodule
`;
}
const prints = (sources, top) => {
  const r = simulate(sources, top, { until: 1000 });
  assert.deepEqual(r.errors.filter(e => e.severity === 'error').map(e => `${e.line} ${e.message}`), []);
  return r.sim.log.filter(e => e.kind === 'print').map(e => e.text);
};

for (const d of DRAWINGS) {
  test(`#8034 ${d.example}/${d.path} (${d.kind}) in SystemVerilog: compiled, simulated, proved equivalent to its Verilog`, async () => {
    const text = sv(d.text);
    const mine = [{ path: 'drawing.sv', lang: 'verilog', text }, ...d.others];
    const ref = [{ path: 'drawing.v', lang: 'verilog', text: d.text }, ...d.others];
    // (compiled and elaborated: its Verilog's warnings, no other)
    assert.deepEqual(diags(mine, d.module).map(w => w.replace('drawing.sv', 'drawing.v')), diags(ref, d.module));
    // (simulated: the same outputs)
    const lib = compile(ref), ports = tbPorts(elaborate(lib, d.module));
    const tb = { path: 'tb.v', lang: 'verilog', text: bench(d.module, ports) };
    assert.deepEqual(prints([...mine, tb], 'tb'), prints([...ref, tb], 'tb'));
    // (proved equivalent: its verdict waited for, not the product's interactive time limit, VERIFY_TIME_LIMIT's 60 s,
    // which CI's unit parts, three files at a time beside the toolchain's heaviest, reached with this 5 s proof, #8562)
    const r = await verifyEquivalence(mine, { top: d.module, reference: d.module, referenceSources: ref, depth: 4, timeLimit: PROOF_TIME, run: yosysNode });
    assert.equal(r.status, 'proved', JSON.stringify(r.errors || r.differs));
  });
}
