// UI: a processor board's shield (#5898, web/js/processor-shield-ui.js, core/processor-shield.js): a Pico's Board project's
// board row offers Create Assembly (#6322: Add Shield before); run, its circuit written and opened in the Circuit editor, the Pico drawn on it, the line in
// the console; an Arduino's board row's menu offers it too (#6423: the Silinx interface's way, its Processes pane not
// shown), Portuguese; the Design pane's top row the shield's Assembly, the board and its program under it (#6314); Create Assembly gone;
// no View/Edit System in a Board project (#6322), the Assembly's row its bench and the board's Simulate Node and Emulate Node; Emulate Node runs
// the board with its shield (its circuit in the System Emulator). The Explorer 16/32 none. In Portuguese.
// No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const warnings = async page => (await page.consoleText()).split('\n').filter(l => /^(WARNING|ERROR|AVISO|ERRO)/.test(l.trim()));
const procs = page => page.eval(() => [...document.querySelectorAll('#procs .row .lbl')].map(l => l.textContent.trim()).filter(t => !/^(Design Summary\/Reports|Resumo do Projeto\/Relatórios)$/.test(t)));
const rows = page => page.eval(() => [...document.querySelectorAll('#hier .row .lbl')].map(e => e.textContent));
// a processor board's Board project made as New Project makes it, opened
async function made(page, name, board) {
  await page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b, 'micropython'), name, board);
  await page.leftTab('design');
  await page.waitFor(n => window.Silinx.project?.name === n && document.querySelector('#hier .row'), [name], { what: `${name} open` });
}
// the board's row selected, its processes shown (`has` among them)
async function boardRow(page, node, has) {
  await page.treeRow('#hier', node, { exact: true });
  await page.waitFor(h => [...document.querySelectorAll('#procs .row .lbl')].some(l => l.textContent.trim() === h), [has], { what: `${node}'s processes` });
}

uiTest('#5898 #6322 a Pico\'s Board project: Create Assembly, its circuit opened with the Pico drawn, the Assembly the top row, the board under it (#6314); Emulate Node runs both', E, async (page) => {
  await made(page, 'PicoS', 'pico');
  await boardRow(page, 'pico', 'Create Assembly');
  assert.deepEqual(await procs(page), ['Program Node', 'Create Assembly', 'Simulate Node', 'Emulate Node']);   // (no View/Edit System, #6322)
  await page.treeRow('#procs', 'Create Assembly', { exact: true, dbl: true });
  await page.waitFor(() => [...document.querySelectorAll('.tab, .doc-tab')].some(t => /shield\.circ\.json/.test(t.textContent)), [], { what: 'the shield open' });
  await page.waitConsole(/PicoS: an assembly for its Raspberry Pi Pico, shield\/shield\.circ\.json: place parts and shields on its bench and wire them to the board's pins; Emulate Node runs the board with it\./);
  // (the Pico drawn as a part of the circuit: its silkscreen)
  await page.waitFor(() => [...document.querySelectorAll('.circ-board-art text')].some(t => t.textContent === 'Raspberry Pi Pico'), [], { what: 'the Pico drawn' });
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some(e => e.textContent === 'Assembly'), [], { what: 'the shield\'s Assembly' });
  // (the shield's Assembly, its circuit one row, the board under it and its program under the board: no shield folder
  // row, no file row shield.circ.json, #6158, #6223, #6314)
  assert.deepEqual(await rows(page), ['PicoS', 'Assembly', 'pico', 'main.py']);
  // (no second shield)
  await boardRow(page, 'pico', 'Emulate Node');
  assert.ok(!(await procs(page)).includes('Create Assembly'));
  // (the Assembly's row: its bench, the board's Simulate Node and Emulate Node, #6322)
  await page.treeRow('#hier', 'Assembly', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some(l => l.textContent.trim() === 'View/Edit Assembly'), [], { what: 'the Assembly\'s processes' });
  assert.deepEqual(await procs(page), ['View/Edit Assembly', 'Simulate Node', 'Emulate Node']);
  await boardRow(page, 'pico', 'Emulate Node');
  // (Emulate Node: the board with its shield, the circuit drawn in the System Emulator)
  await page.treeRow('#procs', 'Emulate Node', { exact: true, dbl: true });
  await page.waitFor(() => !!document.querySelector('.sys-emu-circuit[data-node="shield"]'), [], { what: 'the shield emulated', timeout: 60000 });
  assert.deepEqual(await warnings(page), []);
});

