// UI (#7867): a multi-device project's bench saved while its model changes in its editor (a board placed, a shared
// session's change merged). A circuit saved during a running Try it, its switch clicked meanwhile: Try it leaves the model as it
// is, the save settles once, clean and on disk as in its editor. A model changed at every attempt: saved again three times at most, then as it is,
// said in the console, the bench still to save (no endless saving). A node renamed, the model changed just before its
// folder is moved, or just after: its folder moved once, the bench saved with the new name and the change, clean; and one
// renamed while what follows the save of a board just placed saves the bench too (#10857). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const BENCH = 'bench.circ.json';
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));
const at = (page, fx, fy) => page.eval((ed, x, y) => { const r = document.querySelector(`${ed} .circ-canvas`).getBoundingClientRect(); return { x: r.left + r.width * x, y: r.top + r.height * y }; }, ED, fx, fy);
const dirty = (page) => page.eval((f) => !!window.SilinxApp.findDoc(`circ:${f}`)?.dirty, BENCH);
const disk = (page) => page.eval(async (f) => (await import('/js/api.js')).api.readFile(window.SilinxApp.S.project.name, f), BENCH);
const model = (page) => page.eval(() => JSON.stringify(window.Silinx.active.circuitEditor.getModel(), null, 2));
const files = (page) => page.eval(async () => (await (await import('/js/api.js')).api.project(window.SilinxApp.S.project.name)).fileTree);
// the bench's reads counted from now, the model changed (its board moved, as a shared session's change merged) at the reads
// `when` says (true: every one)
const changeOnRead = (page, when) => page.eval(async (f, w) => {
  const { api } = await import('/js/api.js');
  const read = api.readFile;
  window.__reads = 0;
  api.readFile = async (pj, file, ...a) => {
    if (file === f) {
      window.__reads++;
      if (w === true || w.includes(window.__reads)) {
        const ed = window.Silinx.active.circuitEditor, m = ed.getModel();
        ed.applyModel({ ...m, parts: m.parts.map((p) => (p.id === 'A1' ? { ...p, x: p.x + 1 } : p)) }, { mine: true });
      }
    }
    return read(pj, file, ...a);
  };
  window.__unpatch = () => { api.readFile = read; };
}, BENCH, when);

