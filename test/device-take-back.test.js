// #9369 A device's change (Change… a device) that fails halfway is taken back. The MCP's change_device: each step on the
// disk (a file written, moved or removed, silinx.json) made to fail in turn, on projects made from the examples: the
// project as it was, every file's bytes and its description, said, and tried again done whole. The interface's: the same
// steps (core/device-change-apply.js) as one command of its history run whole (web/js/history.js), and through one store
// (core/take-back.js), on the server's store, a workspace folder and the browser's own storage.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { memStorage } from './fixtures/mem-storage.js';
import { browserStore, folderStore, projectOps } from '../web/js/project-store.js';
import { createHistory } from '../web/js/history.js';
import { allOrNothing, NOTHING } from '../core/take-back.js';
import * as A from '../core/device-change-apply.js';
import { setTarget } from '../core/design-target.js';
import { changedBenchPart } from '../core/device-change.js';
import { changedProcessorPart } from '../core/device-change-mcu.js';
import { drawingsInLanguage } from '../core/drawing-sync.js';
import { folderForTarget, renamedBenchDevice } from '../core/device-folder.js';
import { normalizeCircuit } from '../core/circuit.js';
import { renameNode } from '../core/bench-node.js';
import { deleteItems } from '../core/circuit-group.js';
import { compile, elaborate } from '../core/compile.js';

let tmp;
before(async () => { tmp = fs.realpathSync(await scratchEnv('silinx-device-take-back-')); });
after(() => { Object.assign(fsp, REAL); fs.rmSync(tmp, { recursive: true, force: true }); });
const SP = await import('../server/projects.js');
const { applyNodeFolders } = await import('../server/bench-folders.js');
const { benchNotWritten, wholeCommand } = await import('../server/command-store.js');
const { commitChange } = await import('../server/change-note.js');
const { handle } = await import('../server/mcp.js');
const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, isError: r.isError }; };
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const BENCH = 'bench.circ.json';

// the k-th step on the disk of the project `on` fails, once: a file renamed in, a file or a folder moved, one removed
const REAL = { rename: fsp.rename, rm: fsp.rm };
let on = null, k = 0, steps = 0, into = null;   // (`into`: the first file renamed onto a path it matches, whatever its place)
const hidden = (f) => path.relative(on, f).split(path.sep).some((x) => x.startsWith('.'));
const step = (to = '') => { if (++steps === k || (into?.test(to) && (into = null) === null)) throw Object.assign(new Error('no space left'), { code: 'ENOSPC' }); };
fsp.rename = async (a, b) => { if (on && a.startsWith(on + path.sep) && !(hidden(a) && hidden(b))) step(path.relative(on, b).split(path.sep).join('/')); return REAL.rename(a, b); };
fsp.rm = async (f, o) => { if (on && String(f).startsWith(on + path.sep) && !hidden(f)) step(); return REAL.rm(f, o); };
async function failing(name, at, fn) {
  on = SP.projectDir(name); k = at; steps = 0;
  try { return await fn(); } finally { on = null; }
}
const hex = async (P, name, f) => Buffer.from(await P.readFileBytes?.(name, f).catch(() => null) ?? await P.readFile(name, f)).toString('hex');
async function shot(P, name) {
  const { fileTree, name: _n, id: _i, created: _c, modified: _m, ...pj } = await P.readProject(name), files = {};
  for (const f of (await P.fileTree(name)).sort()) files[f] = await hex(P, name, f);
  return { files, pj: { ...pj, files: [...(pj.files ?? [])].sort((a, b) => (a.path < b.path ? -1 : 1)) } };
}
let n = 0;
const noteAt = (name) => path.join(SP.projectDir(name), '.silinx', 'command.json');

/** Each step of `run(name)` failing in turn, on projects `make(name)` makes; `said`: the first one with something before it
 *  to take back. */
