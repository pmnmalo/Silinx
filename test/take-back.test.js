// #9367 A module's move, copy or rename that fails halfway is taken back (core/take-back.js): each of its writes made to fail
// in turn, on the server's store, a workspace folder and the browser's own storage: the project as it was (every file's
// bytes, its description), the error saying so, and the command tried again done whole. What cannot be taken back is named;
// a refusal before any write is left as it is. #9369: Implement in… and Convert to Schematic too, and their MCP tools.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { memStorage } from './fixtures/mem-storage.js';
import { browserStore, folderStore, projectOps } from '../web/js/project-store.js';
import { allOrNothing } from '../core/take-back.js';
import { renameModule } from '../core/rename-module.js';
import { syncDrawing } from '../core/drawing-sync.js';
import { makeLocalCopy, moveToLibrary } from '../core/library-moves.js';
import { copyModule, moveModule } from '../core/module-moves.js';
import { implementIn } from '../core/implement-in-apply.js';
import { convertModuleToSchematic, writeConversion } from '../core/hdl-to-sch.js';
import { useProjectParts } from '../core/circuit-kicad.js';
import { addPart, addWire } from '../core/circuit-edit.js';
import { normalizeCircuit } from '../core/circuit.js';
import '../web/js/i18n.js';   // (before its dictionary, which reads it)
import { PROJECT_PT_PATTERNS } from '../web/js/i18n-project.js';

