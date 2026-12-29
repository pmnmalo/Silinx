// Move to ▸ by the MCP (#7603, core/module-moves.js): move_module between a multi-device project's places (uart-avr: its
// FPGA's modules, the bench, the Library, both ways) and a single device's (traffic-fpga: its drawn modules); a module its
// place still uses refused, its users named, then copied (<module>_<target>) or moved to the Library instead; a Library
// module back into its device, its listing dropped; a hand-written module refused by a microcontroller; the refusals.
// copy_module (#8047, a row dragged with Option / Ctrl): duplicated, or made a Library module both places use (a device
// listing it, the bench a chip of it); a Library module's only referenced.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-module-moves-'); });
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
const tree = (p) => P.fileTree(p);
const fpga = async (p) => JSON.parse(await P.readFile(p, 'bench.circ.json')).parts.find((x) => x.label === 'fpga');
const move = (args) => ok('move_module', { project: 'ua', ...args });

test('#7603 a multi-device project: a used module refused, copied or moved to the Library; back into its device; the bench and back', async () => {
  await P.createProject({ name: 'ua', template: 'uart-avr' });
  await ok('project_info', { project: 'ua' });
  // (debounce, instantiated in fpga/uart.vhd: refused, its user named, nothing moved)
  await fails('move_module', { project: 'ua', module: 'debounce', to: 'bench' }, 'move_module: debounce is still used in fpga (fpga/uart.vhd): leave a copy there, or move it to the Library.');
  assert.ok((await tree('ua')).includes('fpga/debounce.vhd'));
  // a copy left: the bench gets debounce_bench, fpga keeps debounce
  const c = await move({ module: 'debounce', to: 'bench', keep: 'copy' });
  assert.equal(c.text, 'Move to the bench: debounce copied into the bench as debounce_bench (src/debounce_bench.vhd); fpga keeps debounce.');
  assert.ok((await tree('ua')).includes('fpga/debounce.vhd') && (await tree('ua')).includes('src/debounce_bench.vhd'));
  // (a hand-written module refused by a microcontroller first) the Library instead: fpga, which uses it, lists it
  await fails('move_module', { project: 'ua', module: 'sevenseg', to: 'uno', keep: 'library' }, 'move_module: sevenseg is a hand-written HDL module: it goes in an FPGA, not in uno (a microcontroller takes a drawing, its code made in its language)');
  const lib = await move({ module: 'sevenseg', to: 'bench', keep: 'library' });
  assert.equal(lib.text, 'Move to Library: sevenseg (fpga/sevenseg.vhd → lib/sevenseg.vhd); fpga lists it in its Modules.');
  assert.deepEqual((await fpga('ua')).modules, ['sevenseg']);
  // back into fpga: its listing dropped, its users there (fpga/uart.vhd) not in the way
  const back = await move({ module: 'sevenseg', to: 'fpga' });
  assert.equal(back.text, 'Move to fpga: sevenseg (lib/sevenseg.vhd → fpga/sevenseg.vhd); fpga no longer lists it in its Modules.');
  assert.deepEqual(back.data.moved, [{ from: 'lib/sevenseg.vhd', to: 'fpga/sevenseg.vhd' }]);
  assert.equal((await fpga('ua')).modules, undefined);
  // the bench's own module into fpga (at its folder's top, where its sources are), and back
  assert.equal((await move({ module: 'debounce_bench', to: 'fpga' })).text, 'Move to fpga: debounce_bench (src/debounce_bench.vhd → fpga/debounce_bench.vhd).');
  assert.equal((await move({ module: 'debounce_bench', to: 'bench' })).text, 'Move to the bench: debounce_bench (fpga/debounce_bench.vhd → src/debounce_bench.vhd).');
  // refusals
  await fails('move_module', { project: 'ua', module: 'nothing', to: 'bench' }, "move_module: no module 'nothing' in the project");
  await fails('move_module', { project: 'ua', module: 'uart', to: 'nowhere' }, "move_module: no place 'nowhere' in the project: a device's name, bench or lib");
  await fails('move_module', { project: 'ua', module: 'uart', to: 'fpga' }, 'move_module: uart is in fpga already');
  await fails('move_module', { project: 'ua', module: 'uart', to: 'bench', keep: 'maybe' }, "move_module: keep: one of copy, library");
  await fails('move_module', { project: 'ua', module: 'uart', to: 'bench' }, "move_module: uart is still used in fpga (fpga's top): leave a copy there, or move it to the Library.");
  const syn = await ok('check_syntax', { project: 'ua', top: 'uart' });
  assert.doesNotMatch(syn.text, /ERROR/, syn.text);
});

