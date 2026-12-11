// UI (#5878, #5939): a device's row's menu (web/js/device-menu.js), the same in the Design pane and in the Tasks
// interface's Implement, Emulate and Simulate trees: Add Source… (#6417), I/O Pin Planning (a device with pins to
// plan; the tasks' trees' only since #6808), Check Design, Design Properties…; the project's row's Check Design (a System's Check Bench); Emulate's device
// row's [I/O Pins] (a System's FPGA node's, an Arduino's none), opening I/O Pin Planning beside the top's process. An FPGA
// project, a Circuit project, a System. In Portuguese. No warnings.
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
const go = async (page, t) => { await page.click(`#task-switch .task-btn[data-task="${t}"]`); await page.waitFor((x) => document.documentElement.dataset.task === x, [t]); };
const warnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));

uiTest('#5878 #5939 #7606 an FPGA project: the device\'s menu in Design, Implement, Emulate and Simulate; Check Design in the project\'s; Emulate\'s [I/O Pins]; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'DevMenu', template: 'gates-fpga' });
  await page.openProject('DevMenu');
  await page.leftTab('design');
  const dev = await page.waitFor(() => document.querySelector('#hier .row[data-key="device"] .lbl')?.textContent, [], { what: 'the device\'s row' });
  // (the Design pane's: no I/O Pin Planning, #6808, the Processes' User Constraints and the tasks' trees have it; its Delete,
  // a single device's too, #7588, not the tasks' trees')
  // (its Check Design last, #7606)
  const DEVICE = ['Try it', 'Add Source…', 'I/O Pin Planning', 'Properties…', 'Design Properties…', 'Check Design'];   // (its Properties…, #7522)
  assert.deepEqual(await rowMenu(page, '#hier', dev, { seps: true }), ['Try it', '—', 'Add Source…', 'Properties…', 'Change…', 'Delete', '—', 'Design Properties…', '—', 'Check Design']);
  const pjMenu = await rowMenu(page, '#hier', 'DevMenu');
  assert.ok(pjMenu.includes('Check Design'), 'the project\'s Check Design');
  // (the project's row: Project Properties…, its name and mode, no Design Properties…, #6808)
  assert.ok(pjMenu.includes('Project Properties…') && !pjMenu.includes('Design Properties…'), pjMenu.join(', '));
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    assert.deepEqual(await rowMenu(page, '#hier', dev), ['Experimentar', 'Adicionar Fonte…', 'Propriedades…', 'Alterar…', 'Apagar', 'Propriedades do Desenho…', 'Verificar Projeto']);
    assert.ok((await rowMenu(page, '#hier', 'DevMenu')).includes('Propriedades do Projeto…'));
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  // the tasks' trees: the same device's menu, each task's own items first (its bar's before #5939: the project's its I/O Pin
  // Planning too), the project's with its Check Design; Emulate's device its [I/O Pins]
  // (the tasks' trees name it as the Design pane's row: its name, its part its meta, #6895, #7660)
  const tdev = dev;
  const OWN = { impl: ['Program FPGA'], emu: ['Emulate'], sim: ['New Test Bench…', 'Import Test Bench…'] };
  for (const [t, host] of [['impl', '#procs'], ['emu', '#task-emu-panel'], ['sim', '#task-sim-panel']]) {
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
    assert.deepEqual(pj.slice(0, OWN[t].length + (t === 'sim' ? 0 : 1)), [...(t === 'sim' ? [] : ['I/O Pin Planning']), ...OWN[t]], `${t}: the project's own`);
    assert.ok(pj.includes('Check Design'), `${t}: the project's`);
    assert.deepEqual(await tagsOf(page, host), t === 'emu' ? [[tdev, ['I/O Pins']]] : [], t);
  }
  // Emulate's [I/O Pins]: I/O Pin Planning, opened on the Design page (#8085; in Emulate before, #5642); the top's process
  // kept beside it
  await go(page, 'emu');
  assert.ok(await page.eval(() => [...document.querySelectorAll('#task-emu-panel .row .lbl')].some((l) => l.textContent === 'I/O Pin Planning')), 'the top\'s process');
  await page.click('#task-emu-panel .row-tag[data-tag=pins]');
  await page.waitFor(() => window.Silinx.active?.id === 'pins', [], { what: 'I/O Pin Planning from the tag' });
  assert.equal(await page.eval(() => document.documentElement.dataset.task), 'edit');
  await go(page, 'emu');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => document.querySelector('#task-emu-panel .row-tag')?.title === 'Planeamento de Pinos de E/S', [], { what: 'the tag in Portuguese' });
    assert.equal(await page.eval(() => document.querySelector('#task-emu-panel .row-tag').textContent), 'Pinos de E/S');
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(await warnings(page), []);
});

