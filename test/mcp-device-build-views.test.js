// Two FPGAs of one type on a bench, each with a module `top` (#11281), through the server and the MCP: each device's build, its
// implemented design (GET /projects/:p/fpga-view?node=), its timing paths, its power report and its C model its own, never the
// other's; its processes timing and power; the refusals. No warnings.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv, startApp } from './server-helpers.js';

const tmp = await scratchEnv('silinx-device-views-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { call, ok } = mcpTools(handle);
// a counter of `n` flip-flops, `count<n>`, its last one on the LED
const top = (n) => `module top(input clk, output led);\n  reg [${n - 1}:0] count${n} = 0;\n  always @(posedge clk) count${n} <= count${n} + 1'b1;\n  assign led = count${n}[${n - 1}];\nendmodule\n`;
const UCF = 'NET "clk" LOC = "B8";\nNET "clk" TNM_NET = "clk";\nTIMESPEC "TS_clk" = PERIOD "clk" 20 ns HIGH 50 %;\nNET "led" LOC = "M5";\n';

test('#11281 two Basys2, each its own top: the implemented design, the timing, the power and the C model of each its own', { timeout: 600000 }, async () => {
  const name = 'views', app = await startApp();
  after(() => app.close());
  const view = async (node) => { const r = await app.call('GET', `/projects/${name}/fpga-view${node ? `?node=${node}` : ''}`); return r; };
  await ok('new_project', { name, start: 'multi' });
  await ok('edit_circuit', { project: name, path: 'bench.circ.json', operations: ['aa', 'bb'].map((label, i) => ({ op: 'add', type: 'fpga-basys2', at: [i * 300, 0], label })) });
  const BITS = { aa: 4, bb: 9 };
  for (const [node, n] of Object.entries(BITS)) {
    await ok('write_file', { project: name, path: `${node}/constraints/top.ucf`, text: UCF });
    await ok('write_file', { project: name, path: `${node}/top.v`, text: top(n) });
    await ok('set_top', { project: name, node, top: 'top' });
  }
  // before a build: said
  assert.deepEqual((await view('aa')).body, { available: false, reason: 'no-ncd' });
  const none = await ok('timing_paths', { project: name, node: 'aa' });
  assert.equal(none.text, "No timing paths for device aa of 'views': run_process timing with node aa first (the Silinx toolchain's timing analysis).");
  // aa's power (its timing on the way): bb's build still none
  const p = await ok('run_process', { project: name, process: 'power', node: 'aa' });
  assert.deepEqual([p.data.errors, p.data.warnings], [[], []]);
  assert.match(p.text, /^Process "power" of <device aa> completed successfully \(Silinx toolchain\)\.$/m);
  assert.deepEqual((await view('bb')).body, { available: false, reason: 'no-ncd' });
  const t = await ok('run_process', { project: name, process: 'timing', node: 'bb' });
  assert.deepEqual([t.data.errors, t.data.warnings], [[], []]);
  const models = {};
  for (const [node, n] of Object.entries(BITS)) {
    const r = await view(node);
    assert.deepEqual([r.status, r.body.available, r.body.device.part.slice(0, 8)], [200, true, 'xc3s250e'], node);
    models[node] = JSON.stringify(r.body);
    assert.ok(models[node].includes(`count${n}`), 'its own nets');
    assert.ok(fs.existsSync(path.join(P.projectDir(name), `build/nodes/${node}/build/open/fpga-view.json`)), 'kept in its own build');
    const paths = await ok('timing_paths', { project: name, node, count: 20 });
    assert.deepEqual([paths.data.node, paths.data.toolchain, paths.data.registers], [node, 'silinx', [`count${n}`]], node);
    const c = await ok('related_view', { project: name, path: `${node}/top.v`, view: 'c' });
    assert.match(c.text, new RegExp(`\\bcount${n}\\b`), node);
  }
  assert.ok(!models.aa.includes('count9') && !models.bb.includes('count4'), 'never the other\'s');
  assert.ok(!fs.existsSync(path.join(P.projectDir(name), 'build/open')), 'the project\'s own build not touched');
  const w = await ok('get_report', { project: name, node: 'aa', report: 'power' });
  assert.deepEqual([w.data.available, w.data.path], [true, 'build/nodes/aa/build/top.pwr']);
  // (refusals: a device that is no FPGA of the bench)
  const r = await view('zz');
  assert.deepEqual([r.status, r.body.error], [400, "no FPGA 'zz' on the bench of 'views' (aa, bb)"]);
  assert.equal((await call('timing_paths', { project: name, node: 'zz' })).text, "timing_paths: no FPGA 'zz' on the bench of 'views' (aa, bb)");
});

// a device with no pin: what its toolchain says of it alone (a Xilinx board's ports each need one; an iCE40's are placed anywhere)
const LOC = 'ERROR: 2 top-level port bit(s) have no pin location (LOC) for the basys2 board: clk, led. Assign them in I/O Pin Planning (or remove the board in Design Properties).';
const FREE = ['clk', 'led'].map((p) => `WARNING:Place - the port ${p} has no pin (set_io in the PCF): nextpnr places it anywhere.`);
// (nextpnr's own words: alone with no file; a bench's device's made for it, with no pin)
const OWN = { alone: ['WARNING:Place - No PCF file specified; IO pins will be placed automatically'], beside: ['led', 'clk'].map((p) => `WARNING:Place - IO '${p}' is unconstrained in PCF and will be automatically placed`) };
const withOwn = (list, of) => (list.length ? [...list, ...OWN[of]] : []);
for (const [board, want] of [['basys2', { synthesize: [true, [LOC], []], pins: [true, [LOC], []] }], ['icebreaker', { synthesize: [false, [], []], implement: [false, [], FREE] }]]) {
  test(`#11281 a ${board} with no pin assigned: its own processes say beside another device what they say alone; Build All refuses it`, { timeout: 600000 }, async () => {
    const name = `nopins_${board}`, lone = `${name}_alone`;
    await ok('new_project', { name, start: 'multi' });
    await ok('edit_circuit', { project: name, path: 'bench.circ.json', operations: [{ op: 'add', type: `fpga-${board}`, at: [0, 0], label: 'aa' }, { op: 'add', type: 'arduino-uno', at: [400, 0], label: 'uno' }] });
    await ok('new_project', { name: lone, board });
    for (const [project, dir, node] of [[name, 'aa', { node: 'aa' }], [lone, board, {}]]) {
      await ok('write_file', { project, path: `${dir}/top.v`, text: top(3) });
      await ok('set_top', { project, top: 'top', ...node });
    }
    const said = async (args) => { const r = await call('run_process', args); return [r.isError || r.data.errors.length > 0, r.data?.errors ?? r.text.split('\n').filter((l) => /^ERROR/.test(l)), r.data?.warnings ?? []]; };
    for (const [process, w] of Object.entries(want)) {
      assert.deepEqual(await said({ project: lone, process }), [w[0], w[1], withOwn(w[2], 'alone')], `${process} alone`);
      // (each error with the device's id, then the devices that failed)
      assert.deepEqual(await said({ project: name, process, node: 'aa' }), [w[0], w[0] ? [...w[1].map((e) => e.replace('ERROR: ', 'ERROR: aa: ')), 'ERROR: the device(s) aa failed'] : [], withOwn(w[2], 'beside')], `${process} beside another`);
    }
    // (the bench's own Build All, whose bitstreams Program All loads into the boards: refused, said why)
    const plan = (await ok('check_drawing', { project: name, file: 'bench.circ.json' })).data.plan.nodes.find((e) => e.id === 'aa');
    assert.deepEqual([plan.state, plan.reason], ['not buildable', "its module's ports are on no pin of its board (its I/O Pin Planning)"]);
  });
}

test('#11281 a bench\'s device\'s build starts with its Check Syntax, as alone: its own errors stop it, another device\'s do not', { timeout: 300000 }, async () => {
  // (an error of the design checks alone, which no compiler of the flow says: stopped before, as a device alone's, #9697)
  const vhdl = (e) => `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\nentity top is port (v : in std_logic_vector(3 downto 0); q : out std_logic_vector(3 downto 0)); end top;\narchitecture r of top is\nbegin\n  q <= ${e};\nend r;\n`;
  const BAD = vhdl('v + 1'), GOOD = vhdl('not v');
  await ok('new_project', { name: 'checkone', board: 'icebreaker' });
  await ok('write_file', { project: 'checkone', path: 'icebreaker/src/top.vhd', text: BAD });
  await ok('set_top', { project: 'checkone', top: 'top' });
  const name = 'checktwo';
  await ok('new_project', { name, start: 'multi' });
  await ok('edit_circuit', { project: name, path: 'bench.circ.json', operations: ['aa', 'bb'].map((label, i) => ({ op: 'add', type: 'fpga-icebreaker', at: [i * 300, 0], label })) });
  for (const [node, text] of [['aa', GOOD], ['bb', BAD]]) {
    await ok('write_file', { project: name, path: `${node}/src/top.vhd`, text });
    await ok('set_top', { project: name, node, top: 'top' });
  }
  const alone = await call('run_process', { project: 'checkone', process: 'synthesize' }), beside = await call('run_process', { project: name, process: 'synthesize', node: 'bb' });
  assert.deepEqual([alone.isError, alone.data.log.length], [true, 2], alone.text);
  const said = (r, dir) => JSON.stringify([r.isError, r.data.ok, r.data.toolchain, r.data.log, r.data.errors, r.data.warnings, r.data.locations]).replaceAll(`${dir}/`, '');
  assert.equal(said(beside, 'bb'), said(alone, 'icebreaker'));
  assert.equal(beside.data.log[1], 'Process "synthesize" stopped: Check Syntax found errors.');
  assert.ok(!fs.existsSync(path.join(P.projectDir(name), 'build/nodes/bb')), 'nothing built');
  // aa: its own files alone, with no word of bb's
  const aa = await ok('run_process', { project: name, process: 'synthesize', node: 'aa' });
  assert.deepEqual([aa.data.errors, aa.data.warnings, /bb/.test(aa.text)], [[], [], false], aa.text);
  // bb corrected goes on
  await ok('write_file', { project: name, path: 'bb/src/top.vhd', text: GOOD });
  const bb = await ok('run_process', { project: name, process: 'synthesize', node: 'bb' });
  assert.deepEqual([bb.data.errors, bb.data.warnings], [[], []]);
});