test('#7603 #8219 a single device\'s drawn module: its top\'s instance refuses it; copied to the bench, its drawing alone (the bench has no HDL); to the Library, its HDL made there, and back, its HDL removed', async () => {
  await ok('new_project_from_example', { name: 'tr', example: 'traffic-fpga' });
  await fails('move_module', { project: 'tr', module: 'traffic', to: 'bench' }, 'move_module: traffic is still used in basys2 (basys2/src/top.vhd): leave a copy there, or move it to the Library.');
  const c = await ok('move_module', { project: 'tr', module: 'traffic', to: 'bench', keep: 'copy' });
  assert.equal(c.text, 'Move to the bench: traffic copied into the bench as traffic_bench (src/traffic_bench.fsm.json); basys2 keeps traffic.');
  const t = await tree('tr');
  assert.ok(t.includes('src/traffic_bench.fsm.json') && !t.includes('src/traffic_bench.vhd') && t.includes('basys2/src/traffic.fsm.json') && t.includes('basys2/src/traffic.vhd'), t.join(', '));
  assert.equal(JSON.parse(await P.readFile('tr', 'src/traffic_bench.fsm.json')).generatedFile, undefined);
  // the copy, used by none: to the Library (its HDL file made there), and back to the bench (its HDL file removed)
  const lib = await ok('move_module', { project: 'tr', module: 'traffic_bench', to: 'lib' });
  assert.equal(lib.text, 'Move to Library: traffic_bench (src/traffic_bench.fsm.json → lib/traffic_bench.fsm.json); lib/traffic_bench.vhd generated from lib/traffic_bench.fsm.json.');
  assert.equal(JSON.parse(await P.readFile('tr', 'lib/traffic_bench.fsm.json')).generatedFile, 'lib/traffic_bench.vhd');
  assert.ok((await tree('tr')).includes('lib/traffic_bench.vhd'));
  const back = await ok('move_module', { project: 'tr', module: 'traffic_bench', to: 'bench' });
  assert.equal(back.text, 'Move to the bench: traffic_bench (lib/traffic_bench.fsm.json → src/traffic_bench.fsm.json); lib/traffic_bench.vhd removed: the bench has no HDL.');
  assert.equal(JSON.parse(await P.readFile('tr', 'src/traffic_bench.fsm.json')).generatedFile, undefined);
  assert.deepEqual((await tree('tr')).filter((f) => f.includes('traffic_bench')), ['src/traffic_bench.fsm.json']);
  const syn = await ok('check_syntax', { project: 'tr' });
  assert.doesNotMatch(syn.text, /ERROR|WARNING/, syn.text);
});

const parts = async (p) => JSON.parse(await P.readFile(p, 'bench.circ.json')).parts;
const node = async (p, id) => (await parts(p)).find((x) => x.label === id);

