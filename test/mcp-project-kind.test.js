// The MCP server's project kind (#4103, after #3780): new_project and set_design_properties take kind (fpga, design; new_project's
// system refused until it can be made, #5041), as
// New Project's and Design Properties' kind (their Project Mode since #6182); design_only its deprecated alias; the same checks and messages as
// the interface's (test/ui/design-only.test.js): a design project made and back, refused with HDL of its own or a board.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, ROOT } from './server-helpers.js';

let tmp;
before(async () => {
  tmp = await scratchEnv('silinx-mcp-project-kind-');
  fs.mkdirSync(path.join(tmp, 'exchange'));
  process.env.SILINX_MCP_FOLDER = path.join(tmp, 'exchange');
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };
const FSM = fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8');
const FLOW = name => `the project '${name}' has no device on its bench: place a board or a device on it to implement, emulate or program it`;

/** A design project with the traffic example's state diagram as its top. */
async function designProject(name) {
  await ok('new_project', { name, design_only: true });
  await ok('write_file', { project: name, path: 'src/traffic.fsm.json', text: FSM });
  await ok('set_top', { project: name, top: 'traffic' });
}


test('#6906 new_project profile, kind and design_only: deprecated names of start, said; refused with a board, or with start too', async () => {
  const k1 = await ok('new_project', { name: 'k1', profile: 'logic' });
  assert.deepEqual([k1.data.kind, (await P.readProject('k1')).profile], ['design', 'logic']);   // (written as its profile, #5907)
  assert.ok(k1.text.split('\n').includes('WARNING: profile is deprecated (#6906): give start (logic is start circuit, fpga start single, embedded and system start multi).'), k1.text);
  assert.equal((await P.readProject((await ok('new_project', { name: 'k2', profile: 'fpga' })).data.project)).profile, 'fpga');
  const k3 = await ok('new_project', { name: 'k3', design_only: true });
  assert.equal((await P.readProject('k3')).profile, 'logic');
  assert.ok(k3.text.split('\n').includes('WARNING: design_only is deprecated (#4103): give start (true is start circuit, false start single).'), k3.text);
  await fails('new_project', { name: 'k4', profile: 'logic', board: 'basys2' }, 'a Circuit project (start circuit) has no board: give start circuit or a board, not both');
  await fails('new_project', { name: 'k5', start: 'circuit', design_only: true }, 'give start, not design_only too (design_only is start\'s deprecated alias)');
  await fails('new_project', { name: 'k6', kind: 'none' }, 'kind: one of fpga, design, system');
  await fails('new_project', { name: 'k7', profile: 'none' }, 'profile: one of logic, fpga, embedded, system');
  await fails('new_project', { name: 'k9', start: 'multi', profile: 'embedded' }, 'give start, not profile too (profile is start\'s deprecated alias)');
  // (kind, its name of before #5440: design a circuit, said)
  const k8 = await ok('new_project', { name: 'k8', kind: 'design' });
  assert.equal((await P.readProject('k8')).profile, 'logic');
  assert.ok(k8.text.split('\n').includes('WARNING: kind is deprecated (#5440): give start (design is start circuit, fpga start single, system start multi).'), k8.text);
  const names = (await P.listProjects()).map(p => p.name);
  for (const n of ['k4', 'k5', 'k6', 'k7', 'k9']) assert.ok(!names.includes(n), `${n} not made`);
});

test('#4702 #5440 #6477 #6906 new_project start multi (profile system or embedded, said): an empty multi-device project, its bench, no board; refused with a board; no profile in its schema', async () => {
  const r = await call('new_project', { name: 'c1', start: 'multi' });
  assert.equal(r.isError, false, r.text);
  assert.match(r.text, /^Empty multi-device project 'c1' made: its System its bench bench\.circ\.json \(#6477\)\. Place its boards on the bench \(edit_circuit add: each a board of the bench\)/);
  const pj = await P.readProject('c1');
  // (no device on its bench yet: a circuit, what it is its bench's, format 6, #7925; its start the bench ready for several)
  assert.deepEqual([pj.kind, pj.profile, pj.board, pj.constraints, pj.top], [undefined, 'logic', null, null, '']);
  const sys = await call('check_drawing', { project: 'c1', file: 'bench.circ.json' });
  assert.equal(sys.text.split('\n')[0], 'Process "Check Circuit" of bench.circ.json completed successfully.');   // (its bench, a circuit's, #6328, #7925)
  assert.deepEqual(sys.data.warnings, []);
  await fails('new_project', { name: 'c2', profile: 'system', board: 'basys2' }, 'a multi-device project (start multi) has no board nor top document: its bench\'s boards are its nodes (edit_circuit add)');
  assert.ok(!(await P.listProjects()).some(p => p.name === 'c2'), 'no project made');
  const tools = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/list', params: {} })).result.tools;
  const np = tools.find(t => t.name === 'new_project');
  assert.equal(np.inputSchema.properties.profile, undefined);
  // (Embedded / SoC, a name of before: a multi-device project, its profile its start's, its bench made, #6477)
  const e = await ok('new_project', { name: 'e1', profile: 'embedded' });
  assert.deepEqual([e.data.profile, (await P.readProject('e1')).profile, fs.existsSync(path.join(P.projectDir('e1'), 'bench.circ.json'))], ['system', 'logic', true]);   // (no device on its bench: a circuit, #7925)
  assert.match(np.description, / start circuit: no board, device or constraints; /);
});

test('set_design_properties kind design: a design project made, as Project Properties\' Project Mode Circuit; again, or with a board, refused', async () => {
  await ok('new_project', { name: 's1' });
  await ok('write_file', { project: 's1', path: 'src/traffic.fsm.json', text: FSM });
  const r = await ok('set_design_properties', { project: 's1', profile: 'logic' });
  assert.match(r.text, /^s1: a design and simulation project now \(no FPGA\): no board, no constraints/);
  assert.deepEqual([(await P.readProject('s1')).profile, (await P.readProject('s1')).board], ['logic', null]);
  await fails('set_design_properties', { project: 's1', profile: 'logic' }, 'the project \'s1\' is a design and simulation project already');
  await ok('new_project', { name: 's2' });
  await fails('set_design_properties', { project: 's2', profile: 'logic', board: 'basys2' }, 'kind: a design and simulation project has no board');
  await fails('set_design_properties', { project: 's2', profile: 'logic', design_only: true }, 'give profile, not design_only too (design_only is profile\'s deprecated alias)');
  // (an HDL source of its own: refused, the interface's message)
  await ok('write_file', { project: 's2', path: 'src/top.v', text: 'module top(input a, output b);\n  assign b = a;\nendmodule\n' });
  await fails('set_design_properties', { project: 's2', profile: 'logic' }, 'the project \'s2\' cannot become a design and simulation project: its HDL and C sources are not drawings (src/top.v)');
  assert.equal((await P.readProject('s2')).profile, 'fpga');
});

test('set_design_properties kind fpga: a design project an FPGA project, no board (its device the default) or with one; an FPGA project already one', async () => {
  await ok('new_project', { name: 'f1', profile: 'logic' });
  const r = await ok('set_design_properties', { project: 'f1', profile: 'fpga' });
  // (Change Mode's plan, #6268; its device's chip placed on its bench, what makes it a single device, #7925: its folder the chip's)
  assert.equal(r.text, 'f1: a single device now (nothing lost).\n  its device, no board yet\n  its device\'s chip placed on its bench bench.circ.json\n  its constraints file xc3s250e/constraints/top.ucf, to be written');
  const pj = await P.readProject('f1');
  assert.deepEqual([pj.kind, pj.profile, pj.board, pj.device.part, pj.constraints], [undefined, 'fpga', null, 'xc3s250e', 'xc3s250e/constraints/top.ucf']);
  await fails('set_design_properties', { project: 'f1', profile: 'fpga' }, 'the project \'f1\' is an FPGA project already');
  await ok('new_project', { name: 'f2', profile: 'logic' });
  await ok('set_design_properties', { project: 'f2', profile: 'fpga', board: 'nexys2' });
  assert.deepEqual([(await P.readProject('f2')).profile, (await P.readProject('f2')).board], ['fpga', 'nexys2']);
  // (design_only false: kind fpga's deprecated alias)
  await ok('new_project', { name: 'f3', profile: 'logic' });
  await ok('set_design_properties', { project: 'f3', design_only: false });
  assert.equal((await P.readProject('f3')).kind, undefined);
  // (a design project given nothing that makes it an FPGA project: the flow's message, as before)
  await ok('new_project', { name: 'f4', profile: 'logic' });
  await fails('set_design_properties', { project: 'f4', synth_tool: 'silinx' }, FLOW('f4'));
  await fails('set_design_properties', { project: 'f4', kind: 'both' }, 'kind: one of fpga, design');
});

test('#6906 set_design_properties profile: logic or fpga only; a multi-device project\'s its bench\'s, refused', async () => {
  const tools = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/list', params: {} })).result.tools;
  assert.deepEqual(tools.find(t => t.name === 'set_design_properties').inputSchema.properties.profile.enum, ['logic', 'fpga']);
  await ok('new_project_from_example', { name: 'w1', example: 'blinky-fpga' });
  const before = fs.readFileSync(path.join(P.projectDir('w1'), 'silinx.json'), 'utf8');
  await fails('set_design_properties', { project: 'w1', profile: 'embedded' }, 'profile: one of logic, fpga');
  await fails('set_design_properties', { project: 'w1', profile: 'system' }, 'profile: one of logic, fpga');
  assert.equal(fs.readFileSync(path.join(P.projectDir('w1'), 'silinx.json'), 'utf8'), before);
  // a System example: its bench decides what it is
  await ok('new_project_from_example', { name: 'w2', example: 'uart-avr' });
  const sys = fs.readFileSync(path.join(P.projectDir('w2'), 'silinx.json'), 'utf8');
  for (const profile of ['fpga', 'logic']) await fails('set_design_properties', { project: 'w2', profile }, `profile ${profile}: the project 'w2' is a multi-device project: what it is comes from its bench (edit_circuit), not from a profile`);
  assert.equal(fs.readFileSync(path.join(P.projectDir('w2'), 'silinx.json'), 'utf8'), sys);
});

test('#5754 new_project mode: circuit, board, system, each its profile and its kind as New Project\'s cards; a profile with it refused; project_info and list_projects say each mode', async () => {
  const tools = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/list', params: {} })).result.tools;
  const np = tools.find(t => t.name === 'new_project');
  // (what it starts with, #6906: start; mode its deprecated alias, said)
  assert.deepEqual(np.inputSchema.properties.start, { type: 'string', enum: ['circuit', 'single', 'multi'], description: 'Its start: circuit (no device), single (one device, the default), multi (devices linked).' });
  assert.equal(np.inputSchema.properties.mode, undefined);
  const old = await call('new_project', { name: 'mold', mode: 'circuit' });
  assert.equal(old.isError, false, old.text);
  assert.match(old.text, /^WARNING: mode is deprecated \(#6906\): give start \(board is start single, system start multi\)\.\n/);
  const c = await ok('new_project', { name: 'm1', start: 'circuit' });
  assert.equal(c.text, 'Empty Circuit project \'m1\' made (a design and simulation project). Add its drawings with new_source, then set_top.');
  assert.deepEqual([c.data.mode, c.data.kind, (await P.readProject('m1')).profile, (await P.readProject('m1')).board], ['circuit', 'design', 'logic', null]);
  const b = await ok('new_project', { name: 'm2', start: 'single', board: 'nexys2' });
  assert.deepEqual([b.data.mode, (await P.readProject('m2')).kind, (await P.readProject('m2')).profile, (await P.readProject('m2')).board], ['board', undefined, 'fpga', 'nexys2']);
  const s = await ok('new_project', { name: 'm3', start: 'multi' });
  // (its start's mode said; read, no device on its bench yet: a circuit, what it is its bench's, format 6, #7925)
  assert.deepEqual([s.data.mode, s.data.profile, (await P.readProject('m3')).profile, fs.existsSync(path.join(P.projectDir('m3'), 'bench.circ.json'))], ['system', 'system', 'logic', true]);
  const e = await ok('new_project', { name: 'm4', start: 'multi' });
  assert.deepEqual([e.data.mode, (await P.readProject('m4')).profile], ['system', 'logic']);
  // (refused: a profile with its start, a mode not of the three, a board in Circuit, a System top in Board; nothing made)
  await fails('new_project', { name: 'm5', start: 'circuit', profile: 'fpga' }, 'give start, not profile too (profile is start\'s deprecated alias)');
  await fails('new_project', { name: 'm6', mode: 'fpga' }, 'mode: one of circuit, board, system');
  await fails('new_project', { name: 'm7', start: 'circuit', board: 'basys2' }, 'a Circuit project (start circuit) has no board: give start circuit or a board, not both');
  await fails('new_project', { name: 'm8', start: 'single', top_source_type: 'system' }, 'unknown top_source_type');   // (#5786)
  await fails('new_project', { name: 'm9', start: 'multi', board: 'basys2' }, 'a multi-device project (start multi) has no board nor top document: its bench\'s boards are its nodes (edit_circuit add)');
  const names = (await P.listProjects()).map(p => p.name);
  for (const n of ['m5', 'm6', 'm7', 'm8', 'm9']) assert.ok(!names.includes(n), `${n} not made`);
  // (each project's mode, read from what it is: its old kind, its profile; its silinx.json as it was)
  const list = (await ok('list_projects', {})).data.projects;
  assert.deepEqual(['m1', 'm2', 'm3', 'm4'].map(n => list.find(p => p.name === n).mode), ['circuit', 'board', 'circuit', 'circuit']);
  assert.deepEqual(await Promise.all(['m1', 'm2', 'm3'].map(async n => (await ok('project_info', { project: n })).data.mode)), ['circuit', 'board', 'circuit']);
  // (a project of before #5754: a design project's silinx.json as #3891 wrote it, read in Circuit mode, not rewritten)
  const file = path.join(P.projectDir('m1'), 'silinx.json');
  const bytes = fs.readFileSync(file, 'utf8');
  assert.equal((await ok('project_info', { project: 'm1' })).data.mode, 'circuit');
  assert.equal(fs.readFileSync(file, 'utf8'), bytes);
});

test('#5757 the examples by mode: list_examples\' modes; new_project_from_example mode circuit, a Circuit example with no board; refusals', async () => {
  const l = await ok('list_examples', {});
  const modes = Object.fromEntries(l.data.examples.map(e => [e.name, e.modes]));
  // (gates-fpga and breadboard-fpga FPGA examples only since #7044, the Circuit ones gates-circuit and breadboard-circuit)
  assert.deepEqual([modes['gates-fpga'], modes['breadboard-fpga'], modes['gates-circuit'], modes['blinky-fpga'], modes['uart-avr']], [['board'], ['board'], ['circuit'], ['board'], ['system']]);
  assert.ok(!l.text.includes('a Circuit example too'), l.text);
  const r = await ok('new_project_from_example', { name: 'ce1', example: 'traffic-circuit', start: 'circuit' });
  assert.match(r.text, /^Circuit project 'ce1' made from the example traffic-circuit: top crossing, no board\. Its bench bench\.circ\.json: the module crossing as a chip on a breadboard, 2 clocks, 1 button, 2 switches, 8 LEDs on its ports\. New Project opens it on bench\.circ\.json\. It is untrusted/);
  const pj = await P.readProject('ce1');
  assert.deepEqual([pj.profile, pj.board, pj.constraints, (await ok('project_info', { project: 'ce1' })).data.mode], ['logic', null, null, 'circuit']);
  assert.ok(!fs.existsSync(path.join(P.projectDir('ce1'), 'constraints')) || !fs.readdirSync(path.join(P.projectDir('ce1'), 'constraints')).length, 'its constraints file not copied');
  // (its test bench runs as the example's)
  const s = await ok('simulate', { project: 'ce1' });
  assert.deepEqual(s.data.warnings ?? [], []);
  await fails('new_project_from_example', { name: 'ce2', example: 'blinky-fpga', start: 'circuit' }, 'blinky-fpga is not a circuit example (it starts with single)');
  await fails('new_project_from_example', { name: 'ce3', example: 'traffic-circuit', start: 'circuit', board: 'nexys2' }, 'start circuit: a circuit has no board');
  await fails('new_project_from_example', { name: 'ce5', example: 'gates-fpga', start: 'circuit' }, 'gates-fpga is not a circuit example (it starts with single)');
  await fails('new_project', { name: 'ce4', profile: 'logic', board: 'basys2' }, 'a Circuit project (start circuit) has no board: give start circuit or a board, not both');
});
