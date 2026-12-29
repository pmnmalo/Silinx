// UI (#5878, #5939): a device's row's menu (web/js/device-menu.js), the same in the Design pane and in the Tasks
// interface's Implement tree (the Simulation tab's a single device's none since #8875: its test benches alone): Try it, Add Source… (#6417), I/O Pin Planning (a device with pins to
// plan; the tasks' trees' only since #6808), an FPGA's Check Syntax and View RTL Schematic (#11304: the same list alone and
// beside other devices, but the lone one's Design Properties…); the project's row's Check Design (a System's
// Check Bench). No Emulate tree, nor its device rows' [I/O Pins] tag (#8051: the Emulate task retired). An FPGA project, a
// Circuit project, a System. In Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the menu of the row labelled `label` under `host` (its name's), closed: its items
// (`seps`: its separators too, '—', #7606)
async function rowMenu(page, host, label, { seps = false } = {}) {
  await page.rightClick(`${host} .row .lbl`, { text: label });
  const m = await page.waitFor((sp) => { const x = [...document.querySelectorAll(`body > .menu-popup ${sp ? '.mi, body > .menu-popup .sep' : '.mi'}`)].map((i) => (i.classList.contains('sep') ? '—' : `${i.textContent.trim()}${i.classList.contains('disabled') ? ' (disabled)' : ''}`)); return x.some((i) => i !== '—') ? x : null; }, [seps], { what: `${label}'s menu` });
  await page.closeMenus();
  return m;
}
// the item `item` of the menu of the row labelled `label` under `host`, run (the menu waited for: a node's comes after its
// module is loaded)
async function runItem(page, host, label, item) {
  await page.rightClick(`${host} .row .lbl`, { text: label });
  await page.waitFor((t) => [...document.querySelectorAll('body > .menu-popup .mi')].some((i) => i.textContent.trim() === t), [item], { what: item });
  await page.click('body > .menu-popup .mi', { text: item });
}
// the tags of the rows under `host`: [its label, [its tags' texts]]
const tagsOf = (page, host) => page.eval((h) => [...document.querySelectorAll(`${h} .row`)].filter((r) => r.querySelector('.row-tags')).map((r) => [r.querySelector('.lbl').textContent.trim(), [...r.querySelectorAll('.row-tag')].map((b) => b.textContent)]), host);
const go = (page, t) => page.task(t);   // (impl: Design's Implementation tab, #8388)
const warnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));

