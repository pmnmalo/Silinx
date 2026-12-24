// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The moves between the two scopes (#7430, core/library-moves.js) by the MCP: move_to_library on an HDL module (pong-fpga's
// debounce: its file into lib/, its device listing it) and on a drawing (traffic-fpga's state diagram: the drawing and its
// HDL file into lib/, its link followed, its test bench into lib/sim/); make_local_copy back (a copy <module>_<device> in the device's folder, its
// instances renamed, its listing dropped); their refusals; Check Syntax clean after each.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-library-moves-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text.replace(/\n\[End of untrusted[\s\S]*$/, ''), data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, text) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, text); };
const read = (p, f) => fs.readFileSync(path.join(P.projectDir(p), f), 'utf8');
const bench = (p) => JSON.parse(read(p, 'bench.circ.json'));
const clean = async (p) => { const r = await ok('check_syntax', { project: p }); assert.doesNotMatch(r.text, /ERROR|WARNING/, r.text); };

test('#7430 an HDL module moved to the Library, listed by its device; its local copy back, its instances renamed, unlisted', async () => {
  await ok('new_project_from_example', { name: 'mv', example: 'pong-fpga' });
  const m = await ok('move_to_library', { project: 'mv', module: 'debounce' });
  assert.equal(m.text, 'Move to Library: debounce (basys2/src/debounce.v → lib/debounce.v); basys2 lists it in its Modules.');
  const tree = await P.fileTree('mv');
  assert.ok(tree.includes('lib/debounce.v') && !tree.includes('basys2/src/debounce.v'), tree.join(', '));
  assert.deepEqual(bench('mv').parts.find((p) => p.label === 'basys2').modules, ['debounce']);
  await clean('mv');
  await fails('move_to_library', { project: 'mv', module: 'debounce' }, 'move_to_library: debounce is a Library module already (lib/debounce.v)');
  await fails('move_to_library', { project: 'mv', module: 'nothere' }, "move_to_library: no module 'nothere' in the project");
  // (its local copy for basys2: debounce_basys2 in its folder, pong's four instances renamed, its listing dropped)
  const c = await ok('make_local_copy', { project: 'mv', module: 'debounce', node: 'basys2' });
  assert.equal(c.text, 'Make Local Copy: debounce copied into basys2 as debounce_basys2 (basys2/src/debounce_basys2.v); its instances there renamed (basys2/src/pong.v); basys2 no longer lists debounce.');
  assert.match(read('mv', 'basys2/src/debounce_basys2.v'), /module debounce_basys2\b/);
  assert.equal((read('mv', 'basys2/src/pong.v').match(/\bdebounce_basys2\b/g) || []).length, 4);
  assert.equal(bench('mv').parts.find((p) => p.label === 'basys2').modules, undefined);
  await clean('mv');
  await fails('make_local_copy', { project: 'mv', module: 'debounce', node: 'basys2' }, "make_local_copy: a module named 'debounce_basys2' exists already in basys2: rename it first");
  await fails('make_local_copy', { project: 'mv', module: 'sevenseg', node: 'basys2' }, 'make_local_copy: sevenseg is no Library module: its file is basys2/src/sevenseg.v');
  await fails('make_local_copy', { project: 'mv', module: 'debounce', node: 'nexys9' }, "make_local_copy: no device 'nexys9' in the project");
});

test('#7430 a drawing moved to the Library, its HDL with it, its link followed; its local copy linked to its own HDL', async () => {
  await ok('new_project_from_example', { name: 'dr', example: 'traffic-fpga' });
  const m = await ok('move_to_library', { project: 'dr', module: 'traffic' });
  assert.equal(m.text, 'Move to Library: traffic (basys2/src/traffic.fsm.json → lib/traffic.fsm.json, basys2/src/traffic.vhd → lib/traffic.vhd, basys2/sim/tb_traffic.vhd → lib/sim/tb_traffic.vhd); basys2 lists it in its Modules.');
  assert.ok((await P.fileTree('dr')).includes('lib/sim/tb_traffic.vhd'));   // (its test bench the Library's too)
  assert.equal(JSON.parse(read('dr', 'lib/traffic.fsm.json')).generatedFile, 'lib/traffic.vhd');
  await clean('dr');
  const c = await ok('make_local_copy', { project: 'dr', module: 'traffic', node: 'basys2' });
  assert.match(c.text, /^Make Local Copy: traffic copied into basys2 as traffic_basys2 \(basys2\/src\/traffic_basys2\.fsm\.json\); its instances there renamed \(basys2\/src\/top\.vhd\); basys2 no longer lists traffic\.$/);
  assert.equal(JSON.parse(read('dr', 'basys2/src/traffic_basys2.fsm.json')).generatedFile, 'basys2/src/traffic_basys2.vhd');
  assert.match(read('dr', 'basys2/src/traffic_basys2.vhd'), /entity traffic_basys2 is/);
  assert.ok(!fs.existsSync(path.join(P.projectDir('dr'), 'lib/traffic_basys2.vhd')));
  await clean('dr');
  // (a file of its name in lib/ already: refused, nothing moved)
  await ok('write_file', { project: 'dr', path: 'lib/timer.vhd', text: '-- not the timer\n' });
  await fails('move_to_library', { project: 'dr', module: 'timer' }, 'move_to_library: lib/timer.vhd already exists: the Library has a file of that name');
  assert.ok((await P.fileTree('dr')).includes('basys2/src/timer.vhd'));
});