// a multi-device project's bench: an Arduino Uno placed (its node, uno, a sketch in its folder), then moved (the bench
// not saved)
async function bench(page, name) {
  await makeProject(env, { name, start: 'multi' });
  await page.setViewport(1440, 900);
  await page.openProject(name);
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas`), [ED], { what: 'the bench open' });
  await page.click(`${ED} .circ-lib-part[data-part="arduino-uno"]`);
  await page.click(await at(page, 0.3, 0.4));
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /^bench\.circ\.json: uno: on the bench/.test(l.textContent)), [], { what: 'uno placed' });
  await page.eval(async () => {
    await (await import('/js/project.js')).currentProject();
    await (await import('/js/api.js')).api.writeFile(window.SilinxApp.S.project.name, 'uno/blink.ino', 'void setup() {}\nvoid loop() {}\n');
    await window.SilinxApp.reloadProject();
    const ed = window.Silinx.active.circuitEditor, m = ed.getModel();
    ed.applyModel({ ...m, parts: m.parts.map((p) => (p.id === 'A1' ? { ...p, y: p.y + 2 } : p)) }, { mine: true });
  });
}

// a circuit tried while it is saved: a logic switch on a buzzer (circuit-buzzer's)
const CIRC = { format: 'silinx-circuit', version: 1, name: 'buzz', lang: 'vhdl',
  parts: [{ id: 'P1', type: 'supply', x: -6, y: -8 }, { id: 'BZ1', type: 'buzzer', x: 0, y: 0 }, { id: 'S1', type: 'logic-switch', x: 0, y: 4 }],
  wires: [{ id: 'ws', points: [[0, 4], [0, 0]], color: 'blue' }, { id: 'wg', points: [[3, 0], [-6, -7]], color: 'black' }] };
const BUZZ = 'src/buzz.circ.json';

uiTest('#7867 a circuit saved during a running Try it, its switch clicked meanwhile: Try it leaves the model as it is, the save settles clean', E, async (page) => {
  await makeProject(env, { name: 'SaveTrying', start: 'circuit', top: '', files: { [BUZZ]: JSON.stringify(CIRC, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('SaveTrying');
  await page.eval((f) => window.SilinxApp.openFile(f), BUZZ);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=BZ1]`), [ED], { what: 'the circuit editor' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => document.querySelector(ed).classList.contains('circ-simulating'), [ED], { what: 'trying it' });
  // (the view as it was, part of it under Try it's panel, #8138: fitted again)
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  // (changed while it is tried, as a shared session's change merged: to save; its write slow)
  await page.eval(async (f) => {
    const ed = window.Silinx.active.circuitEditor, m = ed.getModel();
    ed.applyModel({ ...m, wires: m.wires.map((w) => (w.id === 'ws' ? { ...w, color: 'green' } : w)) }, { mine: true });
    const { api } = await import('/js/api.js');
    const write = api.writeFile;
    window.__writes = 0;
    api.writeFile = async (pj, file, ...a) => { if (file === f) { window.__writes++; await new Promise((r) => setTimeout(r, 1000)); } return write(pj, file, ...a); };
    window.__unpatch = () => { api.writeFile = write; };
  }, BUZZ);
  const before = await page.eval(() => JSON.stringify(window.Silinx.active.circuitEditor.getModel()));
  await page.eval(() => { window.__saving = window.SilinxApp.saveAll(); });
  await page.click(`${ED} .circ-canvas [data-id=S1]`);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=BZ1] .circ-buzz-hz`), [ED], { what: 'sounding' });
  await page.eval(() => window.__saving);
  await page.waitFor((f) => !window.SilinxApp.findDoc(`circ:${f}`)?.dirty, [BUZZ], { what: 'saved', timeout: 15000 });
  assert.equal(await page.eval(() => JSON.stringify(window.Silinx.active.circuitEditor.getModel())), before, 'Try it changes no model');
  assert.equal(await page.eval(() => window.__writes), 1, 'saved once');
  assert.equal(await page.eval(async (f) => (await (await import('/js/api.js')).api.readFile(window.SilinxApp.S.project.name, f)) === JSON.stringify(window.Silinx.active.circuitEditor.getModel(), null, 2), BUZZ), true);
  await page.eval(() => window.__unpatch());
  assert.ok(await page.eval((ed) => document.querySelector(ed).classList.contains('circ-simulating'), ED), 'still tried');
  await page.key('Escape');
  await page.waitFor((ed) => !document.querySelector(ed).classList.contains('circ-simulating'), [ED], { what: 'stopped' });
  assert.deepEqual(await problems(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

uiTest('#7867 a bench whose model changes at every attempt of its save: saved again three times at most, then as it is, said, still to save', E, async (page) => {
  await bench(page, 'SaveChanging');
  await changeOnRead(page, true);
  await page.eval(() => window.SilinxApp.saveAll());
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent === 'bench.circ.json: changed while it was being saved: saved as it was, its later changes still to save'), [], { what: 'said', timeout: 20000 });
  // (still to save as it is said: its document dirty)
  assert.equal(await dirty(page), true);
  await page.eval(() => window.__unpatch());
  const reads = await page.eval(() => window.__reads);
  await new Promise((r) => setTimeout(r, 1000));
  assert.equal(await page.eval(() => window.__reads), reads, 'no more attempts');
  assert.ok(reads <= 16, `four attempts at most: ${reads} reads`);
  // (saved again: clean)
  await page.eval(() => window.SilinxApp.saveAll());
  await page.waitFor((f) => !window.SilinxApp.findDoc(`circ:${f}`)?.dirty, [BENCH], { what: 'saved', timeout: 15000 });
  assert.equal(await disk(page), await model(page));
  assert.deepEqual(await problems(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

// (the bench's reads in one save of a renamed node: benchBeforeSave's 1, benchChanged's 2, saveBench's 3 before its
// folders are moved, writeBench's 4 after)
for (const [read, when] of [[3, 'just before its folder is moved'], [4, 'just after its folder is moved']]) {
  uiTest(`#7867 a node renamed, its bench's model changed ${when}: its folder moved once, the bench saved with the new name and the change, clean`, E, async (page) => {
    await bench(page, `SaveRename${read}`);
    // (a second Uno: a bench of several devices, its nodes named in their Properties; a lone device's rename is its folder's,
    // #7529)
    await page.click(`${ED} .circ-lib-part[data-part="arduino-uno"]`);
    await page.click(await at(page, 0.75, 0.4));
    await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /^bench\.circ\.json: uno2: on the bench/.test(l.textContent)), [], { what: 'uno2 placed' });
    await page.eval(() => window.SilinxApp.saveAll());
    await page.waitFor((f) => !window.SilinxApp.findDoc(`circ:${f}`)?.dirty, [BENCH], { what: 'the move saved', timeout: 15000 });
    await page.eval(async () => { await (await import('/js/project.js')).currentProject(); });
    assert.ok((await files(page)).some((f) => f.startsWith('uno/')), 'its folder');
    // its node renamed in its Properties: board
    await page.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'part', id: 'A1' }));
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=id]`), [ED], { what: 'A1 selected' });
    await page.eval((ed) => { const i = document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=id]`); i.value = 'board'; i.dispatchEvent(new Event('change', { bubbles: true })); }, ED);
    await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'A1').label === 'board', [], { what: 'renamed' });
    await changeOnRead(page, [read]);
    await page.eval(() => window.SilinxApp.saveAll());
    await page.waitFor((f) => !window.SilinxApp.findDoc(`circ:${f}`)?.dirty, [BENCH], { what: 'the bench saved', timeout: 20000 });
    await page.eval(() => window.__unpatch());
    await page.eval(async () => { await (await import('/js/project.js')).currentProject(); });
    assert.equal(await disk(page), await model(page));
    const saved = JSON.parse(await disk(page));
    assert.equal(saved.parts.find((p) => p.id === 'A1').label, 'board');
    const tree = await files(page);
    assert.ok(tree.some((f) => f.startsWith('board/')) && !tree.some((f) => f.startsWith('uno/')), `its folder moved once: ${tree.filter((f) => /^(uno|board)\//.test(f))}`);
    assert.deepEqual(await problems(page), []);
    assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  }, { timeout: 180000 });
}