async function eachStep(make, run, least, said = 2) {
  const fresh = async () => { const name = `D${++n}`; await make(name); return name; };
  const whole = await fresh();
  const r0 = await failing(whole, 0, () => run(whole)), total = steps;
  assert.equal(r0.isError, false, r0.text);
  assert.ok(total >= least, `${total} steps`);
  const done = Object.keys((await shot(SP, whole)).files);
  for (let i = 1; i <= total; i++) {
    const name = await fresh(), was = await shot(SP, name), r = await failing(name, i, () => run(name));
    assert.equal(r.isError, true, `step ${i}: ${r.text}`);
    assert.deepEqual(await shot(SP, name), was, `step ${i}: as it was`);
    assert.match(r.text.split('\n')[0], /no space left/, `step ${i}: its cause`);
    assert.equal(fs.existsSync(noteAt(name)), false, `step ${i}: no note left`);
    if (i >= said) assert.ok(r.text.endsWith(`\n${NOTHING}`), `step ${i}: ${r.text}`);
    assert.doesNotMatch(r.text, /taken back\. \S/, `step ${i}`);   // (nothing after it, #9761)
    const again = await run(name);
    assert.equal(again.isError, false, `step ${i}, tried again: ${again.text}`);
    assert.deepEqual(Object.keys((await shot(SP, name)).files), done, `step ${i}: tried again`);
  }
}
const from = (example, then = null) => async (name) => { await ok('new_project_from_example', { example, name }); await then?.(name); };
const change = (args) => (project) => call('change_device', { project, ...args });
const MCP = {
  'a node\'s board, its constraints in another format': [from('uart-fpga-pico'), change({ device: 'fpga', board: 'basys3' }), 2],
  'a node\'s language, its drawing\'s HDL with it': [from('uart-avr', (project) => ok('new_source', { project, type: 'fsm', name: 'seq', node: 'fpga' })), change({ device: 'fpga', preferred_language: 'verilog' }), 5],
  'a processor board, its folder with it': [from('uart-fpga-pico'), change({ device: 'pico', board: 'pico2' }), 3],
  'a single device\'s board, its folder and its drawings with it': [from('traffic-fpga'), change({ board: 'nexys2' }), 8],
  'a single device\'s board, its top\'s generics with it': [from('blinky-fpga'), change({ board: 'nexys3' }), 8],
  'a single device\'s language': [from('gates-fpga'), change({ preferred_language: 'verilog' }), 5],
};
// (its rename and its removal, edit_circuit's: the part of the device `label` on the bench found first)
const edit = (label, op, more = {}) => async (project) => {
  const p = JSON.parse(await SP.readFile(project, BENCH)).parts.find((x) => x.label === label);
  assert.ok(p, `${label} on the bench`);
  return call('edit_circuit', { project, path: BENCH, operations: [{ id: p.id, ...op }], ...more });
};
const drawn = (project) => ok('new_source', { project, type: 'fsm', name: 'seq', node: 'fpga' });
Object.assign(MCP, {
  'a node renamed, its folder and its drawing\'s link with it': [from('uart-avr', drawn), edit('fpga', { op: 'set', label: 'logic' }), 4],
  'a single device renamed': [from('traffic-fpga'), edit('basys2', { op: 'set', label: 'lights' }), 5],
  'a node removed, its folder kept': [from('uart-fpga-pico'), edit('fpga', { op: 'delete' }), 2],
  'a node removed, its folder to the trash': [from('uart-fpga-pico'), edit('fpga', { op: 'delete' }, { delete_folders: true }), 3, 3],   // (its silinx.json's, deleteFile's own: its folder back by itself)
  'a single device removed': [from('gates-fpga'), edit('basys2', { op: 'delete' }), 2],
});
// (#9246: a function of a Zynq's PS program moved into the PL, and back)
const GCD = 'int gcd(int a, int b) { while (a != b) { if (a > b) a -= b; else b -= a; } return a; }\nint main(void) { return gcd(4, 6); }\n';
const move = (to) => (project) => call('move_function', { project, function: 'gcd', to });
const zynq = from('regs-zynq', (project) => SP.writeFile(project, 'zybo/ps/main.c', GCD));
Object.assign(MCP, {
  'a function of a Zynq\'s PS program into the PL': [zynq, move('pl'), 3],
  'a function of a Zynq\'s PS program back from the PL': [async (name) => { await zynq(name); assert.equal((await move('pl')(name)).isError, false); }, move('ps'), 3],
});
for (const [what, [make, run, least, said]] of Object.entries(MCP)) {
  test(`#9369 the MCP's change_device and edit_circuit, ${what}: whichever step fails, the project as it was, said; tried again, done`, () => eachStep(make, run, least, said));
}
test('#9369 the MCP\'s set_design_properties alone too: another board and language, each step failing', () => eachStep(from('gates-fpga'),
  (project) => call('set_design_properties', { project, board: 'nexys2', preferred_language: 'verilog', update_constraints: true }), 8));

