// The writing of a project's files and of its description, once for every place it is kept in (#9761,
// core/project-write.js), on a small place made here that notes each step: what is refused before anything is written, the
// version kept first, the order of the writes, the entry of a file written. The three real places:
// test/stores-table.test.js, and the server's silinx.json here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { nameRefusal, savedOver, writeDescription, writeOver, writeRefusal } from '../core/project-write.js';
import { NO_FILE, textTag } from '../core/text-tag.js';
import { DOCUMENTS } from '../core/doc-envelope.js';
import { ON_BENCH } from '../core/project-devices.js';
import { scratchEnv } from './server-helpers.js';
import { browserStore, projectOps } from '../web/js/project-store.js';
import { memStorage } from './fixtures/mem-storage.js';

const VERSION = DOCUMENTS.find((d) => d.type === 'project').version;
const said = (status, message, more = {}) => ({ status, message, ...more });
// the place: its files, its project, and the steps it was asked for, in order
function place(files = {}, project = { files: [] }) {
  const steps = [], at = {
    steps, files,
    fail: (status, message, more = {}) => { throw Object.assign(new Error(message), { status }, more); },
    keepVersion: async (was) => { steps.push(was === undefined ? 'version' : `version of ${was.top}`); },
    kind: (p) => (files[p] !== undefined ? 'file' : Object.keys(files).some((f) => f.startsWith(`${p}/`)) ? 'folder' : null),
    tagged: (rel) => files[rel] ?? null, stored: (rel) => files[rel] ?? null,
    write: async (rel, data) => { steps.push(`write ${rel}`); files[rel] = data; },
    before: () => structuredClone(project), after: () => structuredClone(project),
    save: async (pj) => { steps.push('save'); at.saved = pj; },
    writeBench: async (text) => { steps.push('bench'); at.bench = text; },
    writeJson: async (json) => { steps.push('json'); at.json = json; },
  };
  return at;
}
const entry = (p) => ({ path: p, lang: 'vhdl', role: 'design' });

test('#9761 a file written: a source gets its entry, once; a text file and one of build/ none', async () => {
  const at = place();
  assert.deepEqual(await writeOver(at, 'src/a.vhd', 'A', 'A'), { converted: undefined });
  assert.deepEqual(at.steps, ['write src/a.vhd', 'save']);
  assert.deepEqual(at.saved.files, [entry('src/a.vhd')]);
  for (const [rel, pj] of [['src/a.vhd', { files: [entry('src/a.vhd')] }], ['notes.txt', { files: [] }], ['build/open/n.vhd', { files: [] }]]) {
    const p = place({}, pj);
    await writeOver(p, rel, 'A', 'A');
    assert.deepEqual(p.steps, [`write ${rel}`], rel);
  }
  // (what the place says of the write: the character that made it UTF-8, #9321)
  const p = Object.assign(place(), { write: async () => ({ converted: '€' }) });
  assert.deepEqual(await writeOver(p, 'notes.txt', '€', '€'), { converted: '€' });
});

test('#9761 over another text than its writer read: a 412 with the tag of the text now, nothing written; the place\'s check of the name after it', async () => {
  const changed = (rel) => `'${rel}' was changed meanwhile (by another window, tab or tool): not written over; reopen it to see that change, or save again to keep yours`;
  const at = place({ 'a.vhd': 'A' });
  await assert.rejects(writeOver(at, 'a.vhd', 'B', 'B', { ifMatch: textTag('old') }), said(412, changed('a.vhd'), { tag: textTag('A') }));
  await assert.rejects(writeOver(at, 'b.vhd', 'B', 'B', { ifMatch: textTag('old') }), said(412, changed('b.vhd'), { tag: null }));
  assert.deepEqual(at.steps, []);
  await writeOver(at, 'a.vhd', 'B', 'B', { ifMatch: textTag('A') });
  await writeOver(at, 'b.txt', 'B', 'B', { ifMatch: NO_FILE });
  assert.deepEqual(at.files, { 'a.vhd': 'B', 'b.txt': 'B' });
  const named = Object.assign(place({ 'a.txt': 'A' }), { named: () => { throw new Error('its name'); } });
  await assert.rejects(writeOver(named, 'a.txt', 'B', 'B', { ifMatch: 'old' }), said(412, changed('a.txt')));
  await assert.rejects(writeOver(named, 'a.txt', 'B', 'B'), { message: 'its name' });
  assert.deepEqual(named.steps, []);
});

