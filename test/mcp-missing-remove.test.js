// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// remove_from_project on a missing module (#7940, server/mcp-module-remove.js, as the Design pane's Remove of its missing
// row): its references removed (a chip of the bench, a device's listing, a Library module's listing whose files are gone),
// at one place or everywhere, nothing deleted; the refusals. A bench module removed takes its chips with it (#7942); a
// module renamed renames its chips and listings on the bench (#7941).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-missing-remove-'); });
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
const file = (p, f) => path.join(P.projectDir(p), f);
const bench = (p) => JSON.parse(fs.readFileSync(file(p, 'bench.circ.json'), 'utf8'));
const edit = (p, f) => { const b = bench(p); f(b); fs.writeFileSync(file(p, 'bench.circ.json'), JSON.stringify(b, null, 2)); };
const device = (p) => bench(p).parts.find((x) => x.label === 'basys2');
const chips = (p) => bench(p).parts.filter((x) => /^module:/.test(x.type)).map((x) => `${x.id}:${x.type}`);
const AAA = 'library ieee;\nuse ieee.std_logic_1164.all;\n\nentity aaa is\n  port (a : in std_logic; y : out std_logic);\nend entity;\n\narchitecture rtl of aaa is\nbegin\n  y <= not a;\nend architecture;\n';

test('#7940 a missing module: its chip, its listing, at one place or everywhere; nothing deleted; the refusals', async () => {
  await ok('new_project_from_example', { name: 'gone', example: 'pong-fpga' });
  // (a chip U2 of aaa and a listing of aaa by basys2, aaa's source nowhere: as a file lost)
  edit('gone', (b) => { b.parts.push({ id: 'U2', type: 'module:aaa', x: 0, y: 900 }, { id: 'U3', type: 'module:aaa', x: 0, y: 1000 }); b.parts.find((x) => x.label === 'basys2').modules = ['aaa']; });
  const files = () => fs.readdirSync(P.projectDir('gone'), { recursive: true }).filter((f) => !f.startsWith('.silinx')).sort();
  const tree = files();
  const c = await ok('remove_from_project', { project: 'gone', module: 'aaa', place: 'U2' });
  assert.equal(c.text, 'U2 (aaa) deleted from the bench.\naaa removed from the project: its source is missing, no file to delete.');
  const { untrusted, ...data } = c.data;
  assert.deepEqual(data, { project: 'gone', module: 'aaa', place: 'U2', removed: [], deleted: [], uses: ['U2 (aaa) deleted from the bench.'] });
  assert.deepEqual([chips('gone'), device('gone').modules], [['U3:module:aaa'], ['aaa']]);
  // (everywhere: its other chip and its listing)
  const all = await ok('remove_from_project', { project: 'gone', module: 'AAA' });
  assert.equal(all.text, 'basys2 no longer lists AAA.\nU3 (AAA) deleted from the bench.\nAAA removed from the project: its source is missing, no file to delete.');
  assert.deepEqual([chips('gone'), device('gone').modules, device('gone').module], [[], undefined, 'pong']);
  // (no file of the project's touched but the bench)
  assert.deepEqual(files(), tree);
  // (the refusals: no reference left, a module that is there, with a path, files deleted)
  await fails('remove_from_project', { project: 'gone', module: 'aaa' }, "remove_from_project: aaa is not used on the bench: nothing to remove (an instance of it in another module is that module's code)");
  await fails('remove_from_project', { project: 'gone', module: 'aaa', place: 'basys2' }, 'remove_from_project: aaa is not used at basys2: neither its top, nor listed there, nor a chip of it');
  await fails('remove_from_project', { project: 'gone', module: 'debounce' }, 'remove_from_project: module: debounce is in the project (its file basys2/src/debounce.v): remove its file (path)');
  await fails('remove_from_project', { project: 'gone', module: 'aaa', path: 'basys2/src/pong.v' }, 'remove_from_project: module or path, not both');
  await fails('remove_from_project', { project: 'gone', module: 'aaa', files: 'delete' }, 'remove_from_project: module: a missing module has no file to delete');
});

test('#7940 a Library module whose files are gone: its device\'s listing removed', async () => {
  await ok('new_project_from_example', { name: 'lost', example: 'pong-fpga' });
  await ok('move_to_library', { project: 'lost', module: 'debounce' });
  assert.deepEqual(device('lost').modules, ['debounce']);
  fs.rmSync(file('lost', 'lib/debounce.v'));
  const r = await ok('remove_from_project', { project: 'lost', module: 'debounce', place: 'basys2' });
  assert.equal(r.text, 'basys2 no longer lists debounce.\ndebounce removed from the project: its source is missing, no file to delete.');
  assert.equal(device('lost').modules, undefined);
});

test('#7942 a bench module removed: its chips go with it, named first; #7941 a module renamed: its chips follow', async () => {
  await ok('new_project_from_example', { name: 'own', example: 'pong-fpga' });
  await ok('write_file', { project: 'own', path: 'src/aaa.vhd', text: AAA });
  assert.ok((await P.readProject('own')).files.some((f) => f.path === 'src/aaa.vhd'));
  edit('own', (b) => b.parts.push({ id: 'U2', type: 'module:aaa', x: 0, y: 900 }));
  // (renamed: its chip with it, its file named after it too)
  const n = await ok('rename_module', { project: 'own', module: 'aaa', to: 'bbb' });
  assert.equal(n.text, "Rename: module 'aaa' renamed to 'bbb' (2 file(s) updated); src/aaa.vhd → src/bbb.vhd.");
  assert.deepEqual(chips('own'), ['U2:module:bbb']);
  // (removed: its chip deleted with it, named in the warning first)
  const r = await ok('remove_from_project', { project: 'own', path: 'src/bbb.vhd' });
  assert.equal(r.text, ['bbb is used 1 time: as U2 on the bench.', 'U2 (bbb) deleted from the bench.',
    'Removed src/bbb.vhd from the project (the file is kept in the project folder).'].join('\n'));
  assert.deepEqual(chips('own'), []);
  // (a bench module with no chip: as before, no warning)
  await ok('write_file', { project: 'own', path: 'src/ccc.vhd', text: AAA.replaceAll('aaa', 'ccc') });
  const c = await ok('remove_from_project', { project: 'own', path: 'src/ccc.vhd' });
  assert.equal(c.text, 'Removed src/ccc.vhd from the project (the file is kept in the project folder).');
});
