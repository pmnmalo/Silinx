// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Library drawing listed by devices of other languages (#7837): its HDL file (lib/, written once in one language) is
// made in each device's language and VHDL standard for its build (core/library-hdl.js): a VHDL-93 device (XST's Spartan-3E)
// builds it in VHDL-93, a VHDL-2008 one in VHDL-2008 (process(all)), a Verilog one in Verilog (its .v in place of the .vhd);
// one already in the device's builds the file as it is. Each one compiled, elaborated and simulated (a 1011 detector: the
// same detections in the three); the uart-two-fpga example with a Library state diagram listed by both boards, the sender
// in VHDL-93 and the receiver in VHDL-2008 then in Verilog: each build its own HDL, no warning, the project's lib/ untouched.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, waitJob } from './server-helpers.js';
import { deviceLibraryFiles, withLibraryFiles } from '../core/library-hdl.js';
import { drawingInLanguage } from '../core/view-hdl.js';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-library-hdl-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// the det1011 state diagram in the Library, its HDL file lib/det1011.vhd in VHDL-93 (its model's own: no standard)
const FSM = JSON.parse(fs.readFileSync(new URL('../test-designs/det1011/src/det1011.fsm.json', import.meta.url), 'utf8'));
const DRAWING = JSON.stringify({ ...FSM, generatedFile: 'lib/det1011.vhd' });
const VHD93 = drawingInLanguage('lib/det1011.fsm.json', JSON.stringify({ ...FSM, lang: 'verilog', generatedFile: 'lib/det1011.v' }), 'vhdl-93').hdl;
const PJ = { preferredLanguage: 'vhdl', vhdlStandard: '2008', files: [{ path: 'lib/det1011.vhd', lang: 'vhdl', role: 'design' }, { path: 'f/top.vhd', lang: 'vhdl', role: 'design' }] };
const FILES = { 'lib/det1011.fsm.json': DRAWING, 'lib/det1011.vhd': VHD93, 'lib/other.vhd': 'entity other is end;' };
const of = (lang) => ({ id: 'f', kind: 'fpga', board: 'basys2', module: 'top', ...lang });
const libOf = (node, listed = ['lib/det1011.vhd'], pj = PJ) => deviceLibraryFiles(pj, node, listed, { paths: Object.keys(FILES), read: async (f) => FILES[f] });

// a test bench in Verilog (the three languages' HDL under it): 1,0,1,1,0,1,1 in; a detection said at each clock edge
const TB = `module tb;
  reg clk = 0, rst = 1, x = 0;
  wire y;
  integer i;
  reg [6:0] bits = 7'b1101101;
  det1011 dut (.clk(clk), .rst(rst), .x(x), .y(y));
  always #5 clk = ~clk;
  initial begin
    #12 rst = 0;
    for (i = 0; i < 7; i = i + 1) begin x = bits[i]; #1 if (y) $display("detected at bit %0d", i); @(posedge clk); #1; end
    $finish;
  end
endmodule`;
function simulated(file, text) {
  const lib = compile([{ path: file, text }, { path: 'tb.v', text: TB }]);
  const design = elaborate(lib, 'tb');
  assert.deepEqual([...lib.errors, ...design.diags].map((d) => `${d.severity}: ${d.message}`), [], file);
  const sim = new Simulator(design, { waveTail: () => 1 });
  sim.run(1e6);
  return sim.log.map((e) => `${e.kind}: ${e.text}`);
}
const DETECTED = ['print: detected at bit 3', 'print: detected at bit 6', 'note: simulation finished ($finish) at 76 ns'];

test('#7837 a VHDL-93 device: the Library drawing\'s file built as it is (in its language already); no line', async () => {
  for (const d of [of({ lang: 'vhdl' }), of({})]) {
    const r = await libOf(d, ['lib/det1011.vhd', 'lib/other.vhd'], { ...PJ, vhdlStandard: undefined });
    assert.deepEqual(r, { files: ['lib/det1011.vhd', 'lib/other.vhd'], made: [], lines: [] });
  }
  assert.doesNotMatch(VHD93, /process\s*\(\s*all\s*\)/i);
  assert.deepEqual(simulated('det1011.vhd', VHD93), DETECTED);
});

