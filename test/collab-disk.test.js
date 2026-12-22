// An editor's change over another program's of the same file (core/collab-disk.js, #9516), through applyEdits and a disk
// that a Git pull changed when the shared document had not read it yet: both kept, or the disk's and the other apart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { projectDoc, publishProject, watchDoc, docFile, editFile, diskText } from '../core/collab-doc.js';
import { applyEdits, renameFile } from '../core/collab-files.js';
import { withDisk } from '../core/collab-disk.js';
import { textTag } from '../core/text-tag.js';

const F = 'src/timer.vhd', T = 'entity timer is\n  constant CARS_S : integer := 5;\n  signal a : bit;\n  signal b : bit;\nend timer;\n';
const PULLED = T.replace(':= 5', ':= 6');
const LINE = t => t.replace('end timer;', '-- an editor\'s\nend timer;');

// the owner's document and disk, an editor's copy; edit(fn): its change, received by the owner and applied
function setup({ files = { [F]: T }, held } = {}) {
  const owner = projectDoc(), ed = new Y.Doc(), disk = { ...files }, log = [], warns = [];
  const publish = () => publishProject(owner, { project: { id: 'p', name: 'p', files: [] }, files: disk, owner: 'Ana' });
  publish();
  Y.applyUpdate(ed, Y.encodeStateAsUpdate(owner), 'remote');
  ed.on('update', (u, o) => { if (o !== 'remote') Y.applyUpdate(owner, u, 'remote'); });
  owner.on('update', (u, o) => { if (o !== 'remote') Y.applyUpdate(ed, u, 'remote'); });
  const hooks = {};
  const store = {
    read: async () => ({ json: { id: 'p', name: 'p', files: [] }, fileTree: Object.keys(disk) }),
    text: async p => { if (!(p in disk)) throw Object.assign(new Error('not found'), { status: 404 }); const t = disk[p]; hooks.read?.(p); return t; },
    write: async (p, t, { ifMatch } = {}) => {
      if (ifMatch && textTag(disk[p]) !== ifMatch) throw Object.assign(new Error('changed meanwhile'), { status: 412 });
      log.push(`write ${p}`); disk[p] = t;
    },
    rename: async (a, b) => { log.push(`rename ${a} ${b}`); disk[b] = disk[a]; delete disk[a]; },
    remove: async p => { delete disk[p]; }, saveJson: async () => {}, untrust: async () => { log.push('untrust'); }, alone: fn => fn(),
    ...(held ? { held } : {}),
  };
  const edit = async fn => {
    const got = new Promise(r => { const off = watchDoc(owner, ev => { off(); r(ev); }); });
    fn(ed);
    return applyEdits(owner, await got, store, { warn: t => warns.push(t) });
  };
  const same = p => { assert.equal(docFile(owner, p), disk[p]); assert.equal(docFile(ed, p), disk[p]); };
  return { owner, ed, disk, log, warns, hooks, edit, publish, same };
}
const add = t => d => editFile(d, F, t);

test('#9516 a file pulled and not read yet, an editor\'s line elsewhere in it: both on the disk and in every document, nothing said; the next change too', async () => {
  const s = setup();
  s.disk[F] = PULLED;
  assert.deepEqual((await s.edit(add(LINE(T)))).written, [F]);
  assert.equal(s.disk[F], LINE(PULLED));
  s.same(F);
  await s.edit(add(`-- first\n${LINE(PULLED)}`));
  assert.equal(s.disk[F], `-- first\n${LINE(PULLED)}`);
  s.same(F);
  assert.deepEqual([s.warns, s.log], [[], ['untrust', `write ${F}`, 'untrust', `write ${F}`]]);
});

test('#9516 the file changed between the read and the write: read again, all three kept; changed at every read: given up, said', async () => {
  const s = setup();
  s.hooks.read = () => { s.hooks.read = null; s.disk[F] = PULLED; };
  await s.edit(add(LINE(T)));
  assert.equal(s.disk[F], LINE(PULLED));
  s.same(F);
  assert.deepEqual(s.warns, []);
  let n = 0;
  s.hooks.read = () => { s.disk[F] = `-- ${++n}\n${PULLED}`; };
  const r = await s.edit(add(`${LINE(PULLED)}-- last\n`));
  assert.deepEqual([r.refused, r.written, n, s.disk[F]], [true, [], 5, `-- 5\n${PULLED}`]);
  assert.deepEqual(s.warns, [`${F}: an editor's change not written: changed meanwhile`]);
});