// ---- the interface's: the change's steps on each store
const page = (ops) => ({
  readProject: (x) => ops.project(x, { asIs: true }), fileTree: async (x) => (await ops.project(x, { asIs: true })).fileTree, readSources: (x) => ops.sources(x),
  readFile: (...a) => ops.readFile(...a), readFileBytes: (...a) => ops.readFileBytes(...a), writeFile: (...a) => ops.writeFile(...a), deleteFile: (...a) => ops.deleteFile(...a), renameFile: (...a) => ops.renameFile(...a),
  updateProject: async (x, fn) => { const pj = await ops.project(x, { asIs: true }); delete pj.fileTree; return ops.saveProject(x, fn(pj) || pj); },
});
const serverOps = () => ({
  project: async (x) => ({ ...await SP.readProject(x), fileTree: await SP.fileTree(x) }), sources: SP.readSources, readFile: SP.readFile, readFileBytes: SP.readFileBytes,
  writeFile: SP.writeFile, deleteFile: SP.deleteFile, renameFile: SP.renameFile, saveProject: (x, pj) => SP.updateProject(x, () => pj),
});
const STORES = {
  server: () => serverOps(),
  'workspace folder': () => projectOps(() => STORES.folder, {}),
  'browser storage': () => projectOps(() => STORES.storage, {}),
};
Object.defineProperty(STORES, 'folder', { value: folderStore(fakeDirectory('ws')) });
Object.defineProperty(STORES, 'storage', { value: browserStore(memStorage()) });
// the example's project, made on the server, in the store
async function copied(kind, example, then) {
  const name = `U${++n}`;
  await from(example, then)(name);
  if (kind === 'server') return { name, ops: serverOps() };
  const ops = STORES[kind](), { fileTree, ...pj } = await serverOps().project(name);
  await ops.create({ name, board: pj.board ?? undefined, ...(pj.board ? {} : { start: 'multi' }) });
  for (const f of (await ops.project(name)).fileTree) if (f !== BENCH && !fileTree.includes(f)) await ops.deleteFile(name, f);
  for (const f of fileTree) await ops.writeFile(name, f, await SP.readFile(name, f));
  await ops.saveProject(name, { ...(await ops.project(name)), ...pj });
  return { name, ops };
}
// what the interface does its own way (web/js/device-change-ui.js uiHooks), on the store P
const hooks = (P, name) => ({
  say() {}, chipLine: true,
  async ports(top) {
    const d = elaborate(compile((await P.readSources(name)).filter((s) => !s.missing && (s.lang === 'vhdl' || s.lang === 'verilog'))), top);
    return { ports: d.top.ports.map((p) => { const w = p.sig.t, bus = w.w > 1 || (w.kind === 'logic' && !w.scalar); return { name: p.name, dir: p.dir, width: w.w, msb: bus ? w.left : null, lsb: bus ? w.right : null }; }), generics: [] };
  },
  moveFolder: async (a, b) => { await applyNodeFolders(name, { renames: [{ from: a, to: b }], removed: [] }, { P }); return []; },
  afterLanguage: async (model, id) => { const node = model.parts.find((x) => x.id === id).label; await drawingsInLanguage(P, name, 'verilog', { only: (f) => f.startsWith(`${node}/`) }); return []; },
  async setSingle(r) {
    const was = await P.readProject(name), tree = await P.fileTree(name);
    await P.updateProject(name, (x) => ({ ...x, board: r.target.board.id, device: r.target.device }));
    const move = folderForTarget(was, { board: r.target.board.id, device: r.target.device }, tree);
    await P.writeFile(name, BENCH, renamedBenchDevice(await P.readFile(name, BENCH), move.from, move.to));
    await this.moveFolder(move.from, move.to);
    return [];
  },
});
const benchOf = async (P, name) => normalizeCircuit(JSON.parse(await P.readFile(name, BENCH)));
const node = (label, target, opts) => async (P, name) => {
  const m = await benchOf(P, name), p = m.parts.find((x) => x.label === label), r = changedBenchPart(m, p.id, target, opts);
  assert.ok(!r.error, r.error);
  await A.changeNode(P, name, m, p, r, hooks(P, name));
};
const UI = {
  'a node\'s board': ['uart-fpga-pico', node('fpga', { board: 'basys3' }, {}), null, 2],
  'a node\'s language': ['uart-avr', node('fpga', { board: 'basys2' }, { lang: 'verilog' }), (project) => ok('new_source', { project, type: 'fsm', name: 'seq', node: 'fpga' }), 4],
  'a processor board': ['uart-fpga-pico', async (P, name) => {
    const m = await benchOf(P, name), p = m.parts.find((x) => x.label === 'pico'), r = changedProcessorPart(m, p.id, 'pico2', { taken: ['fpga'] });
    assert.ok(!r.error, r.error);
    await A.changeProcessor(P, name, m, p, r, hooks(P, name));
  }, null, 2],
  'a single device\'s board': ['traffic-fpga', async (P, name) => {
    const m = await benchOf(P, name), p = m.parts.find((x) => x.label === 'basys2'), r = changedBenchPart(m, p.id, { board: 'nexys2' }, { wasLang: 'vhdl-2008' });
    assert.ok(!r.error, r.error);
    await A.changeSingle(P, name, m, p, r, hooks(P, name));
  }, null, 6],
};
Object.assign(UI, {
  'a node renamed': ['uart-avr', async (P, name) => {
    await applyNodeFolders(name, { renames: [{ from: 'fpga', to: 'logic' }], removed: [] }, { P });
    const m = await benchOf(P, name), r = renameNode(m, m.parts.find((x) => x.label === 'fpga').id, 'logic');
    assert.ok(!r.error, r.error);
    await P.writeFile(name, BENCH, JSON.stringify(r.model, null, 2));
  }, drawn, 3],
  'a node removed': ['uart-fpga-pico', async (P, name) => {
    const m = await benchOf(P, name), r = deleteItems(m, [m.parts.find((x) => x.label === 'fpga').id]);
    await P.writeFile(name, BENCH, JSON.stringify(r.model, null, 2));
    await applyNodeFolders(name, { renames: [], removed: ['fpga'] }, { P });
  }, null, 2],
});
const WRITES = ['writeFile', 'deleteFile', 'renameFile', 'saveProject'];
// the two ways: one store's command, and the interface's history
const WAYS = {
  // (Change… of the bench's menu: its item a command of its own, the change part of it)
  'the history, inside a menu\'s command': async (ops, name, run) => {
    const own = ops.plain ?? ops;   // (the menu's own write: not one of the change's, counted)
    const api = { ...ops, writeFile: (x, f, ...a) => (f === 'notes.txt' ? own : ops).writeFile(x, f, ...a) }, files = (await ops.project(name)).fileTree;
    const h = createHistory(api, { project: () => name, files: () => files, restored: async () => {} });
    let failed = null;
    await h.run('Change…', async () => {
      await api.writeFile(name, 'notes.txt', 'the menu\'s own');
      try { await h.run('Change Device', () => run(page(api), name), { whole: true }); } catch (e) { failed = e; }
    });
    assert.equal(h.undoLabel(), 'Change', 'one step, the menu\'s');
    assert.equal(await ops.readFile(name, 'notes.txt'), 'the menu\'s own', 'what the menu did before it kept');
    const done = await shot(page(ops), name), writes = ops.writes;
    await h.undo();
    assert.ok(!(await ops.project(name)).fileTree.includes('notes.txt'));
    if (failed) throw failed;
    await h.redo();
    assert.deepEqual(await shot(page(ops), name), done, 'undone and redone whole');
    ops.writes = writes;   // (the Undo's and the Redo's not the change's)
    await own.deleteFile(name, 'notes.txt');
  },
  'one store': (ops, name, run) => (ops.untrash ? wholeCommand : (x, fn) => allOrNothing(page(ops), x, fn))(name, (P) => run(P, name)),
  'the history': async (ops, name, run) => {
    const api = { ...ops, readFileBytes: ops.readFileBytes }, files = (await ops.project(name)).fileTree, seen = [];
    const h = createHistory(api, { project: () => name, files: () => files, restored: async (e, paths) => { seen.push(...paths); } });
    try { return await h.run('Change Device', () => run(page(api), name), { whole: true }); } catch (e) {
      assert.equal(h.canUndo(), false, 'no step left');
      assert.equal(h.canRedo(), false, 'none to redo');
      if (e.message.includes(NOTHING)) assert.ok(seen.length, 'its documents read again');
      throw e;
    }
  },
};
for (const kind of ['server', 'workspace folder', 'browser storage']) for (const [way, whole] of Object.entries(WAYS)) {
  test(`#9369 ${kind}, ${way}: a device's change: whichever write fails, the project as it was; tried again, done`, async () => {
    for (const [what, [example, run, then, least]] of Object.entries(UI)) {
      const start = async () => { const { name, ops } = await copied(kind, example, then); return { name, ops, P: page(ops) }; };
      // (the k-th write fails, once)
      const broken = (ops, at) => { const s = { ...ops, writes: 0, plain: ops }; for (const w of WRITES) s[w] = async (...a) => { if (++s.writes === at) throw new Error('disk full'); return ops[w](...a); }; return s; };
      const first = await start(), counted = broken(first.ops, 0);
      await whole(counted, first.name, run);
      const done = Object.keys((await shot(first.P, first.name)).files);
      assert.ok(counted.writes >= least, `${what}: ${counted.writes} writes`);
      for (let i = 1; i <= counted.writes; i++) {
        const { name, ops, P } = await start(), was = await shot(P, name);
        await assert.rejects(whole(broken(ops, i), name, run), (e) => { assert.match(e.message, i === 1 ? /^disk full/ : /^disk full\nNothing was changed/, `${what}: write ${i}`); return true; });
        assert.deepEqual(await shot(P, name), was, `${what}: write ${i}: as it was`);
        await whole(ops, name, run);
        assert.deepEqual(Object.keys((await shot(P, name)).files), done, `${what}: write ${i}: tried again`);
      }
    }
  });
}

