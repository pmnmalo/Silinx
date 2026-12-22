// UI (#1231): a file (or a drawing) whose read is still under way when the user opens another project is not
// opened in that project: two projects with the same paths, project A's read held back until B is open.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

uiTest('a file read when another project was opened meanwhile is not opened there (#1231)', E, async (page) => {
  await makeProject(env, { name: 'RaceA', template: 'traffic-fpga' });
  await makeProject(env, { name: 'RaceB', template: 'traffic-fpga' });
  await page.openProject('RaceA');
  for (const [path, opener] of [['basys2/src/top.vhd', 'openFile'], ['basys2/src/traffic.fsm.json', 'openFsm'], ['basys2/src/lamps.bool.json', 'openTt']]) {
    // RaceA's read of the file held back until RaceB is open
    await page.eval(async (p, fn) => {
      const { api } = await import('/js/api.js');
      const real = window.__realRead ||= api.readFile;
      let release;
      window.__gate = new Promise((r) => { release = r; });
      window.__release = release;
      api.readFile = async (name, f) => { const text = await real.call(api, name, f); if (name === 'RaceA' && f === p) { api.readFile = real; await window.__gate; } return text; };
      window.__opening = window.SilinxApp[fn](p);
    }, path, opener);
    await page.openProject('RaceB');
    await page.eval(async () => { window.__release(); await window.__opening; });
    const docs = await page.eval(() => window.Silinx.docs.map((d) => `${d.id} ${d.project}`));
    assert.ok(!docs.some((d) => d.includes(path)), `${opener}: ${docs.join(', ')}`);
    assert.equal(await page.eval(() => window.Silinx.project.name), 'RaceB');
    // and opened in the project it belongs to, when nothing intervenes
    await page.eval((p, fn) => window.SilinxApp[fn](p), path, opener);
    assert.ok((await page.eval(() => window.Silinx.docs.map((d) => `${d.id} ${d.project}`))).some((d) => d.includes(path) && d.endsWith(' RaceB')), opener);
    await page.openProject('RaceA');
  }
  assert.doesNotMatch(await page.consoleText(), /ERROR/);
});

// #9391: an Undo closes the documents of the files it writes and opens them again. The next project is opened meanwhile,
// each held in turn: the old project's bench is neither left open in the new one, to be saved over its own, nor the new
// one's bench closed for it.
const bench = (page) => page.eval(async () => ({ docs: window.Silinx.docs.map((d) => `${d.id} ${d.project}`), parts: window.Silinx.docs.find((d) => d.id === 'circ:bench.circ.json')?.circuitEditor?.getModel().parts.map((p) => p.type),
  disk: JSON.parse(await (await import('/js/api.js')).api.readFile('UndoB', 'bench.circ.json')).parts.map((p) => p.type) }));
