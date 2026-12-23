// UI (#6433, the bench-only design #6431's phase 1): a bench-only multi-device project, uart-avr (its System on its bench since
// #6477). The Design pane shows its System from its bench (its rows as from its document, its System's name kept), Check Bench says what it says from its document,
// its Try it runs its boards on its drawing (Emulate Bench's before #8051 phase 5). Portuguese: Check Bench's line. Its warning the document's (the Uno's 5 V into the FPGA).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { BENCH_PATH } from '../../core/bench-doc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const WARN = "WARNING: serial: uno's D1, a 5 V output, drives fpga's rx (pin J3), a 3.3 V input of the FPGA (LVCMOS33): a level shifter or a divider on the real boards";
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));
// the item `item` of the row `label`'s menu run (test/ui/device-menu.test.js's)
// (the bench's row, the project's: its Check Bench and Try it, #7567)
const benchRow = (page) => page.eval(() => window.Silinx.project.name);
async function runItem(page, label, item) {
  await page.rightClick('#hier .row .lbl', { text: label });
  await page.waitFor((t) => [...document.querySelectorAll('body > .menu-popup .mi')].some((i) => i.textContent.trim() === t), [item], { what: item });
  await page.click('body > .menu-popup .mi', { text: item });
}
// the Design pane's rows, 'label (meta)', each indented by its depth (test/ui/design-assembly.test.js's)
const rows = (page) => page.eval(() => [...document.querySelectorAll('#hier .row')].map((r) => {
  let d = 0; for (let li = r.parentElement.parentElement.closest('li'); li; li = li.parentElement.closest('li')) d++;
  return '  '.repeat(d) + `${r.querySelector('.lbl')?.textContent.trim()} ${r.querySelector('.meta')?.textContent.trim() || ''}`.trim();
}));

uiTest('#6433 a bench-only multi-device project: its nodes from its bench, Check Bench and its Try it; Portuguese', E, async (page) => {
  // (the reference: uart-avr from its System document)
  await makeProject(env, { name: 'FromDoc', template: 'uart-avr' });
  await page.setViewport(1440, 900);
  await page.openProject('FromDoc');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'uno'), [], { what: 'its nodes' });
  const want = await rows(page);
  await makeProject(env, { name: 'BenchOnly', template: 'uart-avr' });   // (its bench its System's, #6477)
  await env.server.api('DELETE', `/api/projects/BenchOnly/file?path=${encodeURIComponent('BenchOnly.sys.json')}`).catch(() => null);
  const tree = (await env.server.api('GET', '/api/projects/BenchOnly')).fileTree;
  for (const f of tree.filter((x) => x.endsWith('.sys.json'))) await env.server.api('DELETE', `/api/projects/BenchOnly/file?path=${encodeURIComponent(f)}`);
  assert.deepEqual((await env.server.api('GET', '/api/projects/BenchOnly')).fileTree.filter((x) => x.endsWith('.sys.json')), []);
  await page.openProject('BenchOnly');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'uno'), [], { what: 'its nodes' });
  // (the same rows: the project's row its bench, #6633, #6834, as the project's from its document)
  const got = await rows(page);
  assert.equal(want[0], 'FromDoc');
  assert.equal(got[0], 'BenchOnly');
  assert.deepEqual(got.slice(1), want.slice(1), got.join('\n'));
  // Check Bench (its row's menu: the Processes pane is not the Silinx interface's, #6331): its lines as the document's,
  // but its file
  const checked = async () => {
    const before = (await page.consoleText()).length;   // (this one's end, not the one before's, #10173)
    await runItem(page, await benchRow(page), 'Check Bench');
    await page.waitFor((b) => /Process "Check Bench" completed/.test(window.__console().slice(b)), [before], { what: 'Check Bench', timeout: 60000 });
    const ls = (await page.consoleText()).split('\n').map((l) => l.trim()).filter(Boolean);
    const from = ls.map((l) => l.startsWith('Started : "Check Bench"')).lastIndexOf(true);
    return ls.slice(from, ls.findIndex((l, k) => k > from && l.startsWith('Process "Check Bench"')) + 1);
  };
  const mine = await checked();
  // (its one warning, the document's too: the Uno's 5 V into the FPGA's 3.3 V input)
  assert.deepEqual(await problems(page), [WARN]);
  assert.deepEqual(mine[0], 'Started : "Check Bench" of bench.circ.json.');
  // its Try it from its bench's row: the boards running on its drawing
  await runItem(page, await benchRow(page), 'Try it');
  await page.waitFor(() => window.SilinxApp.findDoc('circ:bench.circ.json')?.circuitEditor?.simulating(), [], { what: 'its Try it', timeout: 90000 });
  assert.deepEqual([...new Set(await problems(page))], [WARN]);
  // (the reference's Check Bench: the same lines but its file)
  await page.openProject('FromDoc');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'fpga'), [], { what: 'its nodes' });
  const ref = await checked();
  assert.deepEqual(mine.slice(1), ref.slice(1));
  // in Portuguese: Check Bench's line
  try {
    await page.openProject('BenchOnly');
    await page.leftTab('design');
    await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'fpga'), [], { what: 'its nodes' });
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    const before = (await page.consoleText()).length;
    await runItem(page, await benchRow(page), 'Verificar a Bancada');
    // (the menu's Portuguese item runs Check Bench)
    await page.waitFor((b) => /Processo "Verificar a Bancada" concluído/.test(window.__console().slice(b)), [before], { what: 'Verificar a Bancada run', timeout: 60000 });   // (in Portuguese, #9178)
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual((await problems(page)).filter((l) => !/^(WARNING|AVISO): serial: /.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 300000 });

