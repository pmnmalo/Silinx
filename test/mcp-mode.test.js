// The MCP's set_design_properties mode (#5755, roadmap #5753: server/mcp-mode.js on core/mode-change.js; a field of set_design_properties, tools/list's budget, #5520), on projects made from the examples:
// Circuit → Board with a board (its constraints file written from the board's pins); Board → System (the blinky example's
// files in its device's folder basys2/, the node's since #7301, nothing moved, never fpga/basys2, its bench made with its board on it and no System document,
// #6714, checked by check_drawing); Circuit → System, its board given: Board then System in one step (#6730);
// System → Board refused unless confirm, then done with each loss a WARNING; Board → Circuit; a version kept before each;
// the files never deleted.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-mode-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  // (no mode argument since #6906, the bench deciding what a project is: Change Mode's plans, the bench's, tested through
  // server/mcp-mode.js setMode, the same text and refusals)
  if (args.mode !== undefined && name === 'set_design_properties') {
    try { const r = await (await import('../server/mcp-mode.js')).setMode(args); return { text: r.text, data: r.data, isError: false }; } catch (e) { return { text: `${name}: ${e.message}`, data: null, isError: true }; }
  }
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };
const BENCH = 'bench.circ.json';
const there = (p, f) => fs.existsSync(path.join(P.projectDir(p), f));
// (the text before the untrusted content's end, the lines of the tool alone)
const lines = t => t.split('\n').filter(l => !/^\[End of untrusted/.test(l) && l);
// (up to a System with one device, or down from one: format 6 reads a lone device as a single device, #7925)

test('#5755 set_design_properties mode: Circuit → Board with a board, its constraints from the board\'s pins; nothing lost', async () => {
  await ok('new_project', { name: 'c1', start: 'circuit' });
  await ok('write_file', { project: 'c1', path: 'src/traffic.fsm.json', text: fs.readFileSync('examples/traffic-fpga/src/traffic.fsm.json', 'utf8') });
  await ok('set_top', { project: 'c1', top: 'traffic' });
  const r = await ok('set_design_properties', { project: 'c1', mode: 'board', board: 'basys2' });
  assert.deepEqual(lines(r.text), ['c1: a single device now (nothing lost).', '  its board basys2', '  its board placed on its bench bench.circ.json', '  its files moved into its device\'s folder, basys2/ (src)', '  its constraints file basys2/constraints/top.ucf, to be written']);   // (its device's folder, #7316)
  const pj = await P.readProject('c1');
  assert.deepEqual([pj.kind, pj.board, pj.constraints, (await ok('project_info', { project: 'c1' })).data.devices.length], [undefined, 'basys2', 'basys2/constraints/top.ucf', 1]);
  assert.ok(there('c1', 'basys2/constraints/top.ucf') && !there('c1', 'constraints') && !there('c1', 'src'), 'its constraints written in its device\'s folder, nothing at the root');
  assert.deepEqual([r.data.lost, r.data.moved, r.data.system], [[], [{ from: 'src', to: 'basys2/src' }], null]);
  // (the same mode again; a board going elsewhere; an unknown mode)
  await fails('set_design_properties', { project: 'c1', mode: 'board' }, 'the project \'c1\' is a single device project already');
  await fails('set_design_properties', { project: 'c1', mode: 'system', board: 'basys2' }, 'board, variant: given going up from Circuit only (to a single device, or to a multi-device project, #6730)');
  await fails('set_design_properties', { project: 'c1', mode: 'fpga' }, "no mode 'fpga' (the modes: circuit, board, system)");
});

// (#7301: with device folders the PS program, ps/main.c at the root, outside zybo_z7/, moved into it going to System)

test('#6264 regression: blinky Board → Circuit: its top, a module that left with its HDL, becomes the view\'s one root (the ASM chart\'s speed_ctrl), said; Check Syntax then finds it; its test bench said kept', async () => {
  await ok('new_project_from_example', { example: 'blinky-fpga', name: 'b6264' });
  const r = await ok('set_design_properties', { project: 'b6264', mode: 'circuit', confirm: true });
  assert.deepEqual(lines(r.text).filter(l => /^(INFO|WARNING: lost: the unit)/.test(l)), [
    'WARNING: lost: the unit under test of its HDL test bench basys2/sim/tb_top.vhd, when it is one of these sources (the test bench stays: give it another, Test Bench Wizard)',
    'INFO: The top-level module \'top\' is no longer in the project: the top is now \'speed_ctrl\' (another one: set_top).']);
  const pj = await P.readProject('b6264');
  assert.deepEqual([pj.top, pj.simTop], ['speed_ctrl', 'tb_top']);
  const chk = await ok('check_syntax', { project: 'b6264' });
  assert.deepEqual(lines(chk.text).filter(l => /^(ERROR|WARNING)/.test(l)), []);
  // (going up, nothing left the project: no top looked for)
  const up = await ok('set_design_properties', { project: 'b6264', mode: 'board', board: 'basys2' });
  assert.deepEqual(lines(up.text).filter(l => /^INFO/.test(l)), []);
});

test('#6268 regression: a Circuit project given a board, by mode board or by board alone: one result, the interface\'s (its constraints written from the board\'s pins)', async () => {
  const results = [];
  for (const [p, args] of [['tc1', { mode: 'board', board: 'basys2' }], ['tc2', { board: 'basys2' }]]) {
    await ok('new_project_from_example', { name: p, example: 'traffic-circuit' });
    const r = await ok('set_design_properties', { project: p, ...args });
    const pj = await P.readProject(p);
    results.push({ text: lines(r.text).map(l => l.replace(p, 'P')), data: { ...r.data, project: null, untrusted: null }, pj: { ...pj, name: null }, ucf: fs.readFileSync(path.join(P.projectDir(p), 'basys2/constraints/top.ucf'), 'utf8') });
  }
  assert.deepEqual(results[1], results[0]);
  assert.deepEqual(results[0].text, ['P: a single device now (nothing lost).', '  its board basys2', '  its board placed on its bench bench.circ.json', '  its files moved into its device\'s folder, basys2/ (sim, src)', '  its constraints file basys2/constraints/top.ucf, to be written']);   // (its device's folder, #7316)
  assert.deepEqual([results[0].pj.profile, results[0].pj.board, results[0].pj.constraints], ['fpga', 'basys2', 'basys2/constraints/top.ucf']);
  // (a device, a synthesis tool or a language with it: refused, mode board first, as the interface shows no more on a Circuit project)
  await ok('new_project_from_example', { name: 'tc3', example: 'traffic-circuit' });
  await fails('set_design_properties', { project: 'tc3', board: 'basys2', synth_tool: 'silinx' }, 'synth_tool: the project \'tc3\' is a circuit: give its board first (or place it on its bench, edit_circuit), then it');
  await fails('set_design_properties', { project: 'tc3', part: 'xc3s500e', package: 'fg320', speed: '-4' }, 'part, package, speed: the project \'tc3\' is a circuit: give its board first (or place it on its bench, edit_circuit), then these');
  assert.equal((await ok('project_info', { project: 'tc3' })).data.devices.length, 0, 'not changed');
});
