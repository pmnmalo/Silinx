// UI (#11787): the bench's own Undo steps kept over the commands that close it and open it again (a device changed, deleted, renamed,
// its top set, a module moved or removed): Undo takes back the command, then the bench's edits made before it, one at a time; Redo
// the edits, then the command.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { problems } from './console-helpers.js';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env, BENCH = 'bench.circ.json', ED = '.doc:not([hidden]) .circuit-editor';
const settled = (page) => page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions && !window.SilinxApp.S.docs.some((d) => d.dirty), [], { what: 'the command ended' });
const rot = (page) => page.eval(() => window.Silinx.active.circuitEditor?.getModel().parts.find((p) => p.id === 'M1')?.rot || 0);
const label = (page) => page.eval(() => window.SilinxApp.history.undoLabel());
// the Uno turned in its Properties: an edit of the user's
async function turn(page, to, id = 'M1') {
  await page.eval((i) => window.Silinx.active.circuitEditor.select({ id: i }), id);
  await page.waitForSelector(`${ED} .circ-rot-in`);
  await page.eval((s, r) => { const x = document.querySelector(`${s} .circ-rot-in`); x.value = String(r); for (const e of ['input', 'change']) x.dispatchEvent(new Event(e, { bubbles: true })); }, ED, to);
  await page.waitFor((r, i) => (window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === i).rot || 0) === r, [to, id], { what: `turned ${to}` });
  await settled(page);
}
async function rowMenu(page, row, item) {
  await page.leftTab('design');
  const at = `#hier .row[data-key="${row}"] .lbl`;
  await page.waitForSelector(at);
  await page.rightClick(at);
  await page.click('body > .menu-popup .mi', { text: item });
}
const ok = async (page, text) => { await page.waitForSelector('.dlg-overlay .dlg-buttons'); await page.dialogButton(text); };
const FPGA = 'node:bench.circ.json:fpga';
const COMMANDS = {
  'Change… a device': async (page) => {
    await rowMenu(page, FPGA, 'Change…');
    await page.waitFor(() => document.querySelectorAll('.dlg-overlay .form-grid select').length === 6, [], { what: 'the dialog' });
    await page.eval(() => { const s = document.querySelector('.dlg-overlay .form-grid select'); s.value = 'nexys2'; s.dispatchEvent(new Event('change')); });
    await page.dialogButton('Change');
  },
  'Delete a device': async (page) => { await rowMenu(page, FPGA, 'Delete'); await ok(page, 'Delete'); },
  'Set as Top Module': async (page) => rowMenu(page, 'm:uart/button', 'Set as Top Module'),
  'Move to the Library': async (page) => rowMenu(page, 'm:uart/button', 'Move to Library'),
  'Remove a module': async (page) => { await rowMenu(page, 'm:uart', 'Remove'); await ok(page, 'Remove from Project'); },
};