test('#9761 a drawing in a newer format is not written over in an older one; one in an older, a version kept before it is', async () => {
  const { version } = DOCUMENTS.find((d) => d.type === 'schematic'), text = (v) => JSON.stringify({ version: v }), F = 'm.sch.json';
  const over = async (v) => { const at = place({ [F]: text(v) }); await writeOver(at, F, text(version), text(version)); return at.steps; };
  const newer = place({ [F]: text(version + 1) });
  await assert.rejects(writeOver(newer, F, text(version), text(version)), (e) => e.status === 409 && e.message.startsWith(`'${F}' was saved by a newer Silinx`));
  assert.deepEqual(newer.steps, []);
  assert.deepEqual(await over(version), [`write ${F}`]);
  assert.deepEqual(await over(version - 1), ['version', `write ${F}`]);
});

test('#9761 at a folder\'s name, or inside a file: refused, nothing written; one there already in both ways is still written', async () => {
  const at = place({ 'src/a.vhd': 'A', 'notes.txt': 'N', 'notes.txt/in/x.vhd': 'X' });
  await assert.rejects(writeOver(at, 'src', 'B', 'B', { ifMatch: 'old' }), said(400, "'src' is a folder, not a file"));
  await assert.rejects(writeOver(at, 'src/a.vhd/b/c.vhd', 'B', 'B'), said(400, "'src/a.vhd' is a file, not a folder"));
  await assert.rejects(writeOver(at, 'notes.txt/y.vhd', 'B', 'B'), said(400, "'notes.txt' is a file, not a folder"));
  assert.deepEqual(at.steps, []);
  await writeOver(at, 'notes.txt/in/x.vhd', 'B', 'B');
  assert.equal(at.files['notes.txt/in/x.vhd'], 'B');
});

// (what the browser's storage took before)
test('#9761 a project of the browser\'s storage with a file inside a file opens, is read and written, and the file moved out of it', async () => {
  const store = browserStore(memStorage()), ops = projectOps(() => store, {});
  await store.create('p', { name: 'p', version: VERSION, files: [entry('notes.txt/x.vhd')] }, { 'notes.txt': 'N', 'notes.txt/x.vhd': 'X' });
  assert.deepEqual((await ops.project('p')).fileTree.filter((f) => /^notes/.test(f)), ['notes.txt', 'notes.txt/x.vhd']);
  await ops.writeFile('p', 'notes.txt/x.vhd', 'Y');
  assert.equal(await ops.readFile('p', 'notes.txt/x.vhd'), 'Y');
  assert.deepEqual((await ops.renameFile('p', 'notes.txt/x.vhd', 'x.vhd')).files, [entry('x.vhd')]);
  assert.deepEqual([await ops.readFile('p', 'x.vhd'), await ops.readFile('p', 'notes.txt')], ['Y', 'N']);
});

test('#9761 a file\'s name by the import gate\'s rules, said as it was asked for; build/\'s by the rest of its path', () => {
  assert.equal(nameRefusal('src/a.vhd'), null);
  assert.equal(nameRefusal('build/open/n.json'), null);
  for (const rel of ['a:b.v', 'x.v ', 'build/a:b.txt']) assert.match(nameRefusal(rel, `./${rel}`), new RegExp(`^'\\./${rel}': not written: `));
});

