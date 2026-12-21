// The browser edition's Import Project… (web/js/project-store.js projectFromZip, projectOps' put) keeps what the local
// server's keeps: the bytes of the files that text cannot hold (#9322: a picture, a source in Latin-1, a byte order mark),
// in a workspace folder; in the browser's own storage, text only, a binary file is left out and said; and silinx.json's
// `capture` and the fields this Silinx does not know (#9331), its paths and its trust checked as before. Compared with
// server/project-zip.js importProjectEntries on the same entries. The exact warnings.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { gateEntries } from '../core/import-gate.js';
import { textOf } from '../core/zip.js';
import { browserStore, folderStore, projectOps, projectFromZip, normalizeProjectJson } from '../web/js/project-store.js';
import { captureOf } from '../core/project-json.js';

let tmp, P, importProjectEntries;
before(async () => {
  tmp = await scratchEnv('silinx-zip-bytes-');
  P = await import('../server/projects.js');
  ({ importProjectEntries } = await import('../server/project-zip.js'));
});
after(() => fs.rm(tmp, { recursive: true, force: true }));

const enc = new TextEncoder();
const memStorage = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), key: i => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0, 0xff]);
const LATIN = Uint8Array.from([...enc.encode('-- caf'), 0xe9, ...enc.encode('\nentity top is end;\n')]);
const BOM = enc.encode('\ufeff# notes\n');
const CAPTURE = { probes: ['a', 'u1.state'], clock: 'clk', depth: 512, pre: 8, trigger: { combine: 'and', conditions: [{ probe: 'a', op: 'rise' }, { probe: 'u1.state', op: '=', value: '3' }] } };
const PJ = { name: 'Pic', version: 7, top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }], constraints: null };
const entries = (pj = PJ) => [
  { path: 'silinx.json', data: enc.encode(JSON.stringify(pj)) }, { path: 'src/top.vhd', data: LATIN },
  { path: 'docs/logo.png', data: PNG }, { path: 'docs/notes.md', data: BOM }, { path: 'LICENSE', data: enc.encode('free\n') },
];
const REPLACED = 'src/top.vhd: not valid UTF-8: read as Latin-1, its accents kept';
const imported = async (store, name, list) => {
  const p = projectFromZip(name, gateEntries(list), { textOf, binary: store.kind === 'folder' });
  const ops = projectOps(() => store, {});
  await ops.put(name, p.json, p.files, { bytes: p.bytes });
  return { ops, warnings: p.warnings, missing: p.missing };
};
const readFake = async (root, p) => {
  const parts = p.split('/'), last = parts.pop();
  let d = root;
  for (const x of parts) d = await d.getDirectoryHandle(x);
  return new Uint8Array(await (await (await d.getFileHandle(last)).getFile()).arrayBuffer());
};
const hex = b => Buffer.from(b).toString('hex');

test('#9322 a workspace folder: every file\'s bytes as the zip has them, as the local server writes them', async () => {
  const root = fakeDirectory('ws'), { warnings, missing } = await imported(folderStore(root), 'Pic', entries());
  assert.deepEqual([warnings, missing], [[REPLACED], []]);
  const server = await importProjectEntries(P, 'Pic', gateEntries(entries()), m => new Error(m));
  assert.deepEqual(server.warnings, [REPLACED]);
  for (const [f, data] of [['src/top.vhd', LATIN], ['docs/logo.png', PNG], ['docs/notes.md', BOM], ['LICENSE', enc.encode('free\n')]]) {
    assert.equal(hex(await readFake(root, `Pic/${f}`)), hex(data), f);
    assert.equal(hex(await fs.readFile(path.join(P.projectDir('Pic'), f))), hex(data), `${f}, the server's`);
  }
});

test('#9322 the browser\'s own storage: a binary file left out, said; the texts kept', async () => {
  const store = browserStore(memStorage()), { ops, warnings } = await imported(store, 'Pic', entries());
  assert.deepEqual(warnings, [REPLACED, 'docs/logo.png: not imported: the browser\'s storage keeps text files only']);
  assert.deepEqual(Object.keys((await store.load('Pic')).files).filter(f => !f.endsWith('.circ.json')).sort(), ['LICENSE', 'docs/notes.md', 'src/top.vhd']);
  assert.equal(await ops.readFile('Pic', 'docs/notes.md'), '# notes\n');
  assert.equal(await ops.readFile('Pic', 'src/top.vhd'), '-- caf\xe9\nentity top is end;\n', 'its accents, #9361');
});