test('#7837 a VHDL-2008 device: the drawing made in VHDL-2008 at its file\'s path (process(all)), said; an HDL Library file as it is', async () => {
  const r = await libOf(of({ lang: 'vhdl', vhdlStandard: '2008' }), ['lib/det1011.vhd', 'lib/other.vhd']);
  assert.deepEqual(r.files, ['lib/det1011.vhd', 'lib/other.vhd']);
  assert.deepEqual(r.made.map(({ path, replaces, drawing }) => ({ path, replaces, drawing })), [{ path: 'lib/det1011.vhd', replaces: 'lib/det1011.vhd', drawing: 'lib/det1011.fsm.json' }]);
  assert.deepEqual(r.lines, ['f: det1011 (lib/det1011.fsm.json) made in VHDL-2008, its language: lib/det1011.vhd']);
  assert.match(r.made[0].text, /process\s*\(\s*all\s*\)/i);
  assert.deepEqual(simulated('det1011.vhd', r.made[0].text), DETECTED);
  // (a device of no language of its own: the project's, VHDL-2008)
  assert.deepEqual((await libOf(of({}))).lines, r.lines);
});

test('#7837 a Verilog device: the drawing made in Verilog, its .v in place of the .vhd in its build\'s files', async () => {
  const r = await libOf(of({ lang: 'verilog' }));
  assert.deepEqual(r.files, ['lib/det1011.v']);
  assert.deepEqual(r.lines, ['f: det1011 (lib/det1011.fsm.json) made in Verilog, its language: lib/det1011.v in place of lib/det1011.vhd']);
  assert.match(r.made[0].text, /^module det1011/m);
  assert.deepEqual(simulated('det1011.v', r.made[0].text), DETECTED);
  const project = withLibraryFiles({ top: 'top', files: PJ.files }, r.made);
  assert.deepEqual(project.files, [{ path: 'lib/det1011.v', lang: 'verilog', role: 'design' }, { path: 'f/top.vhd', lang: 'vhdl', role: 'design' }]);
  // (none made elsewhere: the project as it is)
  const same = { top: 'top', files: PJ.files };
  assert.equal(withLibraryFiles(same, []), same);
});

test('#7837 a drawing with a language of its own (Source Properties) kept in it; one with errors: its file built as it is, warned', async () => {
  const own = await libOf(of({ lang: 'verilog' }), ['lib/det1011.vhd'], { ...PJ, sourceLanguage: { 'lib/det1011.fsm.json': 'vhdl-93' } });
  assert.deepEqual(own, { files: ['lib/det1011.vhd'], made: [], lines: [] });
  const bad = { ...FSM, generatedFile: 'lib/det1011.vhd', transitions: [...FSM.transitions, { id: 't9', from: 's1', to: 's2', cond: 'x &&& (', outputs: {} }] };
  const r = await deviceLibraryFiles(PJ, of({ lang: 'verilog' }), ['lib/det1011.vhd'], { paths: ['lib/det1011.fsm.json'], read: async () => JSON.stringify(bad) });
  assert.deepEqual(r.files, ['lib/det1011.vhd']);
  assert.deepEqual(r.made, []);
  assert.equal(r.lines.length, 1);
  assert.match(r.lines[0], /^WARNING: f: lib\/det1011\.fsm\.json not made in Verilog, lib\/det1011\.vhd built as it is: /);
});

