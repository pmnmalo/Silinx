// UI: every project is its bench (#6834, core/project-bench.js). The Design pane's top row is the project's, named
// after it, its bench's [Circuit] badge opening the bench, its menu the project's. A Circuit project has its modules
// under it (no Design device); an FPGA single device project has the board's device row under it, its modules under that; a
// multi-device project its boards. Opened, the row is the bench's circuit (the board on it, no warning); the bench is not a
// module row nor an HDL file. A project of before is given its bench when it opens. No console warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the Design pane's rows, 'label (meta)', each indented by its depth
const rows = page => page.eval(() => [...document.querySelectorAll('#hier .row')].map(r => {
  let d = 0; for (let li = r.parentElement.parentElement.closest('li'); li; li = li.parentElement.closest('li')) d++;
  return '  '.repeat(d) + `${r.querySelector('.lbl')?.textContent.trim()} ${r.querySelector('.meta')?.textContent.trim() || ''}`.trim();
}));
const problems = page => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map(l => l.textContent).filter(l => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));
async function open(page, name, opts, first = name) {
  await makeProject(env, { name, ...opts });
  await page.openProject(name);
  await page.leftTab('design');
  await page.waitFor(l => [...document.querySelectorAll('#hier .row .lbl')].some(x => x.textContent.trim() === l), [first], { what: `${name}'s ${first}` });
}

