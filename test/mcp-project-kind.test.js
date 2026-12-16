// No project type in the MCP (#7925 A2c, the maintainer's decision): new_project's start (circuit, single, multi) only
// chooses what a new project begins with, as New Project's Start with; design_only, kind, profile and mode are no
// arguments of any tool (no alias), set_design_properties takes no profile, and no tool's data says a start, a mode, a
// kind or a profile (list_projects, project_info, list_examples, new_project): what a project is, its bench's devices.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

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

const C_BOARD = 'start circuit: a new project begins with no device; give start circuit or a board, not both';
const M_BOARD = 'start multi: a new project begins with an empty bench; place its devices on it (edit_circuit add), not board, variant or language';

test('#7925 design_only, kind, profile and mode: no argument of new_project, new_project_from_example, list_examples nor set_design_properties (no alias), nothing made', async () => {
  const tools = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/list', params: {} })).result.tools;
  for (const name of ['new_project', 'new_project_from_example', 'list_examples', 'set_design_properties']) {
    const props = tools.find(t => t.name === name).inputSchema.properties;
    for (const k of ['design_only', 'kind', 'profile', 'mode']) assert.equal(props[k], undefined, `${name} ${k}`);
  }
  await fails('new_project', { name: 'k1', profile: 'logic' }, 'unknown profile');
  await fails('new_project', { name: 'k2', design_only: true }, 'unknown design_only');
  await fails('new_project', { name: 'k3', kind: 'design' }, 'unknown kind');
  await fails('new_project', { name: 'k4', mode: 'board' }, 'unknown mode');
  await fails('new_project_from_example', { name: 'k5', example: 'blinky-fpga', mode: 'board' }, 'unknown mode');
  await fails('list_examples', { mode: 'system' }, 'unknown mode');
  await ok('new_project_from_example', { name: 'w1', example: 'blinky-fpga' });
  const before = fs.readFileSync(path.join(P.projectDir('w1'), 'silinx.json'), 'utf8');
  for (const [k, v] of [['profile', 'logic'], ['profile', 'fpga'], ['kind', 'design'], ['design_only', true], ['mode', 'circuit']]) await fails('set_design_properties', { project: 'w1', [k]: v }, `unknown ${k}`);
  assert.equal(fs.readFileSync(path.join(P.projectDir('w1'), 'silinx.json'), 'utf8'), before);
  const names = (await P.listProjects()).map(p => p.name);
  for (const n of ['k1', 'k2', 'k3', 'k4', 'k5']) assert.ok(!names.includes(n), `${n} not made`);
});

test('#7925 new_project start: what it begins with, said and kept nowhere (no start, mode, kind nor profile in its data); refusals name the start', async () => {
  const tools = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/list', params: {} })).result.tools;
  const np = tools.find(t => t.name === 'new_project');
  assert.deepEqual(np.inputSchema.properties.start, { type: 'string', enum: ['circuit', 'single', 'multi'], description: 'Its start: circuit (no device), single (one device, the default), multi (devices linked).' });
  const typed = (d) => ['start', 'mode', 'kind', 'profile'].filter(k => d[k] !== undefined);
  const c = await ok('new_project', { name: 'm1', start: 'circuit' });
  assert.equal(c.text, 'Empty project \'m1\' made: no device on its bench. Add its drawings with new_source, then set_top.');
  assert.deepEqual([typed(c.data), c.data.devices, (await P.readProject('m1')).board ?? null], [[], [], null]);
  const b = await ok('new_project', { name: 'm2', start: 'single', board: 'nexys2' });
  assert.deepEqual([typed(b.data), b.data.board], [[], 'nexys2']);
  const s = await ok('new_project', { name: 'm3', start: 'multi' });
  assert.match(s.text, /^Empty project 'm3' made: no device on its bench bench\.circ\.json yet\. Place its boards on the bench \(edit_circuit add: each a board of the bench\)/);
  assert.deepEqual([typed(s.data), s.data.devices, fs.existsSync(path.join(P.projectDir('m3'), 'bench.circ.json'))], [[], [], true]);
  await fails('new_project', { name: 'm7', start: 'circuit', board: 'basys2' }, C_BOARD);
  await fails('new_project', { name: 'm8', start: 'single', top_source_type: 'system' }, 'unknown top_source_type');   // (#5786)
  await fails('new_project', { name: 'm9', start: 'multi', board: 'basys2' }, M_BOARD);
  const names = (await P.listProjects()).map(p => p.name);
  for (const n of ['m7', 'm8', 'm9']) assert.ok(!names.includes(n), `${n} not made`);
  // (list_projects and project_info: its bench's devices, no type; a circuit's silinx.json not rewritten by reading it)
  const list = (await ok('list_projects', {})).data.projects;
  for (const n of ['m1', 'm2', 'm3']) assert.deepEqual(typed(list.find(p => p.name === n)), [], n);
  assert.deepEqual(list.find(p => p.name === 'm2').devices.map(d => d.board), ['nexys2']);
  const file = path.join(P.projectDir('m1'), 'silinx.json'), bytes = fs.readFileSync(file, 'utf8');
  for (const n of ['m1', 'm2', 'm3']) assert.deepEqual(typed((await ok('project_info', { project: n })).data), [], n);
  assert.equal(fs.readFileSync(file, 'utf8'), bytes);
});

