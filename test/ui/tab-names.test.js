// UI (#11303): on a bench of two devices, each thing says whose it is: two files of one name open, their tabs with their
// devices, one of them closed, the other's its title alone again; the bench's live warnings name the boards as the
// Design pane does, a board renamed too; in Portuguese. A file renamed, moved to another device, or its device renamed while
// its tab is open: the tabs that share its title follow, a pair made and a pair ended. A translated tab stays so, written once. The names themselves: test/tab-names.test.js.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const GATE = 'module gate(input a, output y);\n  assign y = a;\nendmodule\n';
const ED = '.doc:not([hidden]) .circuit-editor';

uiTest('#11303 two files of one name: their tabs say whose; the bench\'s live warnings name the boards; one renamed; Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'TabNames', template: 'uart-two-fpga' });
  const file = '/api/projects/TabNames/file?path=';
  const { cables: _, ...own } = JSON.parse(await env.server.api('GET', `${file}bench.circ.json`));
  const parts = ['f', 'second'].map((label, k) => ({ id: `F${k + 1}`, type: 'fpga-basys2', x: k * 400, y: 0, label, module: 'gate' }));
  for (const [f, text] of Object.entries({ 'bench.circ.json': JSON.stringify({ ...own, parts, wires: [] }, null, 2), 'f/src/gate.v': GATE, 'second/src/gate.v': GATE })) await env.server.api('PUT', file + encodeURIComponent(f), text);
  await page.openProject('TabNames');
  const tabs = () => page.eval(() => window.Silinx.docs.filter((d) => /gate\.v$/.test(d.path ?? '')).map((d) => [d.tab.querySelector('.tlabel').textContent, d.tab.title.split('\n')[0]]));
  const open = (f) => page.eval(async (x) => { await window.SilinxApp.openFile(x); }, f);
  await open('f/src/gate.v');
  assert.deepEqual(await tabs(), [['gate.v', 'f/src/gate.v']]);
  await open('second/src/gate.v');
  assert.deepEqual(await tabs(), [['gate.v (f)', 'f/src/gate.v'], ['gate.v (second)', 'second/src/gate.v']]);
  // (the one in front closed by its ✕)
  await page.click('#doc-tabs .tab.active .tclose');
  await page.waitFor(() => window.Silinx.docs.filter((d) => /gate\.v$/.test(d.path ?? '')).length === 1, [], { what: 'one closed' });
  assert.deepEqual(await tabs(), [['gate.v', 'f/src/gate.v']]);

  // the bench's live warnings, in the Warnings tab's list
  await page.eval(() => import('/js/drawings.js').then((m) => m.openCircuit('bench.circ.json')));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=F2]`), [ED], { what: 'the bench' });
  const live = (want) => page.waitFor(async (w) => {
    const { procState } = await import('/js/state-proc.js');
    return JSON.stringify(procState.diags.filter((d) => d.source === 'editor' && d.file === 'bench.circ.json').map((d) => d.message)) === JSON.stringify(w);
  }, [want], { what: want.join('; ') });
  await live(['f (Digilent Basys2) joins nothing', 'second (Digilent Basys2) joins nothing']);
  await page.eval(() => window.Silinx.active.circuitEditor.select({ id: 'F2' }));
  await page.waitFor((e) => document.querySelector(`${e} .circ-selection .circ-node-in[data-prop=id]`)?.value === 'second', [ED], { what: 'second\'s properties' });
  await page.eval((e) => { const el = document.querySelector(`${e} .circ-selection .circ-node-in[data-prop=id]`); el.value = 'third'; el.dispatchEvent(new Event('change', { bubbles: true })); }, ED);
  await live(['f (Digilent Basys2) joins nothing', 'third (Digilent Basys2) joins nothing']);
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await live(['f (Digilent Basys2) não liga a nada', 'third (Digilent Basys2) não liga a nada']);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 90000 });

uiTest('#11303 the tabs follow a file renamed, one moved and a device renamed: a pair made, a pair ended', () => env, async (page) => {
  await makeProject(env, { name: 'TabFollow', template: 'uart-two-fpga' });
  const file = '/api/projects/TabFollow/file?path=';
  const { cables: _, ...own } = JSON.parse(await env.server.api('GET', `${file}bench.circ.json`));
  const parts = ['f', 'second'].map((label, k) => ({ id: `F${k + 1}`, type: 'fpga-basys2', x: k * 400, y: 0, label }));
  const files = { 'bench.circ.json': JSON.stringify({ ...own, parts, wires: [] }, null, 2), 'f/src/gate.v': GATE, 'second/src/other.v': GATE.replace('gate', 'other') };
  for (const [f, text] of Object.entries(files)) await env.server.api('PUT', file + encodeURIComponent(f), text);
  await page.openProject('TabFollow');
  const follow = (want) => page.waitFor((w) => JSON.stringify(window.Silinx.docs.filter((d) => /\.v$/.test(d.path ?? '')).map((d) => d.tab.querySelector('.tlabel').textContent).sort()) === JSON.stringify(w), [want], { what: want.join(', '), timeout: 20000 });
  for (const f of ['f/src/gate.v', 'second/src/other.v']) await page.eval(async (x) => { await window.SilinxApp.openFile(x); }, f);
  await follow(['gate.v', 'other.v']);
  const rename = async (from, module, to) => {
    await page.eval((f, m) => { window.__renamed = import('/js/rename.js').then((r) => r.renameDialog(f, m)); }, from, module);
    await page.waitDialog('Rename');
    await page.fill('.dlg-overlay .form-grid input[type=text]', to);
    await page.dialogButton('Rename');
    await page.eval(async () => { await window.__renamed; });
  };
  await rename('second/src/other.v', 'other', 'gate');   // (a pair made: the file's name follows the module's)
  await follow(['gate.v (f)', 'gate.v (second)']);
  // (its device renamed on the bench)
  await page.eval(() => import('/js/drawings.js').then((m) => m.openCircuit('bench.circ.json')));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=F2]`), [ED], { what: 'the bench' });
  await page.eval(() => window.Silinx.active.circuitEditor.select({ id: 'F2' }));
  await page.waitFor((e) => document.querySelector(`${e} .circ-selection .circ-node-in[data-prop=id]`)?.value === 'second', [ED], { what: 'second\'s properties' });
  await page.eval((e) => { const el = document.querySelector(`${e} .circ-selection .circ-node-in[data-prop=id]`); el.value = 'third'; el.dispatchEvent(new Event('change', { bubbles: true })); }, ED);
  await follow(['gate.v (f)', 'gate.v (third)']);
  await rename('third/src/gate.v', 'gate', 'last');   // (a pair ended)
  await follow(['gate.v', 'last.v']);
  // (one moved to the other device, two files of one name in one place never: its tab its title alone)
  await page.eval(async () => { await (await import('/js/library-moves-ui.js')).moveModuleCmd('last', 'f', 'third'); });
  await page.waitFor(() => window.Silinx.docs.some((d) => d.path === 'f/src/last.v'), [], { what: 'the file moved, open' });
  await follow(['gate.v', 'last.v']);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 120000 });