// (#11713: the page's request for an FPGA alone, its folder renamed, then its bench or its constraints file refused inside it)
// (the bench is written with the folder's rename, which the error names)
for (const [what, file, step = ''] of [['bench', /^bench\.circ\.json$/, 'could not rename basys2/ → nexys2/: '], ['constraints file', /^nexys2\/constraints\/top\.ucf$/]]) {
  test(`#11713 Change… of an FPGA alone, one request: its ${what} refused once its folder is renamed: the project as it was, its cause said, no note; tried again, done`, async () => {
    const name = `D${++n}`, asked = [];
    await from('traffic-fpga')(name);
    const store = { ...SP, commitChange: async (x, c) => { asked.push(c); return commitChange(x, c); } };
    const run = async () => {
      const m = await benchOf(SP, name), p = m.parts.find((x) => x.label === 'basys2'), r = changedBenchPart(m, p.id, { board: 'nexys2' }, { wasLang: 'vhdl-93' });
      return A.changeNoted(A.changeSingle, store, name, m, p, r, (W) => ({ ...hooks(W, name), ...A.storeHooks(W, name), setSingle: (x) => setTarget(W, name, x) }));
    };
    const was = await shot(SP, name);
    let renamed = false;
    const real = fsp.rename;
    fsp.rename = async (a, b) => { if (on && path.basename(b) === 'nexys2') renamed = true; return real(a, b); };
    into = file;
    try { await assert.rejects(failing(name, 0, run), { message: `${step}no space left\n${NOTHING}` }); } finally { fsp.rename = real; }
    assert.deepEqual([asked.length, into, renamed], [1, null, true], 'one request, refused in it, its folder renamed before');
    assert.deepEqual(await shot(SP, name), was);
    assert.deepEqual([fs.existsSync(noteAt(name)), fs.existsSync(path.join(SP.projectDir(name), 'nexys2'))], [false, false], 'no note, no folder of the new board');
    await run();
    const pj = await SP.readProject(name);
    assert.deepEqual([pj.constraints, (await benchOf(SP, name)).parts.find((x) => x.id === 'F1').type, fs.existsSync(noteAt(name))], ['nexys2/constraints/top.ucf', 'fpga-nexys2', false]);
  });
}

