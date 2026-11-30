// UI (#6433, the bench-only design #6431's phase 1): a bench-only System project, uart-avr with its System document
// migrated onto its bench (core/system-doc.js benchFromSystem) and deleted. The Design pane shows its System from its bench
// (its rows as from its document, its System named after the project), Check System says what it says from its document,
// Emulate System runs its boards. Portuguese: Check System's line. Its warning the document's (the Uno's 5 V into the FPGA).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setupUi, uiTest, makeProject } from './harness.js';
import { readSystem, benchFromSystem, BENCH_PATH } from '../../core/system-doc.js';
import { normalizeCircuit } from '../../core/circuit.js';
import { partDef } from '../../core/circuit-parts.js';
import { BOARD_PARTS } from '../../core/circuit-boards.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const EX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'examples', 'uart-avr');
// uart-avr's bench with its System document's nodes on its parts
const benchOf = () => {
  const sys = readSystem(fs.readFileSync(path.join(EX, 'uart_avr.sys.json'), 'utf8')).system;
  const r = benchFromSystem(sys, { bench: normalizeCircuit(JSON.parse(fs.readFileSync(path.join(EX, BENCH_PATH), 'utf8'))) },
    { defOf: partDef, boardType: (b) => BOARD_PARTS.find((d) => d.board === b)?.type ?? null });
  return `${JSON.stringify(normalizeCircuit(r.model), null, 2)}\n`;
};
const WARN = "WARNING: serial: uno's D1, a 5 V output, drives fpga's rx (pin J3), a 3.3 V input of the FPGA (LVCMOS33): a level shifter or a divider on the real boards";
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));
// the item `item` of the row `label`'s menu run (test/ui/device-menu.test.js's)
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

uiTest('#6433 a bench-only System project: its nodes from its bench, Check System and Emulate System; Portuguese', E, async (page) => {
  // (the reference: uart-avr from its System document)
  await makeProject(env, { name: 'FromDoc', template: 'uart-avr' });
  await page.setViewport(1440, 900);
  await page.openProject('FromDoc');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'uno'), [], { what: 'its nodes' });
  const want = await rows(page);
  await makeProject(env, { name: 'BenchOnly', template: 'uart-avr', files: { [BENCH_PATH]: benchOf() } });
  await env.server.api('DELETE', `/api/projects/BenchOnly/file?path=${encodeURIComponent('BenchOnly.sys.json')}`).catch(() => null);
  const tree = (await env.server.api('GET', '/api/projects/BenchOnly')).fileTree;
  for (const f of tree.filter((x) => x.endsWith('.sys.json'))) await env.server.api('DELETE', `/api/projects/BenchOnly/file?path=${encodeURIComponent(f)}`);
  assert.deepEqual((await env.server.api('GET', '/api/projects/BenchOnly')).fileTree.filter((x) => x.endsWith('.sys.json')), []);
  await page.openProject('BenchOnly');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'uno'), [], { what: 'its nodes' });
  // (the same rows, but the project's and its System's names: its System named after the project)
  const got = await rows(page);
  assert.deepEqual([got[0], got[1]], ['BenchOnly', '  BenchOnly']);
  assert.deepEqual(got.slice(2), want.slice(2), got.join('\n'));
  // Check System (its row's menu: the Processes pane is not the Silinx interface's, #6331): its lines as the document's,
  // but its file
  const checked = async () => {
    await runItem(page, 'fpga', 'Check System');
    await page.waitFor(() => /Process "Check System" completed/.test(window.__console()), [], { what: 'Check System', timeout: 60000 });
    const ls = (await page.consoleText()).split('\n').map((l) => l.trim()).filter(Boolean);
    const from = ls.map((l) => l.startsWith('Started : "Check System"')).lastIndexOf(true);
    return ls.slice(from, ls.findIndex((l, k) => k > from && l.startsWith('Process "Check System"')) + 1);
  };
  const mine = await checked();
  // (its one warning, the document's too: the Uno's 5 V into the FPGA's 3.3 V input)
  assert.deepEqual(await problems(page), [WARN]);
  assert.deepEqual(mine[0], 'Started : "Check System" of bench.circ.json.');
  // Emulate System from its bench: the boards drawn and running
  await runItem(page, 'fpga', 'Emulate System');
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) [data-node=fpga] .emu-pcb') && document.querySelector('.doc:not([hidden]) [data-node=uno] .sys-pin'), [], { what: 'the boards', timeout: 60000 });
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .sysemu-run')?.textContent === '⏸ Pause', [], { what: 'running', timeout: 60000 });
  assert.deepEqual([...new Set(await problems(page))], [WARN]);
  // (the reference's Check System: the same lines but its file)
  await page.openProject('FromDoc');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'fpga'), [], { what: 'its nodes' });
  const ref = await checked();
  assert.deepEqual(mine.slice(1), ref.slice(1));
  // in Portuguese: Check System's line
  try {
    await page.openProject('BenchOnly');
    await page.leftTab('design');
    await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'fpga'), [], { what: 'its nodes' });
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    const before = (await page.consoleText()).length;
    await runItem(page, 'fpga', 'Verificar Sistema');
    // (the menu's Portuguese item runs Check System)
    await page.waitFor((b) => /Process "Check System" completed/.test(window.__console().slice(b)), [before], { what: 'Verificar Sistema run', timeout: 60000 });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual((await problems(page)).filter((l) => !/^(WARNING|AVISO): serial: /.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 300000 });
