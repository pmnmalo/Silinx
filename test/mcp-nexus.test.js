// The MCP server on the Lattice Nexus (#9212, #2674: what the interface does): list_devices lists the CrossLink-NX and the
// Certus-NX, their parts and packages, and the CrossLink-NX Evaluation Board; set_design_properties makes the constraints a
// PDC from the board's pins (its clock the examples' CLK_HZ, its own LEDs, switches and buttons first, active low), a bare
// Certus-NX, refuses a package the part has not; run_process builds the .bit through nextpnr-nexus and prjoxide, and
// get_report gives its reports; its Post-Synthesis model made and simulated, no Post-Place & Route one, no power step, no clock wizard; every result's text.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-nexus-'); });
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

test('#9212 list_devices: the CrossLink-NX and the Certus-NX, their parts and packages; the CrossLink-NX Evaluation Board and its + VGA', async () => {
  const all = await ok('list_devices');
  assert.deepEqual(all.data.boards.filter(b => /^crosslink/.test(b.id)).map(b => [b.id, b.device, b.variants]),
    [['crosslink-nx-evn', 'lifcl-40bg400-9', []], ['crosslink-nx-evn-vga', 'lifcl-40bg400-9', []]]);
  assert.match(all.text, /\n {2}crosslink-nx-evn: Lattice CrossLink-NX Evaluation Board \(lifcl-40bg400-9\)\n {2}crosslink-nx-evn-vga: Lattice CrossLink-NX Evaluation Board \+ VGA \(lifcl-40bg400-9\)\n/);
  assert.equal((await ok('list_devices', { family: 'crosslinknx' })).text, 'Devices:\n  CrossLink-NX (crosslinknx):\n'
    + '    lifcl-17: mg121 -7 -8 -9, uwg72 -7 -8 -9, sg72 -7 -8 -9, bg256 -7 -8 -9\n    lifcl-40: mg121 -7 -8 -9, sg72 -7 -8 -9, bg256 -7 -8 -9, mg289 -7 -8 -9, bg400 -7 -8 -9');
  assert.equal((await ok('list_devices', { family: 'certusnx' })).text, 'Devices:\n  Certus-NX (certusnx):\n    lfd2nx-40: mg121 -7 -8 -9, bg196 -7 -8 -9, bg256 -7 -8 -9');
});