test('#9322 an ISE project\'s zip: its picture kept, ISE\'s own binary outputs left out, unsaid', () => {
  const xiseProject = (name, _x, files) => ({ json: { name, files: [{ path: 'top.vhd', lang: 'vhdl', role: 'design' }], constraints: null }, files: { 'top.vhd': files['top.vhd'] }, warnings: [] });
  for (const binary of [true, false]) {
    const p = projectFromZip('Ise', gateEntries([{ path: 'p.xise', data: enc.encode('<project/>') }, { path: 'top.vhd', data: LATIN }, { path: 'top.bit', data: PNG }, { path: 'logo.png', data: PNG }]), { textOf, xiseProject, binary });
    assert.deepEqual(Object.keys(p.files), binary ? ['top.vhd', 'logo.png'] : ['top.vhd']);
    assert.deepEqual(Object.keys(p.bytes), binary ? ['top.vhd', 'logo.png'] : ['top.vhd']);
    assert.deepEqual(p.warnings, ['top.vhd: not valid UTF-8: read as Latin-1, its accents kept', ...(binary ? [] : ['logo.png: not imported: the browser\'s storage keeps text files only'])]);
  }
});

test('#9331 capture and the fields of a newer Silinx kept, as the local server\'s import; stored in both stores', async () => {
  const pj = { ...PJ, capture: CAPTURE, futureField: { a: [1] } };
  for (const store of [folderStore(fakeDirectory('ws')), browserStore(memStorage())]) {
    const { ops } = await imported(store, 'Cap', entries(pj));
    const got = await ops.project('Cap');
    assert.deepEqual([got.capture, got.futureField, got.trusted], [CAPTURE, { a: [1] }, false], store.kind);
  }
  const { project } = await importProjectEntries(P, 'Cap', gateEntries(entries(pj)), m => new Error(m));
  assert.deepEqual([project.capture, project.futureField], [CAPTURE, { a: [1] }]);
});

test('#9331 what is checked stays checked: the paths, the trust, what is never stored; a capture in another shape dropped, said', () => {
  const r = normalizeProjectJson({ ...PJ, trusted: true, fileTree: ['x'], onBench: [1], topSourceType: 'HDL', files: [{ path: '../../etc/passwd' }], constraints: '../x.ucf', capture: { probes: 'a' } }, 'P');
  assert.deepEqual(['trusted', 'fileTree', 'onBench', 'topSourceType', 'capture'].filter(k => k in r.json), []);
  assert.deepEqual([r.json.files, r.json.constraints], [[], null]);
  assert.deepEqual(r.warnings, ['silinx.json: file path outside the project dropped (../../etc/passwd)', 'silinx.json: constraints path outside the project dropped (../x.ucf)',
    'silinx.json: capture dropped: not a logic analyzer\'s settings']);
  assert.equal(Object.getPrototypeOf(normalizeProjectJson(JSON.parse('{"__proto__":{"x":1}}'), 'P').json), Object.prototype);
  const bc = { name: 'mclk', label: 'mclk', pin: 'B8', period: 20, iostandard: null, dedicated: true };
  assert.ok(captureOf({ probes: ['a'], boardClock: bc, depth: 1024 }));
  for (const bad of [[], 'x', {}, { probes: [1] }, { probes: [], depth: -1 }, { probes: [], depth: '512' }, { probes: [], clock: 3 }, { probes: [], boardClock: { ...bc, pin: 'B8 ; exec x' } },
    { probes: [], boardClock: { ...bc, iostandard: 'a]' } }, { probes: [], boardClock: { ...bc, period: 0 } }, { probes: [], trigger: { conditions: 'x' } }, { probes: [], trigger: { conditions: [{ probe: 'a' }] } }]) {
    assert.equal(captureOf(bad), null, JSON.stringify(bad));
  }
});