// the board's row's menu (#6423: the Silinx interface's way to a row's actions, its Processes pane not shown): its items
async function rowMenu(page, node) {
  await page.treeRow('#hier', node, { right: true, exact: true });
  await page.waitForSelector('body > .menu-popup');
  return page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi')].map((x) => x.textContent));
}
const closeMenu = async (page) => {
  await page.eval(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  await page.waitFor(() => !document.querySelector('body > .menu-popup'), [], { what: 'the menu closed' });
};

uiTest('#6423 an Arduino\'s new Board project: its board row\'s menu offers Create Assembly (Portuguese too), which makes it; then gone', E, async (page) => {
  await made(page, 'UnoMenu', 'arduino-uno');
  assert.deepEqual(await rowMenu(page, 'uno'), ['Design Summary/Reports', 'Create Assembly', 'New Source…', 'Import Source…']);
  await closeMenu(page);
  // (in Portuguese)
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    assert.deepEqual(await rowMenu(page, 'uno'), ['Resumo do Projeto/Relatórios', 'Criar Montagem', 'Nova Fonte…', 'Importar Fonte…']);
    await closeMenu(page);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  await rowMenu(page, 'uno');
  await page.click('body > .menu-popup .mi', { text: 'Create Assembly' });
  await page.waitFor(() => [...document.querySelectorAll('.tab, .doc-tab')].some(t => /shield\.circ\.json/.test(t.textContent)), [], { what: 'the shield open' });
  await page.waitConsole(/UnoMenu: an assembly for its Arduino Uno, shield\/shield\.circ\.json: place parts and shields on its bench and wire them to the board's pins; Emulate Node runs the board with it\./);
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some(e => e.textContent === 'Assembly'), [], { what: 'the Assembly' });
  // (no second one)
  assert.deepEqual(await rowMenu(page, 'uno'), ['Design Summary/Reports', 'New Source…', 'Import Source…']);
  await closeMenu(page);
  assert.deepEqual(await warnings(page), []);
});

uiTest('#5898 the Explorer 16/32 has no Create Assembly (its own buttons and display)', E, async (page) => {
  await made(page, 'ExpS', 'explorer-1632');
  await boardRow(page, 'pic', 'Emulate Node');
  assert.ok(!(await procs(page)).includes('Create Assembly'));
  assert.deepEqual(await warnings(page), []);
});

uiTest('#5898 #6322 in Portuguese: Create Assembly, the console\'s line, the Assembly\'s processes', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await made(page, 'UnoPt', 'arduino-uno');
    await boardRow(page, 'uno', 'Criar Montagem');
    await page.treeRow('#procs', 'Criar Montagem', { exact: true, dbl: true });
    await page.waitFor(() => /UnoPt: uma montagem para a sua Arduino Uno, shield\/shield\.circ\.json: coloque peças e shields na bancada e ligue-os aos pinos da placa; o Emular o Nó corre a placa com ela\./.test(window.__console()), [], { what: 'its line' });
    await page.treeRow('#hier', 'Montagem', { exact: true });
    await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some(l => l.textContent.trim() === 'Ver/Editar Montagem'), [], { what: 'the Assembly\'s processes' });
    assert.deepEqual(await procs(page), ['Ver/Editar Montagem', 'Simular o Nó', 'Emular o Nó']);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await warnings(page), []);
});

uiTest('#6322 the Emulate page\'s Emulate Node of a board with its assembly: the board and its assembly run (the Silinx interface\'s)', E, async (page) => {
  await made(page, 'PicoE', 'pico');
  await boardRow(page, 'pico', 'Create Assembly');
  await page.treeRow('#procs', 'Create Assembly', { exact: true, dbl: true });
  await page.waitConsole(/PicoE: an assembly for its Raspberry Pi Pico/);
  await page.click('#task-switch .task-btn[data-task="emu"]');
  await page.waitFor(() => [...document.querySelectorAll('.row')].some(r => r.querySelector('.lbl')?.textContent.trim() === 'pico (Raspberry Pi Pico)'), [], { what: 'the Emulate page' });
  await page.eval(() => { const node = [...document.querySelectorAll('li')].find(li => li.querySelector(':scope > .row .lbl')?.textContent.trim() === 'pico (Raspberry Pi Pico)'); node.querySelector(':scope > ul .row').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
  await page.waitConsole(/Emulate System: pico, shield ready, 2 board\(s\)\./, { timeout: 60000 });
  assert.deepEqual(await warnings(page), []);
});