test('#9212 set_design_properties: the CrossLink-NX Evaluation Board, its pins written as a PDC, its 12 MHz the top\'s CLK_HZ; a bare Certus-NX; a package the part has not', async () => {
  await ok('new_project_from_example', { name: 'b1', example: 'blinky-fpga' });
  const r = await ok('set_design_properties', { project: 'b1', board: 'crosslink-nx-evn', update_constraints: true });
  assert.equal(r.text, 'WARNING: this device\'s constraints are PDC: crosslink_nx_evn/constraints/top.pdc is the project\'s now, crosslink_nx_evn/constraints/top.ucf was not converted.\n'
    + 'Its device\'s folder basys2/ renamed crosslink_nx_evn/ with its board.\n'
    + 'its bench bench.circ.json: its Digilent Basys2 the Lattice CrossLink-NX Evaluation Board now, where it was\n'
    // (its own LEDs, DIP switch and buttons first, active low, #8481)
    + 'crosslink_nx_evn/src/top.vhd: CLK_HZ = 12_000_000, BTN_LOW = true, SW_LOW = true, LED_LOW = true, the Lattice CrossLink-NX Evaluation Board\'s clock, inputs and LEDs (the defaults of its generics).\n'
    + 'Device set to lifcl-40-9-bg400 (board crosslink-nx-evn); synthesis tool silinx; crosslink_nx_evn/constraints/top.pdc written from the crosslink-nx-evn\'s pins.');
  const pj = await P.readProject('b1');
  assert.deepEqual([pj.device, pj.constraints, pj.synthTool], [{ family: 'crosslinknx', part: 'lifcl-40', package: 'bg400', speed: '-9' }, 'crosslink_nx_evn/constraints/top.pdc', 'silinx']);
  const pdc = fs.readFileSync(path.join(P.projectDir('b1'), 'crosslink_nx_evn/constraints/top.pdc'), 'utf8');
  assert.match(pdc, /\nldc_set_location -site \{L13\} \[get_ports \{clk\}\]\nldc_set_port -iobuf \{IO_TYPE=LVCMOS33\} \[get_ports \{clk\}\]\n/);
  assert.match(pdc, /\nldc_set_location -site \{E17\} \[get_ports \{led\[0\]\}\]\n/);   // (its D3, the DEMO LEDS' first)
  assert.match(pdc, /\ncreate_clock -name \{clk\} -period 83\.333 \[get_ports \{clk\}\]\n$/);
  await ok('new_project', { name: 'e' });
  assert.equal((await ok('set_design_properties', { project: 'e', board: 'none', part: 'lfd2nx-40', package: 'bg196', speed: '-8' })).text,
    'Its device\'s folder xc3s250e/ renamed lfd2nx_40/ with its device.\nits bench bench.circ.json: its XC3S250E CP132 the LFD2NX-40 BG196 now, where it was\nDevice set to lfd2nx-40-8-bg196; synthesis tool silinx.');
  await fails('set_design_properties', { project: 'e', board: 'none', part: 'lifcl-17', package: 'bg400', speed: '-8' }, 'lifcl-17 is not available in package \'bg400\' (valid: mg121, uwg72, sg72, bg256) (list_devices)');
  await fails('clock_manager', { project: 'e' }, 'The Clocking Wizard makes a DCM for the Spartan-3E, a PLL for the Spartan-6, for the Gowin GW5A-25A and for the Cyclone V 5CSEBA6 (the DE10-Nano\'s): choose one of them as the target device (set_design_properties).');
});

test('#9212 run_process: blinky on the CrossLink-NX Evaluation Board to its .bit, no warnings; get_report its reports; no power', { timeout: 600000 }, async () => {
  await ok('new_project_from_example', { name: 'bi', example: 'blinky-fpga' });
  await ok('set_design_properties', { project: 'bi', board: 'crosslink-nx-evn', update_constraints: true });
  const run = await ok('run_process', { project: 'bi', process: 'bitstream' });
  assert.deepEqual(run.data.warnings, []);
  assert.match(run.text, /\nBitstream: build\/top\.bit \(807832 bytes, prjoxide\)\n/);
  assert.match(run.text, /Process "bitstream" of <top> completed successfully \(Silinx toolchain\)\.$/);
  assert.ok(fs.existsSync(path.join(P.projectDir('bi'), 'build', 'open', 'routed.fasm')));
  const summary = (await ok('get_report', { project: 'bi' })).data.summary;
  assert.equal(summary.bit.size, 807832);
  assert.deepEqual(summary.par.fmax.map(f => [f.clock, f.constraint]), [['clk', 12]]);
  assert.ok(summary.par.fmax[0].achieved > 12);
  assert.deepEqual(summary.map.utilization.map(u => u.name), ['DCC', 'OXIDE_COMB', 'OXIDE_FF', 'SEIO33_CORE', 'VCC_DRV']);
  await fails('run_process', { project: 'bi', process: 'power' }, 'no step xpwr (the steps: synth, postsynth, translate, par, trce, bitgen)');
});