test('#8047 copy_module: duplicated, or made a Library module both places use; a Library module referenced; the refusals', async () => {
  await ok('new_project_from_example', { name: 'cm', example: 'uart-avr' });
  const copy = (args) => ok('copy_module', { project: 'cm', ...args });
  // duplicate: the bench gets debounce_bench, fpga keeps debounce (not asked whether its place uses it)
  assert.equal((await copy({ module: 'debounce', to: 'bench', as: 'duplicate' })).text, 'Move to the bench: debounce copied into the bench as debounce_bench (src/debounce_bench.vhd); fpga keeps debounce.');
  assert.ok((await tree('cm')).includes('fpga/debounce.vhd') && (await tree('cm')).includes('src/debounce_bench.vhd'));
  // library, onto the bench: into lib/, fpga listing it, the bench a chip of it
  const chips = (await parts('cm')).length;
  const lib = await copy({ module: 'sevenseg', to: 'bench', as: 'library' });
  assert.equal(lib.text, 'Move to Library: sevenseg (fpga/sevenseg.vhd → lib/sevenseg.vhd); fpga lists it in its Modules; sevenseg: its virtual chip U1 placed on the bench.');
  assert.deepEqual(lib.data.moved, [{ from: 'fpga/sevenseg.vhd', to: 'lib/sevenseg.vhd' }]);
  assert.deepEqual((await node('cm', 'fpga')).modules, ['sevenseg']);
  assert.equal((await parts('cm')).length, chips + 1);
  assert.equal((await parts('cm')).find((x) => x.id === 'U1').type, 'module:sevenseg');
  // library, onto a microcontroller: a drawing, listed by both
  await ok('new_source', { project: 'cm', type: 'fsm', name: 'seq', node: 'fpga' });
  assert.equal((await copy({ module: 'seq', to: 'uno', as: 'library' })).text, 'Move to Library: seq (fpga/src/seq.fsm.json → lib/seq.fsm.json, fpga/src/seq.vhd → lib/seq.vhd); fpga lists it in its Modules; uno lists it in its Modules.');
  assert.deepEqual((await node('cm', 'fpga')).modules, ['sevenseg', 'seq']);
  assert.deepEqual((await node('cm', 'uno')).modules, ['seq']);
  // a Library module: as moot, referenced (a device listing it, the bench a chip; listed already said)
  await ok('new_source', { project: 'cm', type: 'fsm', name: 'seq2', node: 'lib' });
  assert.equal((await copy({ module: 'seq2', to: 'uno' })).text, 'seq2 placed in uno: its Modules now seq, seq2');
  assert.equal((await copy({ module: 'seq2', to: 'fpga', as: 'duplicate' })).text, 'seq2 placed in fpga: its Modules now sevenseg, seq, seq2');
  assert.equal((await copy({ module: 'seq2', to: 'fpga' })).text, "seq2 is in fpga's Modules already");
  assert.equal((await copy({ module: 'sevenseg', to: 'bench' })).text, 'sevenseg: its virtual chip U2 placed on the bench');
  assert.ok(!(await tree('cm')).some((f) => /seq2_|sevenseg_/.test(f)));
  // refusals, nothing changed
  const before = (await tree('cm')).join();
  await fails('copy_module', { project: 'cm', module: 'uart_tx', to: 'bench' }, "copy_module: as: duplicate or library, not ''");
  await fails('copy_module', { project: 'cm', module: 'uart_tx', to: 'bench', as: 'maybe' }, 'copy_module: as: one of duplicate, library');
  await fails('copy_module', { project: 'cm', module: 'uart_tx', to: 'lib', as: 'library' }, "copy_module: no place 'lib' in the project: a device's name or bench");
  await fails('copy_module', { project: 'cm', module: 'uart_tx', to: 'fpga', as: 'library' }, 'copy_module: uart_tx is in fpga already');
  await fails('copy_module', { project: 'cm', module: 'uart_tx', to: 'uno', as: 'library' }, 'copy_module: uart_tx is a hand-written HDL module: it goes in an FPGA, not in uno (a microcontroller takes a drawing, its code made in its language)');
  await fails('copy_module', { project: 'cm', module: 'nothing', to: 'bench', as: 'duplicate' }, "copy_module: no module 'nothing' in the project");
  assert.equal((await tree('cm')).join(), before);
  const syn = await ok('check_syntax', { project: 'cm', top: 'uart' });
  assert.doesNotMatch(syn.text, /ERROR|WARNING/, syn.text);
});

test('#8047 move_module keep library onto a microcontroller: a drawing with its HDL listed by it (a regression: drawn by its HDL)', async () => {
  await ok('new_project_from_example', { name: 'kl', example: 'uart-avr' });
  await ok('new_source', { project: 'kl', type: 'fsm', name: 'seq', node: 'fpga' });
  const r = await ok('move_module', { project: 'kl', module: 'seq', to: 'uno', keep: 'library' });
  assert.equal(r.text, 'Move to Library: seq (fpga/src/seq.fsm.json → lib/seq.fsm.json, fpga/src/seq.vhd → lib/seq.vhd); fpga lists it in its Modules; uno lists it in its Modules.');
  assert.deepEqual((await node('kl', 'uno')).modules, ['seq']);
});

