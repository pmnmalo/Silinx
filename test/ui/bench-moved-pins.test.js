// UI (#10155): a project of before, its FPGA's pins on its bench's part: moved into its constraints file as it opens. The
// bench opened and changed meanwhile, the move held by the test until then (no delay): saved, its edit and the move both on
// the disk, Undo and Redo without the pins; nothing said but the move. Written by another program after the move: still
// found, said, not written over. Saved as the pins are being moved, the PS program its Zynq names not in the project: the
// program's starter written, the save and the opening both end.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const BENCH = 'bench.circ.json';
const PINS = { 'led<0>': 'M14', 'led<1>': 'M15', 'led<2>': 'G14', 'led<3>': 'D18' };
const MOVED = `${BENCH}: zybo: its pins set in its constraints file zybo/counter.xdc (a bench's pins are in its FPGAs' constraints files now).`;
const problems = async (page) => (await page.consoleText()).split('\n').filter((l) => /^\s*(ERROR|WARNING|ERRO|AVISO)/.test(l));
const disk = async (name) => JSON.parse(await readWs(env, name, BENCH)).parts;
const parts = (page) => page.eval((f) => window.SilinxApp.findDoc(`circ:${f}`).circuitEditor.getModel().parts.map((p) => [p.id, !!p.pins, p.constraints ?? null]), BENCH);
const saveAll = (page) => page.eval(() => window.SilinxApp.saveAll());

// regs-zynq with its pins on its bench's part (`gone`: a file of it deleted), opened, the write of `at` as they are moved
// held until window.__go(); its bench open
async function opening(page, name, { at = BENCH, gone: del = null } = {}) {
  await makeProject(env, { name, template: 'regs-zynq' });
  if (del) await env.server.api('DELETE', `/api/projects/${name}/file?path=${encodeURIComponent(del)}`);
  const m = JSON.parse(await readWs(env, name, BENCH));
  m.parts = m.parts.map((p) => (p.type === 'fpga-zybo-z7' ? { ...p, constraints: undefined, pins: PINS } : p));   // (as a bench of before: no file named, #10178)
  await env.server.api('PUT', `/api/projects/${name}/file?path=${BENCH}`, JSON.stringify(m, null, 2));
  await page.setViewport(1440, 900);
  await page.eval(async (n, f) => {
    const { api } = await import('/js/api.js'), was = api.writeFile, gone = new Promise((r) => { window.__go = r; });
    api.writeFile = async (pj, file, ...a) => { if (file === f && !window.__held) { window.__held = true; await gone; } return was(pj, file, ...a); };
    window.__open = window.SilinxApp.openProject(n);
  }, name, at);
  await page.waitFor(() => window.__held, [], { what: 'the pins about to be moved' });
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH);
  await page.waitFor((f) => window.SilinxApp.findDoc(`circ:${f}`)?.circuitEditor, [BENCH], { what: 'the bench open' });
}
// the terminal taken off the bench, its cable with it, an edit of its own in the editor's Undo
const edit = (page) => page.eval((f) => {
  const ed = window.SilinxApp.findDoc(`circ:${f}`).circuitEditor;
  window.SilinxApp.activateDoc(window.SilinxApp.findDoc(`circ:${f}`));
  ed.select({ id: 'T1' });
  return ed.deleteSelection();
}, BENCH);
const moved = async (page) => { await page.eval(async () => { window.__go(); await window.__open; }); assert.ok((await page.consoleText()).split('\n').includes(MOVED), await page.consoleText()); };