// the Post-Synthesis model (core/flow-models-nextpnr.js: Yosys's netlist of the Nexus's cells, nexus-prims.js), simulated against
// blinky's test bench on each board; no Post-Place & Route one
for (const [board, name] of [['crosslink-nx-evn', 'CrossLink-NX'], ['certus-nx-versa', 'Certus-NX']]) {
  test(`#9212 run_process post_synthesis_model on the ${name}: blinky's model, its test bench passes on it, no warning; post_par_model refused`, { timeout: 900000 }, async () => {
    const project = `m-${board}`;
    await ok('new_project_from_example', { name: project, example: 'blinky-fpga' });
    await ok('set_design_properties', { project, board, update_constraints: true });
    const syn = await ok('run_process', { project, process: 'post_synthesis_model' });
    assert.deepEqual([syn.data.warnings, syn.data.errors], [[], []]);
    assert.match(syn.text, /^Post-Synthesis Simulation Model: build\/netgen\/synthesis\/top_synthesis\.v \(Verilog, the Nexus cells\), \d+ cells$/m);
    const s = await ok('simulate', { project, model: 'postsynth', time_ns: 2000000, signals: [], timeout_s: 600 });
    assert.deepEqual([s.data.log.map(l => l.text).slice(-1), s.data.warnings, s.data.failed], [['Simulation finished OK'], [], false]);
    const message = `the ${name} flow makes no post-place & route simulation model (only the post-synthesis one): simulate the behavioral model or the post-synthesis one`;
    await fails('run_process', { project, process: 'post_par_model' }, message);
    await fails('simulate', { project, model: 'postpar', time_ns: 100 }, message);
  });
}

test('#9212 the Certus-NX Versa: listed with its + VGA; blinky moved to it, its own LEDs and buttons in the PDC, its .bit with no warning', { timeout: 600000 }, async () => {
  const all = await ok('list_devices');
  assert.deepEqual(all.data.boards.filter(b => /^certus/.test(b.id)).map(b => [b.id, b.device, b.variants]),
    [['certus-nx-versa', 'lfd2nx-40bg256-8', []], ['certus-nx-versa-vga', 'lfd2nx-40bg256-8', []]]);
  await ok('new_project_from_example', { name: 'cv', example: 'blinky-fpga' });
  const r = await ok('set_design_properties', { project: 'cv', board: 'certus-nx-versa', update_constraints: true });
  assert.equal(r.text, 'WARNING: this device\'s constraints are PDC: certus_nx_versa/constraints/top.pdc is the project\'s now, certus_nx_versa/constraints/top.ucf was not converted.\n'
    + 'Its device\'s folder basys2/ renamed certus_nx_versa/ with its board.\n'
    + 'its bench bench.circ.json: its Digilent Basys2 the Lattice Certus-NX Versa Evaluation Board now, where it was\n'
    + 'certus_nx_versa/src/top.vhd: CLK_HZ = 25_000_000, BTN_LOW = true, SW_LOW = true, LED_LOW = true, the Lattice Certus-NX Versa Evaluation Board\'s clock, inputs and LEDs (the defaults of its generics).\n'
    + 'Device set to lfd2nx-40-8-bg256 (board certus-nx-versa); synthesis tool silinx; certus_nx_versa/constraints/top.pdc written from the certus-nx-versa\'s pins.');
  const pdc = fs.readFileSync(path.join(P.projectDir('cv'), 'certus_nx_versa/constraints/top.pdc'), 'utf8');
  assert.match(pdc, /\nldc_set_location -site \{B3\} \[get_ports \{led\[0\]\}\]\n/);   // (its D18)
  assert.match(pdc, /\nldc_set_location -site \{G4\} \[get_ports \{btn\[0\]\}\]\nldc_set_port -iobuf \{IO_TYPE=LVCMOS18 PULLMODE=UP\} \[get_ports \{btn\[0\]\}\]\n/);
  const run = await ok('run_process', { project: 'cv', process: 'bitstream' });
  assert.deepEqual(run.data.warnings, []);
  assert.match(run.text, /\nBitstream: build\/top\.bit \(807832 bytes, prjoxide\)\n/);
  const { par } = (await ok('get_report', { project: 'cv' })).data.summary;
  assert.deepEqual(par.fmax.map(f => [f.clock, f.constraint, f.achieved > 25]), [['clk', 25, true]]);
});
