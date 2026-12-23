// UI: the Teaching tab of the Design pane's row (#3533, web/js/teaching-page.js), in both interfaces
// (SILINX_UI_INTERFACE), shown here as the development build shows it (#10119; a release: test/ui/teaching-hidden.test.js):
// its page's boxes, Labs and Exercises (Guided Labs…, Exercise…) and Class (#10119: Export Student Copy, Classroom
// Template…, Class Results…, of the project's exercise); (its Links and Sharing box gone, the
// Start page's sharing and git entries, #3699); the Start tab alone with no project but Collaboration (#4257, #4322, #4619), each command opening its dialog with one;
// the Start page's Teaching box gone (#3333); the tab on a narrow screen (the drawer's); in Portuguese; no warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { newExercise } from '../../core/grade-format.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

async function noWarnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]), ['']);
}
// the Teaching page as shown: its headings, its commands ("(disabled)" when they cannot be clicked)
const teach = (page) => page.eval(() => {
  const host = document.getElementById('teach-page');
  return { shown: host.getClientRects().length > 0, headings: [...host.querySelectorAll('.start-box h3')].map((e) => e.textContent),
    commands: [...host.querySelectorAll('.entry a')].map((a) => `${a.textContent}${getComputedStyle(a).pointerEvents === 'none' ? ' (disabled)' : ''}`) };
});
const commands = (off) => ['Guided Labs…', 'Exercise…', 'Export Student Copy', 'Classroom Template…', 'Class Results…'].map((c) => (off ? `${c} (disabled)` : c));

uiTest('#3533 #3699 #4257 #4322 the Teaching tab: the labs and the exercises (no Links and Sharing box), no Teaching tab with no project, each command opening its dialog; Portuguese', E, async (page) => {
  await page.eval(async () => { (await import('/core/teaching-tab.js')).setTeaching(true); (await import('/js/teaching-page.js')).showTeachingTab(); });   // (the development build's tab, #10119: shown here)
  await page.setViewport(1366, 768);
  await page.eval(() => window.SilinxApp.closeProject?.());
  // no project: the Start tab, and Collaboration's (#4257, #4322, #4619); no Teaching tab; the Start page with no Teaching box (#3333's, the tab's now)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#left-tabs .tab')].filter((t) => t.getClientRects().length).map((t) => t.dataset.page)), ['start', 'collab']);
  await page.leftTab('start');
  await page.waitFor(() => document.querySelector('#start-page .start-box h3'), [], { what: 'the Start page' });
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#start-page .start-box h3')].map((e) => e.textContent).filter((t) => t === 'Teaching')), []);
  // a project open: the tab last, after the Collaboration tab (#4215, #4577), its label and icon; its commands, each its dialog
  await makeProject(env, { name: 'TeachTab', template: 'gates-fpga' });
  await page.openProject('TeachTab');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#left-tabs .tab[data-page]')].map((t) => t.dataset.page).filter((p) => p !== 'procs')),
    ['start', 'design', 'sim', 'impl', 'files', 'collab', 'teaching']);
  assert.deepEqual(await page.eval(() => { const t = document.querySelector('#left-tabs .tab[data-page=teaching]'); return [t.querySelector('.tab-lbl').textContent, !!t.querySelector('.tab-ico svg')]; }), ['Teaching', true]);
  await page.leftTab('teaching');
  await page.waitFor(() => document.getElementById('teach-page').hasAttribute('data-project'), [], { what: 'the commands enabled' });
  assert.deepEqual(await teach(page), { shown: true, headings: ['Labs and Exercises', 'Class'], commands: commands(false) });
  assert.equal(await page.eval(() => document.querySelector('#left-tabs .tab.active').dataset.page), 'teaching');
  await page.click('#teach-page .entry a', { text: 'Guided Labs…' });
  await page.waitDialog('Guided Labs');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .lab-pick')?.dataset.lab), 'gates-first-steps');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  await page.click('#teach-page .entry a', { text: 'Exercise…' });
  await page.waitDialog('Exercise');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .dlg-buttons .btn')].map((b) => b.textContent.trim())), ['New Exercise', 'Cancel']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => document.querySelector('#teach-page .start-box h3')?.textContent === 'Laboratórios e Exercícios', [], { what: 'Portuguese' });
    assert.deepEqual(await teach(page), { shown: true, headings: ['Laboratórios e Exercícios', 'Turma'],
      commands: ['Laboratórios Guiados…', 'Exercício…', 'Exportar a Cópia do Aluno', 'Modelo do Classroom…', 'Resultados da Turma…'] });
    assert.equal(await page.eval(() => document.querySelector('#left-tabs .tab[data-page=teaching] .tab-lbl').textContent), 'Ensino');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  // the project closed: its commands disabled, the Start and Collaboration tabs alone again
  await page.eval(() => window.SilinxApp.closeProject?.());
  await page.waitFor(() => !document.getElementById('teach-page').hasAttribute('data-project'), [], { what: 'the commands disabled' });
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#left-tabs .tab')].filter((t) => t.getClientRects().length).map((t) => t.dataset.page)), ['start', 'collab']);
  await noWarnings(page);
});