// blinky-fpga with a second Basys2, fpga (#8236: its top, top, instantiates five modules of basys2)
async function twoBoards(p) {
  await ok('new_project_from_example', { name: p, example: 'blinky-fpga' });
  await ok('edit_circuit', { project: p, path: 'bench.circ.json', operations: [{ op: 'add', type: 'fpga-basys2', at: [0, 900] }] });
}
const SUBS = ['bcd_counter', 'sevenseg', 'knight', 'prescaler', 'speed_ctrl'];
const MOVED = 'Move to Library: top (basys2/src/top.vhd → lib/top.vhd, basys2/sim/tb_top.vhd → lib/sim/tb_top.vhd); bcd_counter (basys2/src/bcd_counter.vhd → lib/bcd_counter.vhd); sevenseg (basys2/src/sevenseg.v → lib/sevenseg.v); knight (basys2/src/knight.vhd → lib/knight.vhd); prescaler (basys2/src/counter.v → lib/counter.v); speed_ctrl (basys2/src/speed_ctrl.asm.json → lib/speed_ctrl.asm.json, basys2/src/speed_ctrl.vhd → lib/speed_ctrl.vhd); basys2 lists them in its Modules';
const listing = async (p) => (await parts(p)).filter((x) => x.label).map((x) => [x.label, x.modules ?? []]);

test('#8236 copy_module as library of a module with sub-modules: refused without submodules, its sub-modules named; true moves them, both devices listing them; false the module alone', async () => {
  await twoBoards('cs');
  // (before #8236: top moved alone, fpga listing a Library module whose sub-modules are basys2's)
  await fails('copy_module', { project: 'cs', module: 'top', to: 'fpga', as: 'library' }, 'copy_module: top instantiates bcd_counter, sevenseg, knight, prescaler, speed_ctrl of basys2: move them to the Library too, or top alone? (submodules true or false)');
  assert.ok((await tree('cs')).includes('basys2/src/top.vhd') && !(await tree('cs')).some((f) => f.startsWith('lib/')), 'nothing moved');
  const r = await ok('copy_module', { project: 'cs', module: 'top', to: 'fpga', as: 'library', submodules: true });
  assert.equal(r.text, `${MOVED}; fpga lists them in its Modules.`);
  assert.deepEqual(r.data.submodules, SUBS);
  assert.deepEqual(await listing('cs'), [['basys2', ['top', ...SUBS]], ['fpga', ['top', ...SUBS]]]);
  assert.equal(JSON.parse(await P.readFile('cs', 'lib/speed_ctrl.asm.json')).generatedFile, 'lib/speed_ctrl.vhd');
  const syn = await ok('check_syntax', { project: 'cs', top: 'top' });
  assert.doesNotMatch(syn.text, /ERROR|WARNING/, syn.text);
  // false: top alone, fpga listing it alone
  await twoBoards('cs1');
  const a = await ok('copy_module', { project: 'cs1', module: 'top', to: 'fpga', as: 'library', submodules: false });
  assert.equal(a.text, 'Move to Library: top (basys2/src/top.vhd → lib/top.vhd, basys2/sim/tb_top.vhd → lib/sim/tb_top.vhd); basys2 lists it in its Modules; fpga lists it in its Modules.');
  assert.deepEqual(a.data.submodules, []);
  assert.deepEqual(await listing('cs1'), [['basys2', ['top']], ['fpga', ['top']]]);
  assert.ok((await tree('cs1')).includes('basys2/src/bcd_counter.vhd'));
  // onto the bench: its sub-modules asked too, then a chip of it
  await twoBoards('cs2');
  await fails('copy_module', { project: 'cs2', module: 'top', to: 'bench', as: 'library' }, 'copy_module: top instantiates bcd_counter, sevenseg, knight, prescaler, speed_ctrl of basys2: move them to the Library too, or top alone? (submodules true or false)');
  const b = await ok('copy_module', { project: 'cs2', module: 'top', to: 'bench', as: 'library', submodules: true });
  assert.match(b.text, /; basys2 lists them in its Modules; top: its virtual chip U\d+ placed on the bench\.$/);
  // (duplicate: not asked)
  assert.equal((await ok('copy_module', { project: 'cs1', module: 'knight', to: 'fpga', as: 'duplicate' })).text, 'Move to fpga: knight copied into fpga as knight_fpga (fpga/src/knight_fpga.vhd); basys2 keeps knight.');
});

