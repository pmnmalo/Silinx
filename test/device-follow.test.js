// What the page keeps by the names of a bench's devices follows a rename (#11511, web/js/device-follow.js): the marks of their rows on
// the Implementation tab, their open views and their builds' files open in an editor; two names exchanged, a device
// placed under a name another had, one taken off; a process under way keeps to its device. In Portuguese: its message.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deviceGone, followDocs, followHeld, movedMarks, watchNames, withDevice } from '../web/js/device-follow.js';

const bench = (...parts) => JSON.stringify({ format: 'silinx-circ', parts: parts.map(([id, label]) => ({ id, type: 'fpga-basys2', label })) });
const AB = bench(['N1', 'aa'], ['N2', 'bb']), SWAP = bench(['N1', 'bb'], ['N2', 'aa']);
const swap = { renames: [{ from: 'aa', to: 'bb' }, { from: 'bb', to: 'aa' }], drop: [] };
const gives = (m) => m && { renames: [...m.renames].sort((a, b) => a.from.localeCompare(b.from)), drop: m.drop };

test('#11511 the devices\' names watched: a rename, an exchange, one placed under a former name; not another project\'s bench, nor one that cannot be read', () => {
  const names = watchNames();
  assert.equal(names.see('P', AB), null);
  assert.equal(names.see('P', AB), null);
  assert.deepEqual(gives(names.see('P', SWAP)), swap);
  assert.equal(names.see('P', SWAP), null);
  // (moved about, nothing renamed)
  assert.equal(names.see('P', SWAP.replace('"parts"', '"wires":[],"parts"')), null);
  // (one renamed, another placed under its old name)
  assert.deepEqual(gives(names.see('P', bench(['N1', 'x'], ['N2', 'aa'], ['N3', 'bb']))), { renames: [{ from: 'bb', to: 'x' }], drop: [] });
  // (one taken off)
  assert.deepEqual(gives(names.see('P', bench(['N1', 'x'], ['N3', 'bb']))), { renames: [], drop: ['aa'] });
  assert.equal(names.see('P', null), null);
  assert.equal(names.see('P', '{'), null);
  assert.equal(names.see('Q', AB), null);
  names.forget();
  assert.equal(names.see('Q', SWAP), null);
});

test('#11511 the rows\' marks: a renamed device\'s under its new name, two exchanged; none for a device given a former name; the others as they were', () => {
  const was = { 'impl-synth-aa': 'ok', 'impl-view-rtl-aa': 'warn', 'impl-synth-bb': 'err', 'impl-synth-cc': 'stale', synth: 'ok', 'impl-plan': 'ok' };
  assert.deepEqual(movedMarks(was, swap), { 'impl-synth-bb': 'ok', 'impl-view-rtl-bb': 'warn', 'impl-synth-aa': 'err', 'impl-synth-cc': 'stale', synth: 'ok', 'impl-plan': 'ok' });
  assert.deepEqual(movedMarks(was, { renames: [{ from: 'aa', to: 'bb' }], drop: ['bb'] }), { 'impl-synth-bb': 'ok', 'impl-view-rtl-bb': 'warn', 'impl-synth-cc': 'stale', synth: 'ok', 'impl-plan': 'ok' });
  // (Back-annotate's, and those a build's Check Syntax sets, #11281's part 2: every process's)
  assert.deepEqual(movedMarks({ 'impl-pin2ucf-aa': 'ok', 'impl-check-aa': 'err', 'impl-synth-aa': 'err' }, swap), { 'impl-pin2ucf-bb': 'ok', 'impl-check-bb': 'err', 'impl-synth-bb': 'err' });
  assert.deepEqual(movedMarks(was, { renames: [], drop: ['aa'] }), { 'impl-synth-bb': 'err', 'impl-synth-cc': 'stale', synth: 'ok', 'impl-plan': 'ok' });
});

