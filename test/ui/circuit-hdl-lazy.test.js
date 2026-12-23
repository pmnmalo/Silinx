// UI: the circuits' HDL generator (#9987), loaded when a circuit's HDL is first needed. A project of a board alone, its
// bench open: none of its modules asked for. Then, each from a page that has not loaded it: the bench's first circuit
// part, its Undo and Redo; a circuit written outside; a project of before, its bench in bench/; a contribution merged
// (Merge Contribution…); the module there, no message of a load. A load that fails: the project opens, the cause said, in Portuguese too, its tops and files as they were; made once it loads.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, readWs, writeWs, ROOT } from './harness.js';
import { FILE } from './zip-helpers.js';
import { msiBench } from '../circuit-helpers.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const BENCH = 'bench.circ.json', B = 'module b(input a, output y);\n  assign y = a;\nendmodule\n';
const chip = (more = {}) => JSON.stringify({ ...msiBench('7442'), name: 'one_chip', lang: 'vhdl', ...more }, null, 2);
const loaded = (page) => page.eval(() => !!globalThis[Symbol.for('silinx.circuitHdl')]);
const asked = (page) => page.eval(() => performance.getEntriesByType('resource').map((r) => new URL(r.name).pathname).filter((p) => /\/core\/circuit-(hdl(?!-lazy)|digital)/.test(p)));
const drawn = (page) => page.eval(async () => {
  const { designState: d } = await import('/js/state-design.js');
  return { modules: d.modules.map((m) => m.name).sort(), failed: d.failedDrawings || [], bench: (d.viewSources || []).filter((v) => v.path === 'bench.circ.json').map((v) => v.text.length > 0) };
});
const messages = async (page) => (await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR|not loaded|could not be loaded/.test(l));
// the project opened by a page that has loaded nothing yet
async function openCold(page, name) {
  // (the last project not opened by itself)
  await page.eval(() => { for (const s of [localStorage, sessionStorage]) for (const k of Object.keys(s)) if (/lastProject/.test(k)) s.removeItem(k); });
  await page.reload();
  await page.booted();
  await page.openProject(name);
  await page.waitFor((n) => window.Silinx.project?.name === n, [name], { what: 'the project open' });
  await page.eval(async () => { await (await import('/js/project.js')).currentProject(); });   // (its reads done)
}
const waitBench = (page, has, what) => page.waitFor((h) => import('/js/state-design.js').then(({ designState: d }) => (d.viewSources || []).some((v) => v.path === 'bench.circ.json') === h), [has], { what });
const plain = async (name, more = {}) => makeProject(env, { name, board: 'basys2', top: 'b', files: { 'basys2/src/b.v': B }, ...more });

uiTest('#9987 a board alone: its generator not loaded, its bench open; the bench\'s first circuit part, Undo and Redo: loaded, no message', E, async (page) => {
  await plain('LazyPlain');
  await openCold(page, 'LazyPlain');
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH);
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  assert.deepEqual([await loaded(page), await asked(page), (await drawn(page)).modules], [false, [], ['b']]);
  await page.eval(async () => {
    (await import('/js/clipboard.js')).writeClip('circuit', { from: 'other', parts: [{ id: 'D1', type: 'led', x: 60, y: 60 }], wires: [] });
    window.Silinx.active.circuitEditor.paste();
  });
  await waitBench(page, true, 'the bench a module');
  const d = await drawn(page);
  assert.deepEqual([await loaded(page), d.failed, d.bench], [true, [], [true]]);
  await page.eval(() => window.Silinx.active.circuitEditor.undo());
  await waitBench(page, false, 'the part undone');
  await page.eval(() => window.Silinx.active.circuitEditor.redo());
  await waitBench(page, true, 'the part again');
  assert.deepEqual(await messages(page), []);
}, { timeout: 120000 });