// ---- the trash
const trashOf = () => fs.readdirSync(path.join(SP.workspaceDir(), '.trash'), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name).sort();
test('#9369 a folder and a file sent to the trash by a command that fails are moved back from it, their bytes and entries; one there again is left in the trash, named', async () => {
  const name = `D${++n}`;
  await from('gates-fpga')(name);
  await SP.writeFile(name, 'notes/a.bin', new Uint8Array([0, 255, 10, 13, 0xe9]));
  fs.mkdirSync(path.join(SP.workspaceDir(), '.trash'), { recursive: true });
  const was = await shot(SP, name), bin = trashOf(), src = Object.keys(was.files).find((f) => /\.vhd$/.test(f));
  await assert.rejects(wholeCommand(name, async (P) => {
    await P.deleteFile(name, 'notes', { trash: true });
    await P.deleteFile(name, src, { trash: true });
    throw new Error('disk full');
  }), { message: `disk full\n${NOTHING}` });
  assert.deepEqual(await shot(SP, name), was);
  assert.deepEqual(trashOf(), bin, 'nothing of it left in the trash');
  // (written there meanwhile: neither copy lost)
  await assert.rejects(wholeCommand(name, async (P) => {
    await P.deleteFile(name, 'notes', { trash: true });
    await SP.writeFile(name, 'notes/a.bin', 'newer');
    throw new Error('disk full');
  }), /could not all be taken back: notes \(notes is there again; its files are in \.trash\/.+\)\.$/);
  assert.equal(await SP.readFile(name, 'notes/a.bin'), 'newer');
  assert.deepEqual(trashOf(), [...bin, 'a.bin'].sort());
});
test('#9369 delete_file whose silinx.json cannot be written: the file back in its place, in the project', async () => {
  const name = `D${++n}`;
  await from('gates-fpga')(name);
  const was = await shot(SP, name), file = Object.keys(was.files).find((f) => /\.vhd$/.test(f));
  await assert.rejects(failing(name, 2, () => SP.deleteFile(name, file, { trash: true })), /no space left/);
  assert.deepEqual(await shot(SP, name), was);
});

