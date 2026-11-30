// UI (#6537): the Simulate, Emulate and Implement panels draw a project's hierarchy as the Design pane does, row for row
// (core/project-nodes.js systemTree, web/js/design-system.js shownTree and systemTaskTree, web/js/task-hierarchy.js): an
// FPGA project's project and device; a Circuit project's project and Design; a processor board's Board project's
// project, its Bench (its shield) and its board, no System row and no shield row; a System project's project, its
// System, its Bench and its boards on it, in the System's order. Each task's own rows under them. In Portuguese too.
// No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const TREES = { sim: '#task-sim-panel', emu: '#task-emu-panel .task-emu-tree', impl: '#procs' };
// the Design pane's rows down to the nodes (the project, its device or Design, a System, a bench, a node), each
// 'label meta' indented by its depth; a System's row named as a task's tree names it (its badge its "(System)")
const designRows = (page) => page.eval(() => {
  const depth = (li) => { let d = 0; for (let p = li.parentElement.closest('li'); p; p = p.parentElement.closest('li')) d++; return d; };
  return [...document.querySelectorAll('#hier li')].map((li) => [li, li.querySelector(':scope > .row')]).filter(([, r]) => /^(project|device|sys:|asm:|node:)/.test(r.dataset.key ?? ''))
    .map(([li, r]) => {
      const lbl = r.querySelector('.lbl').textContent.trim(), meta = r.querySelector('.meta')?.textContent.trim() ?? '';
      const sys = r.dataset.key.startsWith('sys:') ? ` (${document.documentElement.lang === 'pt' ? 'Sistema' : 'System'})` : '';
      return `${'  '.repeat(depth(li))}${lbl}${sys}${meta ? ` ${meta}` : ''}`;
    });
});
// a task's tree's rows of the hierarchy (the project, its device or Design, its System, a Bench, a node: their ids), each
// indented by its depth
const taskRows = (page, sel) => page.eval((s) => {
  const depth = (li) => { let d = 0; for (let p = li.parentElement.closest('li'); p; p = p.parentElement.closest('li')) d++; return d; };
  return [...document.querySelectorAll(`${s} li`)].filter((li) => li.getClientRects().length && /^(sim|emu|impl)-(project|device|system|bench-.+|n-.+)$/.test(li.dataset.proc ?? ''))
    .map((li) => `${'  '.repeat(depth(li))}${li.querySelector(':scope > .row .lbl').textContent.trim()}`);
}, sel);
const allLabels = (page) => page.eval(() => [...document.querySelectorAll('#hier .lbl, #task-sim-panel .lbl, #task-emu-panel .lbl, #procs .lbl')].map((l) => l.textContent.trim()));
const warnings = async (page) => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l.trim()));

// the project `name` (of the example `template`) opened: its Design pane's rows `want`, then each task's of `tasks` the same
async function sameTrees(page, { name, template, want, tasks }) {
  await makeProject(env, { name, template });
  await page.openProject(name);
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.waitFor((w) => { const r = [...document.querySelectorAll('#hier .row')]; return w.every((x) => r.some((y) => `${y.querySelector('.lbl').textContent.trim()} ${y.querySelector('.meta')?.textContent.trim() ?? ''}`.trim() === x.trim().replace(/ \((System|Sistema)\)$/, ''))); }, [want], { what: `${name}'s Design pane` });
  assert.deepEqual(await designRows(page), want, `${name}: the Design pane`);
  for (const t of tasks) {
    await page.click(`#task-switch .task-btn[data-task="${t}"]`);
    // (drawn once its benches are known, its plan read)
    await page.waitFor((s, w) => { const r = [...document.querySelectorAll(`${s} li`)].filter((li) => li.getClientRects().length && /^(sim|emu|impl)-(project|device|system|bench-.+|n-.+)$/.test(li.dataset.proc ?? '')); return r.length === w.length; }, [TREES[t], want], { what: `${name}'s ${t} tree` }).catch(() => null);
    assert.deepEqual(await taskRows(page, TREES[t]), want, `${name}: ${t}`);
  }
  await page.click('#task-switch .task-btn[data-task="edit"]');
}

async function everyMode(page, pt) {
  await page.setViewport(1440, 900);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  if (pt) await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  // (Design a name, as the Design pane's row's: not translated)
  const S = pt ? 'Sistema' : 'System', B = pt ? 'Bancada' : 'Bench', D = 'Design';
  const p = (n) => `${n}${pt ? 'P' : ''}`;
  await sameTrees(page, { name: p('VtFpga'), template: 'traffic-fpga', want: [p('VtFpga'), '  xc3s250e-4-cp132'], tasks: ['sim', 'emu', 'impl'] });
  await sameTrees(page, { name: p('VtCircuit'), template: 'traffic-circuit', want: [p('VtCircuit'), `  ${D}`], tasks: ['sim'] });
  // (a Board project: its shield its Bench, the board under it; no System row, no shield row)
  await sameTrees(page, { name: p('VtBoard'), template: 'blinky-arduino', want: [p('VtBoard'), `  ${B} (shield.circ.json)`, '    uno (Arduino Uno)'], tasks: ['sim', 'emu', 'impl'] });
  // (a System: its Bench, its boards on it in its order, the Pico first)
  await sameTrees(page, { name: p('VtSystem'), template: 'uart-fpga-pico', want: [p('VtSystem'), `  uart_fpga_pico (${S})`, `    ${B} (bench.circ.json)`, '      pico (Raspberry Pi Pico)', '      fpga (Digilent Basys2)'], tasks: ['sim', 'emu', 'impl'] });
  assert.ok(!(await allLabels(page)).some((l) => /^shield\b/.test(l)), 'no shield row');
}

uiTest('#6537 every mode\'s project: Simulate, Emulate and Implement draw the Design pane\'s rows, no shield row', E, async (page) => {
  await everyMode(page, false);
  assert.deepEqual(await warnings(page), []);
});

uiTest('#6537 in Portuguese: the same rows, the System and the Bench translated as the Design pane\'s', E, async (page) => {
  try { await everyMode(page, true); } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(await warnings(page), []);
});