uiTest('#5878 #5939 #7606 #8051 an FPGA project: the device\'s menu in Design, Implement and Simulate; Check Design in the project\'s; no Emulate; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'DevMenu', template: 'gates-fpga' });
  await page.openProject('DevMenu');
  await page.leftTab('design');
  const dev = await page.waitFor(() => document.querySelector('#hier .row[data-key="device"] .lbl')?.textContent, [], { what: 'the device\'s row' });
  // (the Design pane's: no I/O Pin Planning, #6808, the Processes' User Constraints and the tasks' trees have it; its Delete,
  // a single device's too, #7588, not the tasks' trees')
  const DEVICE = ['Try it', 'Try it Properties…', 'Add Source…', 'I/O Pin Planning', 'Properties…', 'Design Properties…'];   // (its Properties…, #7522)
  assert.deepEqual(await rowMenu(page, '#hier', dev, { seps: true }), ['Open', '—', 'Try it', 'Try it Properties…', '—', 'Add Source…', 'Properties…', 'Change…', 'Delete', '—', 'Design Properties…', '—', 'Check Syntax', 'View RTL Schematic']);
  const pjMenu = await rowMenu(page, '#hier', 'DevMenu');
  assert.ok(pjMenu.includes('Check Design'), 'the project\'s Check Design');
  // (the project's row: Project Properties…, its name and mode, no Design Properties…, #6808)
  assert.ok(pjMenu.includes('Project Properties…') && !pjMenu.includes('Design Properties…'), pjMenu.join(', '));
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    assert.deepEqual(await rowMenu(page, '#hier', dev), ['Abrir', 'Experimentar', 'Propriedades do Experimentar…', 'Adicionar Fonte…', 'Propriedades…', 'Alterar…', 'Apagar', 'Propriedades do Desenho…', 'Verificar Sintaxe', 'Ver Esquemático RTL']);
    assert.ok((await rowMenu(page, '#hier', 'DevMenu')).includes('Propriedades do Projeto…'));
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  // the tasks' trees: the same device's menu, each task's own items first (its bar's before #5939: the project's its I/O Pin
  // Planning too), the project's with its Check Design; no row's tag (Emulate's [I/O Pins] gone with its task, #8051)
  // (the tasks' trees name it as the Design pane's row: its name, its part its meta, #6895, #7660)
  const tdev = dev;
  const OWN = { impl: ['Program FPGA'] };
  for (const [t, host] of [['impl', '#procs']]) {
    await go(page, t);
    await page.waitFor((h, d) => [...document.querySelectorAll(`${h} .row .lbl`)].some((l) => l.textContent === d && l.getClientRects().length), [host, tdev], { what: `${t}'s device` });
    assert.deepEqual(await rowMenu(page, host, tdev), [...OWN[t], ...DEVICE], t);
    // its I/O Pin Planning: the top's, as the processes', on the Design page (#8085); Implement again
    if (t === 'impl') {
      await runItem(page, host, tdev, 'I/O Pin Planning');
      await page.waitFor(() => window.Silinx.active?.id === 'pins' && document.documentElement.dataset.task === 'edit', [], { what: 'I/O Pin Planning on the Design page' });
      await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('pins')));
      await go(page, t);
    }
    const pj = await rowMenu(page, host, 'DevMenu');
    assert.deepEqual(pj.slice(0, OWN[t].length + 1), ['I/O Pin Planning', ...OWN[t]], `${t}: the project's own`);
    assert.ok(pj.includes('Check Design'), `${t}: the project's`);
    assert.deepEqual(await tagsOf(page, host), [], t);
  }
  // no Emulate task, its tree, nor its [I/O Pins] (#8051)
  assert.deepEqual(await page.eval(() => [!!document.querySelector('#task-switch .task-btn[data-task="emu"]'), !!document.getElementById('task-emu-panel'), [...document.querySelectorAll('.row-tag[data-tag=pins]')].filter((b) => !b.closest('#hier')).length]), [false, false, 0]);   // (the Design pane's top's own, #8302)
  assert.deepEqual(await warnings(page), []);
});

uiTest('#5878 #5939 #6834 a Circuit project: its project\'s row\'s menu (no Design row: the project is its bench), its Try it (#8129), no I/O Pin Planning; Check Design', E, async (page) => {
  await makeProject(env, { name: 'DevCircuit', template: 'traffic-circuit' });
  await page.openProject('DevCircuit');
  await page.leftTab('design');
  await page.waitFor(() => !!document.querySelector('#hier .row[data-key="project"] .badge'), [], { what: 'the project\'s row' });
  assert.ok(!(await page.eval(() => document.querySelector('#hier .row[data-key="device"]'))), 'no Design row');
  // (no Design Properties…: no FPGA of its own, #6808; its name and mode the project's row's Project Properties…)
  // (the former Design row's items first, then the project's own)
  const pjMenu = await rowMenu(page, '#hier', 'DevCircuit');
  // (its Try it first, the bench's circuit run, #8129; its circuit's Convert to Schematic, #3901)
  assert.deepEqual(pjMenu.slice(0, 5), ['Try it', 'Convert to Schematic', 'Add Source…', 'Check Design', 'Project Properties…']);
  assert.ok(!pjMenu.includes('I/O Pin Planning') && !pjMenu.includes('Design Properties…'), pjMenu.join(', '));
  // (Simulate's: the project's row on top since #9129 (none from #8875 to #9129), its [Add] New Test Bench…; New Test
  // Bench… and Import Test Bench… the empty space's menu's; its bench, empty, not among the modules to simulate, #9135)
  await go(page, 'sim');
  await page.waitFor(() => !!document.querySelector('#task-sim-panel .task-sim-trees')?.getClientRects().length, [], { what: 'Simulate\'s list' });
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-sim-panel li.task-sim-top > .row')].map((r) => [r.querySelector('.lbl').textContent, r.querySelector('.row-tag')?.textContent])), [['DevCircuit', 'Add']]);
  assert.ok(!(await page.eval(() => [...document.getElementById('task-bench').options].some((o) => o.value === 'bench' || o.textContent === 'DevCircuit'))), 'no bench to simulate: it holds no circuit');
  await page.eval(() => { const t = document.querySelector('#task-sim-panel .task-sim-trees'), b = t.getBoundingClientRect(); t.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + 20, clientY: b.bottom - 5 })); });
  const empty = await page.waitFor(() => { const x = [...document.querySelectorAll('body > .menu-popup .mi')].map((i) => i.textContent.trim()); return x.length ? x : null; }, [], { what: 'the empty space\'s menu' });
  await page.closeMenus();
  assert.deepEqual(empty.slice(0, 2), ['New Test Bench…', 'Import Test Bench…']);
  assert.deepEqual(await warnings(page), []);
});

