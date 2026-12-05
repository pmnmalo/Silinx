// The MCP server on the 7-series' boards (#3142, #2674: what the interface does): list_devices marks the experimental
// family and its boards, set_design_properties makes the constraints an XDC and says no flow runs it yet, new_project and
// new_source write XDC, and the processes are refused with the interface's message; every result's text.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
// (its files in the device's folder, as the product's: #7013, #7200; a board's constraints of another format there too, #7303)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { tmp = await scratchEnv('silinx-mcp-xc7-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true); assert.equal(r.text, `${name}: ${message}`); };

test('list_devices: the Basys 3 and the Nexys A7, Artix-7 and its XC7A35T, marked experimental; the others not', async () => {
  const all = await ok('list_devices');
  // (the 7-series' flow AMD Vivado's, #1649, #3895)
  assert.match(all.text, /\n {2}basys3: Digilent Basys 3 \(xc7a35tcpg236-1\) \[experimental: AMD Vivado's flow\]\n {2}nexys-a7: Digilent Nexys A7 \(xc7a100tcsg324-1\) \[experimental: AMD Vivado's flow\]\n {2}arty-a7: Digilent Arty A7 \(35 xc7a35tcsg324-1, the default; 100 xc7a100tcsg324-1\) \[experimental: AMD Vivado's flow\]\n {2}cmod-a7: Digilent Cmod A7 \(35 xc7a35tcpg236-1, the default; 15 xc7a15tcpg236-1\) \[experimental: AMD Vivado's flow\]\n {2}arty-s7: /);
  assert.match(all.text, /\n {2}Artix-7 \(artix7\) \[experimental: AMD Vivado's flow\]:\n {4}xc7a15t: cpg236 -1 -2 -3, csg324 -1 -2 -3, ftg256 -1 -2 -3, fgg484 -1 -2 -3\n {4}xc7a35t: cpg236 -1 -2 -3, csg324 -1 -2 -3\n {4}xc7a100t: /);
  assert.match(all.text, /\n {2}Spartan-7 \(spartan7\) \[experimental: AMD Vivado's flow\]:\n {4}xc7s6: cpga196 -1 -2, csga225 -1 -2, ftgb196 -1 -2\n/);
  assert.match(all.text, /\n {2}Virtex-6 \(virtex6\):\n/);
  assert.deepEqual(all.data.boards.find(b => b.id === 'basys3'), { id: 'basys3', name: 'Digilent Basys 3', device: 'xc7a35tcpg236-1', experimental: true, variants: [] });
  assert.deepEqual(all.data.boards.filter(b => b.experimental && !/^de/.test(b.id)).map(b => b.id), ['basys3', 'nexys-a7', 'arty-a7', 'cmod-a7', 'arty-s7', 'zybo-z7', 'arty-z7', 'boolean', 'urbana']);   // (#3895: Vivado's other 7-series)
  assert.deepEqual(all.data.families.filter(f => f.experimental && !['max10', 'cyclone4e', 'cyclone5'].includes(f.id)).map(f => f.id), ['artix7', 'spartan7', 'kintex7', 'zynq']);
  assert.ok(!/basys2.*experimental|Spartan-3E.*experimental/.test(all.text));
  const a7 = await ok('list_devices', { family: 'artix7' });
  assert.deepEqual(a7.data.families.map(f => [f.id, f.experimental]), [['artix7', true]]);
});

test('set_design_properties: the Basys 3, its pins written as an XDC, the example\'s UCF not converted, no flow yet', async () => {
  await ok('new_project_from_example', { name: 'b1', example: 'blinky-fpga' });
  const r = await ok('set_design_properties', { project: 'b1', board: 'basys3', update_constraints: true });
  // (no "no flow" warning: the Artix-7 is AMD Vivado's, #1649)
  const warnings = ['WARNING: this device\'s constraints are XDC: basys3/constraints/top.xdc is the project\'s now, basys3/constraints/top.ucf was not converted.'];
  // (its 100 MHz clock as the top's CLK_HZ, #3710)
  // (its device's folder renamed with its board, #7410)
  assert.equal(r.text, `${warnings[0]}\nIts device's folder basys2/ renamed basys3/ with its board.\nits bench bench/bench.circ.json: its Digilent Basys2 the Digilent Basys 3 now, where it was\nbasys3/src/top.vhd: CLK_HZ = 100_000_000, the Digilent Basys 3's clock and inputs (the defaults of its generics).\nDevice set to xc7a35t-1-cpg236 (board basys3); synthesis tool vivado; basys3/constraints/top.xdc written from the basys3's pins.`);   // (AMD Vivado the Artix-7's default, #3146)
  assert.deepEqual(r.data.warnings, warnings);
  assert.deepEqual([r.data.constraints, r.data.synthTool], ['basys3/constraints/top.xdc', 'vivado']);
  const pj = await P.readProject('b1');
  assert.deepEqual(pj.device, { family: 'artix7', part: 'xc7a35t', package: 'cpg236', speed: '-1' });
  const xdc = fs.readFileSync(path.join(P.projectDir('b1'), 'basys3/constraints/top.xdc'), 'utf8');
  assert.match(xdc, /^# XDC for top 'top' on Digilent Basys 3 \(xc7a35t-1-cpg236\), generated by Silinx\n\nset_property -dict \{ PACKAGE_PIN W5 IOSTANDARD LVCMOS33 \} \[get_ports \{clk\}\]\n/);
  assert.match(xdc, /\ncreate_clock -add -name clk -period 10\.000 -waveform \{0\.000 5\.000\} \[get_ports \{clk\}\]\n/);
  assert.match(xdc, /\nset_property CFGBVS VCCO \[current_design\]\n/);
  // no XST on it; its processes AMD Vivado's (#1649), which waits until the user trusts the project an assistant made
  await fails('set_design_properties', { project: 'b1', synth_tool: 'xst' }, 'synth_tool: one of silinx, vivado, quartus');   // (XST no more, #6940)
  const untrusted = 'project \'b1\' was made through the MCP server (by an assistant): AMD Vivado runs only once you trust it (Trust Project, in the console when the project opens)';
  await fails('run_process', { project: 'b1', process: 'synthesize' }, untrusted);
  await fails('run_process', { project: 'b1', process: 'bitstream' }, untrusted);
  // back to the Basys2: its constraints a UCF again, the XDC not converted, no warning of the 7-series
  const back = await ok('set_design_properties', { project: 'b1', board: 'basys2' });
  assert.equal(back.text, 'WARNING: this device\'s constraints are UCF: basys2/constraints/top.ucf is the project\'s now, basys2/constraints/top.xdc was not converted.\nIts device\'s folder basys3/ renamed basys2/ with its board.\nits bench bench/bench.circ.json: its Digilent Basys 3 the Digilent Basys2 now, where it was\nbasys2/src/top.vhd: CLK_HZ = 50_000_000, the Digilent Basys2\'s clock and inputs (the defaults of its generics).\nDevice set to xc3s250e-4-cp132 (board basys2); synthesis tool silinx.');
});

test('set_design_properties: the XC7A100T with no board, its constraints an XDC', async () => {
  await ok('new_project', { name: 'n1' });
  const r = await ok('set_design_properties', { project: 'n1', part: 'xc7a100t', package: 'csg324', speed: '-1' });
  assert.equal(r.text, 'Its device\'s folder xc3s250e/ renamed xc7a100t/ with its device.\nits bench bench/bench.circ.json: its XC3S250E CP132 the XC7A100T CSG324 now, where it was\nDevice set to xc7a100t-1-csg324; synthesis tool vivado.');   // (its bench's chip the new device's, #6838, #6840)   // (AMD Vivado's, #1649: no "no flow" warning)
  // (its device's folder new_project's with no board: device/ here, xc3s250e/ once #7312's in)
  const n1 = (await P.readProject('n1')).constraints.split('/')[0];
  assert.equal((await P.readProject('n1')).constraints, `${n1}/constraints/top.xdc`);
});

test('new_project, new_project_from_example and new_source on the 7-series: XDC files; the XDC Wizard', async () => {
  const e = await ok('new_project', { name: 'a7', board: 'nexys-a7' });
  assert.match(e.text, /^Empty project 'a7' made: nexys-a7 \(xc7a100tcsg324-1\)\. /);
  assert.deepEqual([(await P.readProject('a7')).constraints, (await P.readProject('a7')).device.family], ['nexys_a7/constraints/top.xdc', 'artix7']);
  const ex = await ok('new_project_from_example', { name: 'v3', example: 'vga-fpga', board: 'basys3' });
  assert.match(ex.text, /^Project 'v3' made from the example vga-fpga: top vga, basys3 \(xc7a35tcpg236-1\)\. /);
  const dir = P.projectDir('v3');
  // (#7303: the board's XDC in the device's folder, with its sources, no constraints folder at the project's root)
  assert.equal((await P.readProject('v3')).constraints, 'basys3/constraints/top.xdc');
  assert.ok((await P.readProject('v3')).files.some(f => f.path === 'basys3/src/vga.vhd'));
  assert.deepEqual(fs.readdirSync(path.join(dir, 'basys3/constraints')), ['top.xdc']);
  assert.equal(fs.existsSync(path.join(dir, 'constraints')), false);
  assert.match(fs.readFileSync(path.join(dir, 'basys3/constraints/top.xdc'), 'utf8'), /\nset_property -dict \{ PACKAGE_PIN N19 IOSTANDARD LVCMOS33 \} \[get_ports \{vga_red\[2\]\}\]\n/);
  // (new_source makes no constraints file since #5873, I/O Pin Planning and the wizard below do: its template, as it was)
  const nc = await call('new_source', { project: 'v3', type: 'constraints', name: 'extra' });
  assert.ok(nc.isError && /^new_source: type: one of /.test(nc.text), nc.text);
  assert.match(await (await import('../core/new-source-text.js')).sourceText('constraints', { pj: await P.readProject('v3') }), /^# Xilinx Design Constraints for v3\n# Target: xc7a35t-1-cpg236\n/);
  // (the XDC Wizard, #2296: the board's pins and their I/O standards, as the project's own)
  const w = await ok('constraints_wizard', { project: 'v3', module: 'vga', name: 'c2' });
  assert.match(w.text, /^XDC Wizard: created basys3\/constraints\/c2\.xdc for vga: /);
  assert.match(fs.readFileSync(path.join(dir, 'basys3/constraints/c2.xdc'), 'utf8'), /^# XDC generated by the Silinx XDC Wizard for 'vga' \(xc7a35t-1-cpg236, Digilent Basys 3\)\n[\s\S]*\nset_property -dict \{ PACKAGE_PIN N19 IOSTANDARD LVCMOS33 \} \[get_ports \{vga_red\[2\]\}\]\n/);
  await fails('constraints_wizard', { project: 'v3', module: 'vga', name: 'c3', attributes: { 'vga_red<2>': { drive: '8' } } }, 'attributes: an XDC\'s are I/O Pin Planning\'s (write_file), not the wizard\'s');
});

// (#3146) the Silinx toolchain's 7-series back end, asked for (toolchain silinx): from HDL to the .bit as the interface runs
// it, its reports the Design Summary's; no trust needed (it runs in Silinx's own process, as the other open flows)
test('run_process with the Silinx toolchain on the Basys 3: synth_xilinx, nextpnr, the .bit from its FASM; the reports, the timing nextpnr\'s estimate', async () => {
  await ok('new_project_from_example', { name: 'o3', example: 'blinky-fpga', board: 'basys3' });
  const r = await ok('run_process', { project: 'o3', process: 'bitstream', toolchain: 'silinx' });
  assert.deepEqual([r.data.toolchain, r.data.ok, r.data.errors, r.data.warnings], ['silinx', true, [], []]);
  assert.match(r.text, /\nProcess "bitstream" of <top> completed successfully \(Silinx toolchain\)\.$/);
  // (compressed: the Basys 3's XDC sets BITSTREAM.GENERAL.COMPRESS, #3876)
  assert.ok(r.data.log.some(l => /^Bitstream: build\/top\.bit \(\d{6} bytes, compressed, from nextpnr's FASM on Project X-Ray's database\)$/.test(l)), r.data.log.join('\n'));
  assert.ok(fs.existsSync(path.join(P.projectDir('o3'), 'build/top.bit')));
  const par = await ok('get_report', { project: 'o3', report: 'par' });
  assert.match(par.text, /^Place and route \(Silinx toolchain\) of top: all signals are completely routed\.\nTiming constraints: all met; minimum period [\d.]+ ns \([\d.]+ MHz\), nextpnr's estimate \(conservative against Vivado, #3875\)\.$/);
  const map = await ok('get_report', { project: 'o3', report: 'map' });
  assert.match(map.text, /\n {2}Number of bonded IOBs: 27 out of 106 25%\n/);
  const timing = await ok('get_report', { project: 'o3', report: 'timing' });
  assert.equal(timing.data.path, 'build/open/timing.txt');
  assert.match(timing.text, /^Timing of xc7a35tcpg236-1 after Place & Route: nextpnr's estimate .*\n.*\n\nClock clk: [\d.]+ MHz \([\d.]+ ns\), constraint 100 MHz: met\n/);
  // (a simulation model the 7-series flow does not make, the post-map one: refused before the back end, as simulate refuses
  // it, #3707, #4362)
  await fails('run_process', { project: 'o3', process: 'post_map_model', toolchain: 'silinx' }, 'the Artix-7 flow makes no post-map simulation model (only the post-synthesis and post-place & route ones): simulate the behavioral model or the post-synthesis or the post-place & route one');
  // (AMD Vivado stays the project's own when no toolchain is asked: the project made through the MCP server, not trusted)
  const untrusted = 'project \'o3\' was made through the MCP server (by an assistant): AMD Vivado runs only once you trust it (Trust Project, in the console when the project opens)';
  await fails('run_process', { project: 'o3', process: 'synthesize' }, untrusted);
});

// (#3146, #2674: what Design Properties offers) the Artix-7's synthesis tool: AMD Vivado, its default, or the Silinx toolchain,
// whose 7-series back end its processes then run, as the interface's; Vivado not for another family
test('set_design_properties: the Artix-7\'s synthesis tool, vivado or silinx; run_process then runs the project\'s', async () => {
  await ok('new_project_from_example', { name: 'c3', example: 'gates-fpga', board: 'basys3' });
  const s = await ok('set_design_properties', { project: 'c3', synth_tool: 'silinx' });
  assert.equal(s.text, 'Device set to xc7a35t-1-cpg236 (board basys3); synthesis tool silinx.');
  const r = await ok('run_process', { project: 'c3', process: 'implement' });
  assert.deepEqual([r.data.toolchain, r.data.ok, r.data.warnings], ['silinx', true, []]);
  assert.match(r.text, /\nProcess "implement" of <gates> completed successfully \(Silinx toolchain\)\.$/);
  // (the choice kept when the board changes within the family; Vivado's again when asked)
  assert.equal((await ok('set_design_properties', { project: 'c3', board: 'nexys-a7' })).data.synthTool, 'silinx');
  assert.equal((await ok('set_design_properties', { project: 'c3', synth_tool: 'vivado' })).data.synthTool, 'vivado');
  // (another family: no Vivado; from the Artix-7's Vivado, the Silinx toolchain)
  await fails('set_design_properties', { project: 'c3', board: 'basys2', synth_tool: 'vivado' }, 'AMD Vivado implements the 7-series devices of Vivado ML Standard (the Artix-7, the Spartan-7, the Kintex-7, the Zynq-7000), not the XC3S250E');
  assert.equal((await ok('set_design_properties', { project: 'c3', board: 'basys2' })).data.synthTool, 'silinx');
});

// (#4362) the Artix-7's Post-Synthesis and Post-Place & Route models: the Silinx toolchain's (Yosys's netlist of UNISIM's 7-series
// cells; nextpnr's routed design, its sites' cells made those again, core/xc7-routed.js; simulated with Silinx's models of them),
// as the interface lists them; AMD Vivado's flow none, the post-translate and post-map ones none
test('#4362 the Artix-7\'s models with the Silinx toolchain: run_process post_synthesis_model and post_par_model, simulate model postsynth and postpar; refused with AMD Vivado\'s flow', { timeout: 900000 }, async () => {
  await ok('new_project_from_example', { name: 'm3', example: 'gates-fpga', board: 'basys3' });
  const vivado = 'AMD Vivado\'s flow makes no post-synthesis simulation model of the Artix-7 (the Silinx toolchain\'s makes its post-synthesis and post-place & route ones: toolchain \'silinx\', or the project\'s synthesis tool Silinx): simulate the behavioral model';
  await fails('simulate', { project: 'm3', model: 'postsynth', generate: true, time_ns: 100 }, vivado);
  await fails('run_process', { project: 'm3', process: 'post_synthesis_model' }, vivado);
  const r = await ok('run_process', { project: 'm3', process: 'post_synthesis_model', toolchain: 'silinx' });
  assert.deepEqual([r.data.toolchain, r.data.ok, r.data.errors, r.data.warnings], ['silinx', true, [], []]);
  assert.ok(r.data.log.some(l => /^Post-Synthesis Simulation Model: build\/netgen\/synthesis\/gates_synthesis\.v \(Verilog, the 7-series cells\), \d+ cells$/.test(l)), r.data.log.join('\n'));
  assert.match(fs.readFileSync(path.join(P.projectDir('m3'), 'build/netgen/synthesis/gates_synthesis.v'), 'utf8'), /\n {2}LUT\d #\(/);
  // (the project's synthesis tool Silinx: simulate takes the model, the test bench passes on it, no warning)
  await ok('set_design_properties', { project: 'm3', synth_tool: 'silinx' });
  const s = await ok('simulate', { project: 'm3', model: 'postsynth', time_ns: 1000, signals: [] });
  assert.deepEqual([s.data.failed, s.data.log.map(l => l.text)], [false, ['Simulation finished OK']]);
  assert.ok(!/WARNING/.test(s.text), s.text);
  // (the Post-Place & Route model: nextpnr's routed design, no warning; the test bench passes on it)
  const par = await ok('run_process', { project: 'm3', process: 'post_par_model' });
  assert.deepEqual([par.data.toolchain, par.data.ok, par.data.errors, par.data.warnings], ['silinx', true, [], []]);
  assert.ok(par.data.log.some(l => /^Post-Place & Route Simulation Model: build\/netgen\/par\/gates_timesim\.v \(Verilog, the 7-series cells\), \d+ cells$/.test(l)), par.data.log.join('\n'));
  const routed = fs.readFileSync(path.join(P.projectDir('m3'), 'build/netgen/par/gates_timesim.v'), 'utf8');
  assert.match(routed, /\n {2}LUT\d #\(/);
  assert.ok(!/SLICE_LUTX|IOB33|PSEUDO_/.test(routed), 'the sites\' cells made UNISIM\'s');
  const p = await ok('simulate', { project: 'm3', model: 'postpar', time_ns: 1000, signals: [] });
  assert.deepEqual([p.data.failed, p.data.log.map(l => l.text)], [false, ['Simulation finished OK']]);
  assert.ok(!/WARNING/.test(p.text), p.text);
  await fails('simulate', { project: 'm3', model: 'postmap', generate: true, time_ns: 100 }, 'the Artix-7 flow makes no post-map simulation model (only the post-synthesis and post-place & route ones): simulate the behavioral model or the post-synthesis or the post-place & route one');
  await fails('run_process', { project: 'm3', process: 'post_map_model' }, 'the Artix-7 flow makes no post-map simulation model (only the post-synthesis and post-place & route ones): simulate the behavioral model or the post-synthesis or the post-place & route one');
});

// (#3895, #2674) the Spartan-7 but its XC7S50 (#6842), the Kintex-7, the Zynq-7000 but its XC7Z010 / XC7Z020 (#4680): AMD Vivado's alone, as Design
// Properties locks it; run_process runs Vivado whatever the project said, the Silinx toolchain asked for refused with the
// interface's message
test('#3895 set_design_properties and run_process on the Spartan-7\'s, the Kintex-7 and the Zynq-7000\'s other parts: Vivado alone', async () => {
  await ok('new_project_from_example', { name: 's7', example: 'blinky-fpga', board: 'basys3' });
  await ok('set_design_properties', { project: 's7', synth_tool: 'silinx' });
  // (from the Artix-7's Silinx toolchain: Vivado's; an XDC still; no "no flow" warning)
  // (the XC7S25: the XC7S50 the Silinx toolchain's too, #6842)
  const r = await ok('set_design_properties', { project: 's7', board: 'none', part: 'xc7s25', package: 'csga324', speed: '-1' });
  // (its device's folder renamed with its board, #7410, then with each part: no board's, its part's name)
  assert.equal(r.text, 'Its device\'s folder basys3/ renamed xc7s25/ with its device.\nits bench bench/bench.circ.json: its Digilent Basys 3 the XC7S25 CSGA324 now, where it was\nDevice set to xc7s25-1-csga324; synthesis tool vivado.\nWARNING: check the pin locations in xc7s25/constraints/top.xdc — they must exist on the CSGA324 package.');
  assert.deepEqual([r.data.synthTool, (await P.readProject('s7')).device], ['vivado', { family: 'spartan7', part: 'xc7s25', package: 'csga324', speed: '-1' }]);
  assert.equal((await P.readProject('s7')).constraints, 'xc7s25/constraints/top.xdc');
  await fails('set_design_properties', { project: 's7', synth_tool: 'silinx' }, 'the Silinx toolchain has no back end for the XC7S25 (Spartan-7): AMD Vivado implements it (Synthesis Tool: Vivado, on the local server): no Silinx synthesis tool');
  await fails('set_design_properties', { project: 's7', synth_tool: 'xst' }, 'synth_tool: one of silinx, vivado, quartus');   // (XST no more, #6940)
  assert.equal((await ok('set_design_properties', { project: 's7', synth_tool: 'vivado' })).data.synthTool, 'vivado');
  // run_process: Vivado's (the project made through the MCP server: not trusted, Vivado's refusal), the Silinx toolchain refused
  const untrusted = 'project \'s7\' was made through the MCP server (by an assistant): AMD Vivado runs only once you trust it (Trust Project, in the console when the project opens)';
  await fails('run_process', { project: 's7', process: 'synthesize' }, untrusted);
  await fails('run_process', { project: 's7', process: 'synthesize', toolchain: 'vivado' }, untrusted);
  await fails('run_process', { project: 's7', process: 'implement', toolchain: 'silinx' }, 'the Silinx toolchain has no back end for the XC7S25 (Spartan-7): AMD Vivado implements it (Synthesis Tool: Vivado, on the local server)');
  // the Kintex-7 and the Zynq-7000's parts with no bit database (ISE 14.7's flow before): Vivado's too
  // (each one's chip on the bench in the one before's place, #6901)
  let was = 'XC7S25 CSGA324', dir = 'xc7s25';
  for (const [part, pkg, fam] of [['xc7k160t', 'fbg484', 'Kintex-7'], ['xc7z030', 'sbg485', 'Zynq-7000'], ['xc7z007s', 'clg225', 'Zynq-7000']]) {
    const d = await ok('set_design_properties', { project: 's7', part, package: pkg, speed: '-1' });
    const now = `${part.toUpperCase()} ${pkg.toUpperCase()}`;
    assert.equal(d.text, `Its device's folder ${dir}/ renamed ${part}/ with its device.\nits bench bench/bench.circ.json: its ${was} the ${now} now, where it was\nDevice set to ${part}-1-${pkg}; synthesis tool vivado.\nWARNING: check the pin locations in ${part}/constraints/top.xdc — they must exist on the ${pkg.toUpperCase()} package.`);
    await fails('run_process', { project: 's7', process: 'implement', toolchain: 'silinx' }, `the Silinx toolchain has no back end for the ${part.toUpperCase()} (${fam}): AMD Vivado implements it (Synthesis Tool: Vivado, on the local server)`);
    was = now;
    dir = part;
  }
  // (the Virtex-7 is no free edition's: not a device of Silinx's, list_devices's)
  const v7 = await call('set_design_properties', { project: 's7', part: 'xc7v585t' });
  assert.equal(v7.isError, true);
});

// (#3895) the Arty S7 and the Zybo Z7 (core/boards-vivado.js): listed, an example's project on them with its XDC, a variant's device
test('#3895 the Arty S7 and the Zybo Z7: list_devices, new_project_from_example, set_design_properties with a variant; Vivado alone', async () => {
  const all = await ok('list_devices');
  assert.match(all.text, /\n {2}arty-s7: Digilent Arty S7 \(50 xc7s50csga324-1, the default; 25 xc7s25csga324-1\) \[experimental: AMD Vivado's flow\]\n {2}zybo-z7: Digilent Zybo Z7 \(20 xc7z020clg400-1, the default; 10 xc7z010clg400-1\) \[experimental: AMD Vivado's flow\]\n {2}arty-z7: Digilent Arty Z7 \(20 xc7z020clg400-1, the default; 10 xc7z010clg400-1\) \[experimental: AMD Vivado's flow\]\n/);
  assert.deepEqual(all.data.boards.filter(b => b.experimental && !/^de/.test(b.id)).map(b => b.id), ['basys3', 'nexys-a7', 'arty-a7', 'cmod-a7', 'arty-s7', 'zybo-z7', 'arty-z7', 'boolean', 'urbana']);
  const e = await ok('new_project_from_example', { name: 'a7s', example: 'blinky-fpga', board: 'arty-s7' });
  const pj = await P.readProject('a7s');
  // (no synthesis tool written: the device's, AMD Vivado, as the Basys 3's)
  assert.deepEqual([pj.device, pj.synthTool, pj.constraints], [{ family: 'spartan7', part: 'xc7s50', package: 'csga324', speed: '-1' }, undefined, 'arty_s7/constraints/top.xdc']);
  assert.ok(!/WARNING/.test(e.text), e.text);
  const xdc = fs.readFileSync(path.join(P.projectDir('a7s'), 'arty_s7/constraints/top.xdc'), 'utf8');
  assert.match(xdc, /^# XDC for top 'top' on Digilent Arty S7 \(xc7s50-1-csga324\), generated by Silinx\n/);
  assert.match(xdc, /set_property -dict \{ PACKAGE_PIN F14 IOSTANDARD LVCMOS33 \} \[get_ports \{clk\}\]\n/);
  // the Zybo Z7-10: the variant's device, the pins written again for the top's ports, Vivado's still
  const z = await ok('set_design_properties', { project: 'a7s', board: 'zybo-z7', variant: '10', update_constraints: true });
  // (the top's clock generic the board's: 125 MHz; no warning)
  // (its device's folder renamed with its board, #7410)
  assert.equal(z.text, 'Its device\'s folder arty_s7/ renamed zybo_z7/ with its board.\nits bench bench/bench.circ.json: its Digilent Arty S7 the Digilent Zybo Z7 now, where it was\nzybo_z7/src/top.vhd: CLK_HZ = 125_000_000, the Digilent Zybo Z7\'s clock and inputs (the defaults of its generics).\nDevice set to xc7z010-1-clg400 (board zybo-z7); synthesis tool vivado; zybo_z7/constraints/top.xdc written from the zybo-z7\'s pins.');
  assert.deepEqual([(await P.readProject('a7s')).device, (await P.readProject('a7s')).board], [{ family: 'zynq', part: 'xc7z010', package: 'clg400', speed: '-1' }, 'zybo-z7']);
  const zx = fs.readFileSync(path.join(P.projectDir('a7s'), 'zybo_z7/constraints/top.xdc'), 'utf8');
  assert.match(zx, /set_property -dict \{ PACKAGE_PIN K17 IOSTANDARD LVCMOS33 \} \[get_ports \{clk\}\]\n/);
  assert.doesNotMatch(zx, /CFGBVS|current_design/);
  // (#4680: the XC7Z010's programmable logic the Silinx toolchain's too, on trial: the synthesis tool Silinx taken)
  assert.equal((await ok('set_design_properties', { project: 'a7s', synth_tool: 'silinx' })).data.synthTool, 'silinx');
});

// (#6883) RealDigital's Boolean Board and Urbana: set_design_properties onto either names its part on the bench, where the
// one before was
test('#6883 set_design_properties onto the Boolean Board, then the Urbana: the bench\'s board each one\'s part', async () => {
  await ok('new_project_from_example', { name: 'rd', example: 'gates-fpga' });
  const b = await ok('set_design_properties', { project: 'rd', board: 'boolean', update_constraints: true });
  assert.equal(b.text, "WARNING: this device's constraints are XDC: boolean/constraints/gates.xdc is the project's now, boolean/constraints/gates.ucf was not converted.\n"
    // (its device's folder renamed with its board, #7410)
    + 'Its device\'s folder basys2/ renamed boolean/ with its board.\n'
    + 'its bench bench/bench.circ.json: its Digilent Basys2 the RealDigital Boolean Board now, where it was\n'
    + "Device set to xc7s50-1-csga324 (board boolean); synthesis tool vivado; boolean/constraints/gates.xdc written from the boolean's pins.");
  const u = await ok('set_design_properties', { project: 'rd', board: 'urbana', update_constraints: true });
  assert.equal(u.text, 'Its device\'s folder boolean/ renamed urbana/ with its board.\n'
    + 'its bench bench/bench.circ.json: its RealDigital Boolean Board the RealDigital Urbana now, where it was\n'
    + "Device set to xc7s50-2-csga324 (board urbana); synthesis tool vivado; urbana/constraints/gates.xdc written from the urbana's pins.");
});

// (#6635) the Arty A7: list_devices with its two variants, new_project on it (its -35, the default), an example on its -100
// (its pins), set_design_properties to the other variant; built by the Silinx toolchain, no warning (its .bit compressed,
// Digilent's BITSTREAM.GENERAL.COMPRESS)
test('#6635 the Arty A7: list_devices, new_project, new_project_from_example and set_design_properties with a variant; run_process with the Silinx toolchain to its .bit, no warning', async () => {
  const all = await ok('list_devices');
  assert.deepEqual(all.data.boards.find(b => b.id === 'arty-a7'), { id: 'arty-a7', name: 'Digilent Arty A7', device: 'xc7a35tcsg324-1', experimental: true,
    variants: [{ id: '35', label: 'Arty A7-35 (XC7A35T)', device: 'xc7a35tcsg324-1', default: true }, { id: '100', label: 'Arty A7-100 (XC7A100T)', device: 'xc7a100tcsg324-1' }] });
  const e = await ok('new_project', { name: 'aa7', board: 'arty-a7' });
  assert.match(e.text, /^Empty project 'aa7' made: arty-a7 \(xc7a35tcsg324-1\)\. /);
  assert.deepEqual([(await P.readProject('aa7')).device, (await P.readProject('aa7')).constraints], [{ family: 'artix7', part: 'xc7a35t', package: 'csg324', speed: '-1' }, 'arty_a7/constraints/top.xdc']);
  const x = await ok('new_project_from_example', { name: 'aa7s', example: 'stopwatch-fpga', board: 'arty-a7', variant: '100' });
  assert.ok(!/WARNING/.test(x.text), x.text);
  const pj = await P.readProject('aa7s');
  assert.deepEqual([pj.device, pj.board], [{ family: 'artix7', part: 'xc7a100t', package: 'csg324', speed: '-1' }, 'arty-a7']);
  const xdc = fs.readFileSync(path.join(P.projectDir('aa7s'), 'arty_a7/constraints/top.xdc'), 'utf8');
  assert.match(xdc, /^# XDC for top 'stopwatch' on Digilent Arty A7 \(xc7a100t-1-csg324\), generated by Silinx\n/);
  // (its clock, LD4, BTN0, the LEDs past LD7 on its Pmod JA; Digilent's configuration properties. The display by direction
  // whole on its Pmods, never on the RGB LEDs, as the interface's: #6660)
  for (const [pin, port] of [['E3', 'clk'], ['H5', 'led\\[0\\]'], ['T10', 'led\\[3\\]'], ['D9', 'btn\\[0\\]'], ['A8', 'sw\\[0\\]'], ['G13', 'led\\[4\\]'], ['D12', 'led\\[7\\]']]) {
    assert.match(xdc, new RegExp(`set_property -dict \\{ PACKAGE_PIN ${pin} IOSTANDARD LVCMOS33 \\} \\[get_ports \\{${port}\\}\\]\\n`), `${pin} ${port}`);
  }
  assert.match(xdc, /\nset_property CFGBVS VCCO \[current_design\]\n/);
  // the -35: the variant's device, its pins the same
  const v = await ok('set_design_properties', { project: 'aa7s', board: 'arty-a7', variant: '35' });
  assert.match(v.text, /Device set to xc7a35t-1-csg324 \(board arty-a7\)/);
  assert.deepEqual((await P.readProject('aa7s')).device, { family: 'artix7', part: 'xc7a35t', package: 'csg324', speed: '-1' });
  const r = await ok('run_process', { project: 'aa7s', process: 'bitstream', toolchain: 'silinx' });
  assert.deepEqual([r.data.toolchain, r.data.ok, r.data.errors, r.data.warnings], ['silinx', true, [], []]);
  assert.ok(r.data.log.some(l => /^Bitstream: build\/stopwatch\.bit \(\d+ bytes, compressed, from nextpnr's FASM on Project X-Ray's database\)$/.test(l)), r.data.log.join('\n'));
});

// (#4682) the Arty Z7: an example's project on its Z7-10, its pins the board's (an XDC with no configuration property), built by
// the Silinx toolchain to its .bit (its PL: no processing system), no warning
test('#4682 the Arty Z7: new_project_from_example on its Z7-10, its XDC; run_process with the Silinx toolchain to its .bit, no warning', async () => {
  const e = await ok('new_project_from_example', { name: 'az7', example: 'blinky-fpga', board: 'arty-z7', variant: '10' });
  assert.ok(!/WARNING/.test(e.text), e.text);
  const pj = await P.readProject('az7');
  // (the variant's device; the variant itself not kept, as the Zybo Z7's)
  assert.deepEqual([pj.device, pj.board, pj.constraints], [{ family: 'zynq', part: 'xc7z010', package: 'clg400', speed: '-1' }, 'arty-z7', 'arty_z7/constraints/top.xdc']);
  const xdc = fs.readFileSync(path.join(P.projectDir('az7'), 'arty_z7/constraints/top.xdc'), 'utf8');
  assert.match(xdc, /^# XDC for top 'top' on Digilent Arty Z7 \(xc7z010-1-clg400\), generated by Silinx\n/);
  assert.match(xdc, /set_property -dict \{ PACKAGE_PIN H16 IOSTANDARD LVCMOS33 \} \[get_ports \{clk\}\]\n/);
  assert.match(xdc, /set_property -dict \{ PACKAGE_PIN R14 IOSTANDARD LVCMOS33 \} \[get_ports \{led\[0\]\}\]\n/);
  assert.doesNotMatch(xdc, /CFGBVS|CONFIG_VOLTAGE|current_design/);
  const r = await ok('run_process', { project: 'az7', process: 'bitstream', toolchain: 'silinx' });
  assert.deepEqual([r.data.toolchain, r.data.ok, r.data.errors, r.data.warnings], ['silinx', true, [], []]);
  assert.ok(r.data.log.some(l => /^Bitstream: build\/top\.bit \(\d+ bytes, from nextpnr's FASM on Project X-Ray's database\)$/.test(l)), r.data.log.join('\n'));
  const map = await ok('get_report', { project: 'az7', report: 'map' });
  assert.match(map.text, /\n {2}Number of bonded IOBs: 27 out of 100 27%\n/);
});

// (#6636) the Cmod A7: its two variants in list_devices; an empty project on its -15T (AMD Vivado's alone); an example's on its
// -35T, its pins the board's (its DIP pins for what it lacks), its clock generic 12 MHz; set_design_properties to the -15T
test('#6636 the Cmod A7: list_devices, new_project on its -15T, new_project_from_example on its -35T, set_design_properties with a variant', async () => {
  const all = await ok('list_devices');
  assert.match(all.text, /\n {2}cmod-a7: Digilent Cmod A7 \(35 xc7a35tcpg236-1, the default; 15 xc7a15tcpg236-1\) \[experimental: AMD Vivado's flow\]\n/);
  assert.deepEqual(all.data.boards.find(b => b.id === 'cmod-a7').variants.map(v => [v.id, v.device]), [['35', 'xc7a35tcpg236-1'], ['15', 'xc7a15tcpg236-1']]);
  await ok('new_project', { name: 'cm15', board: 'cmod-a7', variant: '15' });
  const e15 = await P.readProject('cm15');
  assert.deepEqual([e15.device, e15.board, e15.constraints], [{ family: 'artix7', part: 'xc7a15t', package: 'cpg236', speed: '-1' }, 'cmod-a7', 'cmod_a7/constraints/top.xdc']);
  const e = await ok('new_project_from_example', { name: 'cm35', example: 'blinky-fpga', board: 'cmod-a7' });
  assert.ok(!/WARNING/.test(e.text), e.text);
  const pj = await P.readProject('cm35');
  assert.deepEqual([pj.device, pj.board], [{ family: 'artix7', part: 'xc7a35t', package: 'cpg236', speed: '-1' }, 'cmod-a7']);
  const xdc = fs.readFileSync(path.join(P.projectDir('cm35'), 'cmod_a7/constraints/top.xdc'), 'utf8');
  assert.match(xdc, /^# XDC for top 'top' on Digilent Cmod A7 \(xc7a35t-1-cpg236\), generated by Silinx\n/);
  assert.match(xdc, /set_property -dict \{ PACKAGE_PIN L17 IOSTANDARD LVCMOS33 \} \[get_ports \{clk\}\]\n/);
  assert.match(xdc, /\ncreate_clock -add -name clk -period 83\.330 -waveform \{0\.000 41\.665\} \[get_ports \{clk\}\]\n/);
  // (the display whole on its DIP pins, none on its RGB LED, #6660)
  assert.match(xdc, /set_property -dict \{ PACKAGE_PIN J1 IOSTANDARD LVCMOS33 \} \[get_ports \{seg\[0\]\}\]\n/);
  assert.doesNotMatch(xdc, /PACKAGE_PIN (C17|B16|B17) /);
  assert.match(xdc, /set_property -dict \{ PACKAGE_PIN A17 IOSTANDARD LVCMOS33 \} \[get_ports \{led\[0\]\}\]\n/);
  // (the -15T: the variant's device, the pins written again, the board's 12 MHz clock in the top's generic)
  const v = await ok('set_design_properties', { project: 'cm35', board: 'cmod-a7', variant: '15', update_constraints: true });
  // (its clock generic already the board's, set when the example was made: 12 MHz)
  assert.equal(v.text, 'its bench bench/bench.circ.json: its Digilent Cmod A7 the 15 variant now\nDevice set to xc7a15t-1-cpg236 (board cmod-a7); synthesis tool vivado; cmod_a7/constraints/top.xdc written from the cmod-a7\'s pins.');
  assert.match(fs.readFileSync(path.join(P.projectDir('cm35'), 'cmod_a7/src/top.vhd'), 'utf8'), /CLK_HZ\s*:\s*\w+\s*:=\s*12_000_000/);
  assert.deepEqual((await P.readProject('cm35')).device, { family: 'artix7', part: 'xc7a15t', package: 'cpg236', speed: '-1' });
});

// (#6643) RealDigital's Boolean Board and Urbana (core/boards-vivado.js): listed, an example's project on the Urbana (its
// -2, its 2.5 V bank's switches and display), set_design_properties to the Boolean; Vivado's alone (no XC7S50 in the
// Silinx toolchain yet, #6842)
// (#6842: their XC7S50 the Silinx toolchain's too, its synthesis tool taken, run_process to the .bit with no warning)
test('#6643 the Boolean and the Urbana: list_devices, new_project_from_example, set_design_properties; run_process with the Silinx toolchain to its .bit, no warning', async () => {
  const all = await ok('list_devices');
  assert.match(all.text, /\n {2}boolean: RealDigital Boolean Board \(xc7s50csga324-1\) \[experimental: AMD Vivado's flow\]\n {2}urbana: RealDigital Urbana \(xc7s50csga324-2\) \[experimental: AMD Vivado's flow\]\n/);
  assert.deepEqual(all.data.boards.filter(b => ['boolean', 'urbana'].includes(b.id)), [{ id: 'boolean', name: 'RealDigital Boolean Board', device: 'xc7s50csga324-1', experimental: true, variants: [] },
    { id: 'urbana', name: 'RealDigital Urbana', device: 'xc7s50csga324-2', experimental: true, variants: [] }]);
  const e = await ok('new_project_from_example', { name: 'urb', example: 'stopwatch-fpga', board: 'urbana' });
  assert.ok(!/WARNING/.test(e.text), e.text);
  const pj = await P.readProject('urb');
  assert.deepEqual([pj.device, pj.board, pj.synthTool, pj.constraints], [{ family: 'spartan7', part: 'xc7s50', package: 'csga324', speed: '-2' }, 'urbana', undefined, 'urbana/constraints/top.xdc']);
  const xdc = fs.readFileSync(path.join(P.projectDir('urb'), 'urbana/constraints/top.xdc'), 'utf8');
  assert.match(xdc, /^# XDC for top 'stopwatch' on RealDigital Urbana \(xc7s50-2-csga324\), generated by Silinx\n/);
  // (its clock; its display on DISP1 and its button at 2.5 V; its configuration the XDC's)
  for (const [pin, std, port] of [['N15', 33, 'clk'], ['G6', 25, 'an\\[0\\]'], ['E6', 25, 'seg\\[0\\]'], ['B5', 25, 'dp'], ['J2', 25, 'btn\\[0\\]'], ['G1', 25, 'sw\\[0\\]']]) {
    assert.match(xdc, new RegExp(`set_property -dict \\{ PACKAGE_PIN ${pin} IOSTANDARD LVCMOS${std} \\} \\[get_ports \\{${port}\\}\\]\\n`), `${pin} ${port}`);
  }
  assert.match(xdc, /\ncreate_clock -add -name clk -period 10\.000 -waveform \{0\.000 5\.000\} \[get_ports \{clk\}\]\n/);
  assert.match(xdc, /\nset_property BITSTREAM\.CONFIG\.SPI_BUSWIDTH 4 \[current_design\]\n/);
  // the Boolean: its -1, the pins written again (its 100 MHz clock: the generic as it was)
  const b = await ok('set_design_properties', { project: 'urb', board: 'boolean', update_constraints: true });
  assert.equal(b.text, 'Its device\'s folder urbana/ renamed boolean/ with its board.\n'   // (#7410)
    + 'its bench bench/bench.circ.json: its RealDigital Urbana the RealDigital Boolean Board now, where it was\n'   // (its part, #6883)
    + 'Device set to xc7s50-1-csga324 (board boolean); synthesis tool vivado; boolean/constraints/top.xdc written from the boolean\'s pins.');
  const bx = fs.readFileSync(path.join(P.projectDir('urb'), 'boolean/constraints/top.xdc'), 'utf8');
  assert.match(bx, /set_property -dict \{ PACKAGE_PIN D5 IOSTANDARD LVCMOS33 \} \[get_ports \{an\[0\]\}\]\n/);
  assert.doesNotMatch(bx, /LVCMOS25|SPI_BUSWIDTH/);
  // run_process: Vivado's by default (not trusted: Vivado's refusal); the Silinx toolchain's to the .bit, no warning (#6842)
  await fails('run_process', { project: 'urb', process: 'synthesize' }, 'project \'urb\' was made through the MCP server (by an assistant): AMD Vivado runs only once you trust it (Trust Project, in the console when the project opens)');
  assert.equal((await ok('set_design_properties', { project: 'urb', synth_tool: 'silinx' })).data.synthTool, 'silinx');
  const r = await ok('run_process', { project: 'urb', process: 'bitstream', toolchain: 'silinx' });
  assert.deepEqual([r.data.toolchain, r.data.ok, r.data.errors, r.data.warnings], ['silinx', true, [], []]);
  assert.ok(r.data.log.some(l => /^Bitstream: build\/stopwatch\.bit \(\d+ bytes, (compressed, )?from nextpnr's FASM on Project X-Ray's database\)$/.test(l)), r.data.log.join('\n'));
});