test('#9761 a newer Silinx\'s project: nothing of it written, build/\'s files apart', async () => {
  const pj = { version: VERSION + 1 };
  assert.equal(writeRefusal('p', { version: VERSION }), null);
  assert.equal(writeRefusal('p', null), null);
  assert.equal(writeRefusal('p', pj, 'build/x.txt'), null);
  const message = writeRefusal('p', pj);
  assert.ok(message && writeRefusal('p', pj, 'a.vhd') === message);
  const at = place();
  await assert.rejects(writeDescription(at, 'p', {}, { was: pj }), said(409, message));
  assert.deepEqual(at.steps, []);
});

test('#9761 a description saved by the page: its trust, who made it, its id and origin the project\'s own, whatever the page says', () => {
  const page = { top: 't', id: 'mine', origin: 'x', trusted: true, madeBy: 'me' };
  assert.deepEqual(savedOver(page, { id: 'ID', origin: { id: 'o' }, trusted: false, madeBy: 'mcp' }), { top: 't', trusted: false, madeBy: 'mcp', id: 'ID', origin: { id: 'o' } });
  assert.deepEqual(savedOver({ top: 't', id: 'mine' }, {}), { top: 't' });
  assert.deepEqual(savedOver({ top: 't' }, { trusted: false }), { top: 't', trusted: false });
  assert.deepEqual(page.id, 'mine', 'the page\'s left as it is');
});

test('#9761 an older project saved: a version of it first; nothing written when nothing but its form changed, unless its version is kept already', async () => {
  const was = { version: VERSION - 1, top: 'a', files: [] }, now = { ...was, version: VERSION };
  const same = place();
  assert.equal(await writeDescription(same, 'p', now, { was }), null);
  assert.deepEqual(same.steps, []);
  const forced = place();
  assert.deepEqual(await writeDescription(forced, 'p', now, { was, kept: true }), { bench: null });
  assert.deepEqual(forced.steps, ['json']);
  const changed = place();
  await writeDescription(changed, 'p', { ...now, top: 'b' }, { was });
  assert.deepEqual(changed.steps, ['version of a', 'json']);
  // (a field its reading drops, dropped by a save too)
  const dropped = place();
  await writeDescription(dropped, 'p', now, { was, asStored: { ...was, topSourceType: 'HDL' } });
  assert.deepEqual(dropped.steps, ['version of a', 'json']);
});

test('#9761 the bench written before the description, only when a setting on its part changed; its devices, only asked, never written', async (t) => {
  const tmp = await scratchEnv('silinx-write-');
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const P = await import('../server/projects.js');
  await P.createProject({ name: 'p', board: 'basys2' });
  const file = (f) => path.join(process.env.SILINX_WORKSPACE, 'p', f), read = (f) => fs.readFileSync(file(f), 'utf8');
  const pj = await P.readProject('p'), bench = read('bench.circ.json'), stored = JSON.parse(read('silinx.json'));
  assert.ok(pj[ON_BENCH]?.length, 'read with its bench\'s devices');
  const at = place();
  assert.deepEqual(await writeDescription(at, 'p', { ...pj, top: 'other' }, { was: stored, bench }), { bench: at.bench });
  assert.deepEqual(at.steps, ['bench', 'json']);
  assert.ok(at.bench !== bench && at.bench.includes('other'));
  // (no bench that reads: the description as it is given, without the devices)
  const { [ON_BENCH]: devices, ...plain } = pj, none = place();
  await writeDescription(none, 'p', plain, { was: stored, devices });
  assert.deepEqual([none.steps, none.json], [['json'], plain]);
  // the server's, its bench gone or damaged: silinx.json never holds them
  for (const damage of [() => fs.writeFileSync(file('bench.circ.json'), 'garbage'), () => fs.rmSync(file('bench.circ.json'))]) {
    damage();
    await P.writeProject('p', { ...pj, simTop: 'tb' });
    assert.equal(JSON.parse(read('silinx.json'))[ON_BENCH], undefined);
    assert.equal(JSON.parse(read('silinx.json')).simTop, 'tb');
  }
});