test('#8236 move_module into the Library (keep library, or to lib) of a module with sub-modules: refused without submodules; true moves them, the target listing them', async () => {
  await twoBoards('ms');
  // (top, basys2's top: its use asked first, then its sub-modules)
  await fails('move_module', { project: 'ms', module: 'top', to: 'fpga' }, "move_module: top is still used in basys2 (basys2's top): leave a copy there, or move it to the Library.");
  await fails('move_module', { project: 'ms', module: 'top', to: 'fpga', keep: 'library' }, 'move_module: top instantiates bcd_counter, sevenseg, knight, prescaler, speed_ctrl of basys2: move them to the Library too, or top alone? (submodules true or false)');
  assert.ok(!(await tree('ms')).some((f) => f.startsWith('lib/')), 'nothing moved');
  const r = await ok('move_module', { project: 'ms', module: 'top', to: 'fpga', keep: 'library', submodules: true });
  assert.equal(r.text, `${MOVED}; fpga lists them in its Modules.`);
  assert.deepEqual(r.data.submodules, SUBS);
  assert.deepEqual(await listing('ms'), [['basys2', ['top', ...SUBS]], ['fpga', ['top', ...SUBS]]]);
  // to lib: asked too; false the module alone
  await twoBoards('ms1');
  await fails('move_module', { project: 'ms1', module: 'top', to: 'lib' }, 'move_module: top instantiates bcd_counter, sevenseg, knight, prescaler, speed_ctrl of basys2: move them to the Library too, or top alone? (submodules true or false)');
  const a = await ok('move_module', { project: 'ms1', module: 'top', to: 'lib', submodules: false });
  assert.equal(a.text, 'Move to Library: top (basys2/src/top.vhd → lib/top.vhd, basys2/sim/tb_top.vhd → lib/sim/tb_top.vhd); basys2 lists it in its Modules.');
  assert.deepEqual(await listing('ms1'), [['basys2', ['top']], ['fpga', []]]);
  // (a module with none: not asked)
  assert.equal((await ok('move_module', { project: 'ms1', module: 'knight', to: 'fpga', keep: 'library' })).text, 'Move to Library: knight (basys2/src/knight.vhd → lib/knight.vhd); basys2 lists it in its Modules; fpga lists it in its Modules.');
});

test('#8219 a drawing moved to the bench: its HDL file changed outside Silinx kept in a version, removed, a WARNING; its test bench left out of the project, its file kept', async () => {
  await ok('new_project_from_example', { name: 'ed', example: 'traffic-fpga' });
  await ok('new_source', { project: 'ed', type: 'fsm', name: 'seq' });
  await ok('new_source', { project: 'ed', type: 'test_bench', name: 'tb_seq', module: 'seq' });
  const edited = `${await P.readFile('ed', 'basys2/src/seq.vhd')}-- a line of the user's\n`;
  await P.writeFile('ed', 'basys2/src/seq.vhd', edited);
  const r = await ok('move_module', { project: 'ed', module: 'seq', to: 'bench' });
  assert.equal(r.text, [
    'Move to the bench: seq (basys2/src/seq.fsm.json → src/seq.fsm.json); basys2/src/seq.vhd removed: the bench has no HDL.',
    'WARNING: basys2/src/seq.vhd was changed outside Silinx or has no silinx-sync line: removed, the bench having no HDL (#8219); its text is kept in version 1 ("basys2/src/seq.vhd changed outside Silinx").',
    'WARNING: basys2/sim/tb_seq.vhd left out of the project: a bench has no HDL test bench, its simulation is Try it\'s (#8219); its file is kept.',
  ].join('\n'));
  // (the version: its reason, the edited text in it)
  const V = await import('../server/versions.js');
  assert.deepEqual((await V.serverVersions(P).list('ed')).map((v) => v.reason), ['before-bench']);
  assert.equal((await V.serverVersions(P).read('ed', '1')).files['basys2/src/seq.vhd'], edited);
  const pj = await P.readProject('ed');
  assert.deepEqual([(pj.files || []).filter((f) => /seq/.test(f.path)).map((f) => f.path), (await tree('ed')).filter((f) => /seq/.test(f))], [[], ['basys2/sim/tb_seq.vhd', 'src/seq.fsm.json']]);
  assert.equal(JSON.parse(await P.readFile('ed', 'src/seq.fsm.json')).generatedFile, undefined);
});