test('#11511 the open documents: a renamed device\'s views under its new name, read again; its build\'s files where they are now; those of a name no longer its device\'s closed', async () => {
  const make = () => {
    const log = [], view = (device, kind) => { const named = (d) => ({ id: `${kind}:${d}`, title: `${kind} (${d})` }); return { ...named(device), device, named, refresh() { log.push(`read ${this.id}`); } }; };
    const docs = [view('aa', 'summary'), view('bb', 'summary'), view('cc', 'summary'), { id: 'summary', device: null, named: () => ({ id: 'summary' }) },
      { id: 'file:t', path: 'build/nodes/aa/build/open/timing.txt' }, { id: 'file:e', path: 'build/nodes/aa/ps/out/aa.elf' }, { id: 'file:s', path: 'aa/top.v' }, { id: 'file:c', path: 'build/nodes/cc/memory.txt' }];
    const act = { docs, retitle: (d, x) => Object.assign(d, x), close: async (d) => { log.push(`close ${d.id}`); docs.splice(docs.indexOf(d), 1); }, open: async (f) => { log.push(`open ${f}`); } };
    return { log, docs, act };
  };
  const a = make();
  await followDocs(swap, a.act);
  assert.deepEqual(a.docs.map((d) => [d.id, d.device ?? null, d.title ?? null]), [['summary:bb', 'bb', 'summary (bb)'], ['summary:aa', 'aa', 'summary (aa)'], ['summary:cc', 'cc', 'summary (cc)'],
    ['summary', null, null], ['file:s', null, null], ['file:c', null, null]]);
  assert.deepEqual(a.log, ['close file:t', 'close file:e', 'read summary:bb', 'read summary:aa', 'open build/nodes/bb/build/open/timing.txt', 'open build/nodes/bb/ps/out/bb.elf']);
  // (aa renamed to the name of one taken off: that one's closed, before)
  const b = make();
  await followDocs({ renames: [{ from: 'aa', to: 'bb' }], drop: [] }, b.act);
  assert.deepEqual(b.docs.map((d) => d.id), ['summary:bb', 'summary:cc', 'summary', 'file:s', 'file:c']);
  assert.equal(b.log[0], 'close summary:bb');
  const c = make();
  await followDocs({ renames: [], drop: ['aa'] }, c.act);
  assert.deepEqual(c.log, ['close summary:aa', 'close file:t', 'close file:e']);
});

test('#11511 a process under way keeps to its device: renamed, exchanged with another, taken off; its message in Portuguese', async () => {
  const seen = [];
  await withDevice('aa', async (a) => {
    await withDevice('bb', async (b) => {
      const at = () => seen.push([a.id, b.id]);
      followHeld(swap); at();
      followHeld({ renames: [{ from: 'bb', to: 'x' }], drop: [] }); at();
      followHeld({ renames: [], drop: ['aa'] }); at();
      // (gone for good, though another takes the name)
      followHeld({ renames: [{ from: 'x', to: 'aa' }], drop: [] }); at();
    });
  });
  assert.deepEqual(seen, [['bb', 'aa'], ['x', 'aa'], ['x', null], ['aa', null]]);
  // (ended, by an error too: followed no more)
  let kept;
  await assert.rejects(withDevice('aa', async (h) => { kept = h; throw new Error('E'); }), /^Error: E$/);
  followHeld(swap);
  assert.equal(kept.id, 'aa');
  assert.equal(await withDevice('aa', async () => 7), 7);
  const said = deviceGone('Implement Design (aa)', 'aa');
  assert.equal(said, 'Process "Implement Design (aa)" stopped: aa is no longer on the bench.');
  // (the interface in Portuguese: i18n.js reads its language as it loads)
  globalThis.localStorage = { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} };
  const { t, lateDictionaries } = await import('../web/js/i18n.js');
  await lateDictionaries;
  assert.equal(t(said), 'Processo "Implementar Projeto (aa)" parado: aa já não está na bancada.');
});