uiTest('#5878 #5939 #7606 #8051 a System: each node\'s device items in its menu (an FPGA\'s I/O Pin Planning, an Arduino\'s none); Check Bench in the project\'s; no [I/O Pins]; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'DevSys', template: 'uart-avr' });
  await page.openProject('DevSys');
  await page.leftTab('design');
  // (the nodes' and the project's, its bench's own [Add Source], #7593)
  await page.waitFor(() => document.querySelectorAll('#hier .row-tag[data-tag=add]').length === 3, [], { what: 'the nodes' });
  // (the FPGA's top its [I/O Pins], #8302; the Arduino's none)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#hier .row-tag[data-tag=pins]')].map((b) => b.closest('.row').querySelector('.lbl').textContent)), ['uart']);
  // (#7606: Open first (the bench; its Check Bench on its own row alone, #7567), its device's items, its
  // processes in no task's tree last (#6423: its module's Check Syntax and View RTL Schematic))
  // (no I/O Pin Planning in the Design pane, #6808: the tasks' trees')
  // (its Delete, the Design pane's, #7570)
  assert.deepEqual(await rowMenu(page, '#hier', 'fpga', { seps: true }), ['Open', '—', 'Try it', 'Try it Properties…', '—', 'Add Source…', 'Properties…', 'Change…', 'Delete', '—', 'Check Syntax', 'View RTL Schematic']);
  assert.deepEqual(await rowMenu(page, '#hier', 'uno', { seps: true }), ['Open', '—', 'Try it', '—', 'Add Source…', 'Properties…', 'Change…', 'Delete']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    assert.deepEqual(await rowMenu(page, '#hier', 'fpga', { seps: true }), ['Abrir', '—', 'Experimentar', 'Propriedades do Experimentar…', '—', 'Adicionar Fonte…', 'Propriedades…', 'Alterar…', 'Apagar', '—', 'Verificar Sintaxe', 'Ver Esquemático RTL']);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.ok((await rowMenu(page, '#hier', 'DevSys')).includes('Check Bench'), 'the project\'s Check Bench');
  // Implement's FPGA node: its menu's device items, its I/O Pin Planning its own, on the Design page (#8085; Emulate's
  // tree's, its [I/O Pins] tag too, before #8051); no row's tag in any tree
  await go(page, 'impl');
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.startsWith('fpga') && l.getClientRects().length), [], { what: 'Implement\'s nodes' });
  const fpga = await page.eval(() => [...document.querySelectorAll('#procs .row .lbl')].find((l) => l.textContent.startsWith('fpga')).textContent.trim());
  assert.deepEqual((await rowMenu(page, '#procs', fpga)).slice(-5), ['Try it', 'Try it Properties…', 'Add Source…', 'I/O Pin Planning', 'Properties…']);
  assert.deepEqual(await tagsOf(page, '#procs'), []);
  await runItem(page, '#procs', fpga, 'I/O Pin Planning');
  await page.waitFor(() => window.Silinx.active?.id === 'pins:fpga' && document.documentElement.dataset.task === 'edit', [], { what: 'the node\'s I/O Pin Planning on the Design page' });
  // (Simulate's FPGA node its test benches', in its folder)
  await go(page, 'sim');
  await page.waitFor(() => [...document.querySelectorAll('#task-sim-panel .row .lbl')].some((l) => l.textContent === 'fpga' && l.getClientRects().length), [], { what: 'Simulate\'s nodes' });
  assert.deepEqual(await rowMenu(page, '#task-sim-panel', fpga), ['New Test Bench…', 'Import Test Bench…', 'Try it', 'Try it Properties…', 'Add Source…', 'I/O Pin Planning', 'Properties…']);
  await runItem(page, '#task-sim-panel', fpga, 'Import Test Bench…');
  await page.waitFor(() => document.querySelector('.dlg-overlay .dlg-title span')?.textContent === 'Import Test Bench', [], { what: 'Import Test Bench' });
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.deepEqual(await warnings(page), []);
});

