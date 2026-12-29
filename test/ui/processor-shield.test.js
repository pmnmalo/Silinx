// UI: a processor board's shield (#5898; a new single device project's starts on its bench, which Add Bench completes: its
// half breadboard and supply around its board, bench.circ.json, #6539, web/js/processor-shield-ui.js, core/processor-shield.js): a Pico's single device project's
// board row offers Add Bench (#6322: Add Shield before); run, its circuit written and opened in the Circuit editor, the Pico drawn on it, the line in
// the console; an Arduino's board row's menu offers it too (#6423: the Silinx interface's way, its Processes pane not
// shown), Portuguese; the Design pane's top row the project's, its bench (#6834), the board and its program under it (#6314); Add
// Bench gone; no View/Edit Bench in a single device project (#6322), the project's row its bench and the board's Simulate Device and Emulate
// Node; Emulate Node runs
// the board with its shield (its circuit in the System Emulator). The Explorer 16/32 none. In Portuguese.
// No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { runRowItem } from './row-menu.js';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const warnings = async page => (await page.consoleText()).split('\n').filter(l => /^(WARNING|ERROR|AVISO|ERRO)/.test(l.trim()));
const procs = page => page.eval(() => [...document.querySelectorAll('#procs .row .lbl')].map(l => l.textContent.trim()).filter(t => !/^(Design Summary\/Reports|Resumo do Projeto\/Relatórios)$/.test(t)));
const rows = page => page.eval(() => [...document.querySelectorAll('#hier .row .lbl')].map(e => e.textContent));
// a processor board's single device project made as New Project makes it, opened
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