uiTest('#11303 a translated tab stays translated and is not written again as others open and close; its device after its title', () => env, async (page) => {
  await makeProject(env, { name: 'TabPt', template: 'uart-two-fpga' });
  await page.openProject('TabPt');
  try {
    const r = await page.eval(async () => {
      (await import('/js/i18n.js')).setLanguage('pt');
      const { openDoc, closeDoc } = await import('/js/documents.js'), tick = () => new Promise((f) => setTimeout(f, 50));
      const open = (id, title) => openDoc({ id, title, icon: 'file', create: () => ({}) }), label = (d) => d.tab.querySelector('.tlabel');
      const alone = open('summary-x', 'Design Summary'); await tick();
      let written = 0;
      const seen = new MutationObserver((m) => { written += m.length; });
      seen.observe(label(alone), { childList: true, characterData: true, subtree: true });
      const a = open('view:aa/src/gate.v', 'gate (Schematic)'), b = open('view:bb/src/gate.v', 'gate (Schematic)'); await tick();
      const pair = [a, b].map((d) => label(d).textContent);
      await closeDoc(a); await tick();
      const out = { alone: label(alone).textContent, written, pair, ended: label(b).textContent };
      seen.disconnect(); await closeDoc(b); await closeDoc(alone);
      return out;
    });
    assert.deepEqual(r, { alone: 'Resumo do Projeto', written: 0, pair: ['gate (Esquemático) (aa)', 'gate (Esquemático) (bb)'], ended: 'gate (Esquemático)' });
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
}, { timeout: 60000 });
