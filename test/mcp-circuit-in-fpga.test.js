// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// No Digital Electronic Circuit inside an FPGA (#8042, the maintainer's; core/source-types.js DEVICE_SOURCES, the source
// guard core/source-guard.js): the MCP's every way in refused with the guard's one message, nothing written: new_source,
// write_file, add_to_project, move_module (the bench's and the Library's), rename_file, import_source (a drawing judged
// by its kind, importFileRefusal), implement_in (a bench's circuit chip into its FPGA, refused before its pins are
// asked about); a circuit already in an FPGA's folder (a project of before) said by project_info, how to fix it; the
// bench and the Library still take one.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.deepEqual([r.isError, r.text], [true, `${name}: ${message}`]); };
const dir = (...p) => path.join(P.projectDir('r'), ...p);
// what a Basys2 takes, as the guard says it
const TAKES = 'it takes .v, .sv, .vh, .vhd, .vhdl, .ucf, .mem, .hex, .c, .cpp, .h, .hpp, schematics, state diagrams, ASM charts, Petri nets, truth tables, register maps and guided labs';
const NOT = (f) => `${f}: a circuit is not a source of an FPGA: ${TAKES}`;

before(async () => {
  tmp = await scratchEnv('silinx-mcp-circuit-in-fpga-');
  fs.mkdirSync(path.join(tmp, 'exchange'));
  process.env.SILINX_MCP_FOLDER = path.join(tmp, 'exchange');
  await ok('new_project', { name: 'r', board: 'basys2' });
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#8042 new_source: no circuit in the Basys2; the bench and the Library take one', async () => {
  await fails('new_source', { project: 'r', type: 'circuit', name: 'c1' }, 'Digital Electronic Circuit: not a source of an FPGA');
  assert.equal(fs.existsSync(dir('basys2/src/c1.circ.json')), false);
  const b = await ok('new_source', { project: 'r', type: 'circuit', name: 'c2', node: 'bench' });
  // (the bench's: no HDL file, its HDL made in memory where a flow reads it, #8219; the root's src/ the bench's while the
  // Basys2's folder is still empty, #8391, #8769)
  assert.deepEqual(b.text.split('\n'), ['Created Digital Electronic Circuit \'src/c2.circ.json\'.']);
  assert.equal(fs.existsSync(dir('src/c2.vhd')), false);
  const l = await ok('new_source', { project: 'r', type: 'circuit', name: 'c3', node: 'lib' });
  assert.deepEqual(l.text.split('\n'), ['Created Digital Electronic Circuit \'lib/c3.circ.json\'.', 'lib/c3.vhd generated from lib/c3.circ.json']);
  // (a schematic still the FPGA's)
  await ok('new_source', { project: 'r', type: 'schematic', name: 's1' });
  assert.ok(fs.existsSync(dir('basys2/src/s1.sch.json')));
});

test('#8042 write_file, add_to_project, move_module, rename_file, import_source: a circuit into the Basys2 refused, nothing written', async () => {
  const circ = fs.readFileSync(dir('src/c2.circ.json'), 'utf8');
  await fails('write_file', { project: 'r', path: 'basys2/src/c4.circ.json', text: circ.replace('"c2"', '"c4"') }, NOT('basys2/src/c4.circ.json'));
  assert.equal(fs.existsSync(dir('basys2/src/c4.circ.json')), false);
  fs.writeFileSync(dir('basys2/src/c5.circ.json'), circ.replace('"c2"', '"c5"'));
  await fails('add_to_project', { project: 'r', path: 'basys2/src/c5.circ.json' }, NOT('basys2/src/c5.circ.json'));
  fs.rmSync(dir('basys2/src/c5.circ.json'));
  // (the bench's circuit and the Library's: Move to ▸'s refusal, both where they were)
  await fails('move_module', { project: 'r', module: 'c2', to: 'basys2' }, NOT('basys2/src/c2.circ.json'));
  await fails('move_module', { project: 'r', module: 'c3', to: 'basys2' }, NOT('basys2/src/c3.circ.json'));
  assert.deepEqual([fs.existsSync(dir('src/c2.circ.json')), fs.existsSync(dir('lib/c3.circ.json'))], [true, true]);
  await fails('rename_file', { project: 'r', from: 'src/c2.circ.json', to: 'basys2/src/c2.circ.json' }, NOT('basys2/src/c2.circ.json'));
  // (a .circ.json no longer taken as any .json)
  fs.writeFileSync(path.join(tmp, 'exchange', 'c6.circ.json'), circ.replace('"c2"', '"c6"'));
  await fails('import_source', { project: 'r', files: ['c6.circ.json'] }, `files: ${NOT('c6.circ.json')}`);
  assert.deepEqual(fs.readdirSync(dir('basys2/src')).filter((f) => f.endsWith('.circ.json')), []);
});

test('#8042 implement_in: a bench\'s circuit chip into the Basys2 refused before its pins are asked about, the bench as it was', async () => {
  await ok('new_source', { project: 'r', type: 'circuit', name: 'c7', node: 'bench', template: 'io', template_params: { n: 1, m: 1 } });
  await ok('edit_circuit', { project: 'r', path: 'bench.circ.json', operations: [{ op: 'add', type: 'module:c7', at: [10, 40] }] });
  const bench = fs.readFileSync(dir('bench.circ.json'), 'utf8');
  await fails('implement_in', { project: 'r', chip: 'U1', device: 'basys2' }, NOT('src/c7.circ.json'));
  assert.equal(fs.readFileSync(dir('bench.circ.json'), 'utf8'), bench);
  assert.deepEqual([fs.existsSync(dir('src/c7.circ.json')), fs.existsSync(dir('basys2/src/c7.circ.json'))], [true, false]);
});

test('#8042 a circuit already in the Basys2\'s folder (a project of before): project_info warns how to fix it, the file left as it is', async () => {
  const circ = fs.readFileSync(dir('src/c2.circ.json'), 'utf8');
  fs.writeFileSync(dir('basys2/src/old.circ.json'), circ.replace('"c2"', '"old"'));
  const i = await ok('project_info', { project: 'r' });
  const warn = `${NOT('basys2/src/old.circ.json')} (left as it is: move it to the bench (its row's Move to ▸ Bench), or remove it from the project)`;
  assert.deepEqual(i.text.split('\n').filter((l) => l.startsWith('WARNING:')), [`WARNING: ${warn}`]);
  assert.deepEqual(i.data.misplaced, [`WARNING: ${warn}`]);
  assert.ok(fs.existsSync(dir('basys2/src/old.circ.json')));
  fs.rmSync(dir('basys2/src/old.circ.json'));
});
