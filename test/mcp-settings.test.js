// The MCP server's tools of a project's settings (#2674, server/mcp-settings.js): list_devices, set_design_properties
// (Design Properties: a board and its variant, a device, the synthesis tool; the new device checked against the
// design, the constraints of its format, Update Constraints from a board's pins) and set_process_properties, on
// the examples; every result's text, its warnings included, and the errors.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';


let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-settings-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true); assert.equal(r.text, `${name}: ${message}`); };

test('list_devices: the boards with their variants, the devices by family', async () => {
  const all = await ok('list_devices');
  const basys2 = all.data.boards.find(b => b.id === 'basys2');
  assert.deepEqual(basys2.variants, [
    { id: '100', label: 'Basys2-100 (XC3S100E)', device: 'xc3s100ecp132-4' },
    { id: '250', label: 'Basys2-250 (XC3S250E)', device: 'xc3s250ecp132-4', default: true }]);
  assert.match(all.text, /^Boards:\n {2}s3e-starter: /);
  assert.match(all.text, /\n {2}nexys2: Digilent Nexys2 \(500 xc3s500efg320-4, the default; 1200 xc3s1200efg320-4\)\n/);
  assert.ok(all.data.families.some(f => f.id === 'spartan6') && all.data.families.some(f => f.id === 'ice40'));
  const s3e = await ok('list_devices', { family: 'spartan3e' });
  assert.equal(s3e.data.boards, undefined);
  assert.deepEqual(s3e.data.families.map(f => f.id), ['spartan3e']);
  assert.deepEqual(s3e.data.families[0].parts.find(p => p.part === 'xc3s250e').packages.cp132, ['-4', '-5']);
  assert.match(s3e.text, /^Devices:\n {2}Spartan-3E \(spartan3e\):\n {4}xc3s100e: vq100 -4 -5, cp132 -4 -5, tq144 -4 -5\n/);
  const r = await call('list_devices', { family: 'nosuch' });
  assert.equal(r.isError, true);
  assert.match(r.text, /^list_devices: unknown family 'nosuch' \(spartan3, spartan3e, .*, ice40, ecp5, gowin, gatemate, machxo2, machxo3, crosslinknx, certusnx, max10, cyclone4e, cyclone5\)$/);
});

test('set_design_properties: another board and its variant, its pins written into the constraints', async () => {
  await ok('new_project_from_example', { name: 'b1', example: 'blinky-fpga' });
  const r = await ok('set_design_properties', { project: 'b1', board: 'nexys2', variant: '1200', update_constraints: true });
  assert.equal(r.text, 'Its device\'s folder basys2/ renamed nexys2/ with its board.\nits bench bench.circ.json: its Digilent Basys2 the Digilent Nexys2 now, where it was\nDevice set to xc3s1200e-4-fg320 (board nexys2); synthesis tool its device\'s default; nexys2/constraints/top.ucf written from the nexys2\'s pins.');
  assert.deepEqual(r.data.warnings, []);
  const pj = await P.readProject('b1');
  assert.equal(pj.board, 'nexys2');
  assert.deepEqual(pj.device, { family: 'spartan3e', part: 'xc3s1200e', package: 'fg320', speed: '-4' });
  // the Nexys2's clock pin, B8, in the constraints file
  assert.match(fs.readFileSync(path.join(P.projectDir('b1'), 'nexys2/constraints/top.ucf'), 'utf8'), /NET "clk"\s+LOC\s*=\s*"?B8"?/i);
  // the board's default variant; its constraints kept, the Nexys2's: their ports on the Basys2's parts of another kind said (#8356)
  const d = await ok('set_design_properties', { project: 'b1', board: 'basys2' });
  const kept = 'WARNING: basys2/constraints/top.ucf puts 3 port(s) on parts of the Digilent Basys2 of another kind: led<0> on J14, its VGA_HSYNC, not an LED; led<3> on K14, its AN3, not an LED; seg<4> on G14, its VGA_GREEN2, not a display\'s segment: its pins are another board\'s (Update Constraints, or I/O Pin Planning)';
  assert.equal(d.text, `Its device's folder nexys2/ renamed basys2/ with its board.\nits bench bench.circ.json: its Digilent Nexys2 the Digilent Basys2 now, where it was\nDevice set to xc3s250e-4-cp132 (board basys2); synthesis tool its device's default.\n${kept}`);
  assert.deepEqual(d.data.warnings, [kept]);
});