uiTest('#6834 a Circuit project is its bench: the top row the project\'s, its modules under it, no Design device; opened, the bench\'s circuit; its menu the project\'s', E, async (page) => {
  await open(page, 'LockBench', { template: 'lock-circuit', start: 'circuit' });
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some(x => x.textContent.trim() === 'safe'), [], { what: 'the modules' });
  const r = await rows(page);
  assert.deepEqual(r.slice(0, 2), ['LockBench', '  safe']);
  assert.ok(!r.some(x => /^\s*(Design|Bench|bench)\b/.test(x)), r.join('\n'));
  // (its badge, Circuit; opened: the bench in the Circuit editor)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#hier .row[data-key="project"] .badge')].map(b => b.textContent)), ['Circuit']);
  // (its menu the project's: Project Properties…, Rename Project…)
  await page.eval(() => document.querySelector('#hier .row[data-key="project"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 40, clientY: 40 })));
  await page.waitFor(() => [...document.querySelectorAll('.menu-popup [role=menuitem], .menu-popup div')].some(m => /Project Properties/.test(m.textContent)), [], { what: 'the project\'s menu' });
  await page.eval(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  await page.eval(() => document.querySelector('#hier .row[data-key="project"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await page.waitFor(() => window.Silinx.active?.path === 'bench.circ.json' && !!window.Silinx.active.circuitEditor, [], { what: 'the bench opened' });
  // (a Circuit example's: its top module a chip on a breadboard, its ports' parts around it, #7044)
  assert.deepEqual(await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.map(p => p.type).filter(t => /breadboard|supply|module:/.test(t))), ['supply', 'breadboard-full', 'module:safe']);
  // (no HDL made from it)
  assert.ok(!(await env.server.api('GET', '/api/projects/LockBench')).fileTree.some(f => /^bench\/.*\.(vhd|v)$/.test(f)));
  assert.deepEqual(await problems(page), []);
});

uiTest('#6834 an FPGA single device project is its bench: the board\'s device under the project\'s row, its modules under that; the bench holds the board, no warning', E, async (page) => {
  await open(page, 'BlinkyBench', { template: 'blinky-fpga' });
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some(x => x.textContent.trim() === 'top'), [], { what: 'the top' });
  assert.deepEqual((await rows(page)).slice(0, 3), ['BlinkyBench', '  Basys2 (xc3s250e-4-cp132)', '    top']);
  await page.eval(() => document.querySelector('#hier .row[data-key="project"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await page.waitFor(() => window.Silinx.active?.path === 'bench.circ.json' && !!window.Silinx.active.circuitEditor, [], { what: 'the bench opened' });
  assert.deepEqual(await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.map(p => [p.id, p.type, p.label])), [['F1', 'fpga-basys2', 'basys2']]);
  assert.deepEqual(await problems(page), []);
});

uiTest('#6834 a project of before: its bench given when it opens, the project its bench; a multi-device project the same, its boards under it', E, async (page) => {
  await makeProject(env, { name: 'OldBench', board: 'basys2' });
  // (one of before the bench, format 3: its settings all its silinx.json's, #7892's format 5 putting them on its part)
  const dir = path.join(env.server.workspace, 'OldBench'), { projectFromBench } = await import('../../core/device-settings.js');
  const { onBench, ...old } = projectFromBench(JSON.parse(await fs.readFile(path.join(dir, 'silinx.json'), 'utf8')), await fs.readFile(path.join(dir, 'bench.circ.json'), 'utf8'));
  await fs.writeFile(path.join(dir, 'silinx.json'), `${JSON.stringify({ ...old, version: 3 }, null, 2)}\n`);
  await fs.rm(path.join(dir, 'bench.circ.json'), { force: true });
  await page.openProject('OldBench');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="project"]')?.title === 'bench.circ.json', [], { what: 'the project its bench' });
  assert.deepEqual((await rows(page)).slice(0, 2), ['OldBench', '  Basys2 (xc3s250e-4-cp132)']);
  assert.ok((await env.server.api('GET', '/api/projects/OldBench')).fileTree.includes('bench.circ.json'));
  await open(page, 'UartEsp', { template: 'uart-fpga-esp32' });
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some(x => x.textContent.trim() === 'fpga'), [], { what: 'the boards' });
  const r = await rows(page);
  assert.equal(r[0], 'UartEsp');
  assert.ok(r.includes('  esp (ESP32 DevKitC)') && r.includes('  fpga (Digilent Basys2)'), r.join('\n'));
  assert.deepEqual(await problems(page), []);
});

uiTest('#6838 Design Properties on another board: the bench\'s board the new one, said in the console; Undo gives the old one back', E, async (page) => {
  await makeProject(env, { name: 'BoardSwap', board: 'basys2' });
  await page.openProject('BoardSwap');
  const benchParts = () => page.eval(async () => JSON.parse(await (await fetch('/api/projects/BoardSwap/file?path=bench.circ.json')).text()).parts.map((p) => [p.id, p.type, p.label]));
  // (the board's label its device's folder, #7013, which follows the board, #7410: back with Undo)
  assert.deepEqual(await benchParts(), [['F1', 'fpga-basys2', 'basys2']]);
  await page.menu('Project', 'Design Properties…');
  await page.waitDialog('Design Properties');
  await page.fill('.dlg-overlay select', 'nexys2', { index: 0 });
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await page.waitFor((l) => window.__console().split('\n').some((x) => x.includes(l)), ['its bench bench.circ.json: its Digilent Basys2 the Digilent Nexys2 now, where it was'], { what: 'the console\'s line' });
  assert.ok(await page.eval(() => window.__console().split('\n').some((x) => x.includes('Its device\'s folder basys2/ renamed nexys2/ with its board.'))), 'the folder\'s rename said');
  assert.deepEqual(await benchParts(), [['F1', 'fpga-nexys2', 'nexys2']]);
  await page.menu('Edit', 'Undo Design Properties');
  await page.waitFor(() => window.Silinx.project.board === 'basys2', [], { what: 'undo design properties' });
  assert.deepEqual(await benchParts(), [['F1', 'fpga-basys2', 'basys2']]);
  assert.deepEqual(await problems(page), []);
});

uiTest('#6895 #6896 the device row the evaluation board\'s, its device beside it (the device alone with no board; Simulate\'s tree alike: view-trees, tasks); Design Properties\' new board or device on the open bench at once', E, async (page) => {
  await open(page, 'RowSwap', { board: 'basys2' }, 'RowSwap');
  assert.deepEqual((await rows(page)).slice(0, 2), ['RowSwap', '  Basys2 (xc3s250e-4-cp132)']);
  // (the bench open: its board)
  await page.eval(() => document.querySelector('#hier .row[data-key="project"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  const shown = () => page.eval(() => (window.Silinx.active?.path === 'bench.circ.json' ? window.Silinx.active.circuitEditor?.getModel().parts.map((p) => p.type) : null));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench opened' });
  assert.deepEqual(await shown(), ['fpga-basys2']);
  // no board: the device's row, the open bench its chip at once (no reopening by hand, #6896)
  await page.menu('Project', 'Design Properties…');
  await page.waitDialog('Design Properties');
  await page.fill('.dlg-overlay select', '', { index: 0 });
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.active?.path === 'bench.circ.json' && window.Silinx.active.circuitEditor?.getModel().parts[0]?.type === 'chip:xc3s250e-cp132', [], { what: 'the open bench\'s chip' });
  assert.deepEqual(await shown(), ['chip:xc3s250e-cp132']);
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'xc3s250e-4-cp132'), [], { what: 'the device row' });
  assert.deepEqual((await rows(page)).slice(0, 2), ['RowSwap', '  xc3s250e-4-cp132']);
  // another board again: its name, the open bench its board
  await page.menu('Project', 'Design Properties…');
  await page.waitDialog('Design Properties');
  await page.fill('.dlg-overlay select', 'nexys2', { index: 0 });
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.active?.circuitEditor?.getModel().parts[0]?.type === 'fpga-nexys2', [], { what: 'the open bench\'s board' });
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'Nexys2'), [], { what: 'the board row' });
  assert.equal((await rows(page))[1], `  Nexys2 (${await page.eval(() => { const d = window.Silinx.project.device; return `${d.part}${d.speed}-${d.package}`; })})`);
  assert.deepEqual(await problems(page), []);
});