async function open(page, N, template = 'uart-avr', id = 'M1') {
  await makeProject(env, { name: N, template });
  await page.openProject(N);
  await openBench(page, id);
}
async function openBench(page, id = 'M1') {
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH);
  await page.waitFor((s, i) => document.querySelector(`${s} .circ-canvas [data-id="${i}"]`), [ED, id], { what: 'the bench' });
  await settled(page);
}
const step = async (page, fn) => { await page.eval(async (f) => (await import('/js/app.js'))[f](), fn); await new Promise((r) => setTimeout(r, 300)); await settled(page); };
const command = async (page, run) => { const was = await page.eval(() => window.SilinxApp.history.lastAt()); await run(page); await page.waitFor((w) => window.SilinxApp.history.lastAt() > w, [was], { what: 'its step', timeout: 30000 }); await settled(page); };
const can = (page) => page.eval(() => { const e = window.Silinx.active.circuitEditor; return [e.canUndo(), e.canRedo()]; });
// every file of the project that is not a build's, with its text
async function files(N) {
  const out = {};
  for (const f of (await env.server.api('GET', `/api/projects/${N}`)).fileTree.filter((x) => !/build\//.test(x)).sort()) out[f] = await readWs(env, N, f);
  out[BENCH] = JSON.parse(out[BENCH]);
  const { modified: _m, ...pj } = JSON.parse(await readWs(env, N, 'silinx.json'));
  out['silinx.json'] = JSON.stringify({ ...pj, files: pj.files?.map((x) => x.path).sort() });
  return out;
}

for (const [what, run] of Object.entries(COMMANDS)) {
  uiTest(`#11787 ${what}: Undo takes it back, then the bench's edits before it; Redo the edits, then it`, E, async (page) => {
    const N = `Kept${what.replace(/\W/g, '')}`;
    await open(page, N);
    const first = await readWs(env, N, BENCH);
    await turn(page, 1);
    await turn(page, 2);
    const edited = await readWs(env, N, BENCH);
    await command(page, run);
    const done = await readWs(env, N, BENCH), its = await label(page), seen = [];
    const go = async (fn) => { await step(page, fn); seen.push(`${fn} ${await rot(page)} ${(await label(page)) ? 'command' : '-'}`); };
    for (const fn of ['undoAny', 'undoAny', 'undoAny', 'redoAny', 'redoAny', 'redoAny']) await go(fn);
    assert.deepEqual(seen, ['undoAny 2 -', 'undoAny 1 -', 'undoAny 0 -', 'redoAny 1 -', 'redoAny 2 -', 'redoAny 2 command'], its);
    assert.equal(await readWs(env, N, BENCH), done, 'the command redone');
    await step(page, 'undoAny');
    assert.equal(await readWs(env, N, BENCH), edited, 'the command undone');
    for (let i = 0; i < 2; i++) await step(page, 'undoAny');
    assert.deepEqual(JSON.parse(await readWs(env, N, BENCH)).parts.map((p) => [p.id, p.rot || 0]), JSON.parse(first).parts.map((p) => [p.id, p.rot || 0]), 'as it was');
    assert.deepEqual(await problems(page), []);
  }, { timeout: 120000 });
}

uiTest('#11787 a chain: an edit, a command, an edit, a command; Undo four times, Redo four times: each state, the files too', E, async (page) => {
  const N = 'KeptChain', states = [];
  await open(page, N);
  await turn(page, 1); states.push(await files(N));
  await command(page, COMMANDS['Change… a device']); states.push(await files(N));
  await turn(page, 2); states.push(await files(N));
  await command(page, COMMANDS['Move to the Library']); states.push(await files(N));
  assert.equal(new Set(states.map((s) => JSON.stringify(s))).size, 4, 'four states');
  for (const k of [2, 1, 0]) { await step(page, 'undoAny'); assert.deepEqual(await files(N), states[k], `Undo to ${k}`); }
  await step(page, 'undoAny');
  assert.deepEqual([await rot(page), await can(page), await label(page)], [0, [false, true], null], 'the first edit undone');
  for (const k of [0, 1, 2, 3]) { await step(page, 'redoAny'); assert.deepEqual(await files(N), states[k], `Redo to ${k}`); }
  assert.deepEqual(await problems(page), []);
}, { timeout: 150000 });

uiTest('#11787 a command cancelled or refused drops nothing; the bench closed by its tab and opened again has its Undo; not what the disk does not have', E, async (page) => {
  const N = 'KeptClosed';
  await open(page, N);
  await turn(page, 1); await turn(page, 2);
  await rowMenu(page, FPGA, 'Delete');
  await ok(page, 'Cancel');
  await settled(page);
  assert.deepEqual(await can(page), [true, false]);
  // refused by the server
  page.allowErrors.push(/507/);
  await page.eval(() => { const real = window.fetch; window.__free = () => { window.fetch = real; };
    window.fetch = (u, o) => (o?.method && o.method !== 'GET' ? Promise.resolve(new Response(JSON.stringify({ error: 'no space left on the disk' }), { status: 507, headers: { 'content-type': 'application/json' } })) : real(u, o)); });
  await rowMenu(page, FPGA, 'Delete');
  await ok(page, 'Delete');
  await page.waitConsole(/^ERROR: .*no space left on the disk/m);
  await page.eval(() => window.__free());
  await settled(page);
  await step(page, 'undoAny');
  assert.deepEqual([await rot(page), await can(page)], [1, [true, true]], 'refused: its Undo as it was');
  // its tab's ×, then open: Undo and Redo both back
  await page.click('#doc-tabs .tab.active .tclose');
  await page.waitFor((f) => !window.SilinxApp.S.docs.some((d) => d.path === f), [BENCH], { what: 'closed' });
  await openBench(page);
  assert.deepEqual([await rot(page), await can(page)], [1, [true, true]], 'closed and opened again');
  // closed with an edit not saved, left out: the disk's circuit, that edit in none of the steps given back
  await page.eval(() => {
    const d = window.Silinx.active;
    d.circuitEditor.select({ id: 'M1' });
    const x = d.el.querySelector('.circ-rot-in');
    x.value = '3';
    for (const e of ['input', 'change']) x.dispatchEvent(new Event(e, { bubbles: true }));
    clearTimeout(d._autosave);
  });
  assert.equal(await rot(page), 3);
  await page.eval(async (f) => (await import('/js/documents.js')).closeDocByPath(f), BENCH);
  await openBench(page);
  assert.equal(await rot(page), 1, 'the disk\'s');
  assert.ok(!(await page.eval(() => window.Silinx.active.circuitEditor.steps().hist)).some((s) => JSON.parse(s).parts.find((p) => p.id === 'M1').rot === 3), 'the edit never saved');
}, { timeout: 120000 });

uiTest('#11787 nothing given back after another program changed the bench, though it reads the same again, nor in another project of the same bench', E, async (page) => {
  const N = 'KeptOther', M = 'KeptSecond';
  await open(page, N);
  await turn(page, 1);
  const text = await readWs(env, N, BENCH), file = path.join(env.server.workspace, N, BENCH);
  const close = async () => { await page.eval(async (f) => (await import('/js/documents.js')).closeDocByPath(f), BENCH); };
  const outside = (t) => page.waitConsole(new RegExp(`Changed outside Silinx: bench\\.circ\\.json\\.`)).then(() => t);
  await close();
  const other = JSON.parse(text);
  other.parts.find((p) => p.id === 'M1').rot = 3;
  await fs.writeFile(file, JSON.stringify(other, null, 2));
  await outside();
  await page.waitFor((f) => /"rot": 3/.test(window.Silinx.viewTexts?.[f] ?? ''), [BENCH], { what: 'read again' });
  await fs.writeFile(file, text);
  await page.waitFor((f) => !/"rot": 3/.test(window.Silinx.viewTexts?.[f] ?? '"rot": 3'), [BENCH], { what: 'as it was' });
  await openBench(page);
  assert.deepEqual([await rot(page), await can(page)], [1, [false, false]], 'changed while closed');
  // open, changed by another program, and back
  await turn(page, 2);
  const two = await readWs(env, N, BENCH);
  await fs.writeFile(file, JSON.stringify(other, null, 2));
  await page.waitFor(() => window.Silinx.active?.circuitEditor?.getModel().parts.find((p) => p.id === 'M1').rot === 3, [], { what: 'reloaded' });
  await fs.writeFile(file, two);
  await page.waitFor(() => window.Silinx.active?.circuitEditor?.getModel().parts.find((p) => p.id === 'M1').rot === 2, [], { what: 'reloaded again' });
  assert.deepEqual(await can(page), [false, false], 'changed while open');
  // a second project of the same bench; then the first again
  await turn(page, 0);
  await makeProject(env, { name: M, template: 'uart-avr' });
  await env.server.api('PUT', `/api/projects/${M}/file?path=${BENCH}`, await readWs(env, N, BENCH));
  for (const name of [M, N]) {
    await page.openProject(name);
    await openBench(page);
    assert.deepEqual([await rot(page), await can(page)], [0, [false, false]], name);
  }
}, { timeout: 120000 });

const SINGLE = {
  'a single device renamed': async (page) => {
    await page.eval(() => window.Silinx.active.circuitEditor.select({ id: 'F1' }));
    await page.waitForSelector(`${ED} .circ-node-in[data-prop=id]`);
    await page.eval((s) => { const x = document.querySelector(`${s} .circ-node-in[data-prop=id]`); x.value = 'lab'; x.dispatchEvent(new Event('change', { bubbles: true })); }, ED);
  },
};
for (const [what, run] of Object.entries(SINGLE)) {
  uiTest(`#11787 ${what}: Undo, then the edit before it, Redo both`, E, async (page) => {
    const N = `Kept${what.replace(/\W/g, '')}`;
    const at = () => page.eval(() => { const m = window.Silinx.active.circuitEditor.getModel(), p = m.parts.find((x) => x.id === 'F1'); return [p.rot || 0, p.label, m.parts.length]; });
    await open(page, N, 'gates-fpga', 'F1');
    const was = await at();
    await turn(page, (was[0] + 1) % 4, 'F1');
    const turned = await at();
    await command(page, run);
    const done = await at();
    assert.notDeepEqual(done, turned);
    for (const [fn, want] of [['undoAny', turned], ['undoAny', was], ['redoAny', turned], ['redoAny', done]]) { await step(page, fn); assert.deepEqual(await at(), want, fn); }
    assert.deepEqual(await problems(page), []);
  }, { timeout: 120000 });
}

uiTest('#11787 a new edit after a command undone: once it is undone too, Redo makes the edit again, never the command', E, async (page) => {
  const N = 'KeptPassed';
  await open(page, N);
  await turn(page, 1);
  await command(page, COMMANDS['Change… a device']);
  await step(page, 'undoAny');
  await step(page, 'undoAny');
  assert.deepEqual([await rot(page), await label(page)], [0, null]);
  await turn(page, 3);
  const edited = await files(N);
  await step(page, 'undoAny');
  assert.equal(await rot(page), 0);
  for (const what of ['the edit', 'and nothing after it']) { await step(page, 'redoAny'); assert.deepEqual([await files(N), await rot(page), await label(page)], [edited, 3, null], what); }
  assert.deepEqual(await problems(page), []);
}, { timeout: 120000 });

uiTest('#11787 a command that closes the bench, then fails with nothing changed: the bench\'s Undo and Redo as they were', E, async (page) => {
  const N = 'KeptFailed', at = () => page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.find((x) => x.id === 'F1').rot || 0);
  await open(page, N, 'gates-fpga', 'F1');
  const was = await at(), one = (was + 1) % 4, two = (was + 2) % 4;
  await turn(page, one, 'F1');
  await turn(page, two, 'F1');
  await step(page, 'undoAny');
  const before = await files(N);
  page.allowErrors.push(/507/);
  await page.eval(() => { window.__first = window.Silinx.active; const real = window.fetch; window.__free = () => { window.fetch = real; };
    window.fetch = (u, o) => (o?.method && o.method !== 'GET' ? Promise.resolve(new Response(JSON.stringify({ error: 'no space left on the disk' }), { status: 507, headers: { 'content-type': 'application/json' } })) : real(u, o)); });
  await SINGLE['a single device renamed'](page);
  await page.waitConsole(/^ERROR: .*no space left on the disk/m);
  await page.waitFor(() => window.Silinx.active?.circuitEditor && window.Silinx.active !== window.__first, [], { what: 'the bench opened again' });
  await page.eval(() => window.__free());
  await settled(page);
  assert.deepEqual([await files(N), await at(), await can(page), await label(page)], [before, one, [true, true], null]);
  await step(page, 'redoAny');
  assert.equal(await at(), two);
  for (const want of [one, was]) { await step(page, 'undoAny'); assert.equal(await at(), want); }
}, { timeout: 120000 });

// (its edit and its command one, #7536: the project's Undo takes back the edit too)
uiTest('#11787 a board placed on a circuit\'s bench: Undo, then the part placed before it, Redo both', E, async (page) => {
  const N = 'KeptPlaced', parts = () => page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.map((p) => p.id));
  const place = (type, k) => page.eval((ed, y, x) => {
    document.querySelector(`${ed} .circ-lib-part[data-part="${y}"]`).click();
    const s = document.querySelector(`${ed} .circ-canvas`), r = s.getBoundingClientRect(), at = { bubbles: true, button: 0, clientX: r.left + r.width * x, clientY: r.top + r.height * 0.8 };
    s.dispatchEvent(new PointerEvent('pointerdown', at));
    dispatchEvent(new PointerEvent('pointerup', at));
  }, ED, type, k);
  await makeProject(env, { name: N, start: 'circuit' });
  await page.openProject(N);
  await openBench(page, 'BB1');
  const was = await parts();
  await place('led', 0.9);
  await settled(page);
  const led = await parts();
  assert.equal(led.length, was.length + 1);
  await command(page, () => place('fpga-basys2', 0.7));
  const done = await parts();
  assert.equal(done.length, led.length + 1);
  for (const [fn, want] of [['undoAny', led], ['undoAny', was], ['redoAny', led], ['redoAny', done]]) { await step(page, fn); assert.deepEqual(await parts(), want, fn); }
  assert.deepEqual(await problems(page), []);
}, { timeout: 120000 });