uiTest('#9987 a circuit that comes from outside: written by another program, on the bench or a new file, in a project of before, by a merge', E, async (page) => {
  // the bench's circuit, written while the project is open
  await plain('LazyBenchOut');
  await openCold(page, 'LazyBenchOut');
  assert.equal(await loaded(page), false);
  const bench = JSON.parse(await readWs(env, 'LazyBenchOut', BENCH));
  await writeWs(env, 'LazyBenchOut', BENCH, JSON.stringify({ ...bench, parts: [...bench.parts, { id: 'D1', type: 'led', x: 60, y: 60 }] }, null, 2));
  await waitBench(page, true, 'the bench written outside a module');
  assert.deepEqual([await loaded(page), (await drawn(page)).failed, await messages(page)], [true, [], []]);
  // a circuit of its own
  await plain('LazyFileOut');
  await openCold(page, 'LazyFileOut');
  assert.equal(await loaded(page), false);
  await writeWs(env, 'LazyFileOut', 'src/one_chip.circ.json', chip());
  await page.waitFor(() => window.SilinxApp.S.modules.some((m) => m.name === 'one_chip'), [], { what: 'the circuit\'s module' });
  assert.deepEqual([(await drawn(page)).failed, await messages(page)], [[], []]);
  // a project of before (format 3): its bench in bench/, moved as it opens
  const dir = path.join(env.server.workspace, 'LazyBefore');
  fs.cpSync(path.join(ROOT, 'examples/gates-circuit'), dir, { recursive: true });
  assert.ok(fs.existsSync(path.join(dir, 'bench/bench.circ.json')));
  if (!fs.existsSync(path.join(dir, 'silinx.json'))) fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(dir, 'example.json'), 'utf8')), name: 'LazyBefore' }));
  // (a folder that reached the workspace outside Silinx is not trusted, and is left as it is until the user trusts it)
  assert.equal((await fetch(`${env.server.url}/api/projects/LazyBefore/trust`, { method: 'POST' })).status, 200);
  await openCold(page, 'LazyBefore');
  await waitBench(page, true, 'the bench of before a module');
  assert.deepEqual([(await drawn(page)).failed, await messages(page)], [[], []]);
  // a contribution that brings a circuit
  await plain('LazyMerge');
  await plain('LazyGiven', { files: { 'basys2/src/b.v': B, 'src/one_chip.circ.json': chip() } });
  const r = await fetch(`${env.server.url}/api/projects/LazyGiven/export.zip?kind=silinx`), zip = path.join(env.tmp, 'lazy-given.zip');
  assert.equal(r.status, 200);
  fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
  await openCold(page, 'LazyMerge');
  assert.equal(await loaded(page), false);
  await page.menu('Project', 'Merge Contribution…');
  await page.waitDialog('Merge Contribution');
  await page.setFiles(FILE, [zip]);
  await page.dialogButton('Compare');
  await page.waitFor(() => document.querySelector('.dlg-overlay .merge-files'), [], { what: 'the comparison' });
  await page.dialogButton('Merge');
  await page.waitNoDialog();
  await page.waitFor(() => window.SilinxApp.S.modules.some((m) => m.name === 'one_chip'), [], { what: 'the merged circuit\'s module' });
  assert.deepEqual([await loaded(page), (await drawn(page)).failed, (await messages(page)).filter((l) => /load/.test(l))], [true, [], []]);
}, { timeout: 180000 });

// (the generator refused, a circuit in VHDL; the translator alone, #10009, one in Verilog: the fault of before, its top
// module replaced and saved, its link lost)
for (const [what, file, lang, ext, cause, causePt] of [
  ['the generator', 'circuit-hdl', 'vhdl', 'vhd', 'the circuits\' HDL generator', 'o gerador do HDL dos circuitos'],
  ['the translator', 'translate-to-verilog', 'verilog', 'v', 'the VHDL to Verilog translator', 'o tradutor de VHDL para Verilog'],
]) uiTest(`#9987 ${what} that cannot be loaded: the project opens, the cause said, its tops and files as they were; made once it loads`, E, async (page) => {
  const OFF = `LazyOff_${ext}`, OLD = `LazyOld_${ext}`, C = 'src/one_chip.circ.json', D = 'basys2/src/one_chip.circ.json', H = `basys2/src/one_chip.${ext}`;
  await makeProject(env, { name: OFF, start: 'circuit', preferredLanguage: lang, top: 'one_chip', simTop: 'one_chip', files: { [C]: chip({ lang }) } });
  // (one whose base is its HDL, of before #220, which its opening makes the base: never unlinked while it cannot be made)
  await makeProject(env, { name: OLD, board: 'basys2', preferredLanguage: lang, files: {
    [H]: lang === 'verilog' ? 'module one_chip(input a);\nendmodule\n' : 'entity one_chip is end;\narchitecture a of one_chip is begin end;\n', [D]: chip({ lang, base: 'hdl', generatedFile: H }) } });
  const json = async (name) => JSON.parse(await readWs(env, name, 'silinx.json'));
  const tops = async () => { const p = await json(OFF); return [p.top, p.simTop]; };
  const old = async () => [(await json(OLD)).excluded ?? [], await readWs(env, OLD, D), await readWs(env, OLD, H)];
  const wereTops = await tops(), wasOld = await old();
  let refused = 0;
  const off = page.cdp.on((m) => {
    if (m.sessionId !== page.sessionId || m.method !== 'Fetch.requestPaused') return;
    refused++;
    page.send('Fetch.failRequest', { requestId: m.params.requestId, errorReason: 'InternetDisconnected' }).catch(() => {});
  });
  try {
    await page.send('Network.enable');
    await page.send('Network.setCacheDisabled', { cacheDisabled: true });
    await page.send('Fetch.enable', { patterns: [{ urlPattern: `*/core/${file}.js*`, requestStage: 'Request' }] });
    await openCold(page, OFF);
    assert.ok(refused > 0, 'the load was refused');
    assert.deepEqual((await drawn(page)).failed.map((f) => [f.path, f.notLoaded]), [[C, true]]);
    const w = await messages(page);
    assert.equal(w.length, 1, w.join('\n'));
    assert.match(w[0], new RegExp(`WARNING: src/one_chip\\.circ\\.json: its HDL cannot be made: ${cause} could not be loaded \\(.+\\): check the connection and reload the page$`));
    assert.deepEqual(await tops(), wereTops);
    await openCold(page, OLD);
    assert.deepEqual(await old(), wasOld);
    await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
    await openCold(page, OFF);
    assert.match(await page.consoleText(), new RegExp(`src/one_chip\\.circ\\.json: o seu HDL não pode ser gerado: ${causePt} não pôde ser carregado \\(.+\\): verifique a ligação e recarregue a página`));
  } finally {
    await page.eval(() => localStorage.removeItem('silinx.lang'));
    await page.send('Fetch.disable');
    off();
  }
  await openCold(page, OFF);
  const d = await drawn(page);
  assert.deepEqual([d.failed, d.modules, await tops(), await messages(page)], [[], ['one_chip'], wereTops, []]);
}, { timeout: 180000 });