test('set_design_properties: a device with no board, the pins to check; the synthesis tool', async () => {
  await ok('new_project_from_example', { name: 'b2', example: 'blinky-fpga' });
  const r = await ok('set_design_properties', { project: 'b2', board: 'none', part: 'xc3s100e', package: 'vq100', speed: '-4', synth_tool: 'silinx' });
  // (the warning after the device, as the interface's console says them)
  assert.equal(r.text, 'Its device\'s folder basys2/ renamed xc3s100e/ with its device.\nits bench bench.circ.json: its Digilent Basys2 the XC3S100E VQ100 now, where it was\nDevice set to xc3s100e-4-vq100; synthesis tool silinx.\nWARNING: check the pin locations in xc3s100e/constraints/top.ucf — they must exist on the VQ100 package.');
  assert.deepEqual(r.data.warnings, ['WARNING: check the pin locations in xc3s100e/constraints/top.ucf — they must exist on the VQ100 package.']);
  assert.equal((await P.readProject('b2')).board, null);
  // a speed grade without its '-'; the package and speed kept when only one changes
  const s = await ok('set_design_properties', { project: 'b2', speed: '5' });
  assert.equal(s.text, 'Device set to xc3s100e-5-vq100; synthesis tool silinx.');
  // the synthesis tool alone: the device as it was, no warning
  const t = await ok('set_design_properties', { project: 'b2', synth_tool: 'silinx' });
  assert.equal(t.text, 'Device set to xc3s100e-5-vq100; synthesis tool silinx.');
});

test('set_design_properties: an iCE40, its constraints a PCF, the Silinx toolchain only', async () => {
  await ok('new_project_from_example', { name: 'b3', example: 'blinky-fpga' });
  const r = await ok('set_design_properties', { project: 'b3', board: 'none', part: 'ice40hx1k', package: 'vq100' });
  assert.equal(r.text, 'WARNING: this device\'s constraints are PCF: ice40hx1k/constraints/top.pcf is the project\'s now, ice40hx1k/constraints/top.ucf was not converted.\nIts device\'s folder basys2/ renamed ice40hx1k/ with its device.\nits bench bench.circ.json: its Digilent Basys2 the ICE40HX1K VQ100 now, where it was\nDevice set to ice40hx1k-vq100; synthesis tool silinx.');
  const pj = await P.readProject('b3');
  assert.equal(pj.constraints, 'ice40hx1k/constraints/top.pcf');
  assert.equal(pj.synthTool, 'silinx');
  // (XST no more, #6940: no synthesis tool of the schema's)
  await fails('set_design_properties', { project: 'b3', synth_tool: 'xst' }, 'synth_tool: one of silinx, vivado, quartus');
});

test('set_design_properties: a new device checked against the design (its I/O pads), the warnings of Design Properties', async () => {
  await ok('new_project', { name: 'wide', board: 'basys2' });
  await ok('write_file', { project: 'wide', path: 'basys2/src/top.v', text: 'module top(input [79:0] a, output [7:0] y);\n  assign y = a[7:0] ^ a[79:72];\nendmodule\n' });
  await ok('set_top', { project: 'wide', top: 'top' });
  const r = await ok('set_design_properties', { project: 'wide', board: 'none', part: 'ice40hx1k', package: 'vq100' });
  // (an empty project has no constraints file yet: none to convert)
  assert.equal(r.text, 'WARNING: ICE40HX1K: 88 I/O pads needed, the ICE40HX1K has 72.\nIts device\'s folder basys2/ renamed ice40hx1k/ with its device.\nits bench bench.circ.json: its Digilent Basys2 the ICE40HX1K VQ100 now, where it was\nDevice set to ice40hx1k-vq100; synthesis tool silinx.');
});