// (a board placed is written by a command after its document's save, one for each save asked meanwhile: the second finds the
// bench changed by the rename and saves it again, beside the rename's own save, whose folder is still being moved)
uiTest('#10857 a node renamed while the save of a board just placed is made again: its folder moved once, no error', E, async (page) => {
  await bench(page, 'SaveTwice');
  await page.eval(() => window.SilinxApp.saveAll());
  await page.waitFor((f) => !window.SilinxApp.findDoc(`circ:${f}`)?.dirty, [BENCH], { what: 'the move saved', timeout: 15000 });
  const moves = await page.eval(async (f) => {
    const { api } = await import('/js/api.js');
    const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
    const { renameFile: rename, commitChange: commit } = api, asked = [];
    api.renameFile = async (pj, from, to, ...a) => { asked.push(`${from} -> ${to}`); await wait(1500); return rename(pj, from, to, ...a); };
    // (the folder moved in the rename's one request, #11712)
    api.commitChange = async (pj, c, ...a) => { for (const [from, to] of c.folders ?? []) asked.push(`${from} -> ${to}`); await wait(1500); return commit(pj, c, ...a); };
    const doc = window.SilinxApp.findDoc(`circ:${f}`), ed = window.Silinx.active.circuitEditor, m = ed.getModel(), a1 = m.parts.find((p) => p.id === 'A1');
    ed.applyModel({ ...m, parts: [...m.parts, { ...a1, id: 'A2', label: 'uno2', x: a1.x + 40 }] }, { mine: true });
    clearTimeout(doc._autosave);
    await doc.save();
    await doc.save();   // (asked again before the first one's command wrote it)
    while (doc.dirty) await wait(1);
    const now = ed.getModel();
    ed.applyModel({ ...now, parts: now.parts.map((p) => (p.id === 'A1' ? { ...p, label: 'board' } : p)) }, { mine: true });
    await window.SilinxApp.saveAll();
    await wait(4000);   // (the save made again, had it asked for the folder too)
    Object.assign(api, { renameFile: rename, commitChange: commit });
    return asked;
  }, BENCH);
  await page.waitFor((f) => !window.SilinxApp.findDoc(`circ:${f}`)?.dirty, [BENCH], { what: 'the bench saved', timeout: 20000 });
  await page.eval(async () => { await (await import('/js/project.js')).currentProject(); });
  assert.deepEqual(moves, ['uno -> board']);
  assert.equal(await disk(page), await model(page));
  const tree = await files(page);
  assert.ok(tree.some((f) => f.startsWith('board/')) && !tree.some((f) => f.startsWith('uno/')), `its folder moved once: ${tree.filter((f) => /^(uno|board)\//.test(f))}`);
  assert.deepEqual(await problems(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
