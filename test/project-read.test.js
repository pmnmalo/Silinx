// The reading of a project's files, once for every place it is kept in (#9761, core/project-read.js), on a small place
// made here: the paths' shape and spelling, a file that is not there, what the place refuses, the sources, a list's
// lines, and each folder listed once in a call (#9842). The three real places: test/stores-table.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listedDamaged, listedProject, onceListed, readBytes, readText, sourcesOf, spelledPath } from '../core/project-read.js';
import { namesOfPaths } from '../core/fold-name.js';
import { browserStore, projectOps } from '../web/js/project-store.js';
import { memStorage } from './fixtures/mem-storage.js';

const place = (files, more = {}) => ({
  fail: (status, message) => { throw Object.assign(new Error(message), { status }); },
  names: namesOfPaths(Object.keys(files)),
  text: async key => files[key],
  bytes: key => (files[key] === undefined ? null : new TextEncoder().encode(files[key])),
  ...more,
});
const FILES = { 'src/a.vhd': 'A', 'src/sub/b.vhd': 'B', 'empty.txt': '' };
const said = (status, message) => ({ status, message });

test('#9761 a file read: its text, its bytes, an empty one, its name in another case or with ./ and //', async () => {
  const at = place(FILES);
  assert.equal(await readText(at, 'src/a.vhd'), 'A');
  assert.equal(await readText(at, 'SRC/Sub/B.VHD'), 'B');
  assert.equal(await readText(at, './src//a.vhd'), 'A');
  assert.equal(await readText(at, 'empty.txt'), '');
  assert.deepEqual(await readBytes(at, 'Src/a.vhd'), new Uint8Array([65]));
  assert.deepEqual(await readBytes(at, 'empty.txt'), new Uint8Array());
});

test('#9761 a file that is not there, a folder: said by the path asked for', async () => {
  for (const read of [readText, readBytes]) for (const rel of ['no.vhd', 'SRC/no.vhd', 'src', 'src/a.vhd/x'])
    await assert.rejects(read(place(FILES), rel), said(404, `file '${rel}' not found`));
});

test('#9761 a path of no right shape: refused before the place is asked', async () => {
  const never = () => assert.fail('asked'), at = place(FILES, { names: never, key: never, text: never, bytes: never });
  for (const [rel, message] of [['', 'missing path'], [undefined, 'missing path'], [5, 'missing path'], ['../x', "'../x': invalid path: path leaves the project ('..')"],
    ['src/../a', "'src/../a': invalid path: path leaves the project ('..')"], ['src\\a.vhd', "'src\\a.vhd': invalid path: backslash in the name"],
    ['/x', "'/x': invalid path: absolute path"], ['.', "'.': invalid path: the project's folder, not a file's path"]])
    for (const read of [readText, readBytes, spelledPath]) await assert.rejects(read(at, rel), said(400, message));
});

test('#9761 what the place refuses is thrown as it is: its check of a path, of a file', async () => {
  const no = () => { throw Object.assign(new Error('hidden'), { status: 400 }); };
  await assert.rejects(readText(place(FILES, { key: no }), 'src/a.vhd'), said(400, 'hidden'));
  await assert.rejects(readText(place(FILES, { text: no }), 'src/a.vhd'), said(400, 'hidden'));
  await assert.rejects(readBytes(place(FILES, { bytes: no }), 'src/a.vhd'), said(400, 'hidden'));
  // (the file by its spelling there, and the path as it was asked)
  const asked = [];
  await readText(place(FILES, { text: (...a) => { asked.push(a); return ''; } }), 'SRC/a.vhd');
  assert.deepEqual(asked, [['src/a.vhd', 'SRC/a.vhd']]);
});

test('#3536 a path spelled as the project spells it; its last name kept as asked for a rename', async () => {
  const at = place(FILES);
  assert.equal(await spelledPath(at, 'SRC/SUB/B.vhd'), 'src/sub/b.vhd');
  assert.equal(await spelledPath(at, 'SRC/SUB/B.vhd', { last: false }), 'src/sub/B.vhd');
  assert.equal(await spelledPath(at, 'New/x.vhd'), 'New/x.vhd');
});

test('#9761 the sources: one not there, or not to be read, is missing, its fields kept, in their order', async () => {
  const files = [{ path: 'src/a.vhd', lang: 'vhdl', role: 'sim' }, { path: 'gone.vhd' }, { path: '../x' }, { path: 'empty.txt' }];
  const read = f => readText(place(FILES), f);
  assert.deepEqual(await sourcesOf(files, read), [{ ...files[0], text: 'A', missing: false }, { ...files[1], text: '', missing: true }, { ...files[2], text: '', missing: true }, { ...files[3], text: '', missing: false }]);
  assert.deepEqual((await sourcesOf(files, f => FILES[f])).map(s => s.missing), [false, true, true, false]);
  assert.deepEqual(await sourcesOf([], read), []);
});

test('#9842 each folder listed once in a call, however many files; again in the next call', async () => {
  const files = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`src/d${i % 3}/m${i}.vhd`, `${i}`])), names = namesOfPaths(Object.keys(files));
  let listed = [];
  const call = () => { const at = place(files, { names: onceListed(folder => { listed.push(folder); return names(folder); }) }); return sourcesOf(Object.keys(files).map(path => ({ path })), f => readText(at, f)); };
  assert.deepEqual((await call()).map(s => s.text), Object.values(files));
  assert.deepEqual(listed.sort(), ['', 'src', 'src/d0', 'src/d1', 'src/d2']);
  listed = [];
  files['src/d0/new.vhd'] = 'new';
  assert.equal((await call()).length, 61);
  assert.equal(listed.length, 5);
  // (asked for at the same time: one listing too)
  let n = 0;
  const once = onceListed(async () => { n++; return ['a']; });
  await Promise.all([once(''), once(''), once('')]);
  assert.equal(n, 1);
});

test('#9842 the browser edition reads its project once for its sources, however many files', async () => {
  const st = memStorage(), ops = projectOps(() => browserStore(st)), { getItem } = st;
  const reads = async (n) => {
    const name = `p${n}`, files = Array.from({ length: n }, (_, i) => ({ path: `src/m${i}.vhd`, lang: 'vhdl', role: 'design' }));
    await ops.put(name, { name, files }, Object.fromEntries(files.map(f => [f.path, f.path])));
    let c = 0;
    st.getItem = (k) => { if (k.endsWith(`:${name}`)) c++; return getItem(k); };
    try { assert.deepEqual((await ops.sources(name)).map(s => s.text), files.map(f => f.path)); } finally { st.getItem = getItem; }
    return c;
  };
  assert.equal(await reads(80), await reads(5));
});

test('#9761 a list\'s lines: a project with its constraints file, and a damaged one', () => {
  const pj = { name: 'other', device: { part: 'xc3s250e' }, top: 't', board: 'basys2', constraints: 'c', files: [] };
  assert.equal(JSON.stringify(listedProject('p', { ...pj, constraints: null }, 7)), '{"name":"p","device":{"part":"xc3s250e"},"top":"t","board":"basys2","modified":7}');
  assert.equal(JSON.stringify(listedProject('p', pj, 7)), '{"name":"p","device":{"part":"xc3s250e"},"top":"t","board":"basys2","constraints":"c","modified":7}');
  assert.deepEqual(listedProject('p', { ...pj, onBench: [] }, 7).onBench, []);   // (what its bench holds, when it was read with it: nothing)
  assert.deepEqual(listedDamaged('d', 'why', 0), { name: 'd', damaged: 'why', modified: 0 });
});
