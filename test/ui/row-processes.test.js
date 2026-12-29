// UI (#6423): every process of a Design pane's row is reachable in the Silinx interface, whose Processes pane (#procs, the
// ISE-style interface's, #6331) is not shown: in a task's tree (Simulate, Implement; Emulate's until #8051), in the row's menu
// (web/js/processes.js rowMenuProcesses: a board's Add Bench, a Zynq's PS program's, a System's Try it Properties…, an FPGA's Check Syntax
// and View RTL Schematic, a System's Implement Bench, a System's with no FPGA node Design Summary), or by the row's
// double-click (its View/Edit … or Open Bench, #6466: the drawing, the System, the bench opened); the project's Design Summary, on every
// row, by one of them; a device's Try it's models (#7785: an FPGA's, its Processes row's children) by the row's Try it,
// its view's Model selector (#7785's decision 5). Swept over every row of an FPGA example,
// the System examples (with an Arduino and an FPGA, with a Zynq and a terminal), the processor boards' examples and an
// Arduino's new single device project. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the rows a task's trees show (every visible row outside the Design pane; Implement's tree is #procs)
const taskRows = (page) => page.eval(() => [...document.querySelectorAll('.row .lbl')].filter((l) => l.getClientRects().length && !l.closest('#hier')).map((l) => l.textContent.trim()));
// (a bench's FPGA's flow in the Implementation tab has a device alone's names, #11281: the tree's row that runs the same)
const IN_TREE = { Synthesize: 'Synthesize - Yosys', 'Program Device': 'Configure Target Device' };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** The processes of each row of the project `name` reachable in no task's tree, nor by its menu or its double-click. */
async function unreachable(page, name) {
  await page.openProject(name);
  const tasks = new Set();
  for (const t of ['sim', 'impl']) {   // (no Emulate task since #8051; impl: Design's Implementation tab, #8388)
    await page.task(t);
    await pause(1000);   // (its tree drawn)
    for (const l of await taskRows(page)) tasks.add(l);
  }
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#hier .row'), [], { what: 'the Design pane' });
  const n = await page.eval(() => document.querySelectorAll('#hier .row').length);
  const rows = [], menus = new Set();
  for (let i = 0; i < n; i++) {
    const label = await page.eval((i) => document.querySelectorAll('#hier .row')[i].querySelector('.lbl').textContent.trim(), i);
    await page.eval((i) => document.querySelectorAll('#hier .row')[i].click(), i);
    await pause(300);
    // (each process with its parent's name: a Try it's models, #7785, reached by the row's Try it)
    const procs = await page.eval(() => [...document.querySelectorAll('#procs .row .lbl')].map((l) => ({ p: l.textContent.trim(), of: l.closest('ul')?.closest('li')?.querySelector(':scope > .row .lbl')?.textContent.trim() ?? null })));
    await page.eval((i) => { const r = document.querySelectorAll('#hier .row')[i], b = r.getBoundingClientRect(); r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: b.x + 20, clientY: b.y + 5 })); }, i);
    await pause(400);   // (a row's menu is made after its modules are loaded; a row may have none)
    const menu = await page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi')].map((x) => x.textContent.trim()));
    await page.closeMenus();
    for (const m of menu) menus.add(m);
    rows.push({ label, lost: procs.filter(({ p, of }) => !tasks.has(p) && !tasks.has(IN_TREE[p]) && !menu.includes(p) && !/^(View\/Edit |Open Bench$)/.test(p) && !(of === 'Try it' && menu.includes(of))).map(({ p }) => p) });   // (the double-click's: a View/Edit …, the Bench's Open Bench, #6466)
  }
  // (the Design Summary is the project's, on every row: one row's menu offering it is enough)
  const PROJECT = 'Design Summary/Reports';
  return rows.map(({ label, lost }) => [label, lost.filter((p) => p !== PROJECT || !menus.has(p))]).filter(([, l]) => l.length).map(([label, l]) => `${label}: ${l.join(', ')}`);
}

uiTest('#6423 every row\'s process reachable in the Silinx interface: a task\'s tree, the row\'s menu or its double-click', E, async (page) => {
  for (const [name, template] of [['RpFpga', 'blinky-fpga'], ['RpSys', 'uart-avr'], ['RpZynq', 'uart-zynq'], ['RpUno', 'blinky-arduino'], ['RpPico', 'blinky-pico'], ['RpEsp', 'blinky-esp32']]) {
    await makeProject(env, { name, template });
    assert.deepEqual(await unreachable(page, name), [], name);
  }
  await page.eval(async () => (await import('/js/processor-new.js')).createProcessorProject('RpNew', 'arduino-uno', null));
  await page.waitFor(() => window.Silinx.project?.name === 'RpNew', [], { what: 'RpNew made' });
  assert.deepEqual(await unreachable(page, 'RpNew'), [], 'RpNew');
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
