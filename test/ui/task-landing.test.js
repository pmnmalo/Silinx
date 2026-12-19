// UI (#8872): the document area's landing pages, one per button of the task bar, with no document open: Start's (no project),
// Design's, Simulate's, Implement's and Collaborate's, each with its tab's icon, its name and what to do there, no button; in
// English and in Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

async function tasksInterface(page) {
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.booted({ startup: true });
  await page.setViewport(1366, 768);
}
// the landing page shown: its title, its line, its icon (which of the tabs' icons: its shapes compared), its buttons shown
const landing = (page) => page.eval(async () => {
  const e = document.getElementById('task-empty');
  if (e.hidden || !e.getClientRects().length) return null;
  const { icons } = await import('/js/icons.js'), { DESIGN_ICON } = await import('/js/tasks.js');
  const shapes = (svg) => [...svg.querySelectorAll('*')].map((s) => `${s.localName}:${[...s.attributes].map((a) => `${a.name}=${a.value}`).sort().join(',')}`).join(';');
  const parse = (markup) => new DOMParser().parseFromString(__tt.html(markup), 'image/svg+xml').documentElement;
  const ICONS = { home: icons.mHome, pen: DESIGN_ICON, wave: icons.mWave, bolt: icons.mBolt, branch: icons.mCollab };
  const ico = Object.keys(ICONS).find((k) => shapes(parse(ICONS[k])) === shapes(e.querySelector('.ico svg')));
  return [e.querySelector('h2').textContent, e.querySelector('p').textContent, ico, [...e.querySelectorAll('button')].filter((b) => b.getClientRects().length).length];
});
const press = async (page, t, tab) => {
  await page.click(`#task-switch .task-btn[data-task="${t}"]`);
  await page.waitFor((p) => document.getElementById('left').dataset.page === p, [tab], { what: `${t}: the ${tab} tab` });
};
const language = async (page, l, sim) => {
  await page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
  await page.waitFor((s) => document.querySelector('#task-switch .task-btn[data-task="sim"] .lbl').textContent === s, [sim], { what: l });
};

const EN = {
  edit: ['Design', 'Open a source from the Design panel.', 'pen', 0],
  sim: ['Simulate', 'The project has no test bench yet: create one with the wizard, or choose a module to simulate with stimuli drawn in SSim.', 'wave', 0],
  impl: ['Implement', 'Run the implementation\'s processes from the Implementation panel.', 'bolt', 0],
  collab: ['Collaborate', 'Share the project, live or as a copy, or keep it in a Git repository, from the Collaboration panel.', 'branch', 0],
};
const PT = {
  edit: ['Projetar', 'Abra uma fonte no painel Projeto.', 'pen', 0],
  sim: ['Simular', 'O projeto ainda não tem bancada de teste: crie uma com o assistente, ou escolha um módulo para o simular com estímulos desenhados no SSim.', 'wave', 0],
  impl: ['Implementar', 'Execute os processos da implementação no painel Implementação.', 'bolt', 0],
  collab: ['Colaborar', 'Partilhe o projeto, em direto ou como cópia, ou guarde-o num repositório Git, no painel Colaboração.', 'branch', 0],
};
const TAB = { edit: 'design', sim: 'sim', impl: 'impl', collab: 'collab' };

uiTest('#8872 Tasks: each button of the task bar has its own landing page (Start, Design, Simulate, Implement, Collaborate), in English and Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Landing' });   // (no top module: Implement opens no Design Summary, no test bench)
  await tasksInterface(page);
  // no project: Start's
  assert.deepEqual(await landing(page), ['Start', 'Open or create a project.', 'home', 0]);
  await language(page, 'pt', 'Simular');
  assert.deepEqual(await landing(page), ['Início', 'Abra ou crie um projeto.', 'home', 0]);
  // a project, no document: the pressed button's (Implement's and Collaborate's Design's before #8872)
  await page.openProject('Landing');
  await page.waitFor(() => !document.querySelector('#task-switch .task-btn[data-task="impl"]').disabled && !document.querySelector('#left-tabs .tab[data-page="impl"]').hidden, [], { what: 'the task bar on' });
  for (const t of ['impl', 'collab', 'sim', 'edit']) {
    await press(page, t, TAB[t]);
    assert.deepEqual(await landing(page), PT[t], t);
  }
  await language(page, 'en', 'Simulate');
  for (const t of ['impl', 'collab', 'sim', 'edit']) {
    await press(page, t, TAB[t]);
    assert.deepEqual(await landing(page), EN[t], t);
  }
  // a tab chosen in the side panel itself: its page too (the Files tab, Design's)
  await page.leftTab('collab');
  assert.deepEqual(await landing(page), EN.collab);
  await page.leftTab('impl');
  assert.deepEqual(await landing(page), EN.impl);
  await page.leftTab('files');
  assert.deepEqual(await landing(page), EN.edit);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: { commit: 'abc1234', date: '2026-10-21 12:00' } });
