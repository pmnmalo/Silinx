// A ROM in LUTs on the 7-series and the Spartan-6 (#7179, packages/silinx-fpga/src/synth-rom.js): mapped apart from the logic around it, its contents right
// by simulation of the netlist (Silinx's UNISIM models, against the words the test writes) and by a proof of equivalence
// (Yosys's sat, by induction from the power-up state): ROMs of several shapes, one not a power of two with undefined words,
// one with an enable, a reset and an initial value, one read with no clock, one read by two addresses. light8080's
// microcode: the regression, its LUTs and its names. A design with no such ROM: the commands as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compile, elaborate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';
import { Simulator } from '../core/simulator.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { XC7 } from '../packages/silinx-fpga/src/open-flow-xc7.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { synthCommands, synthesizeVerilog } from '../packages/silinx-fpga/src/synth-open.js';
import { dspSteps } from '../packages/silinx-fpga/src/synth-dsp.js';
import { romsInLuts, xc7Steps } from '../packages/silinx-fpga/src/synth-rom.js';
import { EXAMPLES, example } from './examples-lib.mjs';

const S = 'synth_xilinx -flatten -arch xc7 -top m';
const FAMILIES = [['the 7-series', XC7.synth], ['the Spartan-6', synthesizeVerilog]];
test('the ROMs asked for in LUTs: their names in the flat Verilog, escaped or not; each a module named by it', () => {
  const text = '  (* rom_style = "logic" *) logic [7:0] \\u.m[1]  [0:3];\n  (* rom_style = "logic" *) logic signed [7:0] sine [0:3];\n  (* rom_style = "block" *) logic [7:0] b [0:3];\n  logic [7:0] c [0:3];';
  assert.deepEqual(romsInLuts(text), ['u.m[1]', 'sine']);
  assert.deepEqual(xc7Steps(S, text).match(/-name \S+ c:\S+/g), ['-name u.m_1__1_luts c:u.m?1?', '-name sine_2_luts c:sine']);
});

test('the commands: a design with no ROM asked for in LUTs as before; with one, its module made, mapped and flattened back', () => {
  for (const text of ['module m; endmodule', '(* rom_style = "block" *) logic [7:0] r [0:3];', '(* ram_style = "distributed" *) logic [7:0] r [0:3];', undefined]) {
    assert.deepEqual(romsInLuts(text), []);
    assert.equal(xc7Steps(S, text), dspSteps(S, 'xc7'));
  }
  const cmds = xc7Steps(S, '  (* rom_style = "logic" *) logic [7:0] r [0:3];');
  assert.ok(cmds.startsWith(dspSteps(S, 'xc7', 'map_ffram')));
  assert.deepEqual(cmds.match(/submod|abc|flatten;|-run map_\w+:\w*/g), ['submod', '-run map_ffram:map_luts', 'abc', 'flatten;', '-run map_luts:']);
  const s6 = synthCommands('m', 'spartan6'), s6Rom = synthCommands('m', 'spartan6', { roms: ['r'] });
  assert.ok(s6.endsWith('-run map_ffram:') && !s6.includes('submod'));
  assert.deepEqual(s6Rom.match(/submod|abc|flatten;|-run map_ffram:\w*|-run map_luts:/g), ['submod', '-run map_ffram:map_luts', 'abc', 'flatten;', '-run map_luts:']);
});

test('the examples: none asks for a ROM in LUTs, so their commands, and their netlists, are the ones before', () => {
  for (const name of EXAMPLES) {
    const { design, project } = example(name), fe = flowFrontEnd(design.map(({ path, lang, text }) => ({ path, lang, text })), project.top);
    assert.deepEqual([fe.errors, romsInLuts(fe.input().text)], [[], []], name);
  }
});

const synth = async (sources, top, make = XC7.synth) => {
  const fe = flowFrontEnd(sources, top);
  assert.deepEqual(fe.errors, []);
  const input = fe.input(), r = await make(input, { run: yosysNode, family: 'spartan6' });
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(Object.keys(JSON.parse(r.files[`${r.top}.json`]).modules).filter(n => /_luts$/.test(n)), []);
  return { ...r, text: input.text };
};

