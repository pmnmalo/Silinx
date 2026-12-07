// UI (#6542, #6541's phase 1): a processor's Implement as the FPGA's. A single device project of an Arduino Uno, its Implement
// tree: the board's Build, its View Memory Report under it, and Program; View Memory Report before any Build said in the
// console; Build run: its console's lines exactly (its .asm assembled, its memory: flash and RAM against the ATmega328P's),
// no warning; View Memory Report then opens its report. A Pico's (MicroPython): its Build checks its program and measures
// it against its file system, its Program off, said why. The Design pane's board row the same rows. Portuguese. No
// warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DEV = { commit: 'abc1234', date: '2026-10-24 12:00' };

// the tree's rows, indented by their depth (each its name and its meta, as the Design pane's, #7660), (off) when disabled
const rows = (page, sel = '#procs') => page.eval((s) => {
  const depth = (li) => { let d = 0; for (let p = li.parentElement.closest('li'); p; p = p.parentElement.closest('li')) d++; return d; };
  return [...document.querySelectorAll(`${s} li`)].map((li) => { const r = li.querySelector(':scope > .row'), meta = r.querySelector(':scope > .meta')?.textContent; return `${'  '.repeat(depth(li))}${r.querySelector('.lbl').textContent}${meta ? ` ${meta}` : ''}${r.classList.contains('disabled') ? ' (off)' : ''}`; });
}, sel);
const tip = (page, label) => page.eval((l) => [...document.querySelectorAll('#procs .row')].find((r) => r.querySelector('.lbl').textContent === l)?.title ?? null, label);
const run = (page, label) => page.eval((l) => [...document.querySelectorAll('#procs .row')].find((r) => r.querySelector('.lbl').textContent === l).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), label);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
// the console's lines of the last run named `what`, from its header to its result
const runLines = async (page, what) => { const all = await lines(page), i = all.findLastIndex((l) => l.includes(what) && !/^Process /.test(l)); return all.slice(i).filter((l) => l.trim()); };
const warnings = async (page) => (await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l));
const create = (page, name, board) => page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b), name, board);
const UNO_MEMORY = ['Memory of System node uno (ATmega328P, Arduino Uno):', '  Flash: 30 of 32256 bytes (0%)', '  RAM: not known (2048 bytes): an assembly program\'s is what it uses at run time'];

uiTest('#6542 a processor\'s Implement: Build, View Memory Report under it, Program; the build\'s lines and its report; a Pico\'s; Portuguese', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await create(page, 'UnoImpl', 'arduino-uno');
  await page.click('#task-switch .task-btn[data-task="impl"]');
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((l) => l.textContent === 'View Memory Report'), [], { what: 'the Uno\'s Implement' });
  // (the Design pane's rows, #6537: the project, its board, its bench holding the board alone no row of its own, #6569; its
  // Build Plan and Connected Boards under its top)
  assert.deepEqual(await rows(page), ['UnoImpl', '  uno (Arduino Uno)', '    Build Plan', '    Connected Boards', '    Build', '      View Memory Report', '    Program']);
  // (its report before any Build: said)
  await run(page, 'View Memory Report');
  await page.waitConsole(/^ERROR: View Memory Report: no report yet for System node uno: run its Build first$/m);
  // Build: its .asm assembled, its memory said, no warning
  await run(page, 'Build');
  await page.waitConsole(/^Process "Build \(System node uno\)" completed successfully$/m, { timeout: 60000 });
  assert.deepEqual(await runLines(page, 'Build (System node uno)'), ['Started : "Build (System node uno)".',
    'System node uno: its program uno/blink.asm for arduino-uno, by Silinx\'s AVR assembler.', 'System node uno: its firmware uno/build/blink.hex, 30 bytes of the flash.',
    ...UNO_MEMORY, 'Process "Build (System node uno)" completed successfully']);
  // View Memory Report: its report opened
  await run(page, 'View Memory Report');
  await page.waitFor(() => /Flash: 30 of 32256 bytes \(0%\)/.test(document.querySelector('.doc-pane:not([hidden]) .cm-content, .doc-pane:not([hidden]) textarea')?.textContent ?? document.body.innerText), [], { what: 'the memory report opened' });
  assert.deepEqual(await warnings(page), ['ERROR: View Memory Report: no report yet for System node uno: run its Build first']);
  // the Design pane's board row: the same rows
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.treeRow('#hier', 'uno', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((l) => l.textContent === 'Build'), [], { what: 'the board row\'s processes' });
  assert.deepEqual((await rows(page)).filter((r) => /Build|Memory|Program/.test(r)), ['Build', '  View Memory Report', 'Program']);

  // a Pico's: its MicroPython program checked and measured; its Program off, said why
  await create(page, 'PicoImpl', 'pico');
  await page.click('#task-switch .task-btn[data-task="impl"]');
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((l) => l.textContent === 'pico'), [], { what: 'the Pico\'s Implement' });
  assert.deepEqual((await rows(page)).slice(4), ['    Build', '      View Memory Report', '    Program (off)']);
  assert.equal(await tip(page, 'Program'), 'pico: a MicroPython node is not programmed by Silinx yet: copy its .py files with mpremote');
  await run(page, 'Build');
  await page.waitConsole(/^Process "Build \(System node pico\)" completed successfully$/m, { timeout: 60000 });
  const main = await page.eval(async () => (await import('/js/api.js')).api.readFile('PicoImpl', 'pico/main.py'));
  assert.deepEqual(await runLines(page, 'Build (System node pico)'), ['Started : "Build (System node pico)".',
    'System node pico: its MicroPython program (1 file(s) of pico/) for the Raspberry Pi Pico, checked by MicroPython\'s compiler (a Python program is not compiled: the board runs it as it is).',
    'Memory of System node pico (RP2040, Raspberry Pi Pico):', `  File system: ${main.length} of 1441792 bytes (0%), 1 file(s) on MicroPython's file system`,
    '  RAM: not known (270336 bytes): its objects live in MicroPython\'s heap at run time', 'Process "Build (System node pico)" completed successfully']);

  // Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((l) => l.textContent === 'Construir'), [], { what: 'Portuguese' });
  assert.deepEqual((await rows(page)).slice(4), ['    Construir', '      Ver Relatório de Memória', '    Programar (off)']);
  await page.openProject('UnoImpl');
  await page.click('#task-switch .task-btn[data-task="impl"]');
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((l) => l.textContent === 'uno'), [], { what: 'the Uno again' });
  assert.deepEqual(await rows(page), ['UnoImpl', '  uno (Arduino Uno)', '    Plano de Construção', '    Placas Ligadas', '    Construir', '      Ver Relatório de Memória', '    Programar']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(await warnings(page), ['ERROR: View Memory Report: no report yet for System node uno: run its Build first']);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 240000 });