uiTest('#5898 #6322 a Pico\'s single device project: Add Bench, its circuit opened with the Pico drawn, the project row its bench, the board under it (#6314, #6834); Try it runs both', E, async (page) => {
  await made(page, 'PicoS', 'pico');
  await boardRow(page, 'pico', 'Add Bench');
  assert.deepEqual(await procs(page), ['Build', 'View Memory Report', 'Program', 'Add Bench', 'Simulate Device']);   // (no Try it row, #8444; no View/Edit Bench, #6322)
  await page.treeRow('#procs', 'Add Bench', { exact: true, dbl: true });
  await page.waitFor(() => [...document.querySelectorAll('.tab, .doc-tab')].some(t => /bench\.circ\.json/.test(t.textContent)), [], { what: 'the shield open' });
  await page.waitConsole(/PicoS: a bench for its Raspberry Pi Pico, bench\.circ\.json: place parts and shields on it and wire them to the board's pins; its Try it runs the board with it\./);
  // (the Pico drawn as a part of the circuit: its silkscreen)
  await page.waitFor(() => [...document.querySelectorAll('.circ-board-art text')].some(t => t.textContent === 'Raspberry Pi Pico'), [], { what: 'the Pico drawn' });
  await page.waitFor(() => document.querySelector('#hier .row[data-key="project"]')?.title === 'bench.circ.json', [], { what: 'the project row its bench' });
  // (the project's row its bench, its circuit one row, the board under it and its program under the board: no shield
  // folder row, no file row bench.circ.json, #6158, #6223, #6314, #6834)
  assert.deepEqual(await rows(page), ['PicoS', 'pico', 'main.py']);
  // (no second shield)
  await boardRow(page, 'pico', 'Simulate Device');
  assert.ok(!(await procs(page)).includes('Add Bench'));
  // (the project's row, its bench: its bench, the board's Simulate Device and Emulate Node, #6322, #6834)
  await page.treeRow('#hier', 'PicoS', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some(l => l.textContent.trim() === 'Open Bench'), [], { what: 'the bench\'s processes' });
  assert.deepEqual(await procs(page), ['Open Bench', 'Simulate Device']);   // (no Try it row, #8444)
  await boardRow(page, 'pico', 'Simulate Device');
  // (its Try it, its row's menu's (#8444: a row of its Processes before): the board with its shield, on the bench's drawing)
  await runRowItem(page, '#hier', 'pico', 'Try it');
  await page.waitFor(() => window.Silinx.active?.id === 'circ:bench.circ.json' && window.Silinx.active.circuitEditor?.simulating(), [], { what: 'the shield tried, on the bench\'s drawing (#8372)', timeout: 60000 });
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

uiTest('#6423 an Arduino\'s new single device project: its board row\'s menu offers Add Bench (Portuguese too), which makes it; then gone', E, async (page) => {
  await made(page, 'UnoMenu', 'arduino-uno');
  assert.deepEqual(await rowMenu(page, 'uno'), ['Open', 'Try it', 'Add Source…', 'Properties…', 'Change…', 'Delete', 'Design Summary/Reports', 'Add Bench']);   // (its Properties…, #7522: its board on its bench; its Change…, #7669; its Delete, #7588; its processes last, #7606)
  await closeMenu(page);
  // (in Portuguese)
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    assert.deepEqual(await rowMenu(page, 'uno'), ['Abrir', 'Experimentar', 'Adicionar Fonte…', 'Propriedades…', 'Alterar…', 'Apagar', 'Resumo do Projeto/Relatórios', 'Criar Bancada']);
    await closeMenu(page);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  await rowMenu(page, 'uno');
  await page.click('body > .menu-popup .mi', { text: 'Add Bench' });
  await page.waitFor(() => [...document.querySelectorAll('.tab, .doc-tab')].some(t => /bench\.circ\.json/.test(t.textContent)), [], { what: 'the shield open' });
  await page.waitConsole(/UnoMenu: a bench for its Arduino Uno, bench\.circ\.json: place parts and shields on it and wire them to the board's pins; its Try it runs the board with it\./);
  await page.waitFor(() => document.querySelector('#hier .row[data-key="project"]')?.title === 'bench.circ.json', [], { what: 'the project row its bench' });
  // (no second one)
  assert.deepEqual(await rowMenu(page, 'uno'), ['Open', 'Try it', 'Add Source…', 'Properties…', 'Change…', 'Delete', 'Design Summary/Reports']);   // (its bench made: its Properties…, #7522, its Change…, #7669, its Delete, #7588)
  await closeMenu(page);
  assert.deepEqual(await warnings(page), []);
});

uiTest('#11682 a microcontroller alone on its bench: its row\'s menu\'s Open opens the bench, before Add Bench and after it', E, async (page) => {
  await made(page, 'UnoOpen', 'arduino-uno');
  const open = async (what) => {
    await runRowItem(page, '#hier', 'uno', 'Open');
    await page.waitFor(() => window.Silinx.active?.id === 'circ:bench.circ.json', [], { what });
  };
  await open('the bench opened');
  await page.eval(() => window.SilinxApp.closeDoc(window.Silinx.active));
  await runRowItem(page, '#hier', 'uno', 'Add Bench');
  await page.waitConsole(/UnoOpen: a bench for its Arduino Uno, bench\.circ\.json/);
  await page.waitFor(() => window.Silinx.active?.id === 'circ:bench.circ.json', [], { what: 'Add Bench\'s bench open' });
  await page.eval(() => window.SilinxApp.closeDoc(window.Silinx.active));
  await open('the bench opened again');
  assert.deepEqual(await warnings(page), []);
});

uiTest('#5898 the Explorer 16/32 has no Add Bench (its own buttons and display)', E, async (page) => {
  await made(page, 'ExpS', 'explorer-1632');
  await boardRow(page, 'pic', 'Simulate Device');
  assert.ok(!(await procs(page)).includes('Add Bench'));
  assert.deepEqual(await warnings(page), []);
});

uiTest('#5898 #6322 #6466 in Portuguese: an Arduino\'s Add Bench (Criar Bancada), its circuit opened, the console\'s line, the project row its bench and its processes', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await made(page, 'UnoPt', 'arduino-uno');
    await boardRow(page, 'uno', 'Criar Bancada');
    await page.treeRow('#procs', 'Criar Bancada', { exact: true, dbl: true });
    await page.waitFor(() => /UnoPt: uma bancada para a sua Arduino Uno, bench\.circ\.json: coloque peças e shields nela e ligue-os aos pinos da placa; o seu Experimentar corre a placa com ela\./.test(window.__console()), [], { what: 'its line' });
    // (its circuit opened; the project row its bench, the board under it, #6834; #6466: Bancada, never Montagem)
    const shieldTabs = () => page.eval(() => [...document.querySelectorAll('.tab, .doc-tab')].filter(t => /bench\.circ\.json/.test(t.textContent)).length);
    await page.waitFor(() => [...document.querySelectorAll('.tab, .doc-tab')].some(t => /bench\.circ\.json/.test(t.textContent)), [], { what: 'the bench open' });
    await page.waitFor(() => document.querySelector('#hier .row[data-key="project"]')?.title === 'bench.circ.json', [], { what: 'the project row its bench' });
    assert.deepEqual((await rows(page)).slice(0, 2), ['UnoPt', 'uno']);
    assert.ok(!(await rows(page)).some(r => /Montagem|Assembly/.test(r)));
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#hier .row[data-key="project"] .badge')].map(b => b.textContent)), ['Circuito']);
    await page.treeRow('#hier', 'UnoPt', { exact: true });
    await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some(l => l.textContent.trim() === 'Abrir a Bancada'), [], { what: 'the bench\'s processes' });
    assert.deepEqual(await procs(page), ['Abrir a Bancada', 'Simular Dispositivo']);   // (no Try it row, #8444)
    // (Abrir a Bancada: the bench's circuit, the tab already open, no second one)
    await page.treeRow('#procs', 'Abrir a Bancada', { exact: true, dbl: true });
    assert.equal(await shieldTabs(), 1);
    // (the board's row: Criar Bancada gone)
    await boardRow(page, 'uno', 'Simular Dispositivo');
    assert.ok(!(await procs(page)).includes('Criar Bancada'));
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await warnings(page), []);
});

uiTest('#6322 #8051 the board row\'s Try it of a board with its bench (the Emulate page\'s before #8051): the board and its bench run, in Design', E, async (page) => {
  await made(page, 'PicoE', 'pico');
  await boardRow(page, 'pico', 'Add Bench');
  await page.treeRow('#procs', 'Add Bench', { exact: true, dbl: true });
  await page.waitConsole(/PicoE: a bench for its Raspberry Pi Pico/);
  // (its row's menu's Try it, in the Design pane)
  await runRowItem(page, '#hier', 'pico', 'Try it');
  await page.waitFor(() => window.Silinx.active?.id === 'circ:bench.circ.json' && window.Silinx.active.circuitEditor?.simulating(), [], { what: 'the bench tried, on its drawing (#8372)', timeout: 60000 });
  assert.equal(await page.eval(() => document.documentElement.dataset.task), 'edit');
  assert.deepEqual(await warnings(page), []);
});
