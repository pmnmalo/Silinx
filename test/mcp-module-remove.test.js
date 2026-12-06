// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// remove_from_project on a Library module (#7625, server/mcp-module-remove.js, as the Design pane's Remove): its use at one
// place removed (a device's listing, a chip on the bench, a device's top), the module kept; removed from the project, every
// use of it on the bench removed with it and named first; its files kept or deleted (files); the refusals.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-module-remove-'); });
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
const device = (p) => bench(p).parts.find((x) => x.label === 'basys2');
// a chip of `module` put on the bench
const chip = (p, module, label) => { const b = bench(p); b.parts.push({ id: label, type: `module:${module}`, x: 0, y: 900 }); fs.writeFileSync(file(p, 'bench.circ.json'), JSON.stringify(b, null, 2)); };
const inProject = async (p, f) => (await P.readProject(p)).files.some((x) => x.path === f);

// pong-fpga with debounce (pong's four instances) and pong itself (basys2's top) in the Library, basys2 listing them
async function made(name) {
  await ok('new_project_from_example', { name, example: 'pong-fpga' });
  await ok('move_to_library', { project: name, module: 'debounce' });
  await ok('move_to_library', { project: name, module: 'pong' });
  assert.deepEqual([device(name).module, device(name).modules], ['pong', ['debounce', 'pong']]);
}

test('#7625 a Library module\'s use at one place: its listing, its chip, its device\'s top; the module stays in the project, its file too', async () => {
  await made('at');
  chip('at', 'debounce', 'U9');
  const l = await ok('remove_from_project', { project: 'at', path: 'lib/debounce.v', place: 'basys2' });
  assert.equal(l.text, 'basys2 no longer lists debounce.');
  assert.deepEqual(device('at').modules, ['pong']);
  assert.ok(await inProject('at', 'lib/debounce.v') && fs.existsSync(file('at', 'lib/debounce.v')));
  const c = await ok('remove_from_project', { project: 'at', path: 'lib/debounce.v', place: 'U9' });
  assert.equal(c.text, 'U9 (debounce) deleted from the bench.');
  assert.ok(!bench('at').parts.some((x) => x.id === 'U9'));
  // (a device's top and its listing, both at basys2: the device has no top then, the project none)
  const t = await ok('remove_from_project', { project: 'at', path: 'lib/pong.v', place: 'basys2' });
  assert.equal(t.text, 'pong is no longer basys2\'s top module: basys2 has none.\nbasys2 no longer lists pong.');
  assert.deepEqual([device('at').module, device('at').modules, (await P.readProject('at')).top], [undefined, undefined, '']);
  assert.ok(await inProject('at', 'lib/pong.v'));
  // (the refusals: no use there, files deleted at a place, a device's own module at a place, several paths)
  await fails('remove_from_project', { project: 'at', path: 'lib/debounce.v', place: 'basys2' }, 'remove_from_project: debounce is not used at basys2: neither its top, nor listed there, nor a chip of it');
  await fails('remove_from_project', { project: 'at', path: 'lib/debounce.v', place: 'U9', files: 'delete' }, 'remove_from_project: place: the module stays in the Library, its files with it: nothing deleted');
  await fails('remove_from_project', { project: 'at', path: 'basys2/src/sevenseg.v', place: 'basys2' }, "remove_from_project: place: 'basys2/src/sevenseg.v' is no Library module (lib/): a device's own module leaves the project (remove it without place)");
  await fails('remove_from_project', { project: 'at', paths: ['lib/debounce.v'], place: 'basys2' }, 'remove_from_project: place: one Library module\'s file (path), not paths');
  await fails('remove_from_project', { project: 'at', path: 'lib/debounce.v', files: 'keep', delete: true }, 'remove_from_project: delete or files, not both');
  await fails('remove_from_project', { project: 'at', path: 'lib/debounce.v', files: 'trash' }, 'remove_from_project: files: one of keep, delete');
});

test('#7625 a Library module removed from the project: every use named first, its listings and chips removed with it; its files kept, or deleted', async () => {
  await made('all');
  chip('all', 'debounce', 'U9');
  const r = await ok('remove_from_project', { project: 'all', path: 'lib/debounce.v' });
  assert.equal(r.text, [
    'debounce is used 6 times: as dbR in pong, as dbL in pong, as db1 in pong, as db2 in pong, as U9 on the bench, listed in basys2.',
    'basys2 no longer lists debounce.', 'U9 (debounce) deleted from the bench.',
    'Removed lib/debounce.v from the project (the file is kept in the project folder).'].join('\n'));
  assert.deepEqual(r.data.uses, ['debounce is used 6 times: as dbR in pong, as dbL in pong, as db1 in pong, as db2 in pong, as U9 on the bench, listed in basys2.']);
  assert.deepEqual([device('all').modules, bench('all').parts.some((x) => x.id === 'U9')], [['pong'], false]);
  assert.ok(!(await inProject('all', 'lib/debounce.v')) && fs.existsSync(file('all', 'lib/debounce.v')));
  // (files delete: into the workspace's .trash; its device's top unset with it, the project none)
  const d = await ok('remove_from_project', { project: 'all', path: 'lib/pong.v', files: 'delete' });
  assert.equal(d.text, ['pong is used 2 times: as basys2\'s top, listed in basys2.', 'pong is no longer basys2\'s top module: basys2 has none.',
    'basys2 no longer lists pong.', 'Removed lib/pong.v from the project and deleted it (moved to the workspace\'s .trash folder).'].join('\n'));
  assert.ok(!fs.existsSync(file('all', 'lib/pong.v')));
  assert.equal((await P.readProject('all')).top, '');
  // (a device's own module: as before, no uses removed, no warning)
  const own = await ok('remove_from_project', { project: 'all', path: 'basys2/src/sevenseg.v' });
  assert.equal(own.text, 'Removed basys2/src/sevenseg.v from the project (the file is kept in the project folder).');
  assert.deepEqual(own.data.uses, []);
});
