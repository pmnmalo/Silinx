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

test('set_design_properties: toolchain, synth_tool\'s other name; refused where the device has not it', async () => {
  let r = await call('set_design_properties', { project: 'b2', toolchain: 'ise' });
  assert.equal(r.isError, false, r.text);
  assert.equal(r.data.synthTool, 'xst');
  assert.deepEqual(r.data.warnings, []);
  assert.equal((await P.readProject('b2')).synthTool, 'xst');
  r = await call('set_design_properties', { project: 'b2', toolchain: 'silinx' });
  assert.equal(r.data.synthTool, 'silinx');
  await fails('set_design_properties', { project: 'b2', toolchain: 'ise', synth_tool: 'silinx' }, 'toolchain ise and synth_tool silinx: give one');
  // (a family of ISE's the Silinx toolchain does not implement: XST alone)
  await fails('set_design_properties', { project: 's3', toolchain: 'silinx' }, 'the Silinx toolchain does not implement the XC3S200: XST (Xilinx ISE) only');
  r = await call('set_design_properties', { project: 's3', speed: '-5' });
  assert.equal(r.isError, false, r.text);
  assert.equal(r.data.synthTool, 'xst');
  await fails('set_design_properties', { project: 'stick', toolchain: 'ise' }, 'the ICE40HX1K is the Silinx toolchain\'s only: no XST');
  await fails('set_design_properties', { project: 'b2', toolchain: 'vivado' }, 'AMD Vivado implements the 7-series devices of Vivado ML Standard (the Artix-7, the Spartan-7, the Kintex-7, the Zynq-7000), not the XC3S250E');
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
  // (no toolchain of its own: the one it built with before, the old mode silinx)
  assert.deepEqual({ ...r.data.project, reason: undefined }, { name: 'b2', device: 'xc3s250e', toolchains: ['silinx', 'xst'], toolchain: 'silinx', own: false, available: true, reason: undefined,
    programmer: { tool: 'djtgcfg', cable: null }, programmers: ['adepttool', 'djtgcfg', 'impact', 'xc3sprog', 'openFPGALoader'] });
  assert.ok(r.text.includes('\nb2 (xc3s250e): toolchain the Silinx toolchain (none of its own: the one it built with before), available'), r.text);
  assert.ok(r.text.endsWith('\nb2: programmer djtgcfg (adepttool, djtgcfg, impact, xc3sprog, openFPGALoader).'), r.text);
  assert.ok(r.data.supported.silinx.includes('iCE40') && r.data.supported.silinx.includes('Spartan-6'));
  assert.ok(!r.data.supported.silinx.includes('Spartan-3') && r.data.supported.xst.includes('Spartan-3'));
  assert.deepEqual(r.data.supported.quartus, ['MAX 10', 'Cyclone IV E', 'Cyclone V']);
  assert.match(r.text, /\nthe Silinx toolchain implements: Spartan-3E, Spartan-6, .*iCE40.*\.\nXilinx ISE 14\.7 implements: Spartan-3, Spartan-3E/);
  // ISE's: how it runs (the old mode silinx's ISE: docker), not available here
  assert.equal(r.data.iseRun.mode, 'docker');
  r = await call('toolchain_info', { project: 's3' });
  assert.deepEqual([r.data.project.toolchains, r.data.project.toolchain], [['xst'], 'xst']);
  r = await call('toolchain_info', { project: 'stick' });
  assert.deepEqual([r.data.project.toolchains, r.data.project.toolchain, r.data.project.programmers], [['silinx'], 'silinx', ['openFPGALoader']]);
  // (with none: as before, every tool's)
  r = await call('toolchain_info');
  assert.equal(r.data.project, undefined);
  await P.createProject({ name: 'logic', designOnly: true }).catch(() => P.createProject({ name: 'logic', kind: 'design' }));
  const logic = await P.readProject('logic');
  if (!logic.device?.part || logic.designOnly || logic.kind === 'design') await fails('toolchain_info', { project: 'logic' }, 'the project \'logic\' has no FPGA of its own: no toolchain');
});
