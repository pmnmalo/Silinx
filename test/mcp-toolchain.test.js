// The project's device's toolchain and programmer in the MCP server (#6800), as Toolchain Settings' This project and Design
// Properties' Toolchain: set_design_properties toolchain (synth_tool's other name), set_process_properties programmer_tool and
// cable, toolchain_info with a project (its device's toolchains, its own, its programmer) and the families each toolchain
// implements; their refusals, and no warning.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { scratchEnv, writeConfig } from './server-helpers.js';

let tmp, P, handle;
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text.replace(/\n*\[End of untrusted content [\s\S]*$/, ''), data: r.structuredContent, isError: r.isError };
}
async function fails(name, args, message) {
  const r = await call(name, args);
  assert.equal(r.isError, true, r.text);
  assert.equal(r.text, `${name}: ${message}`);
}

before(async () => {
  tmp = await scratchEnv('silinx-mcp-toolchain-');
  await writeConfig({ mode: 'silinx' });
  ({ handle } = await import('../server/mcp.js'));
  P = await import('../server/projects.js');
  await P.createProject({ name: 'b2', board: 'basys2' });
  await P.createProject({ name: 'stick', board: 'icestick', device: { family: 'ice40', part: 'ice40hx1k', package: 'tq144', speed: '' } });
  await P.createProject({ name: 's3', device: { family: 'spartan3', part: 'xc3s200', package: 'ft256', speed: '-4' } });
});
after(() => fs.rm(tmp, { recursive: true, force: true }));

test('set_design_properties: toolchain, synth_tool\'s other name; refused where the device has not it; XST no more (#6940)', async () => {
  let r = await call('set_design_properties', { project: 'b2', toolchain: 'silinx' });
  assert.equal(r.isError, false, r.text);
  assert.equal(r.data.synthTool, 'silinx');
  assert.deepEqual(r.data.warnings, []);
  assert.equal((await P.readProject('b2')).synthTool, 'silinx');
  // (Xilinx ISE's XST is no toolchain: refused by the schema, by both names)
  await fails('set_design_properties', { project: 'b2', toolchain: 'ise' }, 'toolchain: one of silinx, vivado, quartus');
  await fails('set_design_properties', { project: 'b2', synth_tool: 'xst' }, 'synth_tool: one of silinx, vivado, quartus');
  await fails('set_design_properties', { project: 'b2', toolchain: 'vivado', synth_tool: 'silinx' }, 'toolchain vivado and synth_tool silinx: give one');
  // (a project that chose XST before: the Silinx toolchain once its device is set again)
  await P.updateProject('b2', pj => ({ ...pj, synthTool: 'xst' }));
  r = await call('set_design_properties', { project: 'b2', board: 'basys2' });
  assert.equal(r.isError, false, r.text);
  assert.equal(r.data.synthTool, 'silinx');
  // (a family of ISE's the Silinx toolchain does not implement: taken, for design and simulation, with its warning)
  r = await call('set_design_properties', { project: 's3', speed: '-5' });
  assert.equal(r.isError, false, r.text);
  assert.equal(r.data.synthTool, null);
  assert.deepEqual(r.data.warnings, ['WARNING: the Silinx toolchain does not implement the XC3S200 (Spartan-3), which only Xilinx ISE\'s XST did, and Silinx no longer runs it: a project on it is for design and simulation, with no implementation.']);
  await fails('set_design_properties', { project: 'b2', toolchain: 'vivado' }, 'AMD Vivado implements the 7-series devices of Vivado ML Standard (the Artix-7, the Spartan-7, the Kintex-7, the Zynq-7000), not the XC3S250E');
});

test('project_info and run_process: a project that synthesized with XST builds with the Silinx toolchain; an ISE-only device none (#6940)', async () => {
  await P.createProject({ name: 'oldxst', board: 'basys2' });
  await P.updateProject('oldxst', pj => ({ ...pj, synthTool: 'xst' }));
  let r = await call('project_info', { project: 'oldxst' });
  assert.equal(r.data.note, 'Project oldxst synthesized with XST (Xilinx ISE), which Silinx no longer runs: it builds with the Silinx toolchain.');
  assert.ok(r.text.includes('\n  note: Project oldxst synthesized with XST (Xilinx ISE), which Silinx no longer runs: it builds with the Silinx toolchain.\n'), r.text);
  r = await call('toolchain_info', { project: 'oldxst' });
  assert.deepEqual([r.data.project.toolchains, r.data.project.toolchain, r.data.project.own], [['silinx'], 'silinx', true]);
  await fails('run_process', { project: 'oldxst', process: 'synthesize', toolchain: 'ise' }, 'toolchain: one of silinx, vivado, quartus');
  await P.updateProject('s3', pj => ({ ...pj, top: 'top', synthTool: 'xst' }));
  r = await call('project_info', { project: 's3' });
  assert.equal(r.data.note, 'Project s3 synthesized with XST (Xilinx ISE), which Silinx no longer runs, and the Silinx toolchain does not implement the XC3S200: it is for design and simulation, with no implementation.');
  await fails('run_process', { project: 's3', process: 'synthesize' }, 'the Silinx toolchain does not implement the XC3S200 (Spartan-3), which only Xilinx ISE\'s XST did, and Silinx no longer runs it: a project on it is for design and simulation, with no implementation');
  // (no note for a project of the Silinx toolchain)
  r = await call('project_info', { project: 'stick' });
  assert.equal(r.data.note, undefined);
  assert.ok(!r.text.includes('note:'), r.text);
});