uiTest('#10155 the bench changed while its project opens, its pins moved out of it meanwhile: saved, with its edit; Undo and Redo without the pins', E, async (page) => {
  await opening(page, 'MovedPins');
  await edit(page);
  assert.deepEqual(await parts(page), [['F1', true, null]], 'the edit made before the move');
  await moved(page);
  assert.equal(await saveAll(page), true, await page.consoleText());
  assert.deepEqual((await disk('MovedPins')).map((p) => [p.id, !!p.pins]), [['F1', false]]);
  assert.match(await readWs(env, 'MovedPins', 'zybo/counter.xdc'), /M14/);
  await page.eval((f) => window.SilinxApp.findDoc(`circ:${f}`).circuitEditor.undo(), BENCH);
  assert.deepEqual(await parts(page), [['F1', false, 'zybo/counter.xdc'], ['T1', false, null]]);
  await page.eval((f) => window.SilinxApp.findDoc(`circ:${f}`).circuitEditor.redo(), BENCH);
  assert.deepEqual(await parts(page), [['F1', false, 'zybo/counter.xdc']]);
  assert.deepEqual(await problems(page), []);
});

uiTest('#10155 the bench written by another program after the move: the save still refused, said, the other\'s text kept', E, async (page) => {
  await opening(page, 'MovedOther');
  await moved(page);
  const other = JSON.stringify({ ...JSON.parse(await readWs(env, 'MovedOther', BENCH)), name: 'other' }, null, 2);
  // (its telling the page held off: the save finds it itself)
  const saved = await page.eval(async (f, text) => {
    const d = window.SilinxApp.findDoc(`circ:${f}`), ed = d.circuitEditor, m = ed.getModel();
    ed.applyModel({ ...m, parts: m.parts.map((p) => (p.id === 'T1' ? { ...p, x: p.x + 1 } : p)) }, { mine: true });
    window.SilinxApp.setDirty(d, true);
    await fetch(`/api/projects/MovedOther/file?path=${f}`, { method: 'PUT', body: text });
    return window.SilinxApp.saveAll();
  }, BENCH, other);
  assert.equal(saved, false);
  assert.equal(await readWs(env, 'MovedOther', BENCH), other);
  const said = await problems(page);
  assert.ok(said.some((l) => l.includes(`'${BENCH}' was changed meanwhile (by another window, tab or tool)`)), said.join('\n'));
});

uiTest('#10155 the bench saved as its pins are moved, its PS program missing: its starter written, the save and the opening both end', E, async (page) => {
  const PS = 'zybo/ps/main.c';
  // (held at the constraints file, before the bench's own write: the save has the bench's turn when the opening asks for it)
  await opening(page, 'MovedStarter', { at: 'zybo/counter.xdc', gone: PS });
  assert.equal(await readWs(env, 'MovedStarter', PS).catch(() => null), null);
  // (its terminal moved, not taken off: a device alone on its bench has no pins moved out of it)
  const x = await page.eval((f) => {
    const d = window.SilinxApp.findDoc(`circ:${f}`), ed = d.circuitEditor, m = ed.getModel();
    ed.applyModel({ ...m, parts: m.parts.map((p) => (p.id === 'T1' ? { ...p, x: p.x + 1 } : p)) }, { mine: true });
    return ed.getModel().parts.find((p) => p.id === 'T1').x;
  }, BENCH);
  await page.eval(() => { window.__done = []; window.SilinxApp.saveAll().then((r) => window.__done.push(['save', r])); window.__open.then(() => window.__done.push(['opening'])); });
  await page.waitConsole(/zybo\/ps\/main\.c: the PS's starter program written/);
  await page.eval(() => window.__go());
  await page.waitFor(() => window.__done.length === 2, [], { what: 'the save and the opening both ended', timeout: 30000 });
  assert.deepEqual(await page.eval(() => window.__done.map((x) => x.join(' ')).sort()), ['opening', 'save true']);
  await page.eval(async () => { await (await import('/js/project.js')).currentProject(); });
  assert.equal(await saveAll(page), true, 'a later save ends too');
  assert.match(await readWs(env, 'MovedStarter', PS), /main/);
  assert.deepEqual((await disk('MovedStarter')).map((p) => [p.id, !!p.pins]), [['F1', false], ['T1', false]]);
  assert.equal((await disk('MovedStarter')).find((p) => p.id === 'T1').x, x, 'the edit saved');
  assert.deepEqual(await parts(page), [['F1', false, 'zybo/counter.xdc'], ['T1', false, null]]);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => l === MOVED), [MOVED]);
  assert.deepEqual(await problems(page), []);
});