test('#9516 both in the same line: the disk\'s stays, the editor\'s text whole in a file of its own, said', async () => {
  const s = setup({ files: { [F]: T, 'src/timer.late.vhd': 'taken\n' } });
  s.disk[F] = PULLED;
  const mine = T.replace(':= 5', ':= 7'), r = await s.edit(add(mine)), L = 'src/timer.late-2.vhd';
  assert.deepEqual([r.apart, r.written, r.refused], [[L], [L], false]);
  assert.deepEqual([s.disk[F], s.disk[L], s.disk['src/timer.late.vhd']], [PULLED, mine, 'taken\n']);
  s.same(F); s.same(L);
  assert.deepEqual(s.warns, [`${F}: an editor's change, in the same lines as another program's, is kept in ${L}`]);
});

test('#9516 the owner asked which version to keep: nothing written nor changed in the document, the project untrusted; the gate first', async () => {
  const asked = [], s = setup({ held: (p, clash) => { asked.push([p, clash]); return true; } });
  s.disk[F] = PULLED;
  const r = await s.edit(add(LINE(T)));
  assert.deepEqual([r.held, r.written, r.refused], [[F], [], false]);
  assert.deepEqual([s.disk[F], docFile(s.owner, F), s.log, asked], [PULLED, LINE(T), ['untrust'], [[F, false]]]);
  const bad = await s.edit(add(`${LINE(T)}\0`));
  assert.deepEqual([bad.held, bad.refused, s.disk[F]], [undefined, true, PULLED]);
  assert.match(s.warns.join('\n'), /^src\/timer\.vhd: an editor's change not written: .*NUL/);
});

test('#9516 the disk\'s text the same but for its line ends or its byte order mark is no other program\'s change; a file gone meanwhile is told so', async () => {
  const s = setup();
  s.disk[F] = `\uFEFF${T.replaceAll('\n', '\r\n')}`;
  await s.edit(add(LINE(T)));
  assert.deepEqual([s.disk[F], s.warns], [LINE(T), []]);
  s.hooks.read = null;
  const read = s.disk[F];
  delete s.disk[F];
  const r = await s.edit(add(`${read}-- x\n`));
  assert.deepEqual([r.gone, r.written], [[F], []]);
});

test('#9516 an editor\'s rename, then a change of its text before it is written: the pulled one kept in the renamed file; in the same line, not renamed, said', async () => {
  const s = setup(), G = 'src/tick.vhd';
  s.disk[F] = PULLED;
  await s.edit(d => { renameFile(d, F, G); editFile(d, G, LINE(T)); });
  assert.deepEqual(s.disk, { [G]: LINE(PULLED) });
  s.same(G);
  assert.deepEqual(s.warns, []);
  const c = setup();
  c.disk[F] = PULLED;
  const r = await c.edit(d => { renameFile(d, F, G); editFile(d, G, T.replace(':= 5', ':= 7')); });
  assert.deepEqual([r.refused, c.disk], [true, { [F]: PULLED }]);
  assert.deepEqual(c.warns, [`${G}: an editor's change not written: another program changed the same lines of ${F}`]);
});

test('#9516 diskText: the text published, not that of a file kept for the owner\'s typing', () => {
  const s = setup();
  s.disk[F] = PULLED;
  publishProject(s.owner, { project: { id: 'p', name: 'p' }, files: s.disk, unsaved: new Set([F]) });
  assert.equal(diskText(s.owner, F), T);
  s.publish();
  assert.equal(diskText(s.owner, F), PULLED);
  s.same(F);
});

test('#9516 a bench\'s boards\' serial numbers on the disk are no other program\'s change, and never go into the document', async () => {
  const B = 'bench.circ.json', json = (serial, x = 0) => JSON.stringify({ version: 1, name: 'bench', parts: [{ id: 'S1', type: 'switch', x, y: 0, usb: { ...(serial ? { serial } : {}), product: 'p' } }], wires: [] }, null, 2);
  const s = setup({ files: { [B]: json('S-1234') } });
  assert.equal(withDisk(s.owner, B, 'mine', json('S-1234')), 'mine');
  assert.equal(withDisk(s.owner, B, 'mine', json('S-1234', 5)), null);
  assert.ok(![s.owner, s.ed].some(d => docFile(d, B).includes('S-1234')));
});