for (const [family, make] of FAMILIES) {
  test(`light8080 with its microcode ROM (512 x 32) in LUTs on ${family}: 300 LUTs at most (over 530 mapped with the logic around it), no block RAM, no warnings`, { timeout: 600000 }, async () => {
    const srcs = ['light8080_ucode_pkg.vhdl', 'light8080.vhdl'].map(f => ({ path: f, lang: 'vhdl', text: fs.readFileSync(new URL(`../examples/micro80-fpga/src/${f}`, import.meta.url), 'utf8') }));
    const r = await synth(srcs, 'light8080', make);
    assert.ok(r.util.luts <= 300, `${r.util.luts} LUTs`);
    assert.deepEqual(Object.keys(r.cells).filter(c => /^RAMB/.test(c)), []);
    // (the names: the ROM's LUTs by it, the signals read from it by their own)
    const { cells, netnames } = JSON.parse(r.files['light8080.json']).modules.light8080;
    const named = Object.entries(cells).filter(([n]) => /\brom_luts\./.test(n));
    assert.ok(named.filter(([, c]) => /^LUT/.test(c.type)).length > 100, `${named.length} cells named by the ROM`);
    for (const n of ['ucode', 'uc_flags1', 'uc_flags2', 'uc_jmp_addr', 'alu_op', 'ra_field', 'rb_addr_sel']) assert.ok(netnames[n] && !netnames[n].hide_name, n);
    assert.deepEqual(Object.keys(netnames).filter(n => !netnames[n].hide_name && /_luts/.test(n)), []);
  });
}

// the ROMs' words, written here once: the source and the reference of the simulation
const A = Array.from({ length: 100 }, (_, i) => (i % 5 === 2 ? null : (i * i * 37 + 11) % 4096));            // undefined words
const B = Array.from({ length: 300 }, (_, i) => (i % 7 ? 0 : (i * 2654435761) % 1024));                     // mostly 0
const C = Array.from({ length: 24 }, (_, i) => (i * 13 + 5) % 32);
const D = Array.from({ length: 256 }, (_, i) => Math.round((Math.sin(2 * Math.PI * i / 256) + 1) * 127));
const init = (n, words) => words.map((v, i) => (v === null ? '' : `    ${n}[${i}] = ${v};`)).filter(Boolean).join('\n');
const ROMS = `module roms(input clk, input rst, input en, input [8:0] a, input [7:0] b, output reg [11:0] qa, output reg [9:0] qb, output [4:0] qc, output reg [7:0] qd);
  (* rom_style = "distributed" *) reg [11:0] ra [0:99];
  (* rom_style = "distributed" *) reg [9:0] rb [0:299];
  (* rom_style = "distributed" *) reg [4:0] rc [0:23];
  (* rom_style = "distributed" *) reg [7:0] rd [0:255];
  initial begin
${init('ra', A)}
${init('rb', B)}
${init('rc', C)}
${init('rd', D)}
    qb = 10'd693;
  end
  always @(posedge clk) begin
    qa <= ra[a[6:0]];
    if (rst) qb <= 10'd77; else if (en) qb <= rb[a];
    qd <= rd[a[7:0]] ^ rd[b];
  end
  assign qc = rc[a[4:0]];
endmodule
`;
const made = new Map();
const roms = make => { if (!made.has(make)) made.set(make, synth([{ path: 'roms.v', lang: 'verilog', text: ROMS }], 'roms', make)); return made.get(make); };