test('#5757 #7925 the examples by start: list_examples\' starts (no modes, no kind); new_project_from_example start circuit, a circuit example with no board; refusals', async () => {
  const l = await ok('list_examples', {});
  const starts = Object.fromEntries(l.data.examples.map(e => [e.name, e.starts]));
  // (gates-fpga an FPGA example only since #7044, the Circuit ones gates-circuit and breadboard-circuit)
  assert.deepEqual([starts['gates-fpga'], starts['gates-circuit'], starts['blinky-fpga'], starts['uart-avr']], [['single'], ['circuit'], ['single'], ['multi']]);
  assert.ok(l.data.examples.every(e => e.modes === undefined && e.kind === undefined));
  const r = await ok('new_project_from_example', { name: 'ce1', example: 'traffic-circuit', start: 'circuit' });
  assert.match(r.text, /^Project 'ce1' made from the example traffic-circuit: top crossing, no board\. Its bench bench\.circ\.json: the module crossing as a chip on a breadboard, 2 clocks, 1 button, 2 switches, 8 LEDs on its ports\. /);
  assert.deepEqual([r.data.start, r.data.mode], [undefined, undefined]);
  const pj = await P.readProject('ce1');
  assert.deepEqual([pj.board ?? null, pj.constraints ?? null], [null, null]);
  assert.ok(!fs.existsSync(path.join(P.projectDir('ce1'), 'constraints')) || !fs.readdirSync(path.join(P.projectDir('ce1'), 'constraints')).length, 'its constraints file not copied');
  // (no HDL test bench: its bench runs by Try it, #8219's D2)
  assert.deepEqual([pj.simTop ?? '', pj.files], ['', []]);
  const s = await ok('try_it', { project: 'ce1', file: 'bench.circ.json', cycles: [{ rst: 1 }, { clk: 1 }, { clk: 0 }, { rst: 0 }] });
  assert.doesNotMatch(s.text, /WARNING|ERROR/);
  await fails('new_project_from_example', { name: 'ce2', example: 'blinky-fpga', start: 'circuit' }, 'blinky-fpga is not a circuit example (it starts with single)');
  await fails('new_project_from_example', { name: 'ce3', example: 'traffic-circuit', start: 'circuit', board: 'nexys2' }, 'start circuit: a circuit has no board');
  await fails('new_project_from_example', { name: 'ce5', example: 'gates-fpga', start: 'circuit' }, 'gates-fpga is not a circuit example (it starts with single)');
});

// #8607: a bench of several devices (or with an instrument) made from an example says what its bench holds, no empty top
// nor a part of its own ("top , no board (xc3s250ecp132-4)" before)
test('#8607 new_project_from_example of a multi-device example: its bench its top, what it holds', async () => {
  for (const [ex, held] of [['uart-fpga-pico', '2 devices: pico, basys2'], ['uart-zynq', '1 device: zybo-z7; 1 instrument: terminal']]) {
    const r = await ok('new_project_from_example', { name: `m_${ex.replace(/-/g, '_')}`, example: ex });
    assert.ok(r.text.startsWith(`Project 'm_${ex.replace(/-/g, '_')}' made from the example ${ex}: its bench its top (${held}). `), r.text);
  }
  // (one device: its top, its board and its part, as before)
  const one = await ok('new_project_from_example', { name: 'm_adc', example: 'adc-pmod' });
  assert.ok(one.text.startsWith("Project 'm_adc' made from the example adc-pmod: top adc_display, basys2 (xc3s250ecp132-4). "), one.text);
});