test('#7837 uart-two-fpga with a Library state diagram listed by both boards: the sender (VHDL-93) and the receiver (VHDL-2008, then Verilog) each build it in its language, no warning; lib/ untouched', { timeout: 900000 }, async () => {
  const P = await import('../server/projects.js');
  const jobs = await import('../server/jobs.js');
  const { startNodeImplementation } = await import('../server/bench-implement.js');
  const { handle } = await import('../server/mcp.js');
  let id = 0;
  const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return r.content[0].text; };
  await call('new_project_from_example', { name: 'tw', example: 'uart-two-fpga' });
  assert.match(await call('write_file', { project: 'tw', path: 'lib/det1011.fsm.json', text: JSON.stringify(FSM, null, 2) }), /^lib\/det1011\.vhd generated from lib\/det1011\.fsm\.json$/m);
  // (each board's top a wrapper of the detector)
  const wrap = (n) => `library ieee;\nuse ieee.std_logic_1164.all;\nentity ${n} is\n  port (clk, rst, x : in std_logic; y : out std_logic);\nend entity;\narchitecture rtl of ${n} is\nbegin\n  d : entity work.det1011 port map (clk => clk, rst => rst, x => x, y => y);\nend architecture;\n`;
  await call('write_file', { project: 'tw', path: 'sender/wrap_s.vhd', text: wrap('wrap_s') });
  await call('write_file', { project: 'tw', path: 'receiver/wrap_r.vhd', text: wrap('wrap_r') });
  const ucf = (pins) => pins.map(([p, l]) => `NET "${p}" LOC = "${l}";`).join('\n') + '\n';
  await call('write_file', { project: 'tw', path: 'sender/wrap_s.ucf', text: ucf([['clk', 'B8'], ['rst', 'G12'], ['x', 'P11'], ['y', 'M5']]) });
  await call('write_file', { project: 'tw', path: 'receiver/wrap_r.ucf', text: ucf([['clk', 'B8'], ['rst', 'B18'], ['x', 'G18'], ['y', 'J14']]) });
  const set = (f2) => call('edit_circuit', { project: 'tw', path: 'bench.circ.json', operations: [
    { op: 'set', id: 'F1', module: 'wrap_s', constraints: 'sender/wrap_s.ucf', modules: ['det1011'], lang: 'vhdl', vhdlStandard: '93' },
    { op: 'set', id: 'F2', module: 'wrap_r', constraints: 'receiver/wrap_r.ucf', modules: ['det1011'], ...f2 }] });
  await set({ lang: 'vhdl', vhdlStandard: '2008' });
  const dir = P.projectDir('tw'), lib = fs.readFileSync(path.join(dir, 'lib/det1011.vhd'), 'utf8');
  const synth = async (node) => {
    const j = await waitJob(jobs, (await startNodeImplementation('tw', { node, steps: ['synth'] })).id, { timeoutMs: 600000 });
    assert.equal(j.status, 'ok', j.lines.join('\n'));
    assert.deepEqual(j.lines.filter((l) => /WARNING|ERROR/.test(l)), [], node);
    return j.lines;
  };
  const built = (node, f) => fs.readFileSync(path.join(dir, 'build/nodes', node, f), 'utf8');
  const s = await synth('sender');
  assert.ok(s.includes('sender: its Library modules: lib/det1011.vhd'), s.join('\n'));
  assert.ok(!s.some((l) => /made in/.test(l)), 'in VHDL-93 already');
  assert.equal(built('sender', 'lib/det1011.vhd'), lib);
  assert.doesNotMatch(lib, /process\s*\(\s*all\s*\)/i);
  const r = await synth('receiver');
  assert.ok(r.includes('receiver: its Library modules: lib/det1011.vhd'), r.join('\n'));
  assert.ok(r.includes('receiver: det1011 (lib/det1011.fsm.json) made in VHDL-2008, its language: lib/det1011.vhd'), r.join('\n'));
  assert.match(built('receiver', 'lib/det1011.vhd'), /process\s*\(\s*all\s*\)/i);
  // (the receiver in Verilog: its .v, no .vhd)
  await set({ lang: 'verilog' });
  const v = await synth('receiver');
  assert.ok(v.includes('receiver: its Library modules: lib/det1011.v'), v.join('\n'));
  assert.ok(v.includes('receiver: det1011 (lib/det1011.fsm.json) made in Verilog, its language: lib/det1011.v in place of lib/det1011.vhd'), v.join('\n'));
  assert.match(built('receiver', 'lib/det1011.v'), /^module det1011/m);
  assert.ok(!fs.existsSync(path.join(dir, 'build/nodes/receiver/lib/det1011.vhd')));
  // (the project's Library as it was: its one file, VHDL-93)
  assert.equal(fs.readFileSync(path.join(dir, 'lib/det1011.vhd'), 'utf8'), lib);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'lib')).sort(), ['det1011.fsm.json', 'det1011.vhd', 'sevenseg.vhd', 'uart_rx.vhd']);
});
