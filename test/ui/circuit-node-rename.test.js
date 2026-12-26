// UI (#6683, part of #6590): a board's node renamed in its Properties on a bench-only project's bench, as the System
// editor's id field did: uart-avr's Uno renamed uno → avr (core/bench-node.js renameNode: its firmware's path, its cable's
// end), its folder moved when the bench is saved (web/js/circuit-device-rename.js), the console's lines; a name that is no
// identifier, one used already and one of the root's own folders (#7426) refused with the System's words in the console; Undo and Redo; Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { BENCH_PATH } from '../../core/bench-doc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const BAD_ID = "'1x' is not an id: a letter, then letters, digits and _";
const USED_ID = "the id 'fpga' is used already";
// (a name of the root's own folders, #7426)
const RESERVED = "lib is a reserved name of the project (its root's src, sim, lib, constraints, build, labs): name the device otherwise";
const RESERVED_PT = 'sim é um nome reservado do projeto (as pastas src, sim, lib, constraints, build e labs da sua raiz): dê outro nome ao dispositivo';

uiTest('#6683 a board\'s node renamed in its Properties on the bench: its folder, firmware and cable follow when saved; refusals in the console; Undo; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'BenchRename', template: 'uart-avr' });   // (its bench its System's, #6477)
  const tree = async () => (await env.server.api('GET', '/api/projects/BenchRename')).fileTree;
  for (const f of (await tree()).filter((x) => x.endsWith('.sys.json'))) await env.server.api('DELETE', `/api/projects/BenchRename/file?path=${encodeURIComponent(f)}`);
  // (what its settings keep by its name, #9826: its tick, a trigger on its pin and one on its cable's wire)
  const { fileTree: _t, ...pj0 } = await env.server.api('GET', '/api/projects/BenchRename');
  const kept = (n) => ({ emulate: { nodes: [n], models: { fpga: 'postsynth' } }, simulate: { nodes: [n], triggers: [{ kind: 'edge', on: `${n}.D13`, edge: 'rising' }, { kind: 'uart', on: `serial_${n}` }] } });
  await env.server.api('PUT', '/api/projects/BenchRename', { ...pj0, system: kept('uno') });
  const settings = async (n) => { for (let i = 0; i < 150 && JSON.stringify((await env.server.api('GET', '/api/projects/BenchRename')).system) !== JSON.stringify(kept(n)); i++) await new Promise((r) => setTimeout(r, 100)); assert.deepEqual((await env.server.api('GET', '/api/projects/BenchRename')).system, kept(n)); };
  // (and its stimulus file, which names it, #10016: open in its editor, a change not saved yet, saved first and followed)
  const stim = (n, note = '') => `{ "format": "silinx-stimulus", "version": 1,${note}\n  "controls": [{ "node": "${n}", "control": "D2", "value": 1, "at_ns": 100 }] }\n`;
  await env.server.api('PUT', '/api/projects/BenchRename/file?path=a.stim.json', stim('uno'));
  const stimulus = async (n) => {
    for (let i = 0; i < 150 && await readWs(env, 'BenchRename', 'a.stim.json') !== stim(n, ' "note": "mine",'); i++) await new Promise((r) => setTimeout(r, 100));
    assert.equal(await readWs(env, 'BenchRename', 'a.stim.json'), stim(n, ' "note": "mine",'));
    await page.waitFor((t) => { const d = window.Silinx.docs.find((x) => x.path === 'a.stim.json'); return d.editor.getValue() === t && !d.dirty; }, [stim(n, ' "note": "mine",')], { what: `its open editor, ${n}` });
  };
  await page.setViewport(1440, 900);
  await page.openProject('BenchRename');
  await page.eval(() => window.SilinxApp.openFile('a.stim.json'));
  await page.eval((f) => import('/js/drawings.js').then((m) => m.openCircuit(f)), BENCH_PATH);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=M1]`), [ED], { what: 'the bench' });
  const ed = (fn, ...a) => page.eval(fn, ...a);
  const uno = () => ed(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'M1'));
  const cable = () => ed(() => window.Silinx.active.circuitEditor.getModel().cables.map((c) => [c.a, c.b].join(' ')));
  const select = async (id, node) => {
    await ed((i) => window.Silinx.active.circuitEditor.select({ id: i }), id);
    await page.waitFor((e, n) => [...document.querySelectorAll(`${e} .circ-selection .circ-lib-title`)].some((t) => t.textContent === n), [ED, node], { what: `${node}'s properties` });
  };
  const idIn = () => ed((e) => document.querySelector(`${e} .circ-selection .circ-node-in[data-prop=id]`)?.value ?? null, ED);
  const setId = (v) => ed((e, x) => { const el = document.querySelector(`${e} .circ-selection .circ-node-in[data-prop=id]`); el.value = x; el.dispatchEvent(new Event('change', { bubbles: true })); }, ED, v);
  const onDisk = async (label) => {
    for (let t = Date.now(); Date.now() - t < 15000; await new Promise((r) => setTimeout(r, 100))) {
      const b = JSON.parse(await readWs(env, 'BenchRename', BENCH_PATH)), f = await tree();
      if (b.parts.find((p) => p.id === 'M1').label === label && f.includes(`${label}/hello.asm`)) return b;
    }
    assert.fail(`the bench and the folder saved as ${label}`);
  };

  // its Properties: the node's id field, the Uno's and the FPGA's; not a LED's (no node)
  await select('M1', 'Device uno');
  assert.equal(await idIn(), 'uno');
  await select('F1', 'Device fpga');
  assert.equal(await idIn(), 'fpga');
  await select('M1', 'Device uno');

  // refused: no identifier, an id used already; with the System's words in the console, the part as it was
  await setId('1x');
  await page.waitFor((w) => window.__console().includes(w), [BAD_ID], { what: 'its refusal' });
  await setId('fpga');
  await page.waitFor((w) => window.__console().includes(w), [USED_ID], { what: 'its refusal' });
  await setId('lib');
  await page.waitFor((w) => window.__console().includes(w), [RESERVED], { what: 'its refusal' });
  assert.equal((await uno()).label, 'uno');
  assert.equal(await idIn(), 'uno');

  // renamed: its label, its firmware's path, its cable's end; its folder moved when saved (on its own, then Save All)
  await ed((t) => window.Silinx.docs.find((x) => x.path === 'a.stim.json').editor.setValue(t), stim('uno', ' "note": "mine",'));
  await setId('avr');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'M1').label === 'avr', [], { what: 'renamed' });
  assert.equal((await uno()).firmware, 'avr/build/hello.hex');
  assert.deepEqual(await cable(), ['avr.Serial fpga.uart']);
  await onDisk('avr');
  await settings('avr');
  await stimulus('avr');
  await page.waitFor(() => window.Silinx.project.system?.emulate?.nodes?.[0] === 'avr', [], { what: 'the page\'s project with it' });
  // Undo: uno again, its folder back when saved; Redo: avr
  await ed(() => window.Silinx.active.circuitEditor.undo());
  assert.equal((await uno()).label, 'uno');
  assert.equal((await uno()).firmware, 'uno/build/hello.hex');
  assert.deepEqual(await cable(), ['uno.Serial fpga.uart']);
  await onDisk('uno');
  await settings('uno');
  await stimulus('uno');
  await ed(() => window.Silinx.active.circuitEditor.redo());
  assert.equal((await uno()).label, 'avr');
  assert.equal(await ed(() => window.SilinxApp.saveAll()), true);
  const saved = await onDisk('avr');
  await settings('avr');
  assert.equal(saved.parts.find((p) => p.id === 'M1').firmware, 'avr/build/hello.hex');
  assert.deepEqual(saved.cables.map((c) => [c.a, c.b].join(' ')), ['avr.Serial fpga.uart']);
  const files = await tree();
  for (const f of ['avr/hello.asm']) assert.ok(files.includes(f), f);
  assert.deepEqual(files.filter((f) => f.startsWith('uno/')), []);
  await page.waitFor(() => !document.querySelector('.doc-tab.dirty, .tab.dirty'), [], { what: 'saved' }).catch(() => null);
  assert.deepEqual(await ed(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /Folder|follow/.test(l))), [
    'Folder uno renamed to avr.', 'bench.circ.json: its boards and cables follow uno → avr',
    'Folder avr renamed to uno.', 'bench.circ.json: its boards and cables follow avr → uno',
    'Folder uno renamed to avr.', 'bench.circ.json: its boards and cables follow uno → avr']);

  // in Portuguese: its field, a refusal
  try {
    await ed(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await select('M1', 'Dispositivo avr');
    assert.ok(await ed((e) => [...document.querySelectorAll(`${e} .circ-selection label span`)].some((s) => s.textContent === 'Nome'), ED));   // (its Name, #7594: Id before)
    await setId('fpga');
    await page.waitFor(() => window.__console().includes("bench.circ.json: o identificador 'fpga' já está a ser usado"), [], { what: 'its refusal in Portuguese' });
    await setId('sim');
    await page.waitFor((w) => window.__console().includes(w), [RESERVED_PT], { what: 'a reserved name refused in Portuguese' });
  } finally {
    await ed(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  // (the console's problems: the refusals alone, their exact lines)
  assert.deepEqual(await ed(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l))),
    [`WARNING: bench.circ.json: ${BAD_ID}`, `WARNING: bench.circ.json: ${USED_ID}`, `WARNING: bench.circ.json: ${RESERVED}`, "WARNING: bench.circ.json: o identificador 'fpga' já está a ser usado", `WARNING: bench.circ.json: ${RESERVED_PT}`]);   // (its tag kept, i18n-console.js)
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