uiTest('#6433 a bench-only project\'s board: its node settings in the Circuit editor\'s Properties, set on its part; refused with the System\'s words; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'BenchProps', template: 'uart-avr' });   // (its bench its System's, #6477)
  const tree = (await env.server.api('GET', '/api/projects/BenchProps')).fileTree;
  for (const f of tree.filter((x) => x.endsWith('.sys.json'))) await env.server.api('DELETE', `/api/projects/BenchProps/file?path=${encodeURIComponent(f)}`);
  await page.setViewport(1440, 900);
  await page.openProject('BenchProps');
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH_PATH);
  const ED = '.doc:not([hidden]) .circuit-editor';
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=M1]`), [ED], { what: 'the bench' });
  const select = (id) => page.eval((ed, i) => { const g = document.querySelector(`${ed} .circ-canvas [data-id="${i}"] .circ-board-body`) ?? document.querySelector(`${ed} .circ-canvas [data-id="${i}"]`), r = g.getBoundingClientRect(); g.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + r.width * 0.3, clientY: r.top + r.height * 0.3 })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 })); }, ED, id);
  const fields = () => page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-node-in`)].map((e) => [e.dataset.prop ?? e.closest('.asm-field').querySelector('span').textContent, e.value]), ED);   // (one of no node setting: its label)
  // the Uno: its firmware, its language
  await select('M1');
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-node-in`), [ED], { what: 'the Uno\'s node settings' });
  // (its node's id, #6677, then its settings, then its USB id and serial number, empty: its board's; simulated or its real
  // board in Simulate Bench, #9248, empty: simulated)
  assert.deepEqual(await fields(), [['id', 'uno'], ['firmware', 'uno/build/hello.hex'], ['lang', 'c'], ['USB id', ''], ['USB serial', ''], ['In Simulate Bench', '']]);
  assert.ok(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-lib-title`)].some((t) => t.textContent === 'Node uno'), ED));
  await page.fill(`${ED} .circ-selection .circ-node-in[data-prop=firmware]`, 'uno/other.hex');
  await page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=firmware]`).dispatchEvent(new Event('change', { bubbles: true })), ED);
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'M1').firmware === 'uno/other.hex', [], { what: 'its firmware set' });
  // (refused: its firmware out of its folder, the System's words in the console, the part as it was)
  await page.fill(`${ED} .circ-selection .circ-node-in[data-prop=firmware]`, 'fpga/x.hex');
  await page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=firmware]`).dispatchEvent(new Event('change', { bubbles: true })), ED);
  await page.waitFor(() => /uno: its firmware 'fpga\/x\.hex' is not in its folder uno\//.test(window.__console()), [], { what: 'its refusal' });
  assert.equal(await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'M1').firmware), 'uno/other.hex');
  // the Basys2: its name, its variant, its language (#7594: no top module, constraints file nor modules)
  await select('F1');
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=variant]`), [ED], { what: 'the FPGA\'s node settings' });
  assert.deepEqual((await fields()).map(([k]) => k), ['id', 'variant', 'lang', 'USB id', 'USB serial', 'In Simulate Bench']);
  // (its interfaces, edited there since #6656: uart-avr's UART on its board's pins JA2 and JA3, migrated from its module's ports, #6477)
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-iface-in[data-iface=uart]`)].map((e) => `${e.dataset.field} ${e.value}`), ED),
    ['name uart', 'tx JA2', 'rx JA3', 'baud 9600', 'frame 8N1']);
  // in Portuguese: its fields' names
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-selection label span`)].some((s) => s.textContent === 'Variante'), [ED], { what: 'Portuguese' });
    assert.ok(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-lib-title`)].some((t) => t.textContent === 'Nó fpga'), ED));
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 180000 });

uiTest('#6917 regression: a node setting\'s change not set back by the field drawn again while it waits (its change with the value it was drawn with sets nothing)', E, async (page) => {
  await makeProject(env, { name: 'BenchRace', template: 'uart-avr' });
  const tree = (await env.server.api('GET', '/api/projects/BenchRace')).fileTree;
  for (const f of tree.filter((x) => x.endsWith('.sys.json'))) await env.server.api('DELETE', `/api/projects/BenchRace/file?path=${encodeURIComponent(f)}`);
  await page.setViewport(1440, 900);
  await page.openProject('BenchRace');
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH_PATH);
  const ED = '.doc:not([hidden]) .circuit-editor';
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=M1]`), [ED], { what: 'the bench' });
  await page.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'part', id: 'M1' }));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=firmware]`), [ED], { what: 'the Uno\'s node settings' });
  // (its firmware changed in one field; the Properties drawn again, the part as it was, before that change is set; a change
  // on the field drawn again, its value the one it was drawn with: in the same tick, as a re-render and a second event make it)
  await page.eval((ed) => {
    const one = document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=firmware]`);
    one.value = 'uno/other.hex';
    one.dispatchEvent(new Event('change', { bubbles: true }));
    window.Silinx.active.circuitEditor.select({ kind: 'part', id: 'M1' });   // (the Properties drawn again)
    const two = document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=firmware]`);
    two.dispatchEvent(new Event('change', { bubbles: true }));
  }, ED);
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'M1').firmware === 'uno/other.hex', [], { what: 'its firmware set' });
  await new Promise((r) => setTimeout(r, 500));   // (both changes settled)
  assert.equal(await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'M1').firmware), 'uno/other.hex');
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
