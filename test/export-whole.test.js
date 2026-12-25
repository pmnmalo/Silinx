// #9937 A project exported as a zip while its files change: the zip holds the project at one moment, every file in it, read
// again when one goes away, moves or is saved meanwhile, then refused saying what changed; never a file left out with no
// word. On the server's projects, through the MCP's link and share too, and on the browser edition's workspace folder,
// whose files go into the zip byte for byte (#10084).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { scratchEnv } from './server-helpers.js';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { memStorage } from './fixtures/mem-storage.js';
import { readZip } from '../core/zip.js';

let tmp;
before(async () => { tmp = fs.realpathSync(await scratchEnv('silinx-export-')); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const { exportProjectZip } = await import('../server/project-zip.js');
const { NODE_CODEC } = await import('../server/impl-routes.js');
const { errorBody } = await import('../server/http-errors.js');

const FILES = { 'aa/one.vhd': 'entity one is end;\n', 'src/two.vhd': 'entity two is end;\n', 'zz/three.vhd': 'entity three is end;\n' };
const KINDS = ['silinx', 'xilinx'];
const mine = async zip => Object.fromEntries((await readZip(zip, NODE_CODEC)).filter(e => /^(aa|src|zz|new)\//.test(e.path)).map(e => [e.path, Buffer.from(e.data).toString('utf8')]).sort());
let n = 0;

// ---------------------------------------------------------------- the server's projects
// a project, and the server's module with `then(list number)` run after each list of its files
async function project(then) {
  const name = `E${++n}`;
  await P.createProject({ name });
  for (const [f, t] of Object.entries(FILES)) await P.writeFile(name, f, t);
  const at = f => path.join(P.projectDir(name), f);
  let lists = 0;
  return { name, at, lists: () => lists, P: { ...P, fileTree: async x => { const t = await P.fileTree(x); lists++; return await then?.(lists, at, t) ?? t; } } };
}
// (the list as walk gives it when a file moves from zz/ to aa/ between the two folders: in neither)
const moving = (k, at, tree) => {
  if (k > 1) return tree;
  fs.renameSync(at('zz/three.vhd'), at('aa/three.vhd'));
  return tree.filter(f => f !== 'zz/three.vhd');
};
const { 'zz/three.vhd': THREE, ...REST } = FILES;
const MOVED = { 'aa/one.vhd': REST['aa/one.vhd'], 'aa/three.vhd': THREE, 'src/two.vhd': REST['src/two.vhd'] };

for (const kind of KINDS) {
  test(`#9937 server, ${kind}: a file moved into a folder listed already is in the zip, at its new place`, async () => {
    const p = await project(moving);
    assert.deepEqual(await mine((await exportProjectZip(p.P, p.name, kind)).zip), MOVED);
  });

  test(`#9937 server, ${kind}: a file removed between the list and its read: the zip of the project without it`, async () => {
    const p = await project((k, at) => { if (k === 1) fs.rmSync(at('zz/three.vhd')); });
    await P.updateProject(p.name, j => { j.files = j.files.filter(f => f.path !== 'zz/three.vhd'); });
    const x = await exportProjectZip(p.P, p.name, kind);
    assert.deepEqual([await mine(x.zip), x.warnings], [REST, []]);
  });

  test(`#9937 server, ${kind}: nothing changed: read once, its files listed before and after`, async () => {
    const p = await project(), x = await exportProjectZip(p.P, p.name, kind);
    assert.deepEqual([await mine(x.zip), x.warnings, p.lists()], [FILES, [], 2]);
  });

  test(`#9937 server, ${kind}: a project that never stops changing: refused, saying what changed`, async () => {
    const p = await project((k, at) => { fs.writeFileSync(at(`src/n${k}.vhd`), ''); });
    await assert.rejects(exportProjectZip(p.P, p.name, kind), e => {
      assert.deepEqual(errorBody(e), { status: 409, body: { error: e.message } });
      assert.match(e.message, /^the project kept changing while it was read \(src\/n\d+\.vhd was added\): try again$/);
      return true;
    });
  });

  test(`#9937 server, ${kind}: a file that is there and cannot be read: said by its name`, { skip: process.platform === 'win32' || process.getuid?.() === 0 ? 'no file mode refuses this user' : false }, async () => {
    const p = await project();
    fs.chmodSync(p.at('src/two.vhd'), 0);
    try {
      await assert.rejects(exportProjectZip(p.P, p.name, kind), e => { assert.deepEqual(errorBody(e), { status: 500, body: { error: 'src/two.vhd: could not be read (EACCES)' } }); return true; });
    } finally { fs.chmodSync(p.at('src/two.vhd'), 0o644); }
  });
}

test('#9937 server: a project that is not there, a damaged one: said as before', async () => {
  await assert.rejects(exportProjectZip(P, 'nope', 'silinx'), { status: 404, message: 'project \'nope\' not found' });
  const p = await project();
  fs.writeFileSync(p.at('silinx.json'), '{ <<<');
  await assert.rejects(exportProjectZip(P, p.name, 'silinx'), { status: 422 });
});

test('#9937 server: silinx.json written while the files are read: the description of the files in the zip', async () => {
  const p = await project(async (k, at) => { if (k === 1) await P.updateProject(path.basename(at('')), j => { j.stimuli = { a: 1 }; }); });
  const json = (await readZip((await exportProjectZip(p.P, p.name, 'silinx')).zip, NODE_CODEC)).find(e => e.path === 'silinx.json');
  assert.deepEqual(JSON.parse(Buffer.from(json.data).toString('utf8')).stimuli, { a: 1 });
});

// ---------------------------------------------------------------- the browser edition's workspace folder
// web/js/api-local.js as the page has it: its /core/ modules the repository's, no example (scripts/build-standalone gives them)
registerHooks({ resolve: (s, c, next) => (s === 'silinx-examples' ? { url: 'data:text/javascript,export default {}', shortCircuit: true }
  : next(/^\/(core|packages)\//.test(s) ? new URL(`..${s}`, import.meta.url).href : s, c)) });
globalThis.localStorage ??= memStorage();
const { api } = await import('../web/js/api-local.js');

const LATIN = Uint8Array.from(Buffer.from('-- sele\xe7\xe3o\nentity two is end;\n', 'latin1')), PNG = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0, 255, 254, 10);
async function folder() {
  const root = fakeDirectory(`ws${++n}`), name = `F${n}`;
  globalThis.showDirectoryPicker = async () => root;
  await api.openWorkspaceFolder();
  await api.createProject({ name });
  for (const [f, t] of Object.entries(FILES)) await api.writeFile(name, f, t);
  const children = d => root._node.children.get(name).children.get(d).children;
  return { name, children };
}
const zipOf = async (name, kind) => { const x = await api.exportZip(name, kind); return { ...x, zip: new Uint8Array(await x.blob.arrayBuffer()) }; };
// the node's file, `then(times)` run as it is opened
function onOpen(node, then) {
  let k = 0;
  const { data } = node;
  Object.defineProperty(node, 'data', { configurable: true, get() { then(++k); return data; } });
}

for (const kind of KINDS) {
  test(`#9937 workspace folder, ${kind}: a file moved into a folder read already is in the zip`, async () => {
    const f = await folder(), aa = f.children('aa'), zz = f.children('zz');
    let moved = false;
    onOpen(f.children('src').get('two.vhd'), k => { if (k === 2 && !moved) { moved = true; aa.set('three.vhd', zz.get('three.vhd')); zz.delete('three.vhd'); } });
    assert.deepEqual(await mine((await zipOf(f.name, kind)).zip), MOVED);
  });

  test(`#9937 workspace folder, ${kind}: a file another program wrote just before is in the zip as it is now`, async () => {
    const f = await folder();
    f.children('src').set('two.vhd', { kind: 'file', data: new TextEncoder().encode('entity two_b is end;\n'), lastModified: 5 });
    assert.equal((await mine((await zipOf(f.name, kind)).zip))['src/two.vhd'], 'entity two_b is end;\n');
  });

  test(`#10084 workspace folder, ${kind}: a picture, a Latin-1 source, a byte order mark in the zip byte for byte, as the server's`, async () => {
    const f = await folder(), src = f.children('src'), BOM = Uint8Array.of(0xef, 0xbb, 0xbf, 0x2d, 0x2d, 10);
    for (const [k, data] of [['p.png', PNG], ['two.vhd', LATIN], ['b.txt', BOM]]) src.set(k, { kind: 'file', data, lastModified: 5 });
    await api.project(f.name);   // (opened again: its files read)
    const got = Object.fromEntries((await readZip((await zipOf(f.name, kind)).zip, NODE_CODEC)).map(e => [e.path, [...e.data]]));
    assert.deepEqual([got['src/p.png'], got['src/two.vhd'], got['src/b.txt']], [[...PNG], [...LATIN], [...BOM]]);
  });
}

test('#9937 workspace folder: one that never stops changing: refused, saying what changed', async () => {
  const f = await folder(), src = f.children('src');
  onOpen(src.get('two.vhd'), k => src.set(`n${k}.vhd`, { kind: 'file', data: new Uint8Array(k), lastModified: k }));
  await assert.rejects(api.exportZip(f.name, 'silinx'), { status: 409, message: /^the project kept changing while it was read \(src\/n\d+\.vhd was (added|written)\): try again$/ });
});

test('#9937 the browser\'s own storage: its project exported as before', async () => {
  await api.useBrowserStorage();
  await api.createProject({ name: 'B1' });
  for (const [f, t] of Object.entries(FILES)) await api.writeFile('B1', f, t);
  for (const kind of KINDS) { const x = await zipOf('B1', kind); assert.deepEqual([await mine(x.zip), x.warnings], [FILES, []]); }
});

// ---------------------------------------------------------------- what an ISE project leaves out
// every kind of file only Silinx reads, beside files ISE's zip keeps (a drawing's HDL, a .json of the user's own)
const ONLY = ['bench.circ.json', ...['sch', 'asm', 'fsm', 'tt', 'bool', 'pn', 'circ', 'sym', 'regs', 'stim', 'sys', 'lab', 'exercise'].map(k => `src/k_${k}.${k}.json`)];
const KEPT = { 'src/k_pn.vhd': 'entity k_pn is end;\n', 'src/table.json': '{"a":1}\n', 'src/pn.json': '[]\n' };
const left = async (zip, name) => (await readZip(zip, NODE_CODEC)).map(e => e.path).filter(p => p !== `${name}.xise` && !/\.ucf$/.test(p)).sort();

test('#10553 the ISE project has none of the files only Silinx reads: the server\'s zip and the browser edition\'s, the same', async () => {
  const p = await project(), f = await folder(), docs = { ...Object.fromEntries(ONLY.map(o => [o, '{}\n'])), ...KEPT };
  for (const [path, text] of Object.entries(docs)) { await P.writeFile(p.name, path, text); await api.writeFile(f.name, path, text); }
  const want = [...Object.keys(FILES), ...Object.keys(KEPT)].sort();
  const x = await exportProjectZip(P, p.name, 'xilinx'), y = await zipOf(f.name, 'xilinx');
  assert.deepEqual([await left(x.zip, p.name), await left(y.zip, f.name)], [want, want]);
  // (Silinx's own zip keeps them all)
  const s = await left((await exportProjectZip(P, p.name, 'silinx')).zip, p.name);
  assert.deepEqual(ONLY.filter(o => !s.includes(o)), []);
});