test('#7736 Make Local Copy for the bench\'s use: <module>_bench in the root\'s src/, the bench\'s chips of it retargeted, the Library\'s kept; Check Syntax clean', async () => {
  await ok('new_project_from_example', { name: 'bc', example: 'pong-fpga' });
  await ok('move_to_library', { project: 'bc', module: 'debounce' });
  // (two chips of debounce on the bench)
  const b = bench('bc');
  b.parts.push({ id: 'U8', type: 'module:debounce', x: 0, y: 900 }, { id: 'U9', type: 'module:Debounce', x: 0, y: 1000 });
  fs.writeFileSync(path.join(P.projectDir('bc'), 'bench.circ.json'), JSON.stringify(b, null, 2));
  const c = await ok('make_local_copy', { project: 'bc', module: 'debounce', node: 'bench' });
  assert.equal(c.text, 'Make Local Copy: debounce copied into the bench as debounce_bench (src/debounce_bench.v); its 2 chip(s) on the bench now of debounce_bench.');
  assert.deepEqual([c.data.module, c.data.files, c.data.chips], ['debounce_bench', ['src/debounce_bench.v'], 2]);
  assert.match(read('bc', 'src/debounce_bench.v'), /module debounce_bench\b/);
  assert.deepEqual(bench('bc').parts.filter((p) => /^module:/.test(p.type)).map((p) => [p.id, p.type]), [['U8', 'module:debounce_bench'], ['U9', 'module:debounce_bench']]);
  // (the Library keeps debounce, basys2 still listing it)
  assert.ok((await P.fileTree('bc')).includes('lib/debounce.v'));
  assert.deepEqual(bench('bc').parts.find((p) => p.label === 'basys2').modules, ['debounce']);
  await clean('bc');
  await fails('make_local_copy', { project: 'bc', module: 'debounce', node: 'bench' }, "make_local_copy: a module named 'debounce_bench' exists already in the bench: rename it first");
});

test('#8229 Move to Library of a module with sub-modules: refused without submodules, its sub-modules named; true moves them, listed; false the module alone', async () => {
  await ok('new_project_from_example', { name: 'sm', example: 'blinky-fpga' });
  // (before #8229: top moved alone, its five sub-modules left in basys2)
  await fails('move_to_library', { project: 'sm', module: 'top' }, 'move_to_library: top instantiates bcd_counter, sevenseg, knight, prescaler, speed_ctrl of basys2: move them to the Library too, or top alone? (submodules true or false)');
  assert.ok((await P.fileTree('sm')).includes('basys2/src/top.vhd'), 'nothing moved');
  const m = await ok('move_to_library', { project: 'sm', module: 'top', submodules: true });
  assert.equal(m.text, 'Move to Library: top (basys2/src/top.vhd → lib/top.vhd, basys2/sim/tb_top.vhd → lib/sim/tb_top.vhd); bcd_counter (basys2/src/bcd_counter.vhd → lib/bcd_counter.vhd); sevenseg (basys2/src/sevenseg.v → lib/sevenseg.v); knight (basys2/src/knight.vhd → lib/knight.vhd); prescaler (basys2/src/counter.v → lib/counter.v); speed_ctrl (basys2/src/speed_ctrl.asm.json → lib/speed_ctrl.asm.json, basys2/src/speed_ctrl.vhd → lib/speed_ctrl.vhd); basys2 lists them in its Modules.');
  assert.deepEqual(m.data.submodules, ['bcd_counter', 'sevenseg', 'knight', 'prescaler', 'speed_ctrl']);
  assert.deepEqual(bench('sm').parts.find((p) => p.label === 'basys2').modules, ['top', 'bcd_counter', 'sevenseg', 'knight', 'prescaler', 'speed_ctrl']);
  assert.equal(JSON.parse(read('sm', 'lib/speed_ctrl.asm.json')).generatedFile, 'lib/speed_ctrl.vhd');
  assert.deepEqual((await P.fileTree('sm')).filter((f) => f.startsWith('basys2/')), ['basys2/constraints/top.ucf']);
  await clean('sm');
  // false: the module alone, its sub-modules kept where they are
  await ok('new_project_from_example', { name: 'sm1', example: 'blinky-fpga' });
  const a = await ok('move_to_library', { project: 'sm1', module: 'top', submodules: false });
  assert.equal(a.text, 'Move to Library: top (basys2/src/top.vhd → lib/top.vhd, basys2/sim/tb_top.vhd → lib/sim/tb_top.vhd); basys2 lists it in its Modules.');
  assert.deepEqual(a.data.submodules, []);
  assert.ok((await P.fileTree('sm1')).includes('basys2/src/bcd_counter.vhd'));
  await clean('sm1');
  // (a module with none: not asked; a Library sub-module not moved again: knight's, speed_ctrl's place)
  await ok('new_project_from_example', { name: 'sm2', example: 'blinky-fpga' });
  assert.equal((await ok('move_to_library', { project: 'sm2', module: 'knight' })).text, 'Move to Library: knight (basys2/src/knight.vhd → lib/knight.vhd); basys2 lists it in its Modules.');
  await fails('move_to_library', { project: 'sm2', module: 'top' }, 'move_to_library: top instantiates bcd_counter, sevenseg, prescaler, speed_ctrl of basys2: move them to the Library too, or top alone? (submodules true or false)');
});