uiTest('#5878 #5939 #6834 a Circuit project: its project\'s row\'s menu (no Design row: the project is its bench), no I/O Pin Planning; Check Design', E, async (page) => {
  await makeProject(env, { name: 'DevCircuit', template: 'traffic-circuit' });
  await page.openProject('DevCircuit');
  await page.leftTab('design');
  await page.waitFor(() => !!document.querySelector('#hier .row[data-key="project"] .badge'), [], { what: 'the project\'s row' });
  assert.ok(!(await page.eval(() => document.querySelector('#hier .row[data-key="device"]'))), 'no Design row');
  // (no Design Properties…: no FPGA of its own, #6808; its name and mode the project's row's Project Properties…)
  // (the former Design row's items first, then the project's own)
  const pjMenu = await rowMenu(page, '#hier', 'DevCircuit');
  assert.deepEqual(pjMenu.slice(0, 3), ['Add Source…', 'Check Design', 'Project Properties…']);
  assert.ok(!pjMenu.includes('I/O Pin Planning') && !pjMenu.includes('Design Properties…'), pjMenu.join(', '));
  // (Simulate's: no device row, the project's its New Test Bench…, no Import Test Bench…: no HDL, #3780)
  await go(page, 'sim');
  await page.waitFor(() => [...document.querySelectorAll('#task-sim-panel .row .lbl')].some((l) => l.textContent === 'DevCircuit' && l.getClientRects().length), [], { what: 'Simulate\'s project' });
  assert.deepEqual((await rowMenu(page, '#task-sim-panel', 'DevCircuit'))[0], 'New Test Bench…');
  assert.ok(!(await rowMenu(page, '#task-sim-panel', 'DevCircuit')).includes('Import Test Bench…'));
  assert.deepEqual(await warnings(page), []);
});

uiTest('#5878 #5939 #7606 a System: each node\'s device items in its menu (an FPGA node\'s I/O Pin Planning, an Arduino\'s none); Check Bench in the project\'s; Emulate\'s [I/O Pins] on the FPGA node only; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'DevSys', template: 'uart-avr' });
  await page.openProject('DevSys');
  await page.leftTab('design');
  // (the nodes' and the project's, its bench's own [Add Source], #7593)
  await page.waitFor(() => document.querySelectorAll('#hier .row-tags').length === 3, [], { what: 'the nodes' });
  // (#7606: Open first (the bench; its Check Bench on its own row alone, #7567), its device's items, its
  // processes in no task's tree last (#6423: its module's Check Syntax and View RTL Schematic))
  // (no I/O Pin Planning in the Design pane, #6808: the tasks' trees')
  // (its Delete, the Design pane's, #7570)
  assert.deepEqual(await rowMenu(page, '#hier', 'fpga', { seps: true }), ['Open', '—', 'Try it', '—', 'Add Source…', 'Properties…', 'Change…', 'Delete', '—', 'Check Syntax', 'View RTL Schematic']);
  assert.deepEqual(await rowMenu(page, '#hier', 'uno', { seps: true }), ['Open', '—', 'Try it', '—', 'Add Source…', 'Properties…', 'Change…', 'Delete']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    assert.deepEqual(await rowMenu(page, '#hier', 'fpga', { seps: true }), ['Abrir', '—', 'Experimentar', '—', 'Adicionar Fonte…', 'Propriedades…', 'Alterar…', 'Apagar', '—', 'Verificar Sintaxe', 'Ver Esquemático RTL']);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.ok((await rowMenu(page, '#hier', 'DevSys')).includes('Check Bench'), 'the project\'s Check Bench');
  await go(page, 'emu');
  await page.waitFor(() => [...document.querySelectorAll('#task-emu-panel .row .lbl')].some((l) => l.textContent === 'fpga'), [], { what: 'Emulate\'s nodes' });
  const tags = await tagsOf(page, '#task-emu-panel');
  assert.deepEqual(tags.map(([l, t]) => [l.split(' ')[0], t]), [['fpga', ['I/O Pins']]]);
  const fpga = tags[0][0];
  assert.deepEqual(await rowMenu(page, '#task-emu-panel', fpga), ['Try it', 'Add Source…', 'I/O Pin Planning', 'Properties…']);
  // the FPGA node's I/O Pin Planning: its own, on the Design page (#8085); Emulate again
  await runItem(page, '#task-emu-panel', fpga, 'I/O Pin Planning');
  await page.waitFor(() => window.Silinx.active?.id === 'pins:fpga' && document.documentElement.dataset.task === 'edit', [], { what: 'the node\'s I/O Pin Planning on the Design page' });
  await go(page, 'emu');
  // (the System's row, the bench's, named as the Design pane's top row, #7660: its Try it, Emulate Bench's before #8051 phase 5;
  // Simulate's FPGA node its test benches', in its folder)
  assert.deepEqual(await rowMenu(page, '#task-emu-panel', 'DevSys'), ['Try it']);
  await go(page, 'sim');
  await page.waitFor(() => [...document.querySelectorAll('#task-sim-panel .row .lbl')].some((l) => l.textContent === 'fpga' && l.getClientRects().length), [], { what: 'Simulate\'s nodes' });
  assert.deepEqual(await rowMenu(page, '#task-sim-panel', fpga), ['New Test Bench…', 'Import Test Bench…', 'Try it', 'Add Source…', 'I/O Pin Planning', 'Properties…']);
  await runItem(page, '#task-sim-panel', fpga, 'Import Test Bench…');
  await page.waitFor(() => document.querySelector('.dlg-overlay .dlg-title span')?.textContent === 'Import Test Bench', [], { what: 'Import Test Bench' });
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.deepEqual(await warnings(page), []);
});
