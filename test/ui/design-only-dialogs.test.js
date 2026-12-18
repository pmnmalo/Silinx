// UI: a project with no device's wizards and dialogs show its HDL as an FPGA project's (#7892, which retired #3891's rule,
// after #3780): the drawings' wizards with their Language field, "its HDL is generated from it", the language in their
// summaries; New Project's note; Rename… and Source Properties… of a drawn module (its HDL file named); Remove from
// Project (the drawing and its HDL file named); the Design pane's badges; the Command Palette's files; in Portuguese; no
// warnings. As an FPGA project's (test/ui/modwizard.test.js, test/ui/remove-module.test.js…).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, ROOT } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const FSM = fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8');
const warnings = async (page) => (await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l));
const h3 = (page) => page.eval(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent);
const labels = (page) => page.eval(() => [...[...document.querySelectorAll('.dlg-overlay')].pop().querySelectorAll('.form-grid > label')].filter((l) => l.style.display !== 'none').map((l) => l.textContent));
const hint = (page) => page.eval(() => document.querySelector('.dlg-overlay .wiz-main .hint')?.textContent);
const msg = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay')].pop().querySelector('.msg-text').textContent);
const cancel = async (page) => {
  await page.eval(() => [...[...document.querySelectorAll('.dlg-overlay')].pop().querySelectorAll('.dlg-buttons .btn')].find((b) => /^(Cancel|Cancelar|No|Não)$/.test(b.textContent)).click());
  await page.waitNoDialog();
};
// a wizard opened from its module (its first page: the name)
const wizard = (page, mod, fn) => page.eval((m, f) => { import(`/js/${m}.js`).then((x) => x[f]()); }, mod, fn);

uiTest('#7892 a project with no device\'s wizards: their Language, their HDL in their hints and summaries; New Project\'s note; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'DrawnWiz', kind: 'design', files: { 'src/traffic.fsm.json': FSM }, top: 'traffic' });
  await page.openProject('DrawnWiz');
  await page.waitFor(() => document.documentElement.dataset.projectKind === 'design' && window.Silinx.modules.some((m) => m.name === 'traffic'), [], { what: 'the design project' });
  // the Schematic Wizard: its first page "Name and Language"; its summary with the HDL's language
  wizard(page, 'modwizard', 'schematicWizard');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3'), [], { what: 'the Schematic Wizard' });
  assert.equal(await h3(page), 'Name and Language');
  assert.deepEqual(await labels(page), ['Schematic (module) name:', 'Language:', 'Location:', 'File:']);
  await page.fill('.dlg-overlay .mw-name', 'gate');
  // (the ports' hint with std_logic / wire)
  const seen = [];
  for (let i = 0; i < 4 && (await h3(page)) !== 'Summary'; i++) {
    seen.push(await page.eval(() => document.querySelector('.dlg-overlay .wiz-main').textContent));
    await page.dialogButton('Next >');
  }
  assert.equal(await h3(page), 'Summary');
  assert.ok(seen.some((t) => t.includes('Width 1 is a single bit (std_logic / wire); a width N makes a bus')), 'the ports\' hint');
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .mw-summary').textContent), /\n\nModule: gate \(its HDL: VHDL\)\n/);
  await cancel(page);
  // the FSM, ASM and Petri Net wizards: their hints with the HDL, their Language
  for (const [mod, fn, text] of [
    ['chart-wizards', 'fsmWizard', 'The wizard creates a state diagram with its inputs, outputs, states and transitions, ready for you to set the outputs of its states; its HDL is generated from it.'],
    ['chart-wizards', 'asmWizard', 'The wizard creates an ASM chart with its inputs, outputs and state boxes, ready for you to add the decisions and the outputs; its HDL is generated from it.'],
    ['petri-wizard', 'petriWizard', 'The wizard creates a Petri net with its inputs and outputs declared, ready for you to draw its places, transitions and arcs; its HDL is generated from it.'],
  ]) {
    wizard(page, mod, fn);
    await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3'), [], { what: fn });
    assert.deepEqual([await h3(page), await hint(page), (await labels(page)).includes('Language:')], ['Name and Language', text, true], fn);
    await cancel(page);
  }
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    wizard(page, 'chart-wizards', 'fsmWizard');
    await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3'), [], { what: 'the FSM Wizard' });
    assert.deepEqual([await h3(page), await hint(page)], ['Nome e Linguagem', 'O assistente cria um diagrama de estados com as entradas, as saídas, os estados e as transições, pronto para definir as saídas dos estados; o HDL é gerado a partir dele.']);
    await cancel(page);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  // New Project, a design project: no note of its top nor of an HDL module
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.click('.dlg-overlay .kind-card[data-kind=design] input');   // (its kind first: Digital Logic, #5041, #5133)
  await page.dialogButton('Next >');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Drawn2');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Create New Project');
  // (no note of the project's top: a new project starts empty, its top added as any module, #5786; its settings on the
  // name's page, #6143: no device to choose, no lead of theirs)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .wiz-main .hint')].filter((h) => h.offsetParent !== null).map((h) => h.textContent)),
    ['Enter a name and location for the project.', 'Set by SILINX_WORKSPACE where Silinx is started.']);   // (its Location: Open Project's place, #8897)
  await cancel(page);
  assert.deepEqual(await warnings(page), []);
});