test('set_process_properties: the project\'s programmer, its board\'s tools only; empty: the board\'s default', async () => {
  let r = await call('set_process_properties', { project: 'b2', programmer_tool: 'xc3sprog', cable: 'nexys2' });
  assert.equal(r.isError, false, r.text);
  assert.equal(r.text, 'b2: programmer xc3sprog, cable nexys2.');
  assert.deepEqual(r.data.programmer, { tool: 'xc3sprog', cable: 'nexys2' });
  assert.deepEqual((await P.readProject('b2')).programmer, { tool: 'xc3sprog', cable: 'nexys2' });
  r = await call('set_process_properties', { project: 'b2', cable: '' });
  assert.deepEqual((await P.readProject('b2')).programmer, { tool: 'xc3sprog' });
  r = await call('set_process_properties', { project: 'b2', programmer_tool: '' });
  assert.equal(r.text, 'b2: programmer the board\'s default.');
  assert.equal((await P.readProject('b2')).programmer, undefined);
  await fails('set_process_properties', { project: 'stick', programmer_tool: 'impact' }, 'programmer_tool: one of openFPGALoader for the Lattice iCEstick (or empty: the board\'s default)');
  await fails('set_process_properties', { project: 'b2', cable: '-x; rm' }, 'cable: invalid characters in \'-x; rm\'');
  await fails('set_process_properties', { project: 'b2', programmer_tool: 'djtgcfg', optimization: 'area' }, 'programmer_tool, cable: give them alone');
  await fails('set_process_properties', { project: 'b2' }, 'give optimization, startup_clock, s6_map, xc7_seeds, programmer_tool, cable, emulate_nodes or emulator');
});

test('toolchain_info: a project\'s device\'s toolchains and programmer; the families of each toolchain', async () => {
  await P.updateProject('b2', pj => { const { synthTool, programmer, ...rest } = pj; return { ...rest, programmer: { tool: 'djtgcfg' } }; });
  let r = await call('toolchain_info', { project: 'b2' });
  assert.equal(r.isError, false, r.text);
  // (no toolchain of its own: its device's)
  assert.deepEqual({ ...r.data.project, reason: undefined }, { name: 'b2', device: 'xc3s250e', toolchains: ['silinx'], toolchain: 'silinx', own: false, available: true, reason: undefined,
    programmer: { tool: 'djtgcfg', cable: null }, programmers: ['adepttool', 'djtgcfg', 'impact', 'xc3sprog', 'openFPGALoader'] });
  assert.ok(r.text.includes('\nb2 (xc3s250e): toolchain the Silinx toolchain (none of its own: its device\'s), available'), r.text);
  assert.ok(r.text.endsWith('\nb2: programmer djtgcfg (adepttool, djtgcfg, impact, xc3sprog, openFPGALoader).'), r.text);
  assert.ok(r.data.supported.silinx.includes('iCE40') && r.data.supported.silinx.includes('Spartan-6'));
  assert.ok(!r.data.supported.silinx.includes('Spartan-3') && r.data.supported.xst === undefined);
  assert.deepEqual(r.data.supported.quartus, ['MAX 10', 'Cyclone IV E', 'Cyclone V']);
  assert.match(r.text, /\nthe Silinx toolchain implements: Spartan-3E, Spartan-6, .*iCE40.*\.\nAMD Vivado implements: Artix-7/);
  assert.doesNotMatch(r.text, /Xilinx ISE 14\.7 implements/);
  // ISE's: how it runs (the old mode silinx's ISE: docker), not available here
  assert.equal(r.data.iseRun.mode, 'docker');
  r = await call('toolchain_info', { project: 's3' });
  assert.deepEqual([r.data.project.toolchains, r.data.project.toolchain], [['silinx'], 'silinx']);
  r = await call('toolchain_info', { project: 'stick' });
  assert.deepEqual([r.data.project.toolchains, r.data.project.toolchain, r.data.project.programmers], [['silinx'], 'silinx', ['openFPGALoader']]);
  // (with none: as before, every tool's)
  r = await call('toolchain_info');
  assert.equal(r.data.project, undefined);
  await P.createProject({ name: 'logic', designOnly: true }).catch(() => P.createProject({ name: 'logic', kind: 'design' }));
  const logic = await P.readProject('logic');
  if (!logic.device?.part || logic.designOnly || logic.kind === 'design') await fails('toolchain_info', { project: 'logic' }, 'the project \'logic\' has no FPGA of its own: no toolchain');
});

test('#7036 no tool offers Xilinx ISE as a toolchain: run_process\'s description, its schema, set_design_properties\'s', async () => {
  const { result } = await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/list', params: {} });
  const tool = name => result.tools.find(t => t.name === name);
  assert.doesNotMatch(tool('run_process').description, /toolchain ise|Xilinx ISE, when configured/);
  assert.deepEqual(tool('run_process').inputSchema.properties.toolchain.enum, ['silinx', 'vivado', 'quartus']);
  assert.ok(!tool('set_design_properties').inputSchema.properties.synth_tool.enum.includes('xst'));
});
