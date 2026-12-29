// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Move to Library as one change (#11608, core/library-moves.js, core/whole-change.js), noted while it is made: the same project as step by step,
// on an HDL module, a drawing with its HDL and test bench, and one with its sub-modules; one request, one step of Undo; one a stop left halfway
// settled at the project's next opening, a file that another program changed since never written over; a move refused, nothing written; the MCP's tools.
// (The local server stopped at each change of the disk: change-note.test.js.)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';
import { moveToLibrary } from '../core/library-moves.js';
import { moveModule } from '../core/module-moves.js';
import { plannedChange, readChange, settleWhole } from '../core/whole-change.js';
import { changeFinished, changeTakenBack, changeUnsettled } from '../core/change-note.js';

let tmp, P, N, open;
before(async () => {
  tmp = await scratchEnv('silinx-library-noted-');
  P = await import('../server/projects.js');
  N = await import('../server/change-note.js');
  const { migrateOnOpen } = await import('../server/bench-migrate.js');
  open = async name => (await migrateOnOpen(P, name))?.moved ?? null;
});
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

// every file of the project, its description's id and name apart
async function all(name) {
  const out = {};
  for (const f of (await P.fileTree(name)).sort()) out[f] = await P.readFile(name, f);
  const { id, name: n, fileTree, ...pj } = await P.readProject(name);   // eslint-disable-line no-unused-vars
  return { files: out, pj: JSON.parse(JSON.stringify(pj)) };
}
const noted = () => ({ ...P, commitChange: N.commitChange });
const noteAt = name => path.join(P.projectDir(name), '.silinx', 'command.json');
let made = 0;
const project = async template => { const name = `L${++made}`; await P.createProject({ name, template }); await open(name); return name; };
const change = (name, mod, opts = { submodules: true }) => plannedChange(P, name, { op: 'move', from: mod, to: 'lib' }, S => moveToLibrary(S, name, mod, opts)).then(r => r.change);

test('#11608 the same project as step by step: an HDL module, a drawing with its HDL and test bench, one with its sub-modules', async () => {
  for (const [template, mod, submodules] of [['pong-fpga', 'debounce', null], ['traffic-fpga', 'traffic', null], ['pong-fpga', 'pong', true], ['pong-fpga', 'pong', false]]) {
    const [a, b] = [await project(template), await project(template)], asked = [];
    const steps = await moveToLibrary(P, a, mod, { submodules });
    const whole = await moveToLibrary({ ...P, commitChange: (n, c) => { asked.push(c); return N.commitChange(n, c); } }, b, mod, { submodules });
    assert.deepEqual(whole, steps, mod);
    assert.deepEqual(await all(b), await all(a), mod);
    assert.equal(asked.length, 1, 'one request');
    assert.deepEqual([asked[0].op, asked[0].from, asked[0].to, fs.existsSync(noteAt(b))], ['move', mod, 'lib', false]);
    assert.deepEqual([await open(b), (await P.readSources(b)).filter(s => s.missing)], [null, []]);
  }
});

test('#11608 Move to ▸ the Library, one request too', async () => {
  const name = await project('pong-fpga'), asked = [], S = { ...P, commitChange: (n, c) => { asked.push(c.op); return N.commitChange(n, c); } };
  const r = await moveModule(S, name, 'debounce', 'lib', { submodules: true });
  assert.deepEqual([r.to, r.moved, asked], ['lib', [['basys2/src/debounce.v', 'lib/debounce.v']], ['move']]);
});

test('#11608 a move refused: its question or its reason as before, nothing written nor noted', async () => {
  const name = await project('pong-fpga'), was = await all(name), S = { ...P, commitChange: async () => { assert.fail('written'); } };
  await assert.rejects(moveToLibrary(S, name, 'pong', { submodules: null }), e => Array.isArray(e.submodules) && e.submodules.includes('debounce') && / to the Library too, or pong alone\?$/.test(e.message));
  await assert.rejects(moveToLibrary(S, name, 'nothere', {}), { message: "no module 'nothere' in the project" });
  assert.deepEqual(await all(name), was);
  // (a file changed while it is worked out)
  const drawn = await project('traffic-fpga'), f = 'basys2/src/traffic.fsm.json', theirs = `${await P.readFile(drawn, f)}\n`;
  await assert.rejects(moveToLibrary({ ...P, commitChange: async (n, c) => { await P.writeFile(n, f, theirs); return N.commitChange(n, c); } }, drawn, 'traffic', { submodules: true }),
    { message: `'${f}' was changed meanwhile (by another window, tab or tool): nothing was moved; try again` });
  assert.deepEqual([await P.readFile(drawn, f), (await P.fileTree(drawn)).some(x => x.startsWith('lib/')), fs.existsSync(noteAt(drawn))], [theirs, false, false]);
});