// window.__hold(is): the requests for a file of the project `name` that `is(url, options)`, held until window.__go();
// window.__asked: the first came
const holding = (page, name) => page.eval((n) => {
  window.__hold = (is) => {
    const real = window.fetch, gate = new Promise((r) => { window.__go = () => { window.fetch = real; r(); }; });
    window.__asked = new Promise((r) => { window.fetch = async (u, o) => { if (String(u).includes(`/${n}/file`) && is(String(u), o)) { r(); await gate; } return real(u, o); }; });
  };
}, name);
uiTest('#9391 the bench of the project left, reopened by an Undo while the next project is read, is not open there; the next one\'s bench is not closed by a late Undo', E, async (page) => {
  await makeProject(env, { name: 'UndoA', template: 'uart-fpga-pico' });
  await makeProject(env, { name: 'UndoB', template: 'gates-fpga' });
  const B = { docs: ['circ:bench.circ.json UndoB'], parts: ['fpga-basys2'], disk: ['fpga-basys2'] };
  // UndoB's description held back until UndoA's bench is open again, as its Undo opens it
  await page.openProject('UndoA');
  await page.eval(async () => {
    const { api } = await import('/js/api.js'), real = api.project;
    let go;
    const gate = new Promise((r) => { go = r; });
    let asked;
    const reading = new Promise((r) => { asked = r; });
    api.project = async (name) => { const pj = await real.call(api, name); if (name === 'UndoB') { api.project = real; asked(); await gate; } return pj; };
    const opening = window.SilinxApp.openProject('UndoB');
    await reading;
    await window.SilinxApp.openFile('bench.circ.json');
    window.__late = window.Silinx.docs.map((d) => `${d.id} ${d.project}`);
    go();
    await opening;
  });
  assert.deepEqual(await page.eval(() => window.__late), ['circ:bench.circ.json UndoA'], 'opened meanwhile');
  assert.ok(!(await bench(page)).docs.some((d) => d.endsWith(' UndoA')), 'dropped');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  assert.deepEqual(await bench(page), B);
  // each of UndoA's commands held before it closes or opens a document, UndoB and its bench then open, the command let go:
  // `held(name, u, o)`: the request held, in the page
  const late = async (what, begin) => {
    await page.openProject('UndoA');
    await page.eval(begin);
    await page.openProject('UndoB');
    await page.eval(async () => {
      await window.SilinxApp.openFile('bench.circ.json');
      const d = window.Silinx.docs.find((x) => x.id === 'circ:bench.circ.json');
      window.__go();
      await window.__late;
      window.__same = window.Silinx.docs.includes(d);
    });
    assert.equal(await page.eval(() => window.__same), true, `${what}: the same document, its unsaved edits kept`);
    assert.deepEqual(await bench(page), B, what);
  };
  await holding(page, 'UndoA');
  await late('Undo', async () => {
    const { api } = await import('/js/api.js'), H = window.SilinxApp.history, text = await api.readFile('UndoA', 'bench.circ.json');
    await H.run('Test', () => api.writeFile('UndoA', 'bench.circ.json', `${text}\n`));
    window.__hold((u, o) => o?.method === 'PUT');
    window.__late = H.undo();
    await window.__asked;
  });
  await late('Redo', async () => {
    const { api } = await import('/js/api.js'), H = window.SilinxApp.history, text = await api.readFile('UndoA', 'bench.circ.json');
    await H.run('Test', () => api.writeFile('UndoA', 'bench.circ.json', `${text}\n`));
    await H.undo();
    window.__hold((u, o) => o?.method === 'PUT');
    window.__late = H.redo();
    await window.__asked;
  });
  // (what a version restored, a merge, a pull and a change on the disk do with the open documents: a file of UndoA's gone)
  await late('A file deleted by a restore, a merge or on the disk', async () => {
    const { api } = await import('/js/api.js'), { applyChanges } = await import('/js/project-watch.js');
    await api.deleteFile('UndoA', 'bench.circ.json');
    window.__hold((u, o) => !o?.method || o.method === 'GET');
    window.__late = applyChanges({ project: 'UndoA', changes: [{ path: 'bench.circ.json', kind: 'deleted' }] });
    await window.__asked;
  });
  assert.doesNotMatch(await page.consoleText(), /ERROR|WARNING/);
}, { timeout: 120000 });

uiTest('#9391 Rename Signal still writing when another project is opened: that one\'s drawing of the same path is not closed, nor renamed', E, async (page) => {
  const F = 'basys2/src/lock.fsm.json';
  await makeProject(env, { name: 'SigA', template: 'lock-fpga' });
  await makeProject(env, { name: 'SigB', template: 'lock-fpga' });
  await page.openProject('SigA');
  await holding(page, 'SigA');
  await page.eval(async (f) => {
    const { renameSignalCommand } = await import('/js/signal-rename-ui.js');
    window.__hold((u, o) => o?.method === 'PUT');
    window.__late = renameSignalCommand(f, 'enter', 'press');
    await window.__asked;
  }, F);
  // (SigB opening waits for the drawings' queue, the rename's: let go once SigB is the open project, both then ending)
  const r = await page.eval(async (f) => {
    const { api } = await import('/js/api.js'), real = api.project;
    let there;
    const read = new Promise((ok) => { there = ok; });
    api.project = async (n) => { const pj = await real.call(api, n); if (n === 'SigB') { api.project = real; setTimeout(there); } return pj; };
    const opening = window.SilinxApp.openProject('SigB');
    await read;
    const at = window.Silinx.project.name;
    const edited = window.SilinxApp.openFile(f).then(() => window.Silinx.docs.find((x) => x.path === f));
    window.__go();
    const done = await window.__late;
    await opening;
    const d = await edited, input = async (n) => JSON.parse(await api.readFile(n, f)).inputs[0].name;
    return { at, done, same: !!d && window.Silinx.docs.includes(d), a: await input('SigA'), b: await input('SigB'), docs: window.Silinx.docs.map((x) => x.project) };
  }, F);
  assert.deepEqual({ ...r, docs: [...new Set(r.docs)] }, { at: 'SigB', done: true, same: true, a: 'press', b: 'enter', docs: ['SigB'] });
}, { timeout: 60000 });