test('#8230 Make Local Copy of a device\'s Library top: its top the copy, in its src/ (a device with no folder yet too); the other device keeps the Library\'s', async () => {
  // (the maintainer's project: blinky-fpga with a second Basys2, top and its sub-modules in the Library, both boards' top)
  await ok('new_project_from_example', { name: 'lc', example: 'blinky-fpga' });
  await ok('edit_circuit', { project: 'lc', path: 'bench.circ.json', operations: [{ op: 'add', type: 'fpga-basys2', at: [0, 900] }] });
  await ok('move_to_library', { project: 'lc', module: 'top', submodules: true });
  await ok('copy_module', { project: 'lc', module: 'top', to: 'fpga' });
  const b = bench('lc');
  b.parts.find((p) => p.label === 'fpga').module = 'top';   // (fpga's top the Library's too: #8228's set_top node)
  fs.writeFileSync(path.join(P.projectDir('lc'), 'bench.circ.json'), JSON.stringify(b, null, 2));
  const parts = () => bench('lc').parts.map((p) => [p.label, p.module ?? null, p.modules ?? []]);
  const SUBS = ['bcd_counter', 'sevenseg', 'knight', 'prescaler', 'speed_ctrl'];
  assert.deepEqual(parts(), [['basys2', 'top', ['top', ...SUBS]], ['fpga', 'top', ['top']]]);
  // (before #8230: the copy made, basys2's top still top, the Library's)
  const c = await ok('make_local_copy', { project: 'lc', module: 'top', node: 'basys2' });
  assert.equal(c.text, 'Make Local Copy: top copied into basys2 as top_basys2 (basys2/src/top_basys2.vhd); basys2\'s top module is now top_basys2; basys2 no longer lists top.');
  assert.deepEqual([c.data.module, c.data.files, c.data.top], ['top_basys2', ['basys2/src/top_basys2.vhd'], 'top_basys2']);
  assert.deepEqual(parts(), [['basys2', 'top_basys2', SUBS], ['fpga', 'top', ['top']]]);
  assert.match(read('lc', 'basys2/src/top_basys2.vhd'), /entity top_basys2 is/);
  assert.match(read('lc', 'lib/top.vhd'), /entity top is/);
  // (a device with no folder yet, fpga: its folder made, its src/)
  const f = await ok('make_local_copy', { project: 'lc', module: 'top', node: 'fpga' });
  assert.equal(f.text, 'Make Local Copy: top copied into fpga as top_fpga (fpga/src/top_fpga.vhd); fpga\'s top module is now top_fpga; fpga no longer lists top.');
  assert.deepEqual(parts(), [['basys2', 'top_basys2', SUBS], ['fpga', 'top_fpga', []]]);
  for (const t of ['top_basys2', 'top_fpga']) {
    const r = await ok('check_syntax', { project: 'lc', top: t });
    assert.doesNotMatch(r.text, /ERROR|WARNING/, r.text);
  }
});