let tmp;
before(async () => { tmp = fs.realpathSync(await scratchEnv('silinx-take-back-')); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const SP = await import('../server/projects.js');

const TAKEN = 'Nothing was changed: what was done before the error was taken back.';
const lat = (x) => Uint8Array.from(Buffer.from(x, 'latin1'));
const example = (ex, f) => fs.readFileSync(new URL(`../examples/${ex}/${f}`, import.meta.url), 'utf8');
const USER = '-- opera\xe7\xe3o\nmodule user(input clk, input btn, output o);\n  debounce u1 (.clk(clk), .btn(btn), .level(o));\nendmodule\n';

const page = (store) => {   // (as web/js/page-store.js)
  const ops = projectOps(() => store, {});
  return { ops, P: {
    readProject: (x) => ops.project(x), fileTree: async (x) => (await ops.project(x)).fileTree, readSources: (x) => ops.sources(x),
    readFile: ops.readFile, readFileBytes: ops.readFileBytes, writeFile: ops.writeFile, deleteFile: ops.deleteFile, renameFile: ops.renameFile,
    updateProject: async (x, fn) => { const pj = await ops.project(x); delete pj.fileTree; return ops.saveProject(x, fn(pj) || pj); },
  } };
};
let n = 0;
const STORES = {
  async server() { const name = `S${++n}`; await SP.createProject({ name, board: 'basys2' }); return { name, P: SP }; },
  async 'workspace folder'() { const name = `W${++n}`, { ops, P } = page(folderStore(fakeDirectory('ws'))); await ops.create({ name, board: 'basys2' }); return { name, P }; },
  async 'browser storage'() { const name = `B${++n}`, { ops, P } = page(browserStore(memStorage())); await ops.create({ name, board: 'basys2' }); return { name, P }; },
};
// a device with a module, its user in Latin-1, and a drawn module with its test bench
async function project(make) {
  const { name, P } = await make();
  await P.writeFile(name, 'basys2/src/traffic.vhd', example('traffic-fpga', 'src/traffic.vhd'));
  await P.writeFile(name, 'basys2/src/traffic.fsm.json', JSON.stringify({ ...JSON.parse(example('traffic-fpga', 'src/traffic.fsm.json')), generatedFile: 'basys2/src/traffic.vhd' }, null, 2));
  await P.writeFile(name, 'basys2/sim/tb_traffic.vhd', example('traffic-fpga', 'sim/tb_traffic.vhd'));
  await P.writeFile(name, 'basys2/src/debounce.v', 'module debounce(input clk, input btn, output level);\n  assign level = btn;\nendmodule\n');
  // (the browser's own storage keeps text only)
  await P.writeFile(name, 'basys2/src/user.v', make === STORES['browser storage'] ? USER : lat(USER));
  return { name, P };
}
const WRITES = ['writeFile', 'deleteFile', 'renameFile', 'updateProject'];
// the store P whose k-th write fails (0: none)
function failing(P, k) {
  const s = { ...P, writes: 0 };
  for (const w of WRITES) s[w] = async (...a) => { if (++s.writes === k) throw new Error('disk full'); return P[w](...a); };
  return s;
}
const hex = async (P, name, f) => { const b = await P.readFileBytes(name, f).catch(() => null); return b ? Buffer.from(b).toString('hex') : P.readFile(name, f); };
async function shot(P, name) {
  const { fileTree, name: _n, id: _i, created: _c, modified: _m, ...pj } = await P.readProject(name), files = {};
  for (const f of (await P.fileTree(name)).sort()) files[f] = await hex(P, name, f);
  return { files, pj: { ...pj, files: [...(pj.files ?? [])].sort((a, b) => (a.path < b.path ? -1 : 1)) } };
}

// a chip of the module inv on the bench, its pins wired to two of the board's: the module the bench's, or the device's own
const chipOn = (dir) => async (P, p) => {
  await P.writeFile(p, `${dir}/inv.v`, 'module inv(input a, output y);\n  assign y = ~a;\nendmodule\n');
  await useProjectParts(P, p);
  const m = normalizeCircuit(JSON.parse(await P.readFile(p, 'bench.circ.json'))), board = m.parts[0].id;
  let r = addPart(m, { type: 'module:inv', at: [10, 40], id: 'U1' });
  for (const [from, to] of [['U1.a', `${board}.JA1`], ['U1.y', `${board}.JA2`]]) { r = addWire(r.model, { from, to }); assert.ok(!r.error, r.error); }
  await P.writeFile(p, 'bench.circ.json', `${JSON.stringify(r.model, null, 2)}\n`);   // (its own layout of the text kept too)
};
// two modules in one file
const UNITS = (file) => async (P, p) => { await P.writeFile(p, file, `// both\nmodule g1(input a, input b, output y);\n  assign y = a & b;\nendmodule\n\n// the other\nmodule g2(input a, input b, output y);\n  assign y = a | b;\nendmodule\n`); };
const convert = (module) => async (P, p) => {
  const tree = await P.fileTree(p), r = await convertModuleToSchematic({ sources: (await P.readSources(p)).filter((s) => /\.v$/.test(s.path)), module, exists: (f) => tree.includes(f) });
  await writeConversion(P, p, r, r.doc);
};

const COMMANDS = {
  'Rename Module': [null, (P, p) => renameModule(P, p, 'debounce', 'filtro')],
  'Move to Library, a drawing with its test bench': [null, (P, p) => moveToLibrary(P, p, 'traffic')],
  'Make Local Copy, its user in Latin-1': [(P, p) => moveToLibrary(P, p, 'debounce'), (P, p) => makeLocalCopy(P, p, 'debounce', 'basys2')],
  'Move to ▸ the device, from the Library': [(P, p) => moveToLibrary(P, p, 'traffic'), (P, p) => moveModule(P, p, 'traffic', 'basys2')],
  'Move to ▸ the bench, a drawing (its HDL removed)': [null, (P, p) => moveModule(P, p, 'traffic', 'bench')],
  'a copy to the bench': [null, (P, p) => copyModule(P, p, 'traffic', 'bench', { as: 'duplicate' })],
  'Implement in…, the bench\'s module': [chipOn('src'), (P, p) => implementIn(P, p, 'U1', 'basys2'), 9369],
  'Implement in…, the device\'s own module': [chipOn('basys2/src'), (P, p) => implementIn(P, p, 'U1', 'basys2'), 9369],
  'Convert to Schematic, a module of a file of two': [UNITS('basys2/src/both.v'), convert('g1'), 9369],
  'Convert to Schematic, the file\'s own module, the other one given a file (its role the simulation\'s)': [UNITS('basys2/sim/g1.v'), convert('g1'), 9369],
};
for (const [kind, make] of Object.entries(STORES)) {
  for (const [what, [first, run, issue = 9367]] of Object.entries(COMMANDS)) {
    test(`#${issue} ${kind}: ${what}: whichever of its writes fails, the project as it was; tried again, done whole`, async () => {
      const start = async () => { const p = await project(make); if (first) await first(p.P, p.name); return p; };
      const whole = await start(), counted = failing(whole.P, 0);
      await run(counted, whole.name);
      const done = await shot(whole.P, whole.name);
      assert.ok(counted.writes >= 2, `${counted.writes} writes`);
      for (let k = 1; k <= counted.writes; k++) {
        const { P, name } = await start(), was = await shot(P, name);
        await assert.rejects(run(failing(P, k), name), (e) => {
          assert.match(e.message, /disk full/, `write ${k}`);
          assert.match(e.message, k === 1 ? /disk full/ : /Nothing was changed/, `write ${k}`);
          return true;
        });
        assert.deepEqual(await shot(P, name), was, `write ${k}: as it was`);
        await run(P, name);
        assert.deepEqual(Object.keys((await shot(P, name)).files), Object.keys(done.files), `write ${k}: tried again`);
      }
    });
  }
}

test('#9367 a drawing whose move failed still makes its HDL when it is edited', async () => {
  const { P, name } = await project(STORES.server);
  const D = 'basys2/src/traffic.fsm.json';
  let k = 0;
  const s = { ...P, writeFile: async (...a) => { if (++k === 1) throw new Error('disk full'); return P.writeFile(...a); } };
  await assert.rejects(moveToLibrary(s, name, 'traffic'), { message: `disk full\n${TAKEN}` });
  const m = JSON.parse(await P.readFile(name, D));
  await P.writeFile(name, D, JSON.stringify(m, null, 2).replaceAll(`"${m.states[0].name}"`, '"EDITED_ST"'));
  assert.equal((await syncDrawing(P, name, D))?.written, 'basys2/src/traffic.vhd');
  assert.match(await P.readFile(name, 'basys2/src/traffic.vhd'), /EDITED_ST/i);
});

test('#9367 a refusal before any write is left as it is, with what it carries', async () => {
  const { P, name } = await project(STORES.server), was = await shot(P, name);
  await assert.rejects(moveModule(P, name, 'debounce', 'bench'), (e) => {
    assert.equal(e.message, 'debounce is still used in basys2 (basys2/src/user.v): leave a copy there, or move it to the Library.');
    assert.deepEqual(e.inUse, ['basys2/src/user.v']);
    return true;
  });
  assert.deepEqual(await shot(P, name), was);
});

test('#9367 what cannot be taken back is named; a file that cannot be read is not written over; a command inside another is part of it', async () => {
  const { P, name } = await project(STORES.server);
  let down = false;
  const s = { ...P, writeFile: async (...a) => { if (down) throw new Error('disk gone'); return P.writeFile(...a); } };
  await assert.rejects(allOrNothing(s, name, async (p) => { await p.writeFile(name, 'basys2/src/debounce.v', '// new\n'); down = true; throw new Error('stopped'); }),
    { message: 'stopped\nWhat was done before the error could not all be taken back: basys2/src/debounce.v (disk gone).' });
  const blind = { ...P, readFile: async (x, f) => { if (f.endsWith('user.v')) throw new Error('not readable'); return P.readFile(x, f); } };
  await assert.rejects(allOrNothing(blind, name, (p) => p.writeFile(name, 'basys2/src/user.v', '// new\n')), /not readable/);
  assert.equal(await P.readFile(name, 'basys2/src/user.v'), USER);
  await assert.rejects(allOrNothing(P, name, async (p) => { await allOrNothing(p, name, (q) => q.writeFile(name, 'x.txt', 'x')); throw new Error('later'); }), { message: `later\n${TAKEN}` });
  assert.equal((await P.fileTree(name)).includes('x.txt'), false);
});

// (the write that fails: a folder where the file goes)
test('#9369 the MCP\'s implement_in and convert_module: a write that fails leaves the project as it was, said; tried again, done', async () => {
  const { handle } = await import('../server/mcp.js');
  const call = async (tool, args) => { const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } })).result; return { text: r.content[0].text, isError: r.isError }; };
  for (const [tool, args, first, blocked] of [
    ['implement_in', { chip: 'U1', device: 'basys2' }, chipOn('src'), 'constraints/top.ucf'],
    ['convert_module', { module: 'g1', to: 'schematic' }, UNITS('basys2/src/both.v'), 'src/g1.v'],
  ]) {
    const { P, name } = await project(STORES.server);
    await first(P, name);
    const at = `${tmp}/ws/${name}/basys2/${blocked}`;
    fs.mkdirSync(at, { recursive: true });
    const was = await shot(P, name), no = await call(tool, { project: name, ...args });
    assert.deepEqual([no.isError, no.text], [true, `${tool}: 'basys2/${blocked}' is a folder, not a file\n${TAKEN}`]);
    assert.deepEqual(await shot(P, name), was, tool);
    fs.rmdirSync(at);
    const yes = await call(tool, { project: name, ...args });
    assert.equal(yes.isError, false, yes.text);
    assert.doesNotMatch(yes.text, /WARNING/);
    assert.ok((await P.fileTree(name)).includes(`basys2/${blocked}`), tool);
  }
});

test('#9367 its two lines in Portuguese', () => {
  const pt = (x) => { const [re, by] = PROJECT_PT_PATTERNS.find(([r]) => r.test(x)); return x.replace(re, by); };
  assert.equal(pt(TAKEN), 'Nada foi alterado: o que tinha sido feito antes do erro foi anulado.');
  assert.equal(pt('What was done before the error could not all be taken back: a.v (disk gone).'), 'Nem tudo o que tinha sido feito antes do erro pôde ser anulado: a.v (disk gone).');
});