test('#11608 stopped after its moves, a file changed since by another program: never written over', async () => {
  // the drawing with its link to the HDL file where it was: taken back
  const a = await project('traffic-fpga'), was = await all(a), c = await change(a, 'traffic');
  for (const [x, y] of c.moves) await P.renameFile(a, x, y);
  const theirs = `${was.files['basys2/src/traffic.fsm.json']}\n`;
  await P.writeFile(a, 'lib/traffic.fsm.json', theirs);
  const r = await settleWhole(P, a, c);
  assert.deepEqual(r, { line: `WARNING: Project "${a}": the move of the module traffic to the Library, stopped halfway, could not be finished (lib/traffic.fsm.json changed since by another program): taken back.`, keep: false });
  assert.deepEqual((await all(a)).files, { ...was.files, 'basys2/src/traffic.fsm.json': theirs });
  // the module's own file: the move finished, their text kept
  const b = await project('pong-fpga'), d = await change(b, 'debounce'), text = `${await P.readFile(b, 'basys2/src/debounce.v')}// theirs\n`;
  for (const [x, y] of d.moves) await P.renameFile(b, x, y);
  await P.writeFile(b, 'lib/debounce.v', text);
  assert.deepEqual(await settleWhole(P, b, d), { line: `Project "${b}": the move of the module debounce to the Library, stopped halfway, was finished.`, keep: false });
  assert.equal(await P.readFile(b, 'lib/debounce.v'), text);
  assert.deepEqual(JSON.parse(await P.readFile(b, 'bench.circ.json')).parts.find(p => p.label === 'basys2').modules, ['debounce']);
  // the bench changed since: kept as it is, the rest finished
  const e = await project('pong-fpga'), g = await change(e, 'debounce'), bench = `${await P.readFile(e, 'bench.circ.json')}\n`;
  await P.writeFile(e, 'bench.circ.json', bench);
  assert.match((await settleWhole(P, e, g)).line, /was finished\.$/);
  assert.deepEqual([await P.readFile(e, 'bench.circ.json'), (await P.fileTree(e)).includes('lib/debounce.v')], [bench, true]);
});

test('#11608 a note as Move to Library first wrote it (op library) read as a move to the Library, finished at the opening', async () => {
  const name = await project('pong-fpga'), { left, ...c } = await change(name, 'debounce');
  assert.deepEqual(left, []);
  const old = { ...c, op: 'library' };
  assert.deepEqual(readChange(old), { ...c, op: 'move', left: [] });
  for (const to of ['src', 'basys2', 'bench', '']) assert.equal(readChange({ ...old, to }), null, to);
  fs.mkdirSync(path.dirname(noteAt(name)), { recursive: true });
  fs.writeFileSync(noteAt(name), await N.noteText(name, { change: old }, '.silinx/command.json'));
  await P.renameFile(name, ...c.moves[0]);
  assert.equal(await open(name), `Project "${name}": the move of the module debounce to the Library, stopped halfway, was finished.`);
  assert.deepEqual(JSON.parse(await P.readFile(name, 'bench.circ.json')).parts.find(p => p.label === 'basys2').modules, ['debounce']);
});

test('#11608 the MCP\'s move_to_library and move_module: noted, one a stop left settled before the next', async () => {
  const { handle } = await import('../server/mcp.js');
  const { ok } = mcpTools(handle);
  for (const [tool, args] of [['move_to_library', {}], ['move_module', { to: 'lib' }]]) {
    const name = await project('pong-fpga'), c = await change(name, 'debounce');
    // (its note as a stop leaves it, before its first step)
    fs.mkdirSync(path.dirname(noteAt(name)), { recursive: true });
    fs.writeFileSync(noteAt(name), await N.noteText(name, { change: c }, '.silinx/command.json'));
    const r = await ok(tool, { project: name, module: 'sevenseg', ...args });
    assert.doesNotMatch(r.text, /WARNING|ERROR/);
    const tree = await P.fileTree(name);
    assert.deepEqual([tree.includes('lib/debounce.v'), tree.includes('lib/sevenseg.v'), fs.existsSync(noteAt(name))], [true, true, false], tool);
    assert.deepEqual(JSON.parse(await P.readFile(name, 'bench.circ.json')).parts.find(p => p.label === 'basys2').modules, ['debounce', 'sevenseg']);
  }
});

test('#11608 its lines in Portuguese', async () => {
  // (the module takes the language from localStorage when it loads)
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
  const { t: pt } = await import('../web/js/i18n.js');
  const n = { op: 'move', from: 'inv', to: 'lib', moves: [['src/inv.v', 'lib/inv.v']] }, why = 'a.v changed since by another program';
  assert.equal(pt(changeFinished('p', n)), 'Projeto "p": a passagem do módulo inv para a Biblioteca, parada a meio, foi terminada.');
  assert.equal(pt(changeTakenBack('p', n, why)), 'WARNING: Projeto "p": a passagem do módulo inv para a Biblioteca, parada a meio, não pôde ser terminada (alterado entretanto por outro programa: a.v): foi desfeita.');
  assert.equal(pt(changeUnsettled('p', n, why)), 'WARNING: Projeto "p": a passagem do módulo inv para a Biblioteca, parada a meio, não pôde ser terminada nem desfeita (alterado entretanto por outro programa: a.v): procure os seus ficheiros nos dois sítios.');
  assert.equal(pt("'a.v' was changed meanwhile (by another window, tab or tool): nothing was moved; try again"), "'a.v' foi alterado entretanto (por outra janela, separador ou ferramenta): nada foi movido; tente de novo");
});