for (const [family, make] of FAMILIES) test(`ROMs of several shapes in LUTs on ${family}: the netlist simulated, every word read as written (undefined ones apart), the enable, the reset and the initial value`, { timeout: 600000 }, async () => {
  const r = await roms(make);
  assert.deepEqual(Object.keys(r.cells).filter(c => /^RAM/.test(c)), []);
  const bench = `\`timescale 1ns/1ps
module tb;
  reg clk = 0, rst = 0, en = 0; reg [8:0] a = 0; reg [7:0] b = 0;
  wire [11:0] qa; wire [9:0] qb; wire [4:0] qc; wire [7:0] qd;
  roms u(.clk(clk), .rst(rst), .en(en), .a(a), .b(b), .qa(qa), .qb(qb), .qc(qc), .qd(qd));
  integer i;
  initial begin
    #101 $display("INIT %0d", qb);
    for (i = 0; i < 300; i = i + 1) begin
      a = i; b = i * 7; en = 1; #4 $display("C %0d %0d", i, qc); #1 clk = 1; #5 clk = 0; #1 $display("Q %0d %0d %0d %0d", i, qa, qb, qd);
    end
    en = 0; a = 7; #5 clk = 1; #5 clk = 0; #1 $display("HELD %0d", qb);
    rst = 1; #5 clk = 1; #5 clk = 0; #1 $display("RESET %0d", qb);
    $finish;
  end
endmodule
`;
  const netlist = { path: 'roms_synthesis.v', lang: 'verilog', text: r.files['roms_yosys.v'] };
  const all = [netlist, { path: 'tb.v', lang: 'verilog', text: bench }];
  const lib = compile([...primitiveSources(all), ...all]), d = elaborate(lib, 'tb');
  assert.deepEqual([...lib.errors, ...d.diags].map(x => x.message), []);
  const s = new Simulator(d);
  for (let t = 1e6; !s.run(t).finished && t < 1e8; t += 1e6);
  assert.deepEqual(s.log.filter(e => e.kind === 'warning' || e.kind === 'error').map(e => e.text), []);
  const said = s.log.map(e => e.text).filter(l => /^(INIT|C|Q|HELD|RESET) /.test(l));
  assert.equal(said.length, 603);
  assert.deepEqual([said[0], ...said.slice(-2)], ['INIT 693', `HELD ${B[299]}`, 'RESET 77']);
  for (const l of said) {
    const [k, i, ...q] = l.split(' ').map((x, n) => (n ? +x : x));
    if (k === 'C' && (i & 31) < 24) assert.equal(q[0], C[i & 31], l);
    if (k !== 'Q') continue;
    if ((i & 127) < 100 && A[i & 127] !== null) assert.equal(q[0], A[i & 127], l);
    assert.deepEqual(q.slice(1), [B[i], D[i & 255] ^ D[(i * 7) & 255]], l);
  }
});

for (const [family, make] of FAMILIES) test(`ROMs of several shapes in LUTs on ${family}: the netlist proved equivalent to the source, its undefined words anything`, { timeout: 600000 }, async () => {
  const r = await roms(make), said = [];
  const prove = async netlist => {
    await yosysNode(['-q', '-p', 'read_verilog -sv gold.v; prep -flatten -top roms; memory_map; opt -fast; rename roms gold; design -stash gold; '
      + 'read_verilog gate.v; read_verilog +/xilinx/cells_sim.v; prep -flatten -top roms; rename roms gate; design -stash gate; '
      + 'design -copy-from gold -as gold gold; design -copy-from gate -as gate gate; miter -equiv -flatten -ignore_gold_x -make_outputs gold gate miter; '
      + 'hierarchy -top miter; async2sync; sat -verify -tempinduct -set-init-undef -set-def-inputs -seq 1 -prove trigger 0 miter'], { 'gold.v': r.text, 'gate.v': netlist }, l => said.push(l));
  };
  const good = r.files['roms_yosys.v'];
  await prove(good);
  if (make !== XC7.synth) return;
  // (the control: a LUT6's whole table inverted is refused; one bit alone may be of an address past a ROM's end)
  const bad = good.replace(/(LUT6 #\(\s*\.INIT\(64'h)([0-9a-f]+)/, (_, p, h) => p + [...h].map(c => (15 ^ parseInt(c, 16)).toString(16)).join(''));
  assert.notEqual(bad, good);
  await assert.rejects(prove(bad), () => said.some(l => /proof did fail/.test(l)));
});