uiTest('#7892 #8219 a project with no device\'s drawn module: Rename…, Source Properties…, Remove from Project, its badges, the Command Palette: its drawing, no HDL file', E, async (page) => {
  await makeProject(env, { name: 'DrawnDlg', kind: 'design', files: { 'src/traffic.fsm.json': FSM }, top: 'traffic' });
  await page.openProject('DrawnDlg');
  await page.waitFor(() => document.querySelector('#hier .row.top-mod'), [], { what: 'the drawing\'s row' });
  // opened: no device in the console, the Design pane, Open Project's list
  await page.waitConsole(/Project "DrawnDlg" opened/);
  assert.ok((await page.consoleText()).split('\n').includes('Project "DrawnDlg" opened (no device on its bench).'));
  assert.equal(await page.eval(() => { const d = window.SilinxApp.S.project.device; return !!d && [...document.querySelectorAll('#hier .row .lbl')].some((e) => e.textContent.includes(d.part)); }), false);
  // (Open Project's Board cell what its bench holds, #7925: no device, a board, two devices; no type of project; in Portuguese)
  await makeProject(env, { name: 'BoardDlg', board: 'basys2' });
  await makeProject(env, { name: 'TwoDlg', template: 'uart-avr' });
  const rows = async () => {
    page.eval(async () => (await import('/js/wizards.js')).openProjectDialog()).catch(() => {});
    await page.waitFor(() => document.querySelectorAll('.dlg-overlay .open-project-list tr[data-project]').length >= 3, [], { what: 'Open Project\'s list' });
    const r = await page.eval(() => Object.fromEntries([...document.querySelectorAll('.dlg-overlay .open-project-list tr[data-project]')]
      .map((tr) => [tr.dataset.project, [...tr.cells].slice(0, 3).map((c) => c.textContent)])));   // (no Top column, #4314)
    await cancel(page);
    return ['DrawnDlg', 'BoardDlg', 'TwoDlg'].map((n) => r[n]);
  };
  assert.deepEqual(await rows(), [['DrawnDlg', '', 'no device'], ['BoardDlg', 'xc3s250e-4-cp132', 'basys2'], ['TwoDlg', '', '2 devices']]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    assert.deepEqual(await rows(), [['DrawnDlg', '', 'nenhum dispositivo'], ['BoardDlg', 'xc3s250e-4-cp132', 'basys2'], ['TwoDlg', '', '2 dispositivos']]);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  // its badges' tips: its drawing, no language (a module of the bench, #8219)
  assert.deepEqual(await page.eval(() => [...[...document.querySelectorAll('#hier .row')].find((r) => r.querySelector('.lbl')?.textContent === 'traffic').querySelectorAll('.badge')].map((b) => [b.textContent, b.title])), [['FSM', 'Open'], ['Schematic', 'Its gate-level implementation: the state flip-flops and the logic in gates']]);
  // the Command Palette: its drawing
  page.eval(async () => (await import('/js/menus.js')).showPalette()).catch(() => {});
  await page.waitFor(() => document.querySelector('.pal-input'), [], { what: 'the palette' });
  await page.eval(() => { const i = document.querySelector('.pal-input'); i.value = 'traffic'; i.dispatchEvent(new Event('input')); });
  const files = await page.waitFor(() => { const l = [...document.querySelectorAll('.pal-file .pal-label')].map((e) => e.textContent); return l.length ? l : null; }, [], { what: 'the palette\'s files' });
  assert.ok(files.some((f) => f.includes('src/traffic.fsm.json')) && !files.some((f) => f.includes('src/traffic.vhd')), String(files));
  await page.key('Escape');
  await page.waitFor(() => !document.querySelector('.pal-overlay'), [], { what: 'the palette closed' });
  // Source Properties… of its module: its drawing
  page.eval(async () => (await import('/js/wizards.js')).sourceProperties('src/traffic.fsm.json')).catch(() => {});
  await page.waitDialog('Source Properties - src/traffic.fsm.json');
  assert.equal(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .form-grid span')].map((s) => s.textContent).join()), 'src/traffic.fsm.json');
  await cancel(page);
  // Rename… of its module: its name alone, its drawing following it, no HDL file made
  page.eval(async () => (await import('/js/rename.js')).renameDialog('src/traffic.fsm.json', 'traffic')).catch(() => {});
  await page.waitDialog('Rename');
  assert.deepEqual(await labels(page), ['Entity:', 'File:', ' File name follows the module name']);
  await page.eval(() => { const i = document.querySelector('.dlg-overlay .form-grid input'); i.value = 'lights'; i.dispatchEvent(new Event('input')); });
  await page.dialogButton('Rename');
  await page.waitNoDialog();
  await page.waitConsole(/Rename: module 'traffic' renamed to 'lights'/);
  const line = (await page.consoleText()).split('\n').find((l) => /^Rename: /.test(l));
  assert.equal(line, 'Rename: module \'traffic\' renamed to \'lights\' (1 file(s) updated); src/traffic.fsm.json → src/lights.fsm.json.');
  await page.waitFor(() => window.Silinx.fileTree.includes('src/lights.fsm.json'), [], { what: 'the renamed drawing' });
  assert.deepEqual((await page.eval(() => window.Silinx.fileTree)).filter((f) => /\.(vhd|v)$/.test(f)), []);
  // Remove from Project of its module: the drawing alone
  page.eval(async () => (await import('/js/design.js')).removeModule('src/lights.fsm.json')).catch(() => {});
  await page.waitDialog('Remove Source');
  assert.equal(await msg(page), 'Remove \'src/lights.fsm.json\' from the project?\n(The file stays in the project folder: Undo or Add to Project in the Files view brings it back.)\n\nRemove and Delete File moves it to the workspace\'s .trash folder.');
  await page.dialogButton('Remove from Project');
  await page.waitNoDialog();
  await page.waitConsole(/^Removed src\/lights\.fsm\.json from the project/m);
  assert.deepEqual(await warnings(page), []);
});