// the same FPGA, blinky-fpga's Basys2, alone and with an Arduino Uno placed beside it (the audit's case, #11283)
uiTest('#11304 an FPGA\'s row\'s menu is the same alone and beside another device, but Design Properties…; Open, Check Syntax and View RTL Schematic are its top\'s in both; with no top module', E, async (page) => {
  await makeProject(env, { name: 'OneMenu', template: 'blinky-fpga', board: 'basys2' });
  const bench = '/api/projects/OneMenu/file?path=bench.circ.json';
  const items = (key) => page.eval(async (k) => {
    const r = document.querySelector(`#hier .row[data-key${k}]`), b = r.getBoundingClientRect();
    r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + 10, clientY: b.top + 5 }));
    for (let i = 0; i < 100 && !document.querySelector('body > .menu-popup .mi'); i++) await new Promise((x) => setTimeout(x, 50));
    return [...document.querySelectorAll('body > .menu-popup .mi')].map((m) => [m.textContent.trim(), m.classList.contains('disabled'), m.title]);
  }, key);
  const choose = async (key, text) => { await items(key); await page.click('body > .menu-popup .mi', { text }); };
  // what is in both: opened, checked and drawn from the row
  const tried = async (key, id) => {
    const list = await items(key);
    await page.closeMenus();
    assert.deepEqual(list.find(([l]) => l === 'Check Syntax'), ['Check Syntax', false, 'The device\'s top module and its whole hierarchy']);
    await page.eval(() => document.getElementById('console-log').replaceChildren());
    await choose(key, 'Check Syntax');
    await page.waitConsole(/^Process "Check Syntax" completed successfully$/m);
    await choose(key, 'View RTL Schematic');
    await page.waitFor((x) => window.Silinx.active?.id === x, [id], { what: `${id} open` });
    await choose(key, 'Open');
    await page.waitFor(() => window.Silinx.active?.path === 'bench.circ.json', [], { what: 'the bench open' });
    return list.map(([l]) => l);
  };
  await page.openProject('OneMenu');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="device"]'), [], { what: 'the device\'s row' });
  const top = await page.eval(() => window.Silinx.project.top);
  const alone = await tried('="device"', `rtl:${top}`);
  assert.ok(alone.includes('Design Properties…'), alone.join(', '));
  // an Arduino Uno placed beside it
  await page.eval(() => window.SilinxApp.closeProject());
  const circ = JSON.parse(await env.server.api('GET', bench, undefined, { text: true }));
  circ.parts.push({ id: 'U99', type: 'arduino-uno', x: 2000, y: 0, label: 'uno' });
  await env.server.api('PUT', bench, JSON.stringify(circ, null, 2));
  await page.openProject('OneMenu');
  await page.waitFor(() => document.querySelector('#hier .row[data-key$=":basys2"]'), [], { what: 'the FPGA\'s row beside the Uno' });
  assert.deepEqual(await tried('$=":basys2"', `rtl:${top}`), alone.filter((l) => l !== 'Design Properties…'));
  // its Try it Properties…: the bench's, with its devices and its model
  await choose('$=":basys2"', 'Try it Properties…');
  await page.waitDialog('Try it Properties');
  assert.deepEqual(await page.eval(() => [[...document.querySelectorAll('.sys-emu-props .check')].map((x) => x.textContent), [...document.querySelectorAll('.sys-emu-model')].map((x) => x.dataset.node)]), [['basys2', 'uno'], ['basys2']]);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.deepEqual(await warnings(page), []);
  // no top module: Check Syntax and View RTL Schematic there, disabled, the reason their tip
  const { parts, ...rest } = JSON.parse(await env.server.api('GET', bench, undefined, { text: true }));
  await page.eval(() => window.SilinxApp.closeProject());
  await env.server.api('PUT', bench, JSON.stringify({ ...rest, parts: parts.map(({ module: _, ...p }) => p) }, null, 2));
  await page.openProject('OneMenu');
  await page.waitFor(() => document.querySelector('#hier .row[data-key$=":basys2"]'), [], { what: 'the FPGA\'s row with no top' });
  const none = await items('$=":basys2"');
  await page.closeMenus();
  // (after them the Design Summary, the project's, which no tree shows then, #6423)
  assert.deepEqual(none.slice(-3).map((i) => i.slice(0, 3)), [['Check Syntax', true, 'The device has no top module'], ['View RTL Schematic', true, 'The device has no top module'], ['Design Summary/Reports', false, '']]);
}, { timeout: 120000 });