// a narrow screen: the tab and its page in the drawer (the Silinx interface's Tasks layout docks the side panel)
uiTest('#3533 the Teaching tab on a narrow screen', E, async (page) => {
  await page.eval(async () => { (await import('/core/teaching-tab.js')).setTeaching(true); (await import('/js/teaching-page.js')).showTeachingTab(); });   // (the development build's tab, #10119: shown here)
  await makeProject(env, { name: 'TeachNarrow', template: 'gates-fpga' });
  await page.openProject('TeachNarrow');
  await page.setViewport(820, 1180);
  try {
    await page.leftTab('teaching');
    await page.waitFor(() => document.getElementById('teach-page').getClientRects().length > 0, [], { what: 'the Teaching page' });
    assert.deepEqual((await teach(page)).headings, ['Labs and Exercises', 'Class']);
    assert.ok((await teach(page)).commands.includes('Guided Labs…'), 'enabled with the project');
    // no sideways scroll, the page inside the window
    assert.ok(await page.eval(() => document.getElementById('teach-page').getBoundingClientRect().right <= innerWidth + 1 && document.documentElement.scrollWidth <= innerWidth));
  } finally {
    await page.setViewport(1366, 768);
  }
  await noWarnings(page);
});

// the class's tools on the project's exercise, by the exercise document's own functions; with no exercise, Exercise…'s dialog
uiTest('#10119 the Teaching tab\'s class tools: the project\'s exercise, one of several picked, none: the Exercise dialog', E, async (page) => {
  await page.eval(async () => { (await import('/core/teaching-tab.js')).setTeaching(true); (await import('/js/teaching-page.js')).showTeachingTab(); });
  await makeProject(env, { name: 'TeachClass', template: 'gates-fpga' });
  await page.openProject('TeachClass');
  await page.leftTab('teaching');
  await page.click('#teach-page .entry a', { text: 'Export Student Copy' });
  await page.waitDialog('Exercise');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  const exercise = (id) => {
    const ex = newExercise({ top: 'gates', ports: [{ name: 'a', dir: 'in', width: 1 }, { name: 'y', dir: 'out', width: 1 }] });
    ex.tests[0].vectors = 'a | y\n0 | 0\n';
    return { ...ex, id };
  };
  const put = (id) => page.eval(async (n, t) => (await import('/js/api.js')).api.writeFile('TeachClass', n, t), `${id}.exercise.json`, `${JSON.stringify(exercise(id), null, 2)}\n`);
  await put('first');
  await page.click('#teach-page .entry a', { text: 'Classroom Template…' });
  await page.waitDialog('Classroom Template');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  await page.click('#teach-page .entry a', { text: 'Class Results…' });
  await page.waitDialog('Class Results');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // two exercises: the one picked
  await put('second');
  await page.click('#teach-page .entry a', { text: 'Export Student Copy' });
  await page.waitDialog('Export Student Copy');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .ex-pick')].map((b) => b.dataset.file)), ['first.exercise.json', 'second.exercise.json']);
  await page.click('.dlg-overlay .ex-pick[data-file="second.exercise.json"]');
  await page.waitNoDialog();
  await page.waitFor(() => /second\.exercise\.json: the student's copy of second\.exercise\.json, its 1 visible test/.test(document.getElementById('console-log').textContent), [], { what: 'the copy saved' });
  await noWarnings(page);
});

// the row's tabs with Teaching: every tab inside the row and the active one's name whole, at the panel's least width, on a
// tablet in portrait and in Portuguese
uiTest('#10119 the Teaching tab fits the row: the panel at its default and least width, a tablet, a phone; Portuguese', E, async (page) => {
  await page.eval(async () => { (await import('/core/teaching-tab.js')).setTeaching(true); (await import('/js/teaching-page.js')).showTeachingTab(); });
  await makeProject(env, { name: 'TeachFit', template: 'gates-fpga' });
  await page.openProject('TeachFit');
  const row = () => page.eval(() => {
    const r = document.getElementById('left-tabs'), b = r.getBoundingClientRect(), ts = [...r.querySelectorAll('.tab')].filter((t) => t.getClientRects().length);
    const l = r.querySelector('.tab.active .tab-lbl');
    return { n: ts.length, inside: ts.every((t) => t.getBoundingClientRect().right <= b.right + 1 && t.getBoundingClientRect().left >= b.left - 1), over: r.scrollWidth - r.clientWidth, name: l.scrollWidth <= l.clientWidth + 1 };
  });
  const width = (w) => page.eval((x) => { const l = document.getElementById('left'); l.style.width = x ? `${x}px` : ''; }, w);
  try {
    for (const lang of ['en', 'pt']) {
      await page.eval(async (l) => (await import('/js/i18n.js')).setLanguage(l), lang);
      for (const [w, h, panel] of [[1366, 768, 0], [1366, 768, 180], [820, 1180, 0], [768, 1024, 0], [390, 844, 0]]) {
        await page.setViewport(w, h);
        await width(panel);
        for (const tab of ['impl', 'teaching', 'collab']) {
          await page.eval((t) => document.querySelector(`#left-tabs .tab[data-page=${t}]`).click(), tab);
          await new Promise((r) => setTimeout(r, 100));
          const m = await row();
          assert.deepEqual([m.n, m.inside, m.over <= 0], [6, true, true], `${lang} ${w}x${h} panel ${panel} ${tab}: ${JSON.stringify(m)}`);
          if (!panel) assert.ok(m.name, `${lang} ${w}x${h} ${tab}: its name whole`);
        }
      }
    }
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
    await width(0);
    await page.setViewport(1366, 768);
  }
  await noWarnings(page);
});