test('set_design_properties: the errors', async () => {
  await ok('new_project_from_example', { name: 'b4', example: 'gates-fpga' });
  await fails('set_design_properties', { project: 'b4' }, 'give board, part, package, speed, toolchain (synth_tool) or preferred_language');
  await fails('set_design_properties', { project: 'b4', board: 'basys2', part: 'xc3s100e' }, 'give a board or a device (part, package, speed), not both: a board\'s device is its own');
  await fails('set_design_properties', { project: 'b4', part: 'xc3s100e' }, 'the project\'s device is its board\'s (basys2): give board none to choose a device');
  await fails('set_design_properties', { project: 'b4', board: 'nosuch' }, 'unknown board \'nosuch\' (list_devices)');
  await fails('set_design_properties', { project: 'b4', board: 'basys2', variant: '500' }, 'the Digilent Basys2 has no variant \'500\'');
  await fails('set_design_properties', { project: 'b4', board: 'none', part: 'xc3s500e' }, 'package: the XC3S500E has vq100, cp132, pq208, ft256, fg320');
  await fails('set_design_properties', { project: 'b4', board: 'none', part: 'xc3s500e', package: 'cp132' }, 'speed: the XC3S500E has -4, -5');
  await fails('set_design_properties', { project: 'b4', board: 'none', part: 'xc9999' }, 'unknown part \'xc9999\' (list_devices)');
  await fails('set_design_properties', { project: 'b4', board: 'none', part: 'xc3s250e', package: 'fg320', speed: '-4' }, 'xc3s250e is not available in package \'fg320\' (valid: vq100, cp132, tq144, pq208, ft256) (list_devices)');
  await fails('set_design_properties', { project: 'b4', board: 'nexys2', update_constraints: true, synth_tool: 'silinx', variant: '9' }, 'the Digilent Nexys2 has no variant \'9\'');
  await fails('set_design_properties', { project: 'b4', synth_tool: 'silinx', update_constraints: true }, 'update_constraints: the board did not change');
  await fails('set_design_properties', { project: 'nosuch', synth_tool: 'silinx' }, 'no project \'nosuch\' in the workspace');
  // nothing changed by a failed call
  assert.deepEqual((await P.readProject('b4')).device, { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' });
});

test('set_process_properties: the Optimization, the start-up clock; no place and route engine (#2137: nextpnr, the one engine)', async () => {
  await ok('new_project_from_example', { name: 'p1', example: 'gates-fpga' });
  // (a project saved by an earlier version with an engine, #2136: dropped on the next change)
  await P.updateProject('p1', p => ({ ...p, impl: { ...(p.impl || {}), engine: 'silinx' } }));
  const r = await ok('set_process_properties', { project: 'p1', optimization: 'area', startup_clock: 'cclk' });
  assert.equal(r.text, 'p1: Optimization area, FPGA start-up clock cclk.');
  assert.deepEqual(r.data, { project: 'p1', optimization: 'area', startupClock: 'cclk' });
  assert.deepEqual((await P.readProject('p1')).impl, { optMode: 'Area', optLevel: 2, startupClk: 'CCLK' });
  // one at a time: the others kept
  const s = await ok('set_process_properties', { project: 'p1', optimization: 'speed' });
  assert.equal(s.text, 'p1: Optimization speed, FPGA start-up clock cclk.');
  assert.deepEqual((await P.readProject('p1')).impl, { optMode: 'Speed', optLevel: 2, startupClk: 'CCLK' });
  const f = await ok('set_process_properties', { project: 'p1', optimization: 'fast', startup_clock: 'jtag' });
  assert.equal(f.text, 'p1: Optimization fast, FPGA start-up clock jtag.');
  await fails('set_process_properties', { project: 'p1' }, 'give optimization, startup_clock, s6_map, xc7_seeds, programmer_tool, cable, try_nodes or emulator');
  await fails('set_process_properties', { project: 'p1', optimization: 'tiny' }, 'optimization: one of fast, area, speed, maximum');
  await fails('set_process_properties', { project: 'p1', startup_clock: 'JtagClk' }, 'startup_clock: one of jtag, cclk, user');
  await fails('set_process_properties', { project: 'p1', pr_engine: 'silinx' }, 'unknown pr_engine');
});

// (#4828) a new project's Optimization: Fast (Speed, Normal), as its Process Properties and its .xise say; a project from an
// example keeps the example's; one stored with none reads as Fast (made before the Optimization)
test('#4828 new_project: the Optimization Fast; new_project_from_example the example\'s; a project with none stored Fast', async () => {
  const n = await ok('new_project', { name: 'nf', board: 'basys2' });
  assert.equal(n.text, "Empty project 'nf' made: basys2 (xc3s250ecp132-4). Write its sources with write_file in basys2/src/, then set_top. It is untrusted, as every project an assistant makes: AMD Vivado, Intel Quartus Prime and programming a board or a PROM wait until the user trusts it in the interface (Trust Project); the Silinx toolchain runs.");
  assert.deepEqual((await P.readProject('nf')).impl, { optMode: 'Speed', optLevel: 1, startupClk: 'JtagClk' });
  const c = await ok('set_process_properties', { project: 'nf', startup_clock: 'jtag' });
  assert.equal(c.text, 'nf: Optimization fast, FPGA start-up clock jtag.');
  const { exportXise } = await import('../core/xise.js');
  const xise = exportXise(await P.readProject('nf'), { sources: {} });
  assert.match(xise, /xil_pn:name="Optimization Goal" xil_pn:value="Speed"/);
  assert.match(xise, /xil_pn:name="Optimization Effort" xil_pn:value="Normal"/);
  // a project from an example: the example's setting; a stored one kept
  await ok('new_project_from_example', { name: 'nx', example: 'blinky-fpga' });
  assert.deepEqual((await P.readProject('nx')).impl, JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../examples/blinky-fpga/silinx.json'), 'utf8')).impl);
  await P.updateProject('nx', p => ({ ...p, impl: { optMode: 'Area', optLevel: 2, startupClk: 'JtagClk' } }));
  assert.equal((await ok('set_process_properties', { project: 'nx', startup_clock: 'jtag' })).text, 'nx: Optimization area, FPGA start-up clock jtag.');
  // a project stored with none (made before the Optimization): Fast, as before
  await P.updateProject('nx', p => ({ ...p, impl: {} }));
  assert.equal((await ok('set_process_properties', { project: 'nx', startup_clock: 'jtag' })).text, 'nx: Optimization fast, FPGA start-up clock jtag.');
});

// (#3710) a board change: the top's generics CLK_HZ, BTN_LOW and SW_LOW the new board's (the clock example: on the
// Mimas V2, 100 MHz and its active-low inputs), said in the text and in the data, as the dialog does; back to the
// Basys2, its values again; a board with the same values (Nexys2: 50 MHz, active high), nothing written or said; the
// Mimas V2's display enables active low as the Basys2's: AN_LOW kept (#3884)
test('#3710 set_design_properties: another board, its clock and inputs\' levels as the top\'s generics', async () => {
  await ok('new_project_from_example', { name: 'clk3710', example: 'clock-fpga' });
  // (its device's folder renamed with its board, #7410: basys2/, mimas_v2/, basys2/ again)
  const file = (dir) => fs.readFileSync(path.join(P.projectDir('clk3710'), `${dir}/src/digital_clock.v`), 'utf8');
  const params = () => file('mimas_v2').split('\n').filter(l => /parameter (CLK_HZ|BTN_LOW|SW_LOW|AN_LOW) /.test(l)).map(l => l.trim().replace(/\s*\/\/.*$/, ''));
  const r = await ok('set_design_properties', { project: 'clk3710', board: 'mimas-v2', update_constraints: true });
  assert.equal(r.text.split('\n')[0], 'Its device\'s folder basys2/ renamed mimas_v2/ with its board.');
  assert.ok(r.text.split('\n').includes('mimas_v2/src/digital_clock.v: CLK_HZ = 100000000, BTN_LOW = 1, SW_LOW = 1, the Numato Mimas V2\'s clock and inputs (the defaults of its generics).'), r.text);
  assert.deepEqual(r.data.generics, { file: 'mimas_v2/src/digital_clock.v', CLK_HZ: 100_000_000, BTN_LOW: true, SW_LOW: true });
  assert.deepEqual(params(), ['parameter CLK_HZ  = 100000000,', 'parameter BTN_LOW = 1,', 'parameter SW_LOW  = 1,', 'parameter AN_LOW  = 1']);
  const back = await ok('set_design_properties', { project: 'clk3710', board: 'basys2' });
  assert.equal(back.text.split('\n')[0], 'Its device\'s folder mimas_v2/ renamed basys2/ with its board.');
  assert.deepEqual(back.data.generics, { file: 'basys2/src/digital_clock.v', CLK_HZ: 50_000_000, BTN_LOW: false, SW_LOW: false });
  assert.equal(file('basys2'), fs.readFileSync(path.join(P.EXAMPLES_DIR, 'clock-fpga', 'src/digital_clock.v'), 'utf8'));
  const same = await ok('set_design_properties', { project: 'clk3710', board: 'nexys2' });
  assert.equal(same.data.generics, null);
  assert.ok(!/the defaults of its generics/.test(same.text), same.text);
});

test('#6147 the Preferred Language VHDL-93, VHDL-2008 or Verilog: new_project\'s, set_design_properties\'; the old vhdl read as VHDL-93; ISE\'s VHDL Source Analysis Standard', async () => {
  const n = await ok('new_project', { name: 'v8', board: 'basys2', language: 'vhdl-2008' });
  assert.deepEqual([n.data.preferredLanguage, n.data.language], ['vhdl', 'vhdl-2008']);
  assert.deepEqual([(await P.readProject('v8')).preferredLanguage, (await P.readProject('v8')).vhdlStandard], ['vhdl', '2008']);
  const { exportXise, importXise } = await import('../core/xise.js');
  const xise = exportXise(await P.readProject('v8'), { sources: {} });
  assert.match(xise, /xil_pn:name="VHDL Source Analysis Standard" xil_pn:value="VHDL-200X"/);
  assert.equal(importXise(xise).vhdlStandard, '2008');
  // (VHDL-2008 to VHDL-93: the same HDL, no drawing made again; the standard gone, ISE's default written for none)
  const r = await ok('set_design_properties', { project: 'v8', preferred_language: 'vhdl-93' });
  assert.match(r.text, /^Preferred Language: VHDL-93\.\nDevice set to /m);
  assert.deepEqual([r.data.preferredLanguage, r.data.language], ['vhdl', 'vhdl-93']);
  assert.equal('vhdlStandard' in await P.readProject('v8'), false);
  const x93 = exportXise(await P.readProject('v8'), { sources: {} });
  assert.doesNotMatch(x93, /VHDL Source Analysis Standard/);
  assert.equal(importXise(x93).vhdlStandard, undefined);
  // (the old value: VHDL-93, nothing changed then; Verilog; back to VHDL-2008)
  assert.doesNotMatch((await ok('set_design_properties', { project: 'v8', preferred_language: 'vhdl' })).text, /Preferred Language/);
  assert.match((await ok('set_design_properties', { project: 'v8', preferred_language: 'verilog' })).text, /^Preferred Language: Verilog\.$/m);
  assert.equal((await ok('set_design_properties', { project: 'v8', preferred_language: 'vhdl-2008' })).data.language, 'vhdl-2008');
  assert.deepEqual([(await P.readProject('v8')).preferredLanguage, (await P.readProject('v8')).vhdlStandard], ['vhdl', '2008']);
  // (new_project's old vhdl: VHDL-93)
  assert.equal((await ok('new_project', { name: 'v3', board: 'basys2', language: 'vhdl' })).data.language, 'vhdl-93');
  assert.equal('vhdlStandard' in await P.readProject('v3'), false);
  await fails('set_design_properties', { project: 'v8', preferred_language: 'vhdl-2019' }, 'preferred_language: one of vhdl-93, vhdl-2008, verilog, systemverilog, vhdl');
});

test('#6416 the default Preferred Language VHDL-93: new_project with none, a project with no preferredLanguage, a Verilog example kept Verilog', async () => {
  await ok('new_project', { name: 'd6416', board: 'basys2' });
  const pj = await P.readProject('d6416');
  assert.deepEqual([pj.preferredLanguage, 'vhdlStandard' in pj], ['vhdl', false]);
  // (a project of before, none written: VHDL-93 read)
  await P.updateProject('d6416', p => { const q = { ...p }; delete q.preferredLanguage; return q; });
  const r = await ok('set_design_properties', { project: 'd6416', board: 'nexys2' });
  assert.deepEqual([r.data.preferredLanguage, r.data.language, r.data.warnings], ['vhdl', 'vhdl-93', []]);
  assert.doesNotMatch(r.text, /Preferred Language/);
  // (no language given: the example's own, #6270; one given kept, #7930: test/mcp-example-language.test.js)
  await ok('new_project_from_example', { name: 'c6416', example: 'clock-fpga' });
  assert.equal((await P.readProject('c6416')).preferredLanguage, 'verilog');
  // (a Digital Logic project: the default too)
  await ok('new_project', { name: 'l6416', start: 'circuit' });
  assert.equal((await P.readProject('l6416')).preferredLanguage, 'vhdl');
});

test('#6267 regression: a processor board\'s project and a multi-device project take no board, device or Preferred Language (Design Properties shows none): refused, nothing changed', async () => {
  const UNO = 'the project \'uno6267\' is a processor board\'s (Arduino Uno): its board and language are its device\'s, its part\'s on its bench (edit_circuit)';
  const SYS = 'the project \'sys6267\' has several devices on its bench: each names its board and language, its part on the bench (edit_circuit)';
  await ok('new_project', { name: 'uno6267', board: 'arduino-uno' });
  const before = await P.readProject('uno6267');
  await fails('set_design_properties', { project: 'uno6267', board: 'basys2' }, UNO);
  await fails('set_design_properties', { project: 'uno6267', preferred_language: 'verilog' }, UNO);
  assert.deepEqual(await P.readProject('uno6267'), before);
  // (two devices on its bench: a multi-device project, #7925; its empty bench alone a circuit)
  await ok('new_project', { name: 'sys6267', start: 'multi' });
  await ok('edit_circuit', { project: 'sys6267', path: 'bench.circ.json', operations: [{ op: 'add', type: 'fpga-basys2', at: [0, 0] }, { op: 'add', type: 'arduino-uno', at: [0, 120] }] });
  const sys = await P.readProject('sys6267');
  await fails('set_design_properties', { project: 'sys6267', board: 'basys2' }, SYS);
  await fails('set_design_properties', { project: 'sys6267', part: 'xc3s250e', synth_tool: 'silinx' }, SYS);
  assert.deepEqual(await P.readProject('sys6267'), sys);
});
