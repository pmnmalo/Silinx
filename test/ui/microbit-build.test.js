// UI (#6646's phase 4): a micro:bit's Implement. A Board project of a BBC micro:bit v2, its Implement tree: Build, View
// Memory Report under it, Program, off before its Build (said why); Build run: its console's lines exactly (its program
// checked, its memory against its 20 KiB file system, its .hex made of MicroPython's firmware and its files), no warning;
// its .hex in its folder's build/; Program then on; a drawing its bench part lists from outside its folder made into its
// .hex too (#7388). Portuguese (its rows). The firmware's file from the tests' shared folder
// (SILINX_MICROBIT_CACHE).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest, ROOT } from './harness.js';
import { readMicrobitFiles } from '../../core/microbit-hex.js';

process.env.SILINX_MICROBIT_CACHE ??= path.join(os.tmpdir(), 'silinx-microbit');
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the tree's rows, indented by their depth, (off) when disabled
const rows = (page, sel = '#procs') => page.eval((s) => {
  const depth = (li) => { let d = 0; for (let p = li.parentElement.closest('li'); p; p = p.parentElement.closest('li')) d++; return d; };
  return [...document.querySelectorAll(`${s} li`)].map((li) => { const r = li.querySelector(':scope > .row'); return `${'  '.repeat(depth(li))}${r.querySelector('.lbl').textContent}${r.classList.contains('disabled') ? ' (off)' : ''}`; });
}, sel);
const tip = (page, label) => page.eval((l) => [...document.querySelectorAll('#procs .row')].find((r) => r.querySelector('.lbl').textContent === l)?.title ?? null, label);
const run = (page, label) => page.eval((l) => [...document.querySelectorAll('#procs .row')].find((r) => r.querySelector('.lbl').textContent === l).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), label);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const runLines = async (page, what) => { const all = await lines(page), i = all.findLastIndex((l) => l.includes(what) && !/^Process /.test(l)); return all.slice(i).filter((l) => l.trim()); };
const warnings = async (page) => (await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l));
const create = (page, name, board) => page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b), name, board);
const readFile = (page, name, f) => page.eval(async (n, p) => (await import('/js/api.js')).api.readFile(n, p), name, f);

uiTest('#6646 a micro:bit\'s Implement: Program off before its Build; Build makes its .hex (its lines exactly); Program then on; Portuguese', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await create(page, 'MbImpl', 'microbit-v2');
  await page.click('#task-switch .task-btn[data-task="impl"]');
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((l) => l.textContent === 'microbit (BBC micro:bit v2)'), [], { what: 'the micro:bit\'s Implement' });
  // (Program off once the server's plan says its .hex is not built)
  await page.waitFor(() => [...document.querySelectorAll('#procs .row.disabled .lbl')].some((l) => l.textContent === 'Program'), [], { what: 'Program off' });
  assert.deepEqual((await rows(page)).slice(4), ['    Build', '      View Memory Report', '    Program (off)']);
  assert.equal(await tip(page, 'Program'), 'microbit: not built yet (no microbit/build/microbit.hex yet): Build All first');
  await run(page, 'Build');
  await page.waitConsole(/^Process "Build \(System node microbit\)" completed successfully$/m, { timeout: 120000 });
  const main = await readFile(page, 'MbImpl', 'microbit/main.py');
  assert.deepEqual(await runLines(page, 'Build (System node microbit)'), ['Started : "Build (System node microbit)".',
    'System node microbit: its MicroPython program (1 file(s) of microbit/) for the BBC micro:bit v2, checked by MicroPython\'s compiler (a Python program is not compiled: the board runs it as it is).',
    'Memory of System node microbit (nRF52833, BBC micro:bit v2):', `  File system: ${main.length} of 20480 bytes (${Math.round(main.length * 100 / 20480)}%), 1 file(s) on MicroPython's file system`,
    '  RAM: not known (131072 bytes): its objects live in MicroPython\'s heap at run time',
    'System node microbit: its .hex for the micro:bit\'s USB drive, microbit/build/microbit.hex: MicroPython v2.1.2 for the micro:bit v2 (MicroPython v1.18 on CODAL) and main.py in its file system (384 of 20480 bytes).',
    'Process "Build (System node microbit)" completed successfully']);
  assert.deepEqual(readMicrobitFiles(await readFile(page, 'MbImpl', 'microbit/build/microbit.hex')).map((f) => [f.name, new TextDecoder().decode(f.data)]), [['main.py', main]]);
  await page.waitFor(() => !document.querySelector('#procs .row.disabled'), [], { what: 'Program on' });
  assert.deepEqual((await rows(page)).slice(4), ['    Build', '      View Memory Report', '    Program']);
  assert.deepEqual(await warnings(page), []);
  // a state diagram outside its folder its bench part lists (#7388): its MicroPython made, said, in the .hex's file system
  const fsm = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8'));
  delete fsm.generatedFile;
  await page.eval(async (t) => {
    const { api } = await import('/js/api.js');
    await api.writeFile('MbImpl', 'src/traffic.fsm.json', t);
    const bench = JSON.parse(await api.readFile('MbImpl', 'bench/bench.circ.json'));
    bench.parts.find((p) => /microbit/.test(p.type)).modules = ['traffic'];
    await api.writeFile('MbImpl', 'bench/bench.circ.json', JSON.stringify(bench, null, 2));
    await (await import('/js/project.js')).reloadProject();
  }, JSON.stringify(fsm, null, 2));
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((l) => l.textContent === 'Build'), [], { what: 'its Implement again' });
  await run(page, 'Build');
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent === 'Process "Build (System node microbit)" completed successfully').length >= 2, [], { what: 'the second Build', timeout: 120000 });
  const again = await runLines(page, 'Build (System node microbit)');
  assert.ok(again.includes('System node microbit: its modules from outside its folder, made for its pins: traffic.py (src/traffic.fsm.json)'), again.join('\n'));
  assert.ok(again.some((l) => / and main\.py, traffic\.fsm\.json as traffic\.py in its file system /.test(l)), again.join('\n'));
  assert.deepEqual(readMicrobitFiles(await readFile(page, 'MbImpl', 'microbit/build/microbit.hex')).map((f) => f.name), ['main.py', 'traffic.py']);
  assert.deepEqual(await warnings(page), []);
  // in Portuguese: its tree's rows
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((l) => l.textContent === 'Construir'), [], { what: 'Portuguese' });
    assert.deepEqual((await rows(page)).slice(4), ['    Construir', '      Ver Relatório de Memória', '    Programar']);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });
