// UI (#6537): the Simulate and Implement panels (Emulate's too until its task went, #8051) draw a project's hierarchy (core/project-device-info.js benchTree,
// web/js/design-bench.js shownTree and systemTaskTree, web/js/task-hierarchy.js) as the Design pane does (#7660): the
// project its bench (#6834), its device under it (an FPGA project's), its Design (a Circuit project's, in the tasks' trees),
// its board (a processor board's single device project's: no shield row), its boards (a multi-device project's, in the
// System's order, no System row, #6633); each row its name and its meta. Each task's own rows under them. The Simulation
// tab of an FPGA project and of a Circuit project the project's row alone (#8875: its test benches under it, #9129). In
// Portuguese too. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const TREES = { sim: '#task-sim-panel', impl: '#procs' };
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
// 'label meta' indented by its depth, as the Design pane's (#7660)
const taskRows = (page, sel) => page.eval((s) => {
  const depth = (li) => { let d = 0; for (let p = li.parentElement.closest('li'); p; p = p.parentElement.closest('li')) d++; return d; };
  return [...document.querySelectorAll(`${s} li`)].filter((li) => li.getClientRects().length && /^(sim|impl)-(project|device|system|bench-.+|n-.+)$/.test(li.dataset.proc ?? ''))
    .map((li) => { const r = li.querySelector(':scope > .row'), meta = r.querySelector('.meta')?.textContent.trim(); return `${'  '.repeat(depth(li))}${r.querySelector('.lbl').textContent.trim()}${meta ? ` ${meta}` : ''}`; });
}, sel);
const allLabels = (page) => page.eval(() => [...document.querySelectorAll('#hier .lbl, #task-sim-panel .lbl, #procs .lbl')].map((l) => l.textContent.trim()));
const warnings = async (page) => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l.trim()));

// the project `name` (of the example `template`) opened: its Design pane's rows `want`, then each task's of `tasks` `tree`
// (the project its bench in the Design pane only, #6834)
async function sameTrees(page, { name, template, want, tree, tasks, simTree = tree }) {
  await makeProject(env, { name, template });
  await page.openProject(name);
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.waitFor((w) => { const r = [...document.querySelectorAll('#hier .row')]; return w.every((x) => r.some((y) => `${y.querySelector('.lbl').textContent.trim()} ${y.querySelector('.meta')?.textContent.trim() ?? ''}`.trim() === x.trim().replace(/ \((System|Sistema)\)$/, ''))); }, [want], { what: `${name}'s Design pane` });
  assert.deepEqual(await designRows(page), want, `${name}: the Design pane`);
  for (const t of tasks) {
    await page.task(t);   // (impl: Design's Implementation tab, #8388)
    // (drawn once its benches are known, its plan read)
    await page.waitFor((s, w) => { const r = [...document.querySelectorAll(`${s} li`)].filter((li) => li.getClientRects().length && /^(sim|impl)-(project|device|system|bench-.+|n-.+)$/.test(li.dataset.proc ?? '')); return r.length === w.length; }, [TREES[t], t === 'sim' ? simTree : tree], { what: `${name}'s ${t} tree` }).catch(() => null);
    assert.deepEqual(await taskRows(page, TREES[t]), t === 'sim' ? simTree : tree, `${name}: ${t}`);
  }
  await page.task('edit');
}

async function everyMode(page, pt) {
  await page.setViewport(1440, 900);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  if (pt) await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  const p = (n) => `${n}${pt ? 'P' : ''}`;
  const own = (n) => `${p(n)}`;   // (the project its bench, #6834; its file its tip, #7593; the tasks' trees' too, #7660)
  await sameTrees(page, { name: p('VtFpga'), template: 'traffic-fpga', want: [own('VtFpga'), '  Basys2 (xc3s250e-4-cp132)'], tree: [p('VtFpga'), '  Basys2 (xc3s250e-4-cp132)'], simTree: [p('VtFpga')], tasks: ['sim', 'impl'] });
  // (a Circuit project: its modules under the project's row, no Design row; the Simulation tab the project's row, its test
  // benches under it, #8875, #9129)
  await sameTrees(page, { name: p('VtCircuit'), template: 'traffic-circuit', want: [own('VtCircuit')], tree: [p('VtCircuit')], tasks: ['sim'] });
  // (a single device project: its shield its Bench, the board under it; no System row, no shield row)
  await sameTrees(page, { name: p('VtBoard'), template: 'blinky-arduino', want: [own('VtBoard'), '  uno (Arduino Uno)'], tree: [p('VtBoard'), '  uno (Arduino Uno)'], tasks: ['sim', 'impl'] });
  // (a System: its Bench the top, no System row (#6633), its boards on it in its order, the Pico first)
  await sameTrees(page, { name: p('VtSystem'), template: 'uart-fpga-pico', want: [own('VtSystem'), '  pico (Raspberry Pi Pico)', '  fpga (Digilent Basys2)'], tree: [p('VtSystem'), '  pico (Raspberry Pi Pico)', '  fpga (Digilent Basys2)'], tasks: ['sim', 'impl'] });
  assert.ok(!(await allLabels(page)).some((l) => /^shield\b/.test(l)), 'no shield row');
}

uiTest('#6537 every mode\'s project: Simulate and Implement draw the Design pane\'s hierarchy (there the project its bench, #6834), no shield row', E, async (page) => {
  await everyMode(page, false);
  assert.deepEqual(await warnings(page), []);
});

uiTest('#6537 in Portuguese: the same rows', E, async (page) => {
  try { await everyMode(page, true); } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(await warnings(page), []);
});