for (const kind of ['workspace folder', 'browser storage']) test(`#9369 ${kind}: a project read in the middle of a command (asIs) is not migrated, its files where the command left them; opened, it is`, async () => {
  const { name, ops } = await copied(kind, 'traffic-fpga');
  await ops.trustProject(name);   // (one from outside is opened as it is)
  await ops.project(name);
  // (the device's folder renamed and its constraints' path, its part's name not yet: the opening names the device by its folder,
  // moving nothing, #11712; the read in the middle of a command does not)
  await ops.renameFile(name, 'basys2', 'lights');
  const m = JSON.parse(await ops.readFile(name, BENCH));
  m.parts.find((p) => p.label === 'basys2').constraints = 'lights/constraints/top.ucf';
  await ops.writeFile(name, BENCH, JSON.stringify(m, null, 2));
  const as = (await ops.project(name, { asIs: true })).fileTree, named = async () => JSON.parse(await ops.readFile(name, BENCH)).parts.map((p) => p.label);
  assert.ok(as.includes('lights/src/top.vhd') && !as.some((f) => f.startsWith('basys2/')), as.join(' '));
  assert.deepEqual(await named(), ['basys2'], 'as the command left it');
  assert.deepEqual((await ops.project(name)).fileTree, as, 'nothing moved, never into another folder');
  assert.deepEqual(await named(), ['lights']);
});

test('#10365 the bench not written, said after the error\'s own words, before what was taken back', () => {
  const said = (message) => benchNotWritten(new Error(message));
  assert.equal(said("'mcu' already exists"), "'mcu' already exists (the bench not written)");
  assert.equal(said('disk full\nNothing was changed: what was done before the error was taken back.'),
    'disk full (the bench not written)\nNothing was changed: what was done before the error was taken back.');
  assert.equal(said('a\nb\nc'), 'a (the bench not written)\nb\nc', 'the first line alone');
  assert.equal(said(''), ' (the bench not written)');
});
