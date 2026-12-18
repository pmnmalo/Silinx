// UI: the Tasks interface (#804, web/js/tasks.js, web/css/tasks.css), the Silinx one since #1149: the task
// switcher in the header (a tab bar at the bottom of a narrow screen), each task with its own arrangement
// and documents (the side panel and the messages folded or open, the last document in front), a task with
// no document offering its action, a maximized document; at a laptop's and a tablet's sizes, in English and
// Portuguese; its message centre (#798: the bottom panel's sources and filters, ISim's console and command
// line in it).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { rowItems, runRowItem } from './row-menu.js';
import { setupUi, uiTest, makeProject, chromeOnly, tick } from './harness.js';
import { tryOwnOnBench, boardArtOf, BENCH_DOC } from './try-device.js';
import { TEXTS, untranslated } from './i18n-check.js';
import { newDoc, normalizeDoc, symbolPins } from '../../core/schdoc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
// the Tasks interface is a development build's only, for now (#838): the tests run as one; FULL has its changes'
// list, so the header also has the Development menu (#707, #839)
const DEV = { commit: 'abc1234', date: '2026-10-21 12:00' };
const FULL = { ...DEV, since: '15.11.3', changes: [
  { issue: 804, type: 'feature', title: 'A third interface, Tasks', short: [], detail: ['**Tasks (#804):** the frame.'] },
  { issue: 839, type: 'bugfix', title: 'The Tasks header in Portuguese', short: [], detail: ['**The header (#839):** it fits.'] },
] };

// the page in the Tasks interface (kept, as View ▸ Interface keeps it), booted again
async function tasksInterface(page) {
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.booted({ startup: true });
}
// what is shown: displayed, with a size
const shown = (page, sel) => page.eval((s) => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0 && e.getBoundingClientRect().width > 0; }, sel);
// every document closed
async function closeAll(page) {
  await page.eval(async () => { for (const d of [...window.SilinxApp.S.docs]) await window.SilinxApp.closeDoc(d); });
  await page.waitFor(() => !window.SilinxApp.S.docs.length, [], { what: 'no document' });
}
// the current task, its arrangement and the tabs shown
const state = (page) => page.eval(() => {
  const d = document.documentElement.dataset;
  const vis = (e) => e.getClientRects().length > 0;
  return {
    task: d.task, side: d.side, console: d.console, max: d.max,
    ...(['impl', 'sim'].includes(document.getElementById('left')?.dataset.page) ? { page: document.getElementById('left').dataset.page } : {}),   // (the Implementation or Simulation tab in front, #8388, #8545)
    current: [...document.querySelectorAll('#task-switch .task-btn[aria-current="true"]')].map((b) => b.dataset.task),
    tabs: [...document.querySelectorAll('#doc-tabs > .tab')].filter(vis).map((t) => t.querySelector('.tlabel').textContent),
    empty: vis(document.getElementById('task-empty')),
  };
});
// the page does not scroll sideways, nor does the header or the toolbar overflow
const noOverflow = (page) => page.eval(() => ({
  page: document.documentElement.scrollWidth <= innerWidth,
  over: [...document.querySelectorAll('#topbar, #toolbar, #task-tabs')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.id),
}));
// no warnings: the page's console, the Warnings tab
async function noWarnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]), ['']);
}

// (#1149: the Tasks interface is the Silinx one)
uiTest('the Silinx interface: the task switcher in the header, the task\'s bar; remembered', E, async (page) => {
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.waitFor(() => window.Silinx?.startupChecked && document.querySelector('#start-page .start-box'), [], { what: 'app boot' });
  const L = await page.eval(() => ({
    ui: document.documentElement.dataset.ui,
    tasks: [...document.querySelectorAll('#task-switch .task-btn')].map((b) => b.textContent),
    bar: [...document.querySelectorAll('#task-bar [title]')].map((b) => b.title),
    view: [...document.querySelectorAll('#task-view [title]')].map((b) => b.title),
  }));
  assert.deepEqual(L, {
    ui: 'silinx', tasks: ['Design', 'Simulate', 'Implement', 'Collaborate'],   // (no Program: Implement's, #1172; no Emulate: Try it's, in Design, #8051; Implement and Collaborate Design's tabs, #8388)
    bar: ['Close'],   // (Close: a single document's, #854; Simulate's choices on its page, #1291; no action button, #1292)
    // (in the header, #1218; the Split button before Maximize, #1652, #1657)
    view: ['Show or hide the side panel', 'Show or hide the messages', 'Split the editor: two documents side by side, each side with its tabs', 'Maximize the document (double-click its tab)'],
  });
  assert.ok(await shown(page, '#task-switch'));
  assert.ok(!(await shown(page, '#task-tabs')), 'the bottom tab bar: on a narrow screen only');
  // with no project: Edit, every task's button off, its page Start's, with the Start page's icon, what to do, no button
  // (Check Design is under the tree, #1349; Start, #8388)
  assert.deepEqual(await state(page), { task: 'edit', side: 'open', console: 'open', max: 'off', current: ['edit'], tabs: [], empty: true });
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-switch .task-btn')].map((b) => b.disabled)), [true, true, true, true]);
  assert.deepEqual(await page.eval(async () => [document.querySelector('#task-empty h2').textContent, document.querySelector('#task-empty p').textContent, document.querySelector('#task-empty .m-step').getClientRects().length,
    document.querySelector('#task-empty .ico svg path')?.getAttribute('d') === new DOMParser().parseFromString((await import('/js/icons.js')).icons.mHome, 'image/svg+xml').querySelector('path').getAttribute('d')]), ['Start', 'Open or create a project.', 0, true]);
  // the theme menu
  assert.ok((await page.openMenu('View')).some((x) => x.label === 'Theme'));
  await page.closeMenus();
  // remembered: the page loads in the Tasks interface (set before the first paint)
  await page.reload();
  await page.waitFor(() => window.Silinx?.startupChecked, [], { what: 'app boot' });
  assert.deepEqual(await page.eval(() => [document.documentElement.dataset.ui, document.documentElement.dataset.layout]), ['silinx', 'tasks']);
  assert.deepEqual(await noOverflow(page), { page: true, over: [] });
  // (a project opened: the start-up checks' warnings, which depend on the computer, are cleared)
  await makeProject(env, { name: 'TasksMenu', template: 'gates-fpga' });
  await page.openProject('TasksMenu');
  await noWarnings(page);
}, { build: DEV });

uiTest('#8545 Tasks at 1366 × 768: one task, its side panel\'s tabs (Simulate\'s, Implement\'s), its documents together, maximize', E, async (page) => {
  await makeProject(env, { name: 'TasksLaptop', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksLaptop');
  await page.eval(() => window.SilinxApp.openFile('basys2/src/top.vhd'));
  await page.waitForSelector('.doc:not([hidden]) .cm-editor');
  let s = await state(page);
  assert.deepEqual([s.task, s.side, s.console, s.empty], ['edit', 'open', 'open', false]);
  assert.ok(s.tabs.includes('top.vhd'), s.tabs.join());
  assert.ok(await shown(page, '#hier') && await shown(page, '#console-body'));
  // Simulate (#8545: the side panel's Simulation tab, the Simulate task before): the test benches in the side panel, the editor
  // still in front, the messages shown (#1429)
  await page.click('#task-switch .task-btn[data-task="sim"]');
  s = await state(page);
  assert.deepEqual(s, { task: 'edit', page: 'sim', side: 'open', console: 'open', max: 'off', current: ['sim'], tabs: ['top.vhd'], empty: false });
  assert.ok(await shown(page, '.doc:not([hidden]) .cm-editor') && await shown(page, '#left-tabs') && await shown(page, '#task-sim-panel') && !(await shown(page, '#hier')));
  assert.ok(await shown(page, '#console-body') && await shown(page, '#console-tabs'));
  // a test bench clicked: its simulation in a tab of its own, beside the editor's
  await page.click('#task-sim-panel .task-sim-bench .row.sel');
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .isim'), [], { what: 'ISim', timeout: 30000 });
  s = await state(page);
  assert.deepEqual([s.task, s.page, s.empty], ['edit', 'sim', false]);
  assert.deepEqual(s.tabs, ['top.vhd', 'SSim (tb_top)'], 'its tab among the others (#1161, #8545)');
  assert.equal(await page.eval(() => window.Silinx.active.title), 'SSim (tb_top)', 'the test bench (#800)');
  // the side panel folded from the bar, open again
  await page.click('#task-view [data-act="side"]');
  assert.equal((await state(page)).side, 'folded');
  await page.click('#task-view [data-act="side"]');
  assert.equal((await state(page)).side, 'open');
  // Design: its Design tab, the documents as they are
  await page.click('#task-switch .task-btn[data-task="edit"]');
  s = await state(page);
  assert.deepEqual([s.task, s.page, s.side, s.console, s.current, s.tabs], ['edit', undefined, 'open', 'open', ['edit'], ['top.vhd', 'SSim (tb_top)']]);
  assert.ok(await shown(page, '#hier'));
  await page.eval(() => window.SilinxApp.openFile('basys2/src/top.vhd'));
  await page.waitFor(() => window.Silinx.active?.title === 'top.vhd', [], { what: 'the editor in front' });
  // Simulate again, the source in front: the simulation the tab shows brought to the front (as Implement its Design Summary)
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.waitFor(() => window.Silinx.active?.title === 'SSim (tb_top)', [], { what: 'the simulation brought to the front' });
  assert.equal((await state(page)).page, 'sim');
  // (a design source brought to the front: the Design tab, #8840; the tab as it was before)
  await page.eval(() => window.SilinxApp.openFile('basys2/src/top.vhd'));
  await page.waitFor(() => window.Silinx.active?.title === 'top.vhd', [], { what: 'the editor in front' });
  assert.equal((await state(page)).page, undefined, 'a design source brought to the front: the Design tab (#8840)');
  await page.click('#task-switch .task-btn[data-task="edit"]');
  // Design's Implementation tab (#8388: the Implement task before): its processes, its Design Summary brought forward (as
  // choosing Implement did, #1372; not opened with the project, #8388); its documents Design's, beside the editor: the
  // Design Summary, iMPACT (#1172: no Program task)
  await page.implementation();
  await page.waitFor(() => document.querySelector('#doc-tabs > .tab.active')?.textContent.includes('Design Summary'), [], { what: 'the Design Summary' });
  s = await state(page);
  assert.deepEqual([s.task, s.page, s.current, s.empty], ['edit', 'impl', ['impl'], false]);   // (its button Implement's, #8388)
  assert.ok(await shown(page, '#procs') && !(await shown(page, '#hier')), 'its processes, not the hierarchy');
  await page.eval(() => window.SilinxApp.openImpact());
  await page.waitFor(() => document.querySelector('#doc-tabs > .tab.active')?.textContent.includes('iMPACT'), [], { what: 'iMPACT' });
  s = await state(page);
  assert.deepEqual([s.task, s.page, s.tabs.filter((t) => !t.startsWith('SSim'))], ['edit', 'impl', ['top.vhd', 'Design Summary', 'iMPACT']]);
  // the editor brought to the front again: the task stays, the Design tab forward (#8840: the tab stayed before)
  await page.eval(() => window.SilinxApp.openFile('basys2/src/top.vhd'));
  await page.waitFor(() => window.Silinx.active?.title === 'top.vhd', [], { what: 'the editor in front' });
  assert.deepEqual([(await state(page)).task, (await state(page)).page], ['edit', undefined]);
  await page.leftTab('design');
  // maximize: the document's tab double-clicked (Edit's: a task with tabs); kept for its task; the bar's button gives the space back
  await page.click('#task-switch .task-btn[data-task="edit"]');
  const tab = await page.point('#doc-tabs > .tab.active');
  await page.mouse('mousePressed', tab.x, tab.y, { clickCount: 1 }); await page.mouse('mouseReleased', tab.x, tab.y, { clickCount: 1 });
  await page.mouse('mousePressed', tab.x, tab.y, { clickCount: 2 }); await page.mouse('mouseReleased', tab.x, tab.y, { clickCount: 2 });
  await page.waitFor(() => document.documentElement.dataset.max === 'on', [], { what: 'maximized' });
  assert.ok(!(await shown(page, '#left')) && !(await shown(page, '#console-wrap')));
  const ws = await page.eval(() => document.getElementById('workspace').getBoundingClientRect().width);
  assert.ok(ws >= 1366 - 2, `the document has the width: ${ws}`);
  // (a task bar's button shows the side panel on its tab, the document restored, as a folded panel's, #8388, #8545)
  await page.click('#task-switch .task-btn[data-task="edit"]');
  assert.deepEqual([(await state(page)).max, (await state(page)).side], ['off', 'open'], 'Design\'s');
  await page.click('#task-view [data-act="max"]');
  await page.waitFor(() => document.documentElement.dataset.max === 'on', [], { what: 'maximized again' });
  await page.click('#task-switch .task-btn[data-task="sim"]');
  assert.deepEqual([(await state(page)).max, (await state(page)).side, (await state(page)).page], ['off', 'open', 'sim']);
  assert.ok(await shown(page, '#left'));
  // the messages folded and open again from the bar
  assert.equal((await state(page)).console, 'open');
  await page.click('#task-view [data-act="console"]');
  assert.equal((await state(page)).console, 'folded');
  await page.click('#task-view [data-act="console"]');
  assert.equal((await state(page)).console, 'open');
  assert.ok(await shown(page, '#console-body'));
  // kept per viewer, and after a reload
  const kept = await page.eval(() => JSON.parse(localStorage.getItem('silinx.tasks')));
  assert.deepEqual([kept.task, Object.keys(kept.tasks)], ['edit', ['edit']]);
  assert.deepEqual([kept.tasks.edit.side, kept.tasks.edit.console, kept.tasks.edit.max], [true, true, false]);
  assert.equal(kept.tasks.edit.doc, 'isim:tb_top');   // (Simulate's last press: the simulation in front, #8545)
  assert.deepEqual(await noOverflow(page), { page: true, over: [] });
  await noWarnings(page);
}, { build: DEV });

uiTest('Tasks on a tablet: the tab bar at the bottom in portrait, the header\'s switcher in landscape; the side panel docked (#1463)', E, async (page) => {
  await makeProject(env, { name: 'TasksTablet', template: 'gates-fpga' });
  await page.setViewport(820, 1180);
  await tasksInterface(page);
  await page.openProject('TasksTablet');
  assert.ok(await shown(page, '#task-tabs') && !(await shown(page, '#task-switch')));
  const bar = await page.eval(() => {
    const r = document.getElementById('task-tabs').getBoundingClientRect();
    return { bottom: Math.round(innerHeight - r.bottom), buttons: [...document.querySelectorAll('#task-tabs .task-btn')].map((b) => Math.round(b.getBoundingClientRect().height)) };
  });
  assert.ok(bar.bottom <= 30, `at the bottom (above the status bar): ${bar.bottom}`);
  assert.ok(bar.buttons.every((hgt) => hgt >= 44), `touch targets: ${bar.buttons}`);
  // the side panel docked beside the document (#1463): Design's hierarchy shown, a document opened beside it, at most 45 %
  // of the window
  const docked = () => page.eval(() => {
    const l = document.getElementById('left').getBoundingClientRect(), w = document.getElementById('workspace').getBoundingClientRect();
    return { side: document.documentElement.dataset.side, hier: document.getElementById('hier').getClientRects().length > 0, beside: w.left >= l.right - 1,
      share: l.width > 200 && l.width <= innerWidth * 0.45 + 1,
      pressed: document.querySelector('#task-view [data-act="side"]').getAttribute('aria-pressed') };
  });
  await page.waitFor(() => document.getElementById('hier').getClientRects().length > 0, [], { what: 'the Design hierarchy' });
  assert.deepEqual(await docked(), { side: 'open', hier: true, beside: true, share: true, pressed: 'true' });
  await page.dblclick('#hier .row .lbl', { text: 'gates' });
  await page.waitFor(() => document.querySelector('#doc-tabs > .tab.active')?.textContent.includes('gates.sch'), [], { what: 'the schematic opened' });
  assert.deepEqual(await docked(), { side: 'open', hier: true, beside: true, share: true, pressed: 'true' });
  // Design's Implementation tab (#8388: the Implement task before): its Processes docked as well
  await page.implementation();
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-tabs .task-btn[aria-current="true"]')].map((b) => b.dataset.task)), ['impl']);   // (Implement pressed, #8388)
  assert.ok(await shown(page, '#procs'));
  // the bar's side button folds it (the document from the window's left edge) and opens it again
  await page.click('#task-view [data-act="side"]');
  await page.waitFor(() => document.documentElement.dataset.side === 'folded', [], { what: 'folded' });
  assert.ok(!(await shown(page, '#left')) && await page.eval(() => document.getElementById('workspace').getBoundingClientRect().left) < 4);
  await page.click('#task-view [data-act="side"]');
  await page.waitFor(() => document.documentElement.dataset.side === 'open', [], { what: 'open again' });
  assert.ok(await shown(page, '#procs'));
  assert.deepEqual(await noOverflow(page), { page: true, over: [] });
  // landscape: the header's switcher, no tab bar
  await page.setViewport(1180, 820);
  await page.waitFor(() => document.getElementById('task-switch').getClientRects().length > 0, [], { what: 'the header switcher' });
  assert.ok(!(await shown(page, '#task-tabs')));
  assert.deepEqual(await noOverflow(page), { page: true, over: [] });
  await noWarnings(page);
}, { build: DEV });

uiTest('Tasks in Portuguese: the switcher, the task\'s bar and its page translated; the header fits at 1180 and 1280 px', E, async (page) => {
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.eval(TEXTS);
  const texts = () => page.eval(() => ['task-switch', 'task-bar', 'task-empty', 'mc-filters', 'mc-cmd'].flatMap((id) => window.__uiTexts(document.getElementById(id))));
  const en = await texts();
  // the console's filters: no Try it tab, its lines Design's (#8386; Emulation's before #7925, then Try it's own)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#mc-filters .filt')].map((b) => b.textContent)),
    ['All', 'Design', 'Simulation', 'Implementation']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('#task-switch .task-btn[data-task="sim"] .lbl').textContent === 'Simular', [], { what: 'Portuguese' });
  const pt = await texts();
  assert.deepEqual(untranslated(en, pt), [], 'the Design task too: Projetar, its text and its tooltip (#4953)');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-switch .lbl')].map((l) => l.textContent)), ['Projetar', 'Simular', 'Implementar', 'Colaborar']);   // (Projetar: not "Projeto", the Design pane's, #4953; no Emular, #8051; Implementar and Colaborar Design's tabs, #8388)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-switch .task-btn')].map((b) => b.title)), ['Projetar', 'Simular', 'Implementar', 'Colaborar'], 'the tooltips');
  assert.equal(await page.eval(() => document.querySelector('#task-empty h2').textContent), 'Início', 'no project: the page Start\'s (#8388)');
  assert.equal(await page.eval(() => document.querySelector('#task-empty p').textContent), 'Abra ou crie um projeto.');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#mc-filters .filt')].map((b) => b.textContent)),
    ['Todas', 'Projeto', 'Simulação', 'Implementação']);   // (the console's filter: Projeto, not the task, #4716; no Try it tab, #8386)
  // the longer labels (the menus too) fit the header: a laptop, a tablet in landscape (the switcher's labels giving
  // way once the header has measured itself, #839)
  for (const [w, hgt] of [[1280, 800], [1180, 820], [1025, 768]]) {
    await page.setViewport(w, hgt);
    await page.waitFor(() => { const t = document.getElementById('topbar'); return t.scrollWidth <= t.clientWidth; }, [], { what: `the header fits at ${w} px`, timeout: 3000 });
    assert.deepEqual(await noOverflow(page), { page: true, over: [] }, `${w} px`);
  }
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await makeProject(env, { name: 'TasksPt', template: 'gates-fpga' });
  await page.openProject('TasksPt');
  await noWarnings(page);
}, { build: DEV });

// #839: a development build's header has the Development menu too; in Portuguese the switcher's labels give way
// (the other tasks' first) so that the header fits; with room, every label again
uiTest('#839 Tasks in a development build: with the Development menu, in Portuguese at 1280 × 800, the header fits', E, async (page) => {
  await page.setViewport(1440, 900);
  await tasksInterface(page);
  await page.waitFor(() => window.SilinxApp.S.menus.some((m) => m.label === 'Development'), [], { what: 'the Development menu' });
  const fit = () => page.eval(() => {
    const sw = document.getElementById('task-switch'), top = document.getElementById('topbar').getBoundingClientRect();
    const btns = [...sw.querySelectorAll('.task-btn')];
    return {
      fit: document.getElementById('topbar').dataset.fit,
      labels: btns.filter((b) => b.querySelector('.lbl').getClientRects().length).map((b) => b.dataset.task),
      inside: btns.every((b) => { const r = b.getBoundingClientRect(); return r.left >= top.left && r.right <= top.right; }),
    };
  });
  // English, a lab desktop's width: every label
  assert.deepEqual(await fit(page), { fit: '', labels: ['edit', 'sim', 'impl', 'collab'], inside: true });
  assert.deepEqual(await noOverflow(page), { page: true, over: [] });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.documentElement.lang === 'pt', [], { what: 'Portuguese' });
  for (const [w, hgt] of [[1440, 900], [1366, 768], [1280, 800], [1180, 820], [1025, 768]]) {
    await page.setViewport(w, hgt);
    await page.waitFor(() => { const t = document.getElementById('topbar'); return t.scrollWidth <= t.clientWidth; }, [], { what: `the header fits at ${w} px`, timeout: 3000 });
    const f = await fit(page);
    assert.ok(f.inside, `${w} px: every task inside the header`);
    // (the current task's label down to a tablet in landscape; at the narrowest width the current label at most, or icons
    // with their tips: with no project chip, #1042, the current label may still fit)
    if (w >= 1180) assert.ok(f.labels.includes('edit'), `${w} px: the current task's label`);
    // (#1217: with no Project, Process and Tools menus every label may fit there too)
    else assert.ok((f.fit === '' && f.labels.length === 4) || (['current', 'icons', 'tight'].includes(f.fit) && f.labels.length <= 1), `${w} px: every label, or the current label at most (${f.fit}; how short the header is depends on the system's fonts)`);
    assert.deepEqual(await noOverflow(page), { page: true, over: [] }, `${w} px`);
  }
  // narrower: the other tasks' labels give way; their names in their tips (the width it happens at depends on the
  // header's other parts: with no project chip, #1042, below 1280 px; looked for between 1280 and 1025 px)
  let current = 0;
  for (const w of [1280, 1240, 1200, 1160, 1120, 1080, 1040]) {
    await page.setViewport(w, 800);
    await page.waitFor(() => { const t = document.getElementById('topbar'); return t.scrollWidth <= t.clientWidth; }, [], { what: `the header fits at ${w} px`, timeout: 3000 });
    if ((await fit(page)).fit === 'current') { current = w; break; }
  }
  // (#1217: with no Project, Process and Tools menus every label may fit down to the narrow layout: none then; the labels
  // as the header's fit is when read: at the width it changes, the header's own width settling late may take it back,
  // #3716)
  const last = await fit(page);
  if (current && last.fit === 'current') assert.deepEqual(last.labels, ['edit']);
  else assert.deepEqual(last.labels, ['edit', 'sim', 'impl', 'collab'], current ? `back to every label at ${current} px` : 'every label down to 1040 px');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-switch .task-btn')].map((b) => b.title)), ['Projetar', 'Simular', 'Implementar', 'Colaborar']);
  // with room again (a lab desktop): every label
  await page.setViewport(1920, 1080);
  await page.waitFor(() => document.getElementById('topbar').dataset.fit === '', [], { what: 'every label' });
  assert.deepEqual((await fit(page)).labels, ['edit', 'sim', 'impl', 'collab']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await makeProject(env, { name: 'TasksDev', template: 'gates-fpga' });
  await page.openProject('TasksDev');
  await noWarnings(page);
}, { build: FULL });

// #854: Try it (the Board Emulator's until #8051 phase 6) has one document (a new one replaces the old; Simulate its tabs,
// #1161; iMPACT Implement's, #1172); its tab, Design's since the Emulate task went (#8051), beside the sources', no document's title in the task's bar
// (#1426); Edit keeps its tabs
const docInfo = (page) => page.eval(() => {
  const vis = (e) => !!e && e.getClientRects().length > 0;
  const i = document.getElementById('task-doc');
  return { tabs: vis(document.getElementById('doc-tabs')), info: vis(i) ? [...i.querySelectorAll('span')].filter(vis).map((x) => x.textContent) : null };
});
uiTest('#854 #1161 #1426 #8051 Tasks: Try it in its tab in Design, no title in the task\'s bar; Simulate its tabs', E, async (page) => {
  await makeProject(env, { name: 'TasksSingle', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksSingle');
  await page.eval(() => window.SilinxApp.openFile('basys2/src/top.vhd'));
  await page.waitForSelector('.doc:not([hidden]) .cm-editor');
  assert.deepEqual(await docInfo(page), { tabs: true, info: null }, 'Edit keeps its tabs, even with one file');
  // Simulate (#8545: the side panel's Simulation tab): the source's tab still there; ISim in its tab beside it (several
  // simulations may be open, #1161)
  await page.click('#task-switch .task-btn[data-task="sim"]');
  assert.deepEqual(await docInfo(page), { tabs: true, info: null });
  await page.click('#task-sim-panel .task-sim-bench .row.sel');
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .isim'), [], { what: 'ISim', timeout: 30000 });
  assert.deepEqual(await docInfo(page), { tabs: true, info: null });
  // Try it, RTL, on the bench's drawing (#8503): Design in front, its tab beside the source's
  await tryOwnOnBench(page);
  await page.waitConsole(/^Try it: top on its board$/m, { timeout: 30000 });
  assert.equal((await state(page)).task, 'edit');
  assert.deepEqual(await docInfo(page), { tabs: true, info: null });
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#doc-tabs > .tab')].filter((t) => t.getClientRects().length).map((t) => t.textContent)), ['VHDtop.vhd✕', 'SSim (tb_top)✕', 'bench.circ.json✕']);   // (the source's tab its language's badge first)
  // its tab's close: the drawing closes, its Try it stopped, the document opened before it in front (the simulation, #8545),
  // its tabs
  await page.click('#doc-tabs > .tab.active .tclose');
  await page.waitFor((d) => !window.SilinxApp.findDoc(d), [BENCH_DOC], { what: 'Try it closed' });
  assert.deepEqual(await docInfo(page), { tabs: true, info: null });
  assert.ok(await shown(page, '.doc:not([hidden]) .isim'));
  await noWarnings(page);
}, { build: DEV });

// #799: Edit's Design pane is one tree, no views: the design, then the constraints; the test benches are Simulate's
// (its Simulation and Instances, #1161); Check checks the selected module
// the task's action, as its design-flow button runs it (no button in the task's bar: #1292)
const STEP = { edit: 'check', sim: 'simulate', impl: 'implement' };
// (Design's Implementation tab in front, #8388: Implement's, the Implement task's before)
const taskAction = (page) => page.eval((m) => document.querySelector(`#toolbar .m-step[data-step="${m[document.getElementById('left').dataset.page === 'impl' ? 'impl' : document.documentElement.dataset.task]}"]`).click(), STEP);
const hierRows = (page) => page.eval(() => [...document.querySelectorAll('#hier .row')].filter((r) => r.getClientRects().length)
  .map((r) => [r.querySelector('.lbl').textContent, ...[...r.querySelectorAll('.badge')].map((b) => b.textContent)].join(' ')));
uiTest('#799 Tasks ▸ Edit: one design tree (the design, its constraints file last: #8069), no views; Check of the selected module', E, async (page) => {
  await makeProject(env, { name: 'TasksTree', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksTree');
  await page.click('#task-switch .task-btn[data-task="edit"]');
  assert.ok(!(await shown(page, '#proc-panel')), 'no Processes');
  const rows = await hierRows(page);
  const at = (label) => rows.findIndex((r) => r === label || r.startsWith(`${label} `));
  // the design first (its top, its modules with their drawings' badges), then the groups
  assert.ok(at('TasksTree') === 0 && at('Basys2') === 1 && at('top') === 2, rows.join(' | '));
  assert.ok(rows.includes('u_speed : speed_ctrl ASM VHDL-2008'), 'a drawing\'s badge first, its HDL last');
  assert.ok(at('Test Benches') === -1 && at('tb_top') === -1, rows.join(' | '));   // (Simulate's, #1161)
  // (no Constraints folder, #1250; its constraints file no row, its top's [I/O Pins] instead, #8302)
  assert.ok(at('Constraints') === -1 && !rows.some((r) => /\.ucf\b/.test(r)), rows.join(' | '));
  // Check of the selected module, no error
  await page.treeRow('#hier', 'top', { exact: true });
  await taskAction(page);
  await page.waitConsole(/Process "Check Syntax" completed successfully(?! with)/);
  assert.equal(await page.eval(() => document.getElementById('err-count').textContent), '');
  await noWarnings(page);
}, { build: DEV });

// #991: a task's dot is explained by its button's tooltip (the task and its state), in English and Portuguese
uiTest('#991 Tasks: a task\'s dot explained by its button\'s tooltip; in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TasksDot', template: 'gates-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksDot');
  const tip = (t) => page.eval((x) => document.querySelector(`#task-switch .task-btn[data-task="${x}"]`).title, t);
  assert.equal(await tip('edit'), 'Design');
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.treeRow('#hier', 'gates', { exact: true });
  await taskAction(page);
  await page.waitConsole(/Process "Check Syntax" completed successfully(?! with)/);
  await page.waitFor(() => document.querySelector('#task-switch .task-btn[data-task="edit"] .task-dot').dataset.state === 'ok', [], { what: 'Edit\'s dot' });
  assert.equal(await tip('edit'), 'Design — done, no warnings');
  assert.equal(await tip('sim'), 'Simulate', 'no dot: the task\'s name');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('#task-switch .task-btn[data-task="edit"]').title === 'Projetar — concluído, sem avisos', [], { what: 'Portuguese' });
  assert.equal(await tip('sim'), 'Simular');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await noWarnings(page);
}, { build: DEV });

// #993: in the Tasks interface a schematic's Check writes its errors and warnings in the console below (the Design
// source), each line showing its item in the drawing, the editor having no panel of its own (#2805)
uiTest('#993 #2805 Check Schematic\'s errors and warnings in the console, under Design; no panel in the editor', E, async (page) => {
  // (two inverters' outputs on one net: an error)
  const doc = newDoc('bad', 'vhdl');
  doc.symbols.push({ id: 'S1', type: 'inv', x: 200, y: 100, rot: 0, mirror: false, name: 'U1', params: {} }, { id: 'S2', type: 'inv', x: 200, y: 200, rot: 0, mirror: false, name: 'U2', params: {} });
  const pins = doc.symbols.map((s) => symbolPins(normalizeDoc({ ...doc, symbols: [s] }).symbols[0]));
  const o1 = pins[0].find((p) => p.name === 'O'), o2 = pins[1].find((p) => p.name === 'O');
  doc.wires.push({ id: 'W1', points: [{ x: o1.x, y: o1.y }, { x: o1.x + 30, y: o1.y }, { x: o1.x + 30, y: o2.y }, { x: o2.x, y: o2.y }] });
  await makeProject(env, { name: 'TasksCheck', files: { 'xc3s250e/src/bad.sch.json': JSON.stringify(doc) } });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksCheck');
  await page.eval(() => window.SilinxApp.openSch('xc3s250e/src/bad.sch.json'));
  const ED = '.doc:not([hidden]) .sch-editor';
  await page.waitFor((sel) => document.querySelector(`${sel} .se-btn[data-act=check]`), [ED], { what: 'the schematic' });
  // (the messages folded first: the Check opens them)
  if (await page.eval(() => document.documentElement.dataset.console === 'open')) await page.click('#task-view [data-act="console"]');
  await page.click(`${ED} .se-btn[data-act=check]`);
  await page.waitConsole(/Process "Check Schematic" failed/);
  assert.equal(await page.eval(() => document.documentElement.dataset.console), 'open');
  assert.equal(await page.eval((sel) => document.querySelector(`${sel} .se-diags`), ED), null, 'no panel in the editor');
  // (its error brings the Errors tab forward, #2733: the Console's lines)
  await page.waitFor(() => document.querySelector('#console-tabs .tab.active').dataset.page === 'errors', [], { what: 'the Errors tab in front' });
  await page.click('#console-tabs .tab[data-page=console]');
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.getClientRects().length).map((l) => [l.dataset.src, l.textContent, l.classList.contains('mc-link')]));
  const at = lines.findIndex(([, t]) => t === 'Started : "Check Schematic" of bad.');
  assert.ok(at >= 0, JSON.stringify(lines));
  const err = lines.slice(at).find(([, t]) => /^ERROR: .*2 drivers/.test(t));
  assert.deepEqual(err && [err[0], err[2]], ['check', true], JSON.stringify(lines));
  // (every message a link to its item, #2805)
  const msgs = lines.slice(at).filter(([, t]) => /^(ERROR|WARNING): /.test(t));
  assert.ok(msgs.length > 1 && msgs.every(([, , link]) => link), JSON.stringify(lines));
  // (in the Errors tab: the error, not the process's result)
  await page.waitFor(() => document.getElementById('err-count').textContent === '(1)', [], { what: 'the Errors tab' });
  // the Design filter (#994) in front, the line's tooltip; a click shows its item (no error)
  assert.equal(await page.eval(() => document.querySelector('#mc-filters .filt[aria-pressed="true"]').textContent), 'Design');
  assert.equal(await page.eval(() => document.querySelector('#console-log .ln.mc-link').title), 'Show it in the drawing');
  await page.eval(() => document.querySelector('#console-log .ln.mc-link').click());
  // (the error's: its gate selected)
  await page.eval(() => [...document.querySelectorAll('#console-log .ln.mc-link')].filter((l) => /^ERROR: /.test(l.textContent)).at(-1).click());
  await page.waitFor((sel) => document.querySelector(`${sel} svg .sym.sel`), [ED], { what: 'its gate selected' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('#console-log .ln.mc-link').title === 'Mostrar no desenho', [], { what: 'Portuguese' });
  assert.equal(await page.eval(() => document.querySelector('#mc-filters .filt[data-src="check"]').textContent), 'Projeto');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
}, { build: DEV });

// #1042: no project chip in the header, in any interface (a project is opened from File and the Start page, its
// name is in Design)
uiTest('#1042 no project chip in the header', E, async (page) => {
  await makeProject(env, { name: 'TasksChip', template: 'gates-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksChip');
  await page.waitFor(() => document.documentElement.dataset.layout === 'tasks', [], { what: 'the Silinx interface' });
  assert.equal(await page.eval(() => document.getElementById('title-project')), null);
  assert.doesNotMatch(await page.eval(() => document.getElementById('titlebar').innerText), /TasksChip/);
  await noWarnings(page);
}, { build: DEV });

// #800: Simulate gives the waves the screen (ISim's title bar is the task's; its Instances and Objects the task's
// side panel, folded at first; no Design pane) and runs the test bench whatever is selected, the model chosen
uiTest('#800 Tasks ▸ Simulate: the waves get the screen; Simulate runs the test bench, the model in the task\'s bar', E, async (page) => {
  await makeProject(env, { name: 'TasksSim', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksSim');
  // a design module selected in Edit: Simulate still runs the test bench
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.treeRow('#hier', 'top', { exact: true });
  await page.click('#task-switch .task-btn[data-task="sim"]');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-model option')].map((o) => [o.value, o.textContent])),
    [['?', 'Select simulation model...'], ['', 'Behavioral'], ['postsynth', 'Post-Synthesis'], ['posttrans', 'Post-Translate'], ['postmap', 'Post-Map'], ['postpar', 'Post-Place & Route']]);
  // (a test bench: the side panel's rows, the choices not shown, #1378)
  assert.ok(await shown(page, '#task-sim-panel .task-sim-bench') && !(await shown(page, '#task-model')));
  await page.click('#task-sim-panel .task-sim-bench .row.sel');
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .isim .isim-wavewin'), [], { what: 'ISim', timeout: 30000 });
  await page.waitFor(() => window.Silinx.active?.title === 'SSim (tb_top)', [], { what: 'the test bench simulated' });
  // no ISim title bar; its Instances and Objects in the side panel's Simulation tab (#1408, #8545), not the Design pane
  assert.ok(!(await shown(page, '.doc:not([hidden]) .isim-title')) && await shown(page, '#task-sim-host .isim-left'));
  assert.ok(await shown(page, '#left-tabs') && !(await shown(page, '#hier')) && !(await shown(page, '.doc:not([hidden]) .isim-left')));
  // the side panel folded: the waves get the screen
  await page.click('#task-view [data-act="side"]');
  await page.waitFor(() => !document.querySelector('#task-sim-host .isim-left')?.getClientRects().length, [], { what: 'folded' });
  const W = await page.eval(() => {
    const w = document.querySelector('.doc:not([hidden]) .isim-wavewin').getBoundingClientRect(), ws = document.getElementById('workspace').getBoundingClientRect();
    return { width: Math.round(w.width), ws: Math.round(ws.width), height: Math.round(w.height) };
  });
  assert.ok(W.width >= W.ws - 4, `the wave window has the workspace's width: ${JSON.stringify(W)}`);
  assert.ok(W.height >= 0.55 * 768, `and most of the height: ${JSON.stringify(W)}`);
  // the side panel: ISim's Instances and Objects (not the Design pane)
  await page.click('#task-view [data-act="side"]');
  await page.waitFor(() => document.querySelector('#task-sim-host .isim-left')?.getClientRects().length > 0, [], { what: 'Instances and Objects' });
  assert.ok(!(await shown(page, '#hier')));
  // not on the other tabs
  await page.click('#task-switch .task-btn[data-task="edit"]');
  assert.ok(!(await shown(page, '#task-model')) && !(await shown(page, '#task-sim-host .isim-left')) && await shown(page, '#hier'));
  // in Portuguese: the models
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelectorAll('#task-model option')[1].textContent === 'Comportamental', [], { what: 'Portuguese' });
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-model option')].map((o) => o.textContent)),
    ['Selecione o modelo de simulação...', 'Comportamental', 'Pós-Síntese', 'Pós-Translate', 'Pós-Map', 'Pós-Place & Route']);
  assert.equal(await page.eval(() => document.getElementById('task-model').title), 'O modelo a simular');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // a tablet in portrait: the same (the side button folds the side panel, ISim's columns with it)
  await page.setViewport(820, 1180);
  await page.click('#task-view [data-act="side"]');
  await page.waitFor(() => !document.querySelector('#task-sim-host .isim-left')?.getClientRects().length, [], { what: 'the columns folded' });
  const P = await page.eval(() => [Math.round(document.querySelector('.doc:not([hidden]) .isim-wavewin').getBoundingClientRect().width), Math.round(document.getElementById('workspace').getBoundingClientRect().width)]);
  assert.ok(P[0] >= P[1] - 4, `portrait: the waves have the width: ${P}`);
  assert.deepEqual(await noOverflow(page), { page: true, over: [] });
  await page.setViewport(1366, 768);
  await noWarnings(page);
}, { build: DEV });

// #801: Try it gives the board the screen: on the bench's drawing (#8503; the System Emulator's view's before, the Board
// Emulator's until #8051 phase 6), zoomed to fit (at its start, #8459; by Zoom to Fit after a window's change, the view the
// viewer's), its switches and buttons inside the canvas, under the pointer, the page not scrolling; its FPGA's box (its
// Watch) in the Try it panel below the board; in Design since the Emulate task went (#8051), beside the Design pane
const benchBoard = (page, sel) => page.eval((s) => {
  const art = document.querySelector(s), wr = art.closest('.asm-canvas-wrap').getBoundingClientRect(), ar = art.getBoundingClientRect();
  const ctrls = [...art.querySelectorAll('[data-input="bd-sw"], [data-input="bd-btn"], [data-input="bd-power"]')];
  // (inside the canvas, the Try it panel not over them, and what is at a control's centre is that control)
  const unaimed = ctrls.filter((c) => { const r = c.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return !(r.top >= wr.top && r.left >= wr.left && r.bottom <= wr.bottom && r.right <= wr.right) || !c.contains(document.elementFromPoint(x, y)); }).map((c) => c.dataset.part);
  const where = (el) => { if (!el?.getClientRects().length) return 'none'; const r = el.getBoundingClientRect(); return r.top >= ar.bottom - 1 && r.top >= wr.bottom - 1 ? 'below' : 'over'; };
  const panel = document.querySelector('.doc:not([hidden]) .circ-simbar');
  return { width: Math.round(ar.width), controls: ctrls.length, unaimed, watch: where(panel.querySelector('.sysemu-fpga .emu-watch')), vga: where(panel.querySelector('.sysemu-fpga .emu-vga')),
    scrollsAcross: document.documentElement.scrollWidth > innerWidth + 1 || panel.querySelector('.try-body').scrollWidth > panel.querySelector('.try-body').clientWidth + 1 };
}, sel);
// (the window changed: its zoom to fit, the main toolbar's Zoom to Fit's)
const fitNow = (page) => page.eval(() => { window.Silinx.active.circuitEditor.fit(); return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); });
uiTest('#801 #8051 #8503 Tasks: Try it in Design: the board fits, its switches and buttons on screen; its Watch in the Try it panel below the board', E, async (page) => {
  await makeProject(env, { name: 'TasksEmu', template: 'blinky-fpga' });
  await page.setViewport(1680, 1050);   // (a laptop: the side panel beside the drawing)
  await tasksInterface(page);
  await page.openProject('TasksEmu');
  const sel = await boardArtOf(page, await tryOwnOnBench(page));
  assert.ok((await state(page)).task === 'edit' && await shown(page, '#hier'), 'in Design, beside the Design pane (#8051)');
  // its Watch, shown at first (#1020), in its FPGA's box below the board
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .circ-simbar .sysemu-fpga .emu-watch')?.getClientRects().length > 0, [], { what: 'Watch' });
  let f = await benchBoard(page, sel);
  assert.ok(f.controls >= 12 && !f.unaimed.length && f.watch === 'below' && !f.scrollsAcross, JSON.stringify(f));
  const laptop = f.width;
  // a tablet in portrait: Design's side panel folded for the board (#5299, #8511); the board fitted to it
  await page.setViewport(820, 1180);
  await page.waitFor(() => document.documentElement.dataset.side === 'folded', [], { what: 'the side panel folded for the board' });
  await fitNow(page);
  f = await benchBoard(page, sel);
  assert.ok(!f.unaimed.length && f.watch === 'below' && !f.scrollsAcross, JSON.stringify(f));
  assert.deepEqual(await noOverflow(page), { page: true, over: [] });
  // a lab desktop, the side panel folded: a larger board
  await page.setViewport(1920, 1080);
  await page.click('#task-view [data-act="side"]');
  await page.waitFor(() => document.documentElement.dataset.side === 'folded', [], { what: 'folded' });
  await fitNow(page);
  f = await benchBoard(page, sel);
  assert.ok(f.width > laptop && !f.unaimed.length && f.watch === 'below', JSON.stringify({ ...f, laptop }));
  await noWarnings(page);
}, { build: DEV });

// #1021, #1999: the board fits the window (Zoom to Fit's, the view the viewer's otherwise, #8459), its VGA monitor below it
// (in its FPGA's box, in the Try it panel: on the bench's drawing since #8503, web/js/bench-emu-fpga.js), the page never
// scrolling across; its Watch below it too; Design's side panel folded for it on a narrow window (a tablet, #5299, #8511);
// a laptop, a tablet in landscape and in portrait
uiTest('#1021 #1999 #8051 #8503 Tasks: Try it in Design: the board fits the window, its VGA monitor below it in the Try it panel', E, async (page) => {
  await makeProject(env, { name: 'TasksWrap', template: 'vga-fpga' });
  await page.setViewport(1280, 800);
  await tasksInterface(page);
  await page.openProject('TasksWrap');
  const sel = await boardArtOf(page, await tryOwnOnBench(page));   // (in Design, #8051)
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .circ-simbar .emu-vga'), [], { what: 'the VGA monitor' });
  const at = async (w, hgt) => { await page.setViewport(w, hgt); await fitNow(page); return benchBoard(page, sel); };
  const fits = (L, what) => assert.ok(!L.unaimed.length && L.vga === 'below' && L.watch === 'below' && !L.scrollsAcross, `${what}: ${JSON.stringify(L)}`);
  fits(await at(1680, 1050), 'a laptop');
  fits(await at(1280, 800), 'a smaller laptop');
  // a tablet in landscape: the Design pane docked (#1418) beside the drawing (1024 px: not narrow)
  fits(await at(1024, 768), 'a tablet in landscape');
  assert.equal(await page.eval(() => document.getElementById('hier').getClientRects().length > 0), true, 'docked');
  // a tablet in portrait (Design's side panel folded for the board, its room, #5299, #8511)
  const L = await at(768, 1024);
  assert.equal(await page.eval(() => document.documentElement.dataset.side), 'folded', 'folded for the board');
  fits(L, 'a tablet in portrait');
  assert.deepEqual(await noOverflow(page), { page: true, over: [] });
  await noWarnings(page);
}, { build: DEV });

// #3920 (was #1022's place below the board): Try it's status (t = …, its load: "1 device: emulation at …× real time") in its
// status line, its last line, the design editors' (.doc-status): on the bench's drawing (#8503), after its counts; each FPGA's
// model in its FPGA's box ("Model: Behavioral (RTL)"); in Portuguese. (The old view's said its model and zoom there too, and
// the board's line below the board: the bench's clock is said once in the console, #8496; its zoom the zoom tools', the
// circuit editor's)
const emuStatus = (page) => page.eval(() => {
  const ed = document.querySelector('.doc:not([hidden]) .circuit-editor'), line = ed.querySelector(':scope > .doc-status'), stat = line.querySelector('.circ-time');
  const lr = line.getBoundingClientRect(), er = ed.getBoundingClientRect(), cs = getComputedStyle(line);
  const sr = stat.getBoundingClientRect(), hit = document.elementFromPoint(sr.left + sr.width / 2, sr.top + sr.height / 2);
  return { last: ed.lastElementChild === line, bottom: Math.abs(lr.bottom - er.bottom) < 2, look: [cs.height, cs.fontSize, cs.display], seen: !!hit && stat.contains(hit),
    fields: [...line.querySelectorAll('.ds-f')].map((f) => f.textContent), model: ed.querySelector('.circ-simbar .sysemu-fpga .sysemu-model')?.textContent };
});
const STAT_EN = [/^\d+ IC\(s\) · \d+ input\(s\) · \d+ display\(s\) · \d+ wire\(s\)$/, /^t = \d+ ns$/, /^1 device: emulation at [\d.]+× real time$/];
const STAT_PT = [/^\d+ CI\(s\) · \d+ entrada\(s\) · \d+ mostrador\(es\) · \d+ fio\(s\)$/, /^t = \d+ ns$/, /^1 dispositivo: emulação a [\d.]+× o tempo real$/];
const statusIs = (fields, res) => fields.length === res.length && res.every((re, k) => new RegExp(re).test(fields[k]));
const statusNow = (page, res, what) => page.waitFor((rs) => { const f = [...(document.querySelector('.doc:not([hidden]) .circuit-editor > .doc-status')?.querySelectorAll('.ds-f') ?? [])].map((e) => e.textContent); return f.length === rs.length && rs.every((re, k) => new RegExp(re).test(f[k])); },
  [res.map((r) => r.source)], { what, timeout: 20000 });
uiTest('#3920 #8051 #8503 Tasks: Try it in Design: the emulation\'s time and load in its status line at its bottom, as the design editors\'; its model in its FPGA\'s box; in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TasksStat', template: 'blinky-fpga' });
  await page.setViewport(1280, 800);
  await tasksInterface(page);
  await page.openProject('TasksStat');
  await tryOwnOnBench(page);   // (in Design, #8051)
  // (the messages folded: the board's room on this screen, #1429)
  await page.click('#task-view [data-act="console"]');
  await statusNow(page, STAT_EN, 'the status in the status line');
  // (the look of the design editors' status line, web/css/status-line.css: 20 px high, 11 px text)
  let s = await emuStatus(page);
  assert.deepEqual({ ...s, fields: undefined }, { last: true, bottom: true, look: ['20px', '11px', 'flex'], seen: true, fields: undefined, model: 'Model: Behavioral (RTL)' }, JSON.stringify(s));
  assert.ok(statusIs(s.fields, STAT_EN), JSON.stringify(s.fields));
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await statusNow(page, STAT_PT, 'the status in Portuguese');
  s = await emuStatus(page);
  assert.ok(s.last && s.bottom && s.seen, JSON.stringify(s));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await noWarnings(page);
}, { build: DEV });

// #1020: Try it opens with its Watch shown (in its FPGA's box, the Try it panel's: on the bench's drawing since #8503), the
// design's signals to add; Design's side panel folded by the viewer, the Watch kept; the Design button shows it again
// (#8388's open point h: it stayed folded before)
uiTest('#1020 #1399 #8051 #8388 #8503 Tasks: Try it in Design: the Watch shown at first; the side panel folded, the Watch kept; Design\'s button shows it again', E, async (page) => {
  await makeProject(env, { name: 'TasksWatch', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksWatch');
  await tryOwnOnBench(page);   // (in Design, #8051)
  const W = '.doc:not([hidden]) .circ-simbar .sysemu-fpga .emu-watch';
  await page.waitFor((x) => document.querySelector(`${x} h4`), [W], { what: 'the Watch' });
  const watch = () => page.eval((x) => {
    const w = document.querySelector(x);
    return { side: document.documentElement.dataset.side ?? null, pressed: document.querySelector('#task-view [data-act="side"]')?.getAttribute('aria-pressed') ?? null,
      panel: !!document.getElementById('hier')?.getClientRects().length, shown: !!w && w.getClientRects().length > 0, title: w?.querySelector('h4')?.textContent, add: w?.querySelector('.emu-watch-add option')?.textContent };
  }, W);
  assert.deepEqual(await watch(), { side: 'open', pressed: 'true', panel: true, shown: true, title: 'Watch', add: 'Add a signal to watch…' });
  // the side panel folded by the viewer (the Design pane, the Watch kept, #1399); Design's button shows it again (#8388)
  await page.click('#task-view [data-act="side"]');
  await page.waitFor(() => document.documentElement.dataset.side === 'folded', [], { what: 'folded' });
  assert.deepEqual(await watch(), { side: 'folded', pressed: 'false', panel: false, shown: true, title: 'Watch', add: 'Add a signal to watch…' });
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.waitFor(() => document.documentElement.dataset.side === 'open', [], { what: 'shown again' });
  assert.deepEqual(await watch(), { side: 'open', pressed: 'true', panel: true, shown: true, title: 'Watch', add: 'Add a signal to watch…' });
  await noWarnings(page);
}, { build: DEV });

// #802: the Implementation tab (Design's, #8388: Implement's side panel before) is the top's Processes (ISE's names and
// states), the Design Summary as cards, which comes forward when the implementation ends, its Programming File linking to
// Program, its reports in Design
// #1063: Synthesize ▸ View RTL Schematic opens in Design (Implement's until #8388), the Implementation tab kept in front
uiTest('#1063 #8388 Tasks ▸ the Implementation tab: View RTL Schematic opens in Design, the tab kept in front', E, async (page) => {
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  await makeProject(env, { name: 'TasksRtl', template: 'gates-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksRtl');
  await page.eval(async () => { window.SilinxApp.S.toolchain = await (await import('/js/api.js')).api.toolchain(); window.SilinxApp.renderProcesses(); });
  await page.implementation();
  await page.waitFor(() => document.getElementById('proc-caption')?.textContent === 'Processes: gates', [], { what: 'the top\'s processes' });
  await page.treeRow('#procs', 'View RTL Schematic', { dbl: true, exact: true });
  await page.waitFor(() => String(window.SilinxApp.S.active?.id).startsWith('rtl:'), [], { what: 'the RTL Schematic', timeout: 60000 });
  assert.deepEqual([(await state(page)).task, (await state(page)).page, (await state(page)).current], ['edit', 'impl', ['impl']], 'Design in front, the tab kept, Implement pressed');
  assert.ok(await shown(page, '#workspace > .doc:not([hidden])'), 'the RTL Schematic shown');
  // the Design page: still among the documents
  await page.leftTab('design');
  assert.ok((await state(page)).tabs.some((t) => /RTL/.test(t)), 'among Design\'s documents');
  await noWarnings(page);
}, { build: DEV });

// #1483: a document opens in the task it is asked from: View RTL Schematic from a module's menu in Design opens in Design
uiTest('#1483 Tasks ▸ Design: View RTL Schematic from a module\'s menu opens in Design', E, async (page) => {
  await makeProject(env, { name: 'TasksRtlDesign', template: 'gates-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksRtlDesign');
  await page.waitFor(() => document.documentElement.dataset.task === 'edit', [], { what: 'Design' });
  await page.click('#left-tabs .tab[data-page="design"]');
  await page.rightClick('#hier .row .lbl', { text: 'gates' });
  await page.click('body > .menu-popup .mi', { text: 'View RTL Schematic' });
  await page.waitFor(() => window.SilinxApp.S.active?.id === 'rtl:gates', [], { what: 'the RTL Schematic', timeout: 60000 });
  const s = await state(page);
  assert.equal(s.task, 'edit', 'Design stays in front');
  assert.deepEqual(s.current, ['edit']);
  assert.ok(s.tabs.some((t) => /RTL/.test(t)), `among Design's documents: ${s.tabs}`);
  assert.ok(await shown(page, '#workspace > .doc:not([hidden])'), 'the RTL Schematic shown in Design');
  // the Implementation tab: the same documents, Design's (#8388: Implement listed none of Design's before), its Design
  // Summary brought forward beside them
  await page.implementation();
  await page.waitFor(() => window.SilinxApp.S.active?.id === 'summary', [], { what: 'the Design Summary' });
  assert.ok((await state(page)).tabs.some((t) => /RTL/.test(t)), 'the RTL Schematic still among them');
  await noWarnings(page);
}, { build: DEV });

uiTest('#802 #8388 Tasks ▸ the Implementation tab: the top\'s Processes, the Design Summary as cards; it comes forward, links to Program', E, async (page) => {
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  await makeProject(env, { name: 'TasksImpl', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksImpl');
  await page.eval(async () => { window.SilinxApp.S.toolchain = await (await import('/js/api.js')).api.toolchain(); window.SilinxApp.renderProcesses(); });
  // another module selected in Design: the Implementation tab still lists the top's processes
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.treeRow('#hier', 'u_knight', { exact: false });
  await page.implementation();
  await page.waitFor(() => document.getElementById('proc-caption')?.textContent === 'Processes: top', [], { what: 'the top\'s processes' });
  assert.ok(await shown(page, '#proc-panel') && !(await shown(page, '#design-panel')), 'the Processes, not the tree');
  const procs = await page.eval(() => [...document.querySelectorAll('#procs .lbl')].filter((l) => l.getClientRects().length).map((l) => l.textContent));
  for (const p of ['Synthesize - Yosys', 'Implement Design', 'Translate', 'Map', 'Place & Route', 'Generate Programming File', 'I/O Pin Planning'])
    assert.ok(procs.includes(p), `${p}: ${procs.join(', ')}`);
  // the Design Summary as cards (opened by the tab: no document in front): side by side at a laptop's width
  await page.waitFor(() => window.SilinxApp.S.active?.id === 'summary' && document.querySelectorAll('.doc:not([hidden]) .summary-table').length >= 3, [], { what: 'the Design Summary' });
  const cards = await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .summary-table')].map((t) => Math.round(t.getBoundingClientRect().top)));
  assert.ok(cards.length >= 3 && new Set(cards).size < cards.length, `cards in rows: ${cards}`);
  // Implement (the tab's action, the toolbar's step): when it ends, the Design Summary in front, its programming file and the
  // link to Program (another document opened from the tab meanwhile: I/O Pin Planning, from its process, the tab kept)
  await page.treeRow('#procs', 'I/O Pin Planning', { dbl: true, exact: true });
  await page.waitFor(() => window.SilinxApp.S.active?.id === 'pins' && document.documentElement.dataset.task === 'edit', [], { what: 'I/O Pin Planning in front' });
  assert.equal((await state(page)).page, 'impl', 'the tab kept in front');
  await taskAction(page);
  await page.waitConsole(/Process "Generate Programming File" (completed successfully|failed)/, { timeout: 120000 });
  await page.waitFor(() => window.SilinxApp.S.active?.id === 'summary', [], { what: 'the summary come forward', timeout: 10000 });
  await page.waitFor(() => [...document.querySelectorAll('.doc:not([hidden]) .summary-table caption')].some((c) => c.textContent === 'Programming File'), [], { what: 'the summary with its programming file', timeout: 30000 });
  assert.deepEqual([(await state(page)).task, (await state(page)).page], ['edit', 'impl']);
  assert.ok(await shown(page, '.doc:not([hidden]) .task-program button'));
  // a report: opened in Design, beside the summary
  await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .summary-table a')].find((a) => a.textContent === 'Current').click());
  await page.waitFor(() => (window.SilinxApp.S.active?.id || '').startsWith('file:build/'), [], { what: 'a report' });
  assert.deepEqual([(await state(page)).task, (await state(page)).page], ['edit', 'impl']);
  // the implementation's state dot on the task bar's Implement button alone, its tooltip saying it (#991); none on the
  // Implementation tab, its tooltip its name (#8444, the maintainer's: the tab's too after #8388)
  assert.ok(await page.eval(() => ['ok', 'warn'].includes(document.querySelector('#task-switch .task-btn[data-task="impl"] .task-dot').dataset.state)), 'the button\'s dot');
  assert.match(await page.eval(() => document.querySelector('#task-switch .task-btn[data-task="impl"]').title), /^Implement — done(, no warnings| with warnings)$/);
  assert.deepEqual(await page.eval(() => [document.querySelectorAll('#task-procs-tab .task-dot').length, document.getElementById('task-procs-tab').title]), [0, 'Implementation'], 'no dot on the tab');
  // Program the board…: Program's iMPACT
  await page.implementation();
  await page.eval(() => window.SilinxApp.openSummary());
  await page.waitFor(() => window.SilinxApp.S.active?.id === 'summary', [], { what: 'the summary' });
  // (iMPACT opens in Design: no Program task, #1172; Implement's until #8388)
  await page.click('.doc:not([hidden]) .task-program button');
  await page.waitFor(() => document.documentElement.dataset.task === 'edit' && window.SilinxApp.S.active?.id === 'impact', [], { what: 'iMPACT in Design' });
  // in Portuguese: the link; the button's tooltip, the tab's its name
  await page.eval(() => window.SilinxApp.openSummary());
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .task-program button')?.textContent === 'Programar a placa…', [], { what: 'Portuguese' });
  assert.match(await page.eval(() => document.querySelector('#task-switch .task-btn[data-task="impl"]').title), /^Implementar — concluído(, sem avisos| com avisos)$/);
  assert.equal(await page.eval(() => document.getElementById('task-procs-tab').title), 'Implementação');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await env.server.api('PUT', '/api/toolchain', { mode: 'local' });
  await noWarnings(page);
}, { build: DEV, timeout: 180000 });

// #803: Program arranges iMPACT: the chain and Program FPGA / PROM; the board's tool and cable folded away; every
// operation of the PROM shown, no More… (#1025); the programming file's state no line of its own (Program FPGA asks: #1024)
// (#1172: iMPACT in Implement, the Program task gone; in Design since #8388)
uiTest('#803 #1172 Tasks ▸ iMPACT: the chain and Program; settings folded; every PROM operation shown', E, async (page) => {
  await makeProject(env, { name: 'TasksProg', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksProg');
  await page.implementation();
  await page.eval(() => window.SilinxApp.openImpact());
  await page.waitFor(() => window.SilinxApp.S.active?.id === 'impact', [], { what: 'iMPACT' });
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .task-prog-settings'), [], { what: 'iMPACT arranged' });
  const P = () => page.eval(() => {
    const p = document.querySelector('.doc:not([hidden]) > .page'), vis = (s) => !!p.querySelector(s)?.getClientRects().length;
    const top = (s) => Math.round(p.querySelector(s).getBoundingClientRect().top);
    return { added: p.querySelectorAll('.task-prog-state, .task-prog-impl, .task-prog-more').length, chainFirst: top('.impact-chain') < top('.imp-fpga'), settings: vis('.imp-settings'),
      prom: [...p.querySelectorAll('.prom-box .btn')].filter((b) => b.getClientRects().length).map((b) => b.textContent) };
  });
  // no implementation yet: no line about it (#1024); the board (Basys2) chose the tool and cable: folded
  assert.deepEqual(await P(), { added: 0, chainFirst: true, settings: false, prom: [] });
  assert.doesNotMatch(await page.eval(() => document.querySelector('.doc:not([hidden]) > .page').innerText), /No programming file yet|Up to date with the sources/);
  // (its text centred in it, vertically too, however tall the button: a touch screen's, #1504)
  assert.ok(await page.eval(() => {
    const b = document.querySelector('.doc:not([hidden]) .task-prog-settings');
    b.style.height = '44px';
    const r = b.getBoundingClientRect(), rg = document.createRange();
    rg.selectNodeContents(b);
    const t = rg.getBoundingClientRect();
    b.style.height = '';
    // (centred by the flex box itself, as WebKit does not centre a flex button's text as Chromium does)
    if (getComputedStyle(b).alignItems !== 'center') return false;
    return Math.abs((t.top + t.bottom) / 2 - (r.top + r.bottom) / 2) <= 1.5 && Math.abs((t.left + t.right) / 2 - (r.left + r.right) / 2) <= 1.5;
  }), 'the button\'s text centred');
  await page.click('.doc:not([hidden]) .task-prog-settings');
  assert.equal((await P()).settings, true);
  // the PROM selected in the chain: Program PROM and its other operations, all shown (#1025)
  await page.click('.doc:not([hidden]) .impact-chain .impact-dev', { text: 'XCF02S' });   // (the Basys2's PROM, position 2: #5080)
  await page.waitFor(() => !document.querySelector('.doc:not([hidden]) .prom-box').hidden, [], { what: 'the PROM selected' });
  assert.deepEqual((await P()).prom, ['Program PROM', 'Verify', 'Erase', 'Back up PROM', 'Reload FPGA from PROM']);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .task-prog-settings')?.textContent === 'Placa, ferramenta de programação e cabo…', [], { what: 'Portuguese' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await noWarnings(page);
}, { build: DEV });

// #876: the activity bar (Start, Design, Implementation, Files…) is Design's: none in Simulate (#8388: Implement's side
// panel its Processes whichever page Design left in front before, now Design's Implementation tab)
uiTest('#876 #8388 #8545 Tasks: one side panel, its Simulation and Implementation tabs', E, async (page) => {
  await makeProject(env, { name: 'TasksBar', template: 'gates-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksBar');

  const L = () => page.eval(() => {
    const vis = (s) => !!document.querySelector(s)?.getClientRects().length;
    return { bar: vis('#left-tabs'), left: vis('#left'), side: vis('#task-view [data-act="side"]'), procs: vis('#proc-panel'), files: vis('#files-page'), sim: vis('#task-sim-panel') };
  });
  await page.click('#task-switch .task-btn[data-task="edit"]');
  assert.deepEqual(await L(), { bar: true, left: true, side: true, procs: false, files: false, sim: false });
  // the Files page in front
  await page.click('#left-tabs .tab[data-page="files"]');
  assert.deepEqual(await L(), { bar: true, left: true, side: true, procs: false, files: true, sim: false });
  await page.click('#task-switch .task-btn[data-task="sim"]');
  // (Simulate with nothing simulated: the side panel's Simulation tab, its test benches, #8545: its own side panel before, #1376)
  assert.deepEqual(await L(), { bar: true, left: true, side: true, procs: false, files: false, sim: true }, 'sim');
  // (no Emulate task since #8051)
  assert.equal(await page.eval(() => document.querySelector('#task-switch .task-btn[data-task="emu"]')), null, 'no Emulate');
  // back to Design: its Design tab (#8388: the Files page as it was left before)
  await page.click('#task-switch .task-btn[data-task="edit"]');
  assert.deepEqual(await L(), { bar: true, left: true, side: true, procs: false, files: false, sim: false });
  await page.implementation();
  assert.deepEqual(await L(), { bar: true, left: true, side: true, procs: true, files: false, sim: false }, 'the Implementation tab: its Processes, not the Files page');
  // Simulate, then Implement: each its tab
  await page.click('#task-switch .task-btn[data-task="sim"]');
  assert.deepEqual(await L(), { bar: true, left: true, side: true, procs: false, files: false, sim: true }, 'the Simulation tab by Simulate');
  await page.click('#task-switch .task-btn[data-task="impl"]');
  assert.deepEqual(await L(), { bar: true, left: true, side: true, procs: true, files: false, sim: false }, 'the Implementation tab again, by Implement');
  await noWarnings(page);
}, { build: DEV });

// #984: Edit's pages (Start, Design, Files, Libraries) are tabs at the top of its side panel, not a column of their own:
// the open page's name shown, the others' their tooltip; folded, neither; on a narrow screen the same (docked, #1463)
uiTest('#984 Tasks ▸ Edit: its pages are tabs at the top of the side panel; folded, none; a narrow screen\'s the same; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TasksTabs', template: 'gates-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksTabs');
  await page.click('#task-switch .task-btn[data-task="edit"]');
  const T = () => page.eval(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    const l = r('#left'), t = r('#left-tabs'), p = r('#left-pages');
    return {
      row: Math.round(t.left - l.left) === 0 && Math.round(t.width - l.width) === 0 && t.height <= 40 && Math.abs(p.top - t.bottom) < 1,
      names: [...document.querySelectorAll('#left-tabs .tab')].filter((b) => b.querySelector('.tab-lbl').getBoundingClientRect().width > 1).map((b) => b.dataset.page),
      titles: [...document.querySelectorAll('#left-tabs .tab')].map((b) => b.title),
    };
  });
  assert.deepEqual(await T(), { row: true, names: ['design'], titles: ['Start', 'Design', 'Simulation', 'Implementation', 'Files', 'Collaboration', 'Teaching'] });   // (no Test: the Simulation tab's benches, #1161; Emulate's gone with its task, #8051; Simulation and Implementation the side panel's own, after Design, #8545, #8388)
  // (no column of its own: the hierarchy from the window's left edge)
  assert.ok(await page.eval(() => document.querySelector('#hier').getBoundingClientRect().left) < 12);
  await page.click('#left-tabs .tab[data-page="files"]');
  assert.deepEqual((await T()).names, ['files']);
  assert.ok(await shown(page, '#files-page'));
  // folded: neither the tabs nor the pages; the document from the window's left edge
  await page.click('#task-view [data-act="side"]');
  await page.waitFor(() => document.documentElement.dataset.side === 'folded');
  assert.ok(!(await shown(page, '#left-tabs')) && !(await shown(page, '#left')));
  assert.ok(await page.eval(() => document.getElementById('workspace').getBoundingClientRect().left) < 4);
  await page.click('#task-view [data-act="side"]');
  await page.waitFor(() => document.documentElement.dataset.side === 'open');
  assert.deepEqual((await T()).row, true);
  // a narrow screen: the same, docked (#1463): its tabs its top row, the document beside it; folded, nothing at the left
  await page.setViewport(900, 700);
  await page.waitFor(() => document.getElementById('left-tabs').getClientRects().length > 0, [], { what: 'the tabs' });
  assert.deepEqual((await T()).row, true);
  assert.ok(await page.eval(() => document.getElementById('workspace').getBoundingClientRect().left >= document.getElementById('left').getBoundingClientRect().right - 1));
  await page.click('#task-view [data-act="side"]');
  await page.waitFor(() => document.documentElement.dataset.side === 'folded');
  assert.ok(!(await shown(page, '#left-tabs')));
  assert.ok(await page.eval(() => document.getElementById('workspace').getBoundingClientRect().left) < 4);
  await page.click('#task-view [data-act="side"]');
  await page.waitFor(() => document.documentElement.dataset.side === 'open');
  await page.setViewport(1366, 768);
  // Portuguese: the tooltips
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  assert.deepEqual((await T()).titles, ['Início', 'Projeto', 'Simulação', 'Implementação', 'Ficheiros', 'Colaboração', 'Ensino']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await noWarnings(page);
}, { build: DEV });

// #917: Simulate chooses the test bench (or a design module), creates one with the wizard, opens its source: the tree is
// Edit's. A project with no test bench: Simulate's page offers the wizard
const AND2 = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity and2 is\n  port (a, b : in std_logic; y : out std_logic);\nend and2;\n'
  + 'architecture rtl of and2 is\nbegin\n  y <= a and b;\nend rtl;\n';
uiTest('#917 #1378 Tasks ▸ Simulate: no test bench, the module and the model chosen on their prompts in the side panel, the wizard there; with one, the test benches\' rows', E, async (page) => {
  await makeProject(env, { name: 'TasksBench', top: 'and2', files: { 'xc3s250e/src/and2.vhd': AND2 } });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksBench');
  await page.click('#task-switch .task-btn[data-task="sim"]');
  const choice = (id) => page.eval((i) => { const s = document.getElementById(i); return { value: s.value, options: [...s.options].map((o) => [o.value, o.textContent, o.disabled]) }; }, id);
  const set = (id, v) => page.eval((i, x) => { const s = document.getElementById(i); s.value = x; s.dispatchEvent(new Event('change')); }, id, v);
  const panel = () => page.eval(() => {
    const p = document.getElementById('task-sim-panel'), e = document.getElementById('task-empty').getBoundingClientRect(), r = p.getBoundingClientRect();
    // (the test benches alone, each with its unit under test, #8875: no project's nor device's row, #5789 before)
    const rows = [...p.querySelectorAll('.tree li > .row')].filter((x) => x.getClientRects().length);
    return { tab: document.querySelector('#left-tabs .tab.active .tab-lbl').textContent, rows: rows.map((x) => (x.querySelector('select')?.id || x.querySelector('.lbl').textContent) + (x.classList.contains('sel') ? '*' : '')),
      beside: Math.round(r.right) <= Math.round(e.left) + 1, side: !!document.querySelector('#task-view [data-act="side"]')?.getClientRects().length };
  });
  const PROMPTS = { bench: { value: '', options: [['', 'Select design module to simulate...', true], ['and2', 'and2', false]] },
    model: ['?', 'Select simulation model...'] };
  const prompts = async () => { const m = await choice('task-model'); return { bench: await choice('task-bench'), model: [m.value, m.options[0][1]] }; };
  // no test bench: said; the side panel beside the page (no button on it, #1376): the module and the model, each on its
  // prompt; no Simulate row (#1378), the wizard the empty space's menu's New Test Bench (a bar's, #1385, before #5939; the
  // project's and the device's rows' too before #8875)
  await page.waitFor(() => document.getElementById('task-bench')?.getClientRects().length > 0, [], { what: 'the prompts' });
  assert.equal(await page.eval(() => document.querySelector('#task-empty p').textContent),
    'The project has no test bench yet: create one with the wizard, or choose a module to simulate with stimuli drawn in SSim.');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-empty button')].filter((b) => b.getClientRects().length).length), 0);
  assert.deepEqual(await panel(), { tab: 'Simulation', rows: ['task-bench', 'task-model'], beside: true, side: true });
  // (folded by the side panel's button, as the other tasks', #1428)
  await page.click('#task-view [data-act="side"]');
  assert.ok(!(await shown(page, '#task-sim-panel')) && Math.round(await page.eval(() => document.getElementById('task-empty').getBoundingClientRect().left)) <= Math.round(await page.eval(() => document.getElementById('workspace').getBoundingClientRect().left)) + 1, 'folded');
  await page.click('#task-view [data-act="side"]');
  assert.ok(await shown(page, '#task-sim-panel'));
  assert.deepEqual(await prompts(), PROMPTS);
  // the module chosen: not simulated yet, the model still to choose; the model chosen: simulated
  await set('task-bench', 'and2');
  await page.waitFor(() => window.Silinx.project.simTop === 'and2' && document.getElementById('task-bench').value === 'and2', [], { what: 'and2 chosen' });
  await tick(600);
  assert.ok(!(await page.eval(() => window.SilinxApp.S.docs.some((d) => /^isim:/.test(d.id)))), 'not simulated before the model is chosen');
  await set('task-model', '');
  await page.waitFor(() => window.Silinx.active?.title === 'SSim (and2)' && document.getElementById('task-sim-panel').hidden, [], { what: 'ISim of and2', timeout: 30000 });
  // its simulation closed: the panel again, its choices on their prompts again
  await page.eval(() => window.SilinxApp.closeDoc(window.Silinx.active));
  await page.waitFor(() => !document.getElementById('task-sim-panel').hidden, [], { what: 'the panel again' });
  assert.deepEqual(await prompts(), PROMPTS);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.getElementById('task-bench').options[0].textContent === 'Selecione o módulo do projeto a simular...', [], { what: 'Portuguese' });
  assert.deepEqual(await page.eval(() => [document.getElementById('task-model').options[0].textContent, document.querySelector('#left-tabs .tab.active .tab-lbl').textContent,
    ...[...document.querySelectorAll('#task-sim-panel .lbl')].filter((e) => e.getClientRects().length).map((e) => e.textContent)]),
    ['Selecione o modelo de simulação...', 'Simulação']);   // (no project's nor device's row, #8875; no module's row, #8840)
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // the wizard: its test bench becomes the one Simulate runs; the panel lists the test benches, the choices gone
  const below = await page.eval(() => { const b = document.querySelector('#task-sim-panel .task-sim-trees').getBoundingClientRect(), last = [...document.querySelectorAll('#task-sim-panel .row')].filter((r) => r.getClientRects().length).at(-1);
    return { x: Math.round(b.left + 30), y: Math.round(((last?.getBoundingClientRect().bottom ?? b.top) + b.bottom) / 2) }; });
  await page.rightClick(below);
  await page.waitFor(() => [...document.querySelectorAll('body > .menu-popup .mi')].some((i) => i.textContent.trim() === 'New Test Bench…'), [], { what: 'New Test Bench…' });
  await page.click('body > .menu-popup .mi', { text: 'New Test Bench…' });
  await page.waitDialog('Test Bench Wizard');
  for (let k = 0; k < 4; k++) await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project.simTop === 'tb_and2', [], { what: 'the new test bench chosen' });
  // (the Simulation tab still in front, its file opened beside, #1392, #8545)
  await page.waitFor(() => window.Silinx.active?.id === 'file:xc3s250e/sim/tb_and2.vhd', [], { what: 'its file open' });
  assert.deepEqual(await page.eval(() => [document.getElementById('left').dataset.page, window.Silinx.active.el.dataset.task]), ['sim', 'edit']);
  await page.eval(() => window.SilinxApp.closeDoc(window.Silinx.active));
  await page.waitFor(() => document.querySelector('#task-sim-panel .task-sim-bench .row.sel .lbl')?.textContent === 'tb_and2', [], { what: 'its row' });
  assert.deepEqual(await panel(), { tab: 'Simulation', rows: ['tb_and2*', 'uut : and2'], beside: true, side: true });
  assert.notEqual(await page.eval(() => document.querySelector('#task-empty p').textContent), 'The project has no test bench yet: create one with the wizard, or choose a module to simulate with stimuli drawn in SSim.');
  // its row clicked: simulated
  await page.click('#task-sim-panel .task-sim-bench .row.sel');
  await page.waitFor(() => window.Silinx.active?.title === 'SSim (tb_and2)', [], { what: 'ISim of tb_and2', timeout: 30000 });
  await page.eval(() => window.SilinxApp.closeDoc(window.Silinx.active));
  await page.waitFor(() => !document.getElementById('task-sim-panel').hidden, [], { what: 'the panel again' });
  // the toolbar fits: a laptop, a tablet in either orientation
  for (const [w, hgt] of [[1280, 800], [1180, 820], [820, 1180]]) {
    await page.setViewport(w, hgt);
    assert.deepEqual(await noOverflow(page), { page: true, over: [] }, `${w} px`);
  }
  await page.setViewport(1366, 768);
  // not on the other tabs
  await page.click('#task-switch .task-btn[data-task="edit"]');
  assert.ok(!(await shown(page, '#task-bench')) && !(await shown(page, '#task-sim-panel')));
  await noWarnings(page);
}, { build: DEV });

// #923: Implement lists the implementation's processes only (no Emulate: Try it's, #8051; Configure Target
// Device Implement's since #1172, no Program task); the Design Summary's cards, their captions with them, never overlap
const procRows = (page) => page.eval(() => [...document.querySelectorAll('#procs .lbl')].filter((l) => l.getClientRects().length).map((l) => l.textContent));
uiTest('#923 #1172 Tasks ▸ Implement: no Emulate processes, Configure Target Device there; the Design Summary\'s cards do not overlap', E, async (page) => {
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  await makeProject(env, { name: 'TasksCards', template: 'vga-fpga' });
  await tasksInterface(page);
  await page.openProject('TasksCards');
  await page.eval(async () => { window.SilinxApp.S.toolchain = await (await import('/js/api.js')).api.toolchain(); window.SilinxApp.renderProcesses(); });
  await page.implementation();
  await page.waitFor(() => document.getElementById('proc-caption')?.textContent === 'Processes: vga', [], { what: 'the top\'s processes' });
  const procs = await procRows(page);
  // (no Generate Post-… Simulation Model: Simulate generates them, #1265)
  assert.ok(procs.includes('Generate Programming File') && !procs.includes('Generate Post-Synthesis Simulation Model'), procs.join(', '));
  for (const p of ['Emulate', 'Emulate Behavioral Model (RTL)', 'Emulate Post-Synthesis Model']) assert.ok(!procs.includes(p), `${p} in Implement`);
  for (const p of ['Configure Target Device', 'Manage Configuration Project (iMPACT)']) assert.ok(procs.includes(p), `${p} in Implement`);
  // no card over another, its caption included, at every width from a tablet's to a lab desktop's
  const overlaps = () => page.eval(() => {
    const boxes = [...document.querySelectorAll('.doc:not([hidden]) .summary-table')].map((t) => {
      const r = t.getBoundingClientRect(), c = t.querySelector('caption')?.getBoundingClientRect() || r;
      return { name: t.querySelector('caption')?.textContent || 'status', top: Math.min(r.top, c.top), bottom: Math.max(r.bottom, c.bottom), left: r.left, right: r.right };
    });
    const out = [];
    for (const a of boxes) for (const b of boxes) if (a !== b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1 && a.top <= b.top) out.push(`${a.name} / ${b.name}`);
    return { cards: boxes.length, out };
  });
  const sweep = async (cards, when) => {
    for (let w = 820; w <= 1920; w += 50) {
      await page.setViewport(w, 900);
      await page.waitFor(() => new Promise((r) => requestAnimationFrame(() => r(true))));
      const o = await overlaps();
      assert.ok(o.cards >= cards, `${when}, ${w} px: ${o.cards} cards`);
      assert.deepEqual(o.out, [], `${when}, ${w} px: cards overlapping`);
    }
    await page.setViewport(1366, 768);
  };
  // before an implementation (the utilization "not yet implemented"), then after it (timing, programming file)
  await page.waitFor(() => /not yet implemented/.test(document.querySelector('.doc:not([hidden]) .summary-table caption')?.parentElement?.parentElement?.textContent || ''), [], { what: 'the summary before an implementation' });
  await sweep(3, 'before');
  await taskAction(page);
  await page.waitConsole(/Process "Generate Programming File" (completed successfully|failed)/, { timeout: 120000 });
  await page.waitFor(() => [...document.querySelectorAll('.doc:not([hidden]) .summary-table caption')].some((c) => c.textContent === 'Programming File'), [], { what: 'the summary', timeout: 30000 });
  await sweep(5, 'after');
  await env.server.api('PUT', '/api/toolchain', { mode: 'local' });
  await noWarnings(page);
}, { build: DEV, timeout: 180000 });

// the lines of the message centre shown (its filter): [source, text]
const shownLines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.getClientRects().length).map((l) => [l.dataset.src, l.textContent]));
const pressed = (page) => page.eval(() => [...document.querySelectorAll('#mc-filters .filt[aria-pressed="true"]')].map((b) => b.dataset.src));

uiTest('Tasks: the message centre: every line\'s source, the filter following the task, ISim\'s console and command line in it', E, async (page) => {
  await makeProject(env, { name: 'TasksMsgs', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksMsgs');
  // (no Design Summary opened with the project, #8388: the task Design, its Design tab)
  assert.deepEqual([(await state(page)).task, await page.eval(() => !!window.SilinxApp.findDoc('summary'))], ['edit', false]);
  // Edit: Check (the task's action, enabled once the project is there): its lines and the application's (#4729: shown
  // under every filter), no other source's
  await page.waitFor(() => document.querySelector('#toolbar .m-step[data-step="check"]')._enabled(), [], { what: 'Check enabled' });
  await taskAction(page);
  await page.waitConsole(/Process "Check Syntax" completed successfully(?! with)/);
  assert.deepEqual(await pressed(page), ['check']);   // (Design's: Check's and Try it's, its board Design's, #8051; one source, #8386)
  let lines = await shownLines(page);
  assert.ok(lines.filter(([src]) => src === 'check').length >= 4 && lines.every(([src]) => src === 'check' || src === 'app'), JSON.stringify(lines));
  assert.ok(lines.some(([, t]) => t === 'Started : "Check Syntax".'));
  await page.click('#mc-filters .filt[data-src="all"]');
  assert.deepEqual(await pressed(page), ['all']);
  lines = await shownLines(page);
  assert.ok(lines.some(([src, t]) => src === 'app' && /^Project "TasksMsgs" opened/.test(t)), JSON.stringify(lines));
  // Simulate: its filter (the picked one forgotten); ISim's console is not in its window, its lines are here
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.click('#task-sim-panel .task-sim-bench .row.sel');
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .isim .isim-console'), [], { what: 'ISim', timeout: 30000 });
  assert.ok(!(await shown(page, '.doc:not([hidden]) .isim-bottom')), 'ISim\'s console hidden');
  await page.click('#task-view [data-act="console"]');
  assert.deepEqual(await pressed(page), ['sim']);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln[data-src="sim"]')].some((l) => /circuit initialization/.test(l.textContent)), [], { what: 'ISim\'s lines' });
  // one command line: ISim's while simulating
  assert.equal(await page.eval(() => document.querySelector('#mc-cmd .mc-prompt').textContent), 'SSim>');
  const before = await page.eval(() => document.querySelector('.isim-st-time').textContent);
  await page.showMessages();
  await page.click('#mc-cmd input');
  await page.type('run 2 us');
  await page.key('Enter');
  // (until the run has ended: Sim Time changes as it goes, #932)
  await page.waitFor((b) => { const t = document.querySelector('.isim-st-time').textContent; return t !== b && /3,000,000 ps/.test(t); }, [before], { what: 'ISim ran 2 us' });
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent === 'SSim> run 2 us' && l.dataset.src === 'sim' && l.getClientRects().length), [], { what: 'the command in the message centre' });
  // its history: ↑ brings the command back
  await page.key('ArrowUp');
  assert.equal(await page.eval(() => document.querySelector('#mc-cmd input').value), 'run 2 us');
  await page.eval(() => { document.querySelector('#mc-cmd input').value = ''; });
  // folded: the last line of the filter
  await page.click('#task-view [data-act="console"]');
  const last = await page.eval(() => [...document.querySelectorAll('#console-log .ln[data-src="sim"]')].filter((l) => l.textContent.trim()).pop().textContent);
  assert.ok(await shown(page, '#mc-last'));
  assert.equal(await page.eval(() => document.getElementById('mc-last').textContent), last);
  assert.ok(!(await shown(page, '#mc-cmd')) && !(await shown(page, '#mc-filters')));
  // Try it (the Board Emulator's until #8051 phase 6), Design's since the Emulate task went (#8051): its lines under
  // Design's filter, with Check's, the Design tab in front (the Simulation tab's filter Simulation's, #8545); no messages in
  // its window (the console's only; on the bench's drawing, #8503)
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.click('#task-view [data-act="console"]');   // (the messages open again: one arrangement for every tab, #8545)
  await page.waitFor(() => document.documentElement.dataset.console === 'open', [], { what: 'the messages open' });
  await tryOwnOnBench(page);
  await page.waitConsole(/^Try it: bench: basys2 ready/m, { timeout: 30000 });
  assert.equal((await state(page)).task, 'edit');
  assert.deepEqual(await pressed(page), ['check']);
  lines = await shownLines(page);
  assert.ok(lines.length && lines.every(([src]) => ['check', 'app'].includes(src)) && lines.some(([src, t]) => src === 'check' && /^Try it: bench: basys2 ready/.test(t)), JSON.stringify(lines));
  assert.ok(!(await shown(page, '.doc:not([hidden]) :is(.emu-log, .circ-simbar .emu-log)')), 'no Messages box in Try it');
  // Implement: Synthesis and Implementation; the command line outside ISim: the command palette
  await page.implementation();
  assert.deepEqual(await pressed(page), ['impl']);
  assert.equal(await page.eval(() => document.querySelector('#mc-cmd .mc-prompt').textContent), '›');
  await page.showMessages();
  await page.click('#mc-cmd input');
  await page.type('pin plan');
  await page.key('Enter');
  await page.waitFor(() => document.querySelector('.pal-input')?.value === 'pin plan', [], { what: 'the palette with the command line\'s text' });
  await page.key('Escape');
  await noWarnings(page);
}, { build: DEV });

// #1131, #1149: a release (and the local server) offers the Tasks interface as the Silinx one, the default (the only
// one, #6331: no View ▸ Interface); a stored tasks (the Tasks interface of before) opens it; the Development menu stays a
// development build's only
uiTest('#1149 #6331 without a development build: no View ▸ Interface (the Silinx interface the only one), its layout by tasks; a stored tasks opens it', E, async (page) => {
  await page.waitFor(() => window.Silinx?.startupChecked && document.querySelector('#start-page .start-box'), [], { what: 'app boot' });
  const items = await page.openMenu('View');
  assert.ok(!(await page.eval(() => window.SilinxApp.S.menus.some((m) => m.label === 'Development'))), 'no Development menu');
  assert.ok(!items.some((x) => x.label === 'Interface'), items.map((x) => x.label).join(' | '));
  await page.closeMenus();
  for (const stored of ['tasks', 'silinx']) {
    await page.eval((x) => localStorage.setItem('silinx.ui', x), stored);
    await page.reload();
    await page.waitFor(() => window.Silinx?.startupChecked && document.querySelector('#start-page .start-box'), [], { what: 'app boot' });
    assert.deepEqual(await page.eval(() => [document.documentElement.dataset.ui, document.documentElement.dataset.layout ?? null]), ['silinx', 'tasks'], stored);
    assert.ok((await shown(page, '#task-switch')) || (await shown(page, '#task-tabs')), stored);
  }
  // (a project opened: the start-up checks' warnings, which depend on the computer, are cleared)
  await makeProject(env, { name: 'TasksStored', template: 'gates-fpga' });
  await page.openProject('TasksStored');
  await noWarnings(page);
});

// #2451 the interfaces' ids became silinx and ise, and the ISE style interface was retired (#6331): a preference saved
// with an old id (modern) or the retired interface's (ise, classic) opens the Silinx interface and is stored so, before
// the first paint (web/index.html) as by the app (web/js/silinx.js); the Console says once that the ISE style
// interface is retired (in Portuguese too), only for a retired one
uiTest('#2451 #6331 a stored modern, ise or classic opens the Silinx interface, stored so; the Console says the ISE style one is retired, once', E, async (page) => {
  await page.waitFor(() => window.Silinx?.startupChecked && document.querySelector('#start-page .start-box'), [], { what: 'app boot' });
  const RETIRED = 'The ISE style interface is retired: Silinx opens in the Silinx interface.';
  const boot = async (stored) => {
    if (stored) await page.eval((x) => localStorage.setItem('silinx.ui', x), stored);
    await page.reload();
    await page.waitFor(() => window.Silinx?.startupChecked && document.querySelector('#start-page .start-box'), [], { what: 'app boot' });
    return page.eval((r) => [document.documentElement.dataset.ui, document.documentElement.dataset.layout ?? null, localStorage.getItem('silinx.ui'),
      window.__console().split('\n').filter((l) => l.includes(r) || /^A interface ao estilo ISE/.test(l)).length], RETIRED);
  };
  for (const [old, lines] of [['modern', 0], ['ise', 1], ['classic', 1]]) {
    assert.deepEqual(await boot(old), ['silinx', 'tasks', 'silinx', lines], old);
    assert.deepEqual(await boot(null), ['silinx', 'tasks', 'silinx', 0], `${old}: once`);
  }
  // in Portuguese (the Console's lines translated)
  assert.equal((await boot('ise'))[3], 1);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  assert.match(await page.eval(() => window.__console()), /A interface ao estilo ISE foi retirada: o Silinx abre na interface Silinx\./);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // (a project opened: the start-up checks' warnings, which depend on the computer, are cleared)
  await makeProject(env, { name: 'OldIds', template: 'gates-fpga' });
  await page.openProject('OldIds');
  await noWarnings(page);
});

uiTest('#882 #8545 Tasks: Simulate shows the one side panel, its width as left, the simulation beside it; folded, no empty column', E, async (page) => {
  await makeProject(env, { name: 'TasksLeft', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksLeft');
  // the side panel as a viewer leaves it: wide (#left's width, from its splitter)
  await page.eval(() => { document.getElementById('left').style.width = '520px'; });
  const geo = () => page.eval(() => {
    const l = document.getElementById('left').getBoundingClientRect(), d = document.querySelector('#workspace > .doc:not([hidden])').getBoundingClientRect();
    return { width: l.width ? Math.round(l.width) : 0, beside: d.left >= l.right - 1 && d.left - l.right < 12, fromLeft: d.left < 4 };
  });
  const sideOpen = (open) => page.eval((o) => {
    if ((document.documentElement.dataset.side === 'open') !== o) document.querySelector('#task-view [data-act="side"]').click();
  }, open);
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.click('#task-sim-panel .task-sim-bench .row.sel');
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .isim'), [], { what: 'ISim', timeout: 30000 });
  await sideOpen(true);
  assert.deepEqual(await geo(), { width: 520, beside: true, fromLeft: false });
  assert.equal(await shown(page, '#task-sim-host .isim-left'), true, 'SSim\'s Instances and Objects: the side panel\'s Simulation tab');
  await sideOpen(false);
  await page.waitFor(() => document.documentElement.dataset.side === 'folded');
  assert.deepEqual((await geo()).fromLeft, true, 'folded: no empty column');
  assert.equal(await shown(page, '.isim .isim-left'), false);
  // Design: the same side panel, its width as left
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await sideOpen(true);
  assert.equal(await page.eval(() => Math.round(document.getElementById('left').getBoundingClientRect().width)), 520);
  await noWarnings(page);
}, { build: DEV });

// #1162: Implement's Processes for a project with no top module, opened after one with its processes and states: none of
// the last project's
uiTest('#1162 Tasks ▸ Implement: a project with no top opened after another shows none of its processes', E, async (page) => {
  await makeProject(env, { name: 'ImplFull', template: 'blinky-fpga' });
  await makeProject(env, { name: 'ImplEmpty' });
  await tasksInterface(page);
  await page.openProject('ImplFull');
  await page.implementation();
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((e) => e.textContent.startsWith('Synthesize')), [], { what: 'the top\'s processes' });
  await page.eval(() => { window.SilinxApp.S.status.synth = 'ok'; window.SilinxApp.renderProcesses(); });
  await page.openProject('ImplEmpty');
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.implementation();
  assert.deepEqual(await page.eval(() => ({ caption: document.getElementById('proc-caption').textContent, rows: [...document.querySelectorAll('#procs .lbl')].map((e) => e.textContent), states: document.querySelectorAll('#procs .status svg').length })),
    { caption: 'Processes: ', rows: [], states: 0 });   // (no top: no processes, no Design Summary, #1287)
  // no document: Implement's page (Design's before #8872), no button (the processes from the Implementation tab, #1367, #8388)
  assert.deepEqual(await page.eval(() => [document.querySelector('#task-empty h2').textContent, document.querySelector('#task-empty .m-step').getClientRects().length, !!window.SilinxApp.findDoc('summary')]), ['Implement', 0, false]);
  await page.eval(() => localStorage.removeItem('silinx.ui'));
}, { build: DEV });

// #1208: the Implementation tab's Processes are the top's (Implement's before #8388), whatever the Design pane selects
// (a drawing, the UCF, the project; the tree redrawn, its selection restored); the selection's again on the Design page
uiTest('#1208 Tasks ▸ the Implementation tab: the top\'s processes whatever is selected in the Design pane; the selection\'s on the Design page', E, async (page) => {
  await makeProject(env, { name: 'ImplSel', template: 'gates-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('ImplSel');
  await page.implementation();
  const rows = () => page.eval(() => [...document.querySelectorAll('#procs .row')].filter((r) => r.getClientRects().length).map((r) => r.querySelector('.lbl').textContent));
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((e) => e.textContent.startsWith('Synthesize')), [], { what: 'the top\'s processes' });
  const full = await rows();
  // (I/O Pin Planning alone, no User Constraints folder, #5642; under the project, its device and its top, #5789)
  assert.deepEqual([full[0], ...full.slice(2, 5)], ['ImplSel', 'gates', 'Design Summary/Reports', 'I/O Pin Planning']);
  assert.ok(!full.some((l) => /^(User Constraints|Edit Constraints \(Text\)|Check Constraints)$/.test(l)), full.join(', '));
  assert.ok(full.includes('Implement Design') && full.includes('Generate Programming File'), full.join(', '));
  for (const sel of [{ type: 'sch', file: 'basys2/src/gates.sch.json' }, { type: 'ucf', file: 'basys2/constraints/gates.ucf' }, { type: 'project' }, { type: 'device' }]) {
    await page.eval((s) => { window.SilinxApp.S.sel = s; window.SilinxApp.renderProcesses(); }, sel);
    assert.deepEqual(await rows(), full, sel.type);
  }
  // the tree redrawn, the project's row its selection
  await page.eval(() => { const A = window.SilinxApp; A.S.selKey = 'project'; A.renderHierarchy(); A.S.sel = { type: 'project' }; A.renderProcesses(); });
  assert.deepEqual(await rows(), full, 'tree redrawn');
  assert.equal(await page.eval(() => document.getElementById('proc-caption').textContent), 'Processes: gates');
  // the Design page: the selection's processes again (the drawing's)
  await page.eval(() => { window.SilinxApp.S.sel = { type: 'sch', file: 'basys2/src/gates.sch.json' }; });
  await page.leftTab('design');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#procs .lbl')].map((e) => e.textContent)), ['Design Summary/Reports', 'View/Edit Schematic']);
  await noWarnings(page);
}, { build: DEV });

// #1159, #1160: the side panel's tabs without a heading under them (Design's pages: Start, Design, Implementation, Files…);
// the Implementation tab's Processes (#8388: Implement's own tab before, #1207, #1257) with none of the top's drawing
// (View/Edit Schematic: the Design page's); in Portuguese
// #8388: the tabs in order, Implementation between Design and Files; the one in front named, the others their icons, across
// the panel's width
uiTest('#1159 #1160 #8388 #8545 Tasks: no heading under the side panel\'s tabs; Design, Simulation, Implementation, Files (no Start with a project, #8874); the Implementation tab\'s Processes without the top\'s drawing', E, async (page) => {
  await makeProject(env, { name: 'TasksHeads', template: 'gates-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksHeads');
  await page.click('#task-switch .task-btn[data-task="edit"]');
  const heading = () => page.eval(() => [...document.querySelectorAll('#left-pages .ise-panel > .caption')].filter((c) => c.getClientRects().length).map((c) => c.textContent));
  for (const p of ['design', 'sim', 'impl', 'files', 'collab']) {   // (no Teaching tab, #7391; no Start tab with a project, #8874)
    await page.click(`#left-tabs .tab[data-page=${p}]`);
    assert.deepEqual(await heading(), [], p);
  }
  // the Implementation tab: its name shown, the others their icons; the processes without View/Edit Schematic
  await page.implementation();
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((e) => e.textContent.startsWith('Synthesize') && e.getClientRects().length), [], { what: 'the Implementation tab\'s Processes' });
  const impl = () => page.eval(() => ({
    tabs: [...document.querySelectorAll('#left-tabs .tab')].filter((t) => t.getClientRects().length).map((t) => [t.dataset.page, t.querySelector('.tab-lbl').getBoundingClientRect().width > 1 ? t.querySelector('.tab-lbl').textContent : '']),
    above: document.getElementById('left-tabs').getBoundingClientRect().bottom <= document.getElementById('procs').getBoundingClientRect().top + 1,
    drawing: [...document.querySelectorAll('#procs .row')].filter((r) => r.getClientRects().length).map((r) => r.querySelector('.lbl').textContent).filter((l) => /^View\/Edit/.test(l)),
  }));
  assert.deepEqual(await impl(), { tabs: [['design', ''], ['sim', ''], ['impl', 'Implementation'], ['files', ''], ['collab', '']], above: true, drawing: [] });
  // (the tabs across the panel: the one in front the room the icons leave)
  const width = await page.eval(() => { const b = document.getElementById('left-tabs'), cs = getComputedStyle(b), t = [...b.querySelectorAll('.tab')].filter((x) => x.getClientRects().length); return [t.at(-1).getBoundingClientRect().right - t[0].getBoundingClientRect().left, b.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)]; });
  assert.ok(Math.abs(width[0] - width[1]) < 1, `the tabs across the panel: ${width}`);
  assert.deepEqual(await heading(), []);
  // (the top selected with its drawing, as Design's tree selects it: the tab's list the top's, no drawing, #1208)
  await page.eval(() => { const A = window.SilinxApp; A.S.sel = { type: 'module', module: 'gates', file: 'basys2/src/gates.vhd', sch: 'basys2/src/gates.sch.json' }; A.renderProcesses(); });
  assert.deepEqual((await impl()).drawing, []);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  assert.deepEqual((await impl()).tabs, [['design', ''], ['sim', ''], ['impl', 'Implementação'], ['files', ''], ['collab', '']]);
  // (the Design page in front: its name, the Implementation tab its icon, its name its tooltip)
  await page.click('#left-tabs .tab[data-page=design]');
  assert.deepEqual((await impl()).tabs.map((t) => t[1]), ['Projeto', '', '', '', '']);
  assert.equal(await page.eval(() => document.getElementById('task-procs-tab').title), 'Implementação');
  assert.equal(await page.eval(() => document.getElementById('task-sim-tab').title), 'Simulação');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await noWarnings(page);
}, { build: DEV });

// #1309, #5939: Design's Close Project, in the project's row's menu (a bar under the tree before #5939); the tree's empty
// space's menu; Portuguese; no bar in either interface
uiTest('#1309 #1384 #5939 Tasks ▸ Design: no bar under the tree, Close Project in the project\'s menu; the tree\'s empty space\'s menu; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TasksClose', template: 'gates-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksClose');
  await page.click('#left-tabs .tab[data-page="design"]');
  assert.equal(await page.eval(() => document.getElementById('task-close-bar')), null);
  // a right-click on the tree's empty space (under its rows): New Source, Add Copy of Source, Close Project (#1384); on a
  // row, the row's menu
  const empty = await page.eval(() => { const t = document.getElementById('hier').getBoundingClientRect(), rows = [...document.querySelectorAll('#hier .row')].filter((r) => r.getClientRects().length);
    return { x: Math.round(t.left + 40), y: Math.round((rows.at(-1).getBoundingClientRect().bottom + t.bottom) / 2) }; });
  const menu = () => page.waitFor(() => { const m = [...document.querySelectorAll('body > .menu-popup .mi')].map((i) => i.textContent.trim()); return m.length ? m : null; }, [], { what: 'the context menu' });
  await page.rightClick(empty);
  assert.deepEqual(await menu(), ['Add Source…', 'Rename Project…', 'Close Project']);
  await page.closeMenus();
  await page.rightClick('#hier .row .lbl', { text: 'gates' });
  assert.ok((await menu()).includes('Rename…'), 'a module\'s menu');
  await page.closeMenus();
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.rightClick(empty);
  assert.deepEqual(await menu(), ['Adicionar Fonte…', 'Mudar o Nome do Projeto…', 'Fechar Projeto']);
  await page.closeMenus();
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // the project's row's Close Project
  await page.rightClick('#hier .row .lbl', { text: 'TasksClose' });
  assert.equal((await menu()).at(-1), 'Close Project');
  await page.click('body > .menu-popup .mi', { text: 'Close Project' });
  await page.waitFor(() => !window.Silinx.project, [], { what: 'closed' });
  await noWarnings(page);
}, { build: DEV });

// #1329, #1330, #5939: Check Design in the project's and the device's menus (the top's Check Syntax, whatever the tree
// selects; disabled with no top; a bar under the tree before #5939); no Create Test Bench (Wizard) in a module's right-click
// menu; Portuguese
uiTest('#1329 #1330 #5939 Tasks ▸ Design: Check Design in the project\'s and the device\'s menus, the top\'s Check Syntax; no Create Test Bench in a module\'s menu; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TasksCheckDesign', template: 'gates-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksCheckDesign');
  await page.click('#left-tabs .tab[data-page="design"]');
  // a row's menu: its items, each [label, disabled]
  const items = async (label) => {
    await page.rightClick('#hier .row .lbl', { text: label });
    const m = await page.waitFor(() => { const x = [...document.querySelectorAll('body > .menu-popup .mi')].map((i) => [i.textContent.trim(), i.classList.contains('disabled')]); return x.length ? x : null; }, [], { what: 'the menu' });
    await page.closeMenus();
    return m;
  };
  const dev = await page.eval(() => document.querySelector('#hier .row[data-key="device"] .lbl').textContent);
  for (const row of ['TasksCheckDesign', dev]) assert.deepEqual((await items(row)).find(([l]) => l === 'Check Design'), ['Check Design', false], row);
  // the top's Check Syntax, with no module selected in the tree
  await page.eval(() => document.querySelectorAll('#hier .row.sel').forEach(r => r.classList.remove('sel')));
  await page.rightClick('#hier .row .lbl', { text: dev });
  await page.click('body > .menu-popup .mi', { text: 'Check Design' });
  await page.waitConsole(/Process "Check Syntax" completed successfully(?! with)/);
  // a module's right-click menu: Check Syntax and the others, no Create Test Bench (Wizard)
  const top = await page.eval(() => window.Silinx.project.top);
  await page.treeRow('#hier', top, { right: true });
  const menu = await page.waitFor(() => { const m = [...document.querySelectorAll('body > .menu-popup .mi')].map(i => i.textContent.trim()); return m.length ? m : null; }, [], { what: 'the menu' });
  await page.closeMenus();
  assert.ok(menu.includes('Check Syntax') && menu.includes('View RTL Schematic'), menu.join(' | '));
  assert.ok(!menu.includes('Create Test Bench (Wizard)…'), menu.join(' | '));
  // disabled with no top module
  await page.eval(async () => (await import('/js/design.js')).unsetTop());
  await page.waitFor(() => !window.Silinx.project.top, [], { what: 'no top' });
  assert.deepEqual((await items(dev)).find(([l]) => l === 'Check Design'), ['Check Design', true]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    assert.ok((await items('TasksCheckDesign')).some(([l]) => l === 'Verificar Projeto'), 'Portuguese');
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  await noWarnings(page);
}, { build: DEV });

// #1321: the toolbar in the header where it was, without Stop, Toolchain Settings and About
uiTest('#1321 Tasks: the toolbar in the header in its place, without Stop, Toolchain Settings and About', E, async (page) => {
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await makeProject(env, { name: 'TasksToolbar', template: 'gates-fpga' });
  await page.openProject('TasksToolbar');
  const L = () => page.eval(() => {
    const vis = (e) => !!e && e.getClientRects().length > 0, tb = document.getElementById('toolbar');
    return { inHeader: tb.parentElement.id === 'topbar',
      cmds: [...tb.querySelectorAll('.tb-btn')].filter(vis).map((b) => b.dataset.cmd), oneLine: document.getElementById('topbar').getBoundingClientRect().height <= 64 };
  });
  assert.deepEqual(await L(), { inHeader: true, cmds: ['newProject', 'open', 'importProject', 'exportProject', 'closeProject', 'print', 'undo', 'redo', 'cut', 'copy', 'paste', 'find'], oneLine: true });
  assert.ok(await page.eval(() => document.getElementById('toolbar').getBoundingClientRect().left < document.getElementById('task-switch').getBoundingClientRect().left), 'before the tasks');
  await noWarnings(page);
}, { build: DEV });

// #1337: a reload comes back to the task in front, also one with no document of its own (Implement with no top), whatever
// task the reopened documents (a simulation) bring forward
uiTest('#1337 #8388 Tasks: a reload on the Implementation tab with no top module comes back there, not in Simulate (its simulation reopened)', E, async (page) => {
  await makeProject(env, { name: 'TasksReloadImpl', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksReloadImpl');
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.click('#task-sim-panel .task-sim-bench .row.sel');
  await page.waitFor(() => /^isim:/.test(window.Silinx.active?.id || ''), [], { what: 'the simulation', timeout: 60000 });
  await page.eval(async () => { const A = window.SilinxApp; A.S.project.top = ''; await A.saveProjectJson(); A.renderProcesses(); });
  await page.implementation();
  await page.waitFor(() => !!document.querySelector('#procs .task-no-top'), [], { what: 'the Implementation tab with no top' });
  await page.reload();
  await page.waitFor(() => window.Silinx?.project?.name === 'TasksReloadImpl' && window.SilinxApp.findDoc('isim:tb_top'), [], { what: 'the project and its simulation again', timeout: 60000 });
  await new Promise((r) => setTimeout(r, 400));
  assert.deepEqual(await page.eval(() => [document.documentElement.dataset.task, document.getElementById('left').dataset.page]), ['edit', 'impl']);
  assert.ok(await page.eval(() => !!document.querySelector('#procs .task-no-top')?.getClientRects().length), 'its note');
  // and from the Simulation tab (#8545): the Simulation tab again
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.reload();
  await page.waitFor(() => window.Silinx?.project?.name === 'TasksReloadImpl' && window.SilinxApp.findDoc('isim:tb_top'), [], { what: 'reopened', timeout: 60000 });
  await new Promise((r) => setTimeout(r, 400));
  assert.deepEqual(await page.eval(() => [document.documentElement.dataset.task, document.getElementById('left').dataset.page]), ['edit', 'sim']);
}, { build: DEV });

// #1339: a reload reopens the documents out of sight: every document brought to the front before the last one was, while
// the work area was hidden; shown again at the end, where the user was
uiTest('#1339 Tasks: a reload reopens the documents out of sight, the work area shown once where the user was', E, async (page) => {
  await makeProject(env, { name: 'TasksReloadHidden', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksReloadHidden');
  for (const f of ['basys2/src/top.vhd', 'basys2/src/knight.vhd', 'basys2/src/counter.v']) await page.eval((p) => window.SilinxApp.openFile(p), f);
  await page.eval(() => window.SilinxApp.openAsm('basys2/src/speed_ctrl.asm.json'));
  await page.waitFor(() => window.Silinx.active?.asmEditor, [], { what: 'the ASM chart' });
  await page.eval(() => window.SilinxApp.openFile('basys2/src/knight.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/knight.vhd');
  // (every change of the document in front noted, and whether the work area was hidden then)
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__fronts = []; new MutationObserver(() => {
    const a = document.querySelector('#doc-tabs > .tab.active'), h = document.documentElement.hasAttribute('data-restoring');
    const w = document.getElementById('workspace'), shown = !!w && getComputedStyle(w).visibility !== 'hidden';
    if (a && window.__fronts.at(-1)?.tab !== a.textContent) window.__fronts.push({ tab: a.textContent, hidden: h && !shown });
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'data-restoring'] });` });
  await page.reload();
  await page.waitFor(() => window.Silinx?.project?.name === 'TasksReloadHidden' && window.Silinx.active?.id === 'file:basys2/src/knight.vhd' && !document.documentElement.hasAttribute('data-restoring'), [], { what: 'reopened', timeout: 60000 });
  const fronts = await page.eval(() => window.__fronts);
  assert.ok(fronts.length >= 2, JSON.stringify(fronts));
  assert.deepEqual(fronts.slice(0, -1).filter((f) => !f.hidden), [], `documents shown while reopening: ${JSON.stringify(fronts)}`);
  assert.ok(/knight\.vhd/.test(fronts.at(-1).tab), JSON.stringify(fronts));
  assert.equal(await page.eval(() => getComputedStyle(document.getElementById('workspace')).visibility), 'visible');
}, { build: DEV, skip: chromeOnly });

// #1403: a reload at start-up shows nothing of the project opening: the app hidden from the first paint until it is back
// where the user was (its task, its document in front, its side panel), then shown once
uiTest('#1403 Tasks: a reload shows the app only once back where the user was, nothing of the project opening', E, async (page) => {
  await makeProject(env, { name: 'TasksReloadStill', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksReloadStill');
  for (const f of ['basys2/src/top.vhd', 'basys2/src/knight.vhd']) await page.eval((p) => window.SilinxApp.openFile(p), f);
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.click('#task-sim-panel .task-sim-bench .row.sel');
  await page.waitFor(() => window.Silinx.active?.id === 'isim:tb_top' && !window.Silinx.active.view.state.running, [], { what: 'SSim', timeout: 60000 });
  // (every change noted while the app is shown: the task, the document in front, the page of the side panel)
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__seen = []; new MutationObserver(() => {
    const app = document.getElementById('app'); if (!app || getComputedStyle(app).visibility === 'hidden') return;
    const d = document.documentElement.dataset, s = [document.getElementById('left')?.dataset.page || '', document.querySelector('#doc-tabs > .tab.active')?.textContent || '', d.side || ''].join('|');
    if (window.__seen.at(-1) !== s) window.__seen.push(s);
  }).observe(document, { subtree: true, childList: true, attributes: true });` });
  await page.reload();
  await page.waitFor(() => window.Silinx?.project?.name === 'TasksReloadStill' && window.Silinx.active?.id === 'isim:tb_top' && !document.documentElement.hasAttribute('data-starting'), [], { what: 'reopened', timeout: 60000 });
  await page.eval(() => new Promise((r) => setTimeout(r, 500)));
  const seen = await page.eval(() => window.__seen);
  assert.ok(seen.length >= 1, JSON.stringify(seen));
  assert.deepEqual([...new Set(seen.map((x) => x.split('|')[0]))], ['sim'], `only the Simulation tab seen (#8545): ${JSON.stringify(seen)}`);
  assert.equal(await page.eval(() => getComputedStyle(document.getElementById('app')).visibility), 'visible');
}, { build: DEV, skip: chromeOnly });

// #1289: a task with no document open has no tab bar (Simulate with no test bench yet: its page alone)
uiTest('#1289 Tasks: no tab bar while the task has no document open (Simulate with no test bench); shown with one', E, async (page) => {
  await makeProject(env, { name: 'TasksNoTabs', template: 'gates-fpga', files: {}, roles: {} });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksNoTabs');
  const bar = () => page.eval(() => { const t = document.getElementById('doc-tabs'); return t.getClientRects().length > 0 && t.getBoundingClientRect().height > 0; });
  // Design, nothing open: no bar
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await closeAll(page);
  await page.waitFor(() => document.documentElement.dataset.nodocs === 'on', [], { what: 'Design with no document' });
  assert.equal(await bar(), false, 'Design: no tab bar');
  // Simulate with no test bench: its page alone, no bar
  await page.eval(async () => { const A = window.SilinxApp; A.S.project.files = A.S.project.files.filter((f) => f.role !== 'sim'); await A.saveProjectJson(); await A.reloadProject(); });
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.waitFor(() => !document.getElementById('task-empty').hidden, [], { what: 'Simulate\'s page' });
  assert.equal(await bar(), false, 'Simulate: no tab bar');
  // a document open in Design: its bar again
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.eval(() => window.SilinxApp.openFile(window.SilinxApp.S.project.files.find((f) => /\.vhd$/.test(f.path)).path));
  await page.waitFor(() => window.Silinx.active?.editor && document.documentElement.dataset.nodocs === undefined, [], { what: 'a document' });
  assert.equal(await bar(), true, 'Design with a document: its tab bar');
  await noWarnings(page);
}, { build: DEV });

// #8388, #8545: a layout kept with the Implement task in front (before #8388, or the Program task before #1172), or the Simulate
// task (before #8545): the project reopened at start-up in Design, its Implementation or Simulation tab in front; the old task's
// own arrangement dropped, Design's kept
uiTest('#8388 #8545 Tasks: a layout kept with Implement or Simulate in front reopens on the side panel\'s Implementation or Simulation tab', E, async (page) => {
  await makeProject(env, { name: 'TasksOldImpl', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksOldImpl');
  for (const [task, tab] of [['impl', 'impl'], ['prog', 'impl'], ['sim', 'sim']]) {
    await page.eval((t) => localStorage.setItem('silinx.tasks', JSON.stringify({ v: 2, task: t, tasks: { [t]: { side: false, max: true, doc: 'summary' }, edit: { side: true, console: true } } })), task);
    await page.reload();
    await page.waitFor((p) => window.Silinx?.project?.name === 'TasksOldImpl' && !document.documentElement.hasAttribute('data-restoring') && document.getElementById('left')?.dataset.page === p, [tab], { what: `${task}: reopened on its tab`, timeout: 30000 });
    const s = await state(page);
    assert.deepEqual([s.task, s.page, s.side, s.max], ['edit', tab, 'open', 'off'], task);
    assert.ok(await shown(page, tab === 'impl' ? '#procs' : '#task-sim-panel') && await page.eval((p) => document.querySelector('#left-tabs .tab.active')?.dataset.page === p, tab), `${task}: its page, its tab active`);
    // (kept as Design's from now on: no Implement or Simulate task written back)
    await page.leftTab('design');
    const kept = await page.eval(() => JSON.parse(localStorage.getItem('silinx.tasks')));
    assert.deepEqual([kept.task, task in kept.tasks, 'page' in kept], ['edit', false, false], task);
  }
  await noWarnings(page);
}, { build: DEV });

// #8388: the task bar's Implement and Collaborate: Design's side panel brought forward on its Implementation and
// Collaboration tabs, Design's on its Design tab, each showing the panel folded before; the button pressed with its tab;
// no Design Summary with the project, Implement's opening it
uiTest('#8388 #8545 Tasks: the task bar\'s Simulate, Implement and Collaborate bring the Simulation, Implementation and Collaboration tabs forward, Design its Design tab; no Design Summary until Implement; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TasksBarTabs', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksBarTabs');
  // (no Design Summary opened with the project: no tab of it, #8388 decided at night 2026-12-14; Implement opens it)
  await page.waitFor(() => !document.documentElement.hasAttribute('data-restoring'), [], { what: 'the project opened' });
  await new Promise((r) => setTimeout(r, 500));
  assert.deepEqual(await page.eval(() => [window.Silinx.docs.map((d) => d.id), [...document.querySelectorAll('#doc-tabs > .tab')].filter((t) => t.getClientRects().length).map((t) => t.textContent)]), [[], []]);
  const where = () => page.eval(() => [document.documentElement.dataset.task, document.getElementById('left').dataset.page, document.documentElement.dataset.side,
    [...document.querySelectorAll('#task-switch .task-btn[aria-current="true"]')].map((b) => b.dataset.task)]);
  const press = async (t, page_) => {
    await page.click(`#task-switch .task-btn[data-task="${t}"]`);
    await page.waitFor((p) => document.getElementById('left').dataset.page === p, [page_], { what: `${t}: the ${page_} tab` });
  };
  await page.click('#task-view [data-act="side"]');   // (the side panel folded: Implement shows it)
  await page.waitFor(() => document.documentElement.dataset.side === 'folded', [], { what: 'the side panel folded' });
  await press('impl', 'impl');
  assert.deepEqual(await where(), ['edit', 'impl', 'open', ['impl']]);
  assert.ok(await shown(page, '#procs'), 'its processes');
  await page.waitFor(() => window.Silinx.active?.id === 'summary', [], { what: 'the Design Summary opened by Implement' });
  await press('collab', 'collab');
  assert.deepEqual(await where(), ['edit', 'collab', 'open', ['collab']]);
  assert.ok(await shown(page, '#collab-page'), 'the Collaboration page');
  // (Design too shows its side panel folded, #8388's open point h: folded, then Simulate, then Design)
  await page.click('#task-view [data-act="side"]');
  await page.waitFor(() => document.documentElement.dataset.side === 'folded', [], { what: 'Design\'s side panel folded' });
  await press('sim', 'sim');
  assert.deepEqual(await where(), ['edit', 'sim', 'open', ['sim']]);
  assert.ok(await shown(page, '#task-sim-panel'), 'the Simulation tab\'s test benches (#8545)');
  await page.click('#task-view [data-act="side"]');
  await page.waitFor(() => document.documentElement.dataset.side === 'folded', [], { what: 'folded again' });
  await press('edit', 'design');
  assert.deepEqual(await where(), ['edit', 'design', 'open', ['edit']]);
  // (a tab chosen by itself: its button pressed)
  await page.leftTab('collab');
  assert.deepEqual((await where())[3], ['collab']);
  await page.leftTab('files');
  assert.deepEqual((await where())[3], ['edit']);
  // Portuguese: their names and tooltips
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('#task-switch .task-btn[data-task="collab"] .lbl').textContent === 'Colaborar', [], { what: 'Portuguese' });
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-switch .task-btn')].map((b) => [b.querySelector('.lbl').textContent, b.title.split(' — ')[0]])),
    [['Projetar', 'Projetar'], ['Simular', 'Simular'], ['Implementar', 'Implementar'], ['Colaborar', 'Colaborar']]);
  await press('impl', 'impl');
  assert.deepEqual((await where())[3], ['impl']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await noWarnings(page);
}, { build: DEV });

// #1265: Implement's processes: no Generate Post-… Simulation Model (Simulate generates them); the constraints' text in
// Implement (I/O Pin Planning's Text view since #5642, Edit Constraints (Text) of before)
uiTest('#1265 #5642 #8085 Tasks ▸ the Implementation tab: no Generate Post-… Simulation Model processes; I/O Pin Planning\'s Text view, the UCF, in Design', E, async (page) => {
  await makeProject(env, { name: 'TasksImplProcs', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksImplProcs');
  await page.implementation();
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((e) => e.textContent.startsWith('Synthesize') && e.getClientRects().length), [], { what: 'Implement\'s Processes' });
  const labels = () => page.eval(() => [...document.querySelectorAll('#procs .lbl')].map((e) => e.textContent));
  const all = await labels();
  assert.deepEqual(all.filter((l) => /Simulation Model/.test(l)), [], all.join(' | '));
  for (const l of ['I/O Pin Planning', 'Generate Text Power Report', 'Generate Post-Place & Route Static Timing', 'Back-annotate Pin Locations']) assert.ok(all.includes(l), l);
  assert.deepEqual(all.filter((l) => /^(User Constraints|Edit Constraints \(Text\)|Check Constraints)$/.test(l)), [], 'no User Constraints, #5642');
  // I/O Pin Planning's Text view: the UCF, on the Design page (#8085; Implement's before), its tab there
  await page.treeRow('#procs', 'I/O Pin Planning', { dbl: true, exact: true });
  await page.waitFor(() => window.Silinx.active?.id === 'pins' && document.querySelector('.doc:not([hidden]) .pp-view[data-view=text]'), [], { what: 'I/O Pin Planning' });
  await page.click('.doc:not([hidden]) .pp-view[data-view=text]');
  await page.waitFor(() => /NET "clk"/.test(document.querySelector('.doc:not([hidden]) .pp-text .cm-content')?.textContent || ''), [], { what: 'the UCF\'s text' });
  assert.equal(await page.eval(() => document.documentElement.dataset.task), 'edit');
  assert.ok(await page.eval(() => [...document.querySelectorAll('#doc-tabs > .tab')].some((t) => t.getClientRects().length && /I\/O Pin Planning/.test(t.textContent))), 'its tab in Design');
  // the Implementation tab kept in front meanwhile (#8388: Implement's documents apart before)
  assert.equal(await page.eval(() => document.getElementById('left').dataset.page), 'impl');
  await noWarnings(page);
}, { build: DEV });

// #1171: a project opens in Design (its Design page), whatever task its documents (the Design Summary: Implement's)
// or the last session left in front: opened from the app, or again at start-up after a reload
uiTest('#1171 #1191 Tasks: a project opens in Design, its Design page; at start-up where the user was; what is opened right after it in front', E, async (page) => {
  await makeProject(env, { name: 'TasksOpenA', template: 'blinky-fpga' });
  await makeProject(env, { name: 'TasksOpenB', template: 'gates-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  const where = () => page.eval(() => [document.documentElement.dataset.task, document.querySelector('#left-tabs .tab.active')?.dataset.page]);
  await page.openProject('TasksOpenA');
  await page.waitFor(() => document.documentElement.dataset.task === 'edit', [], { what: 'Design' });
  assert.deepEqual(await where(), ['edit', 'design']);
  // the Implementation tab in front, its Design Summary (the Files page chosen before): another project opens on the Design page
  await page.click('#left-tabs .tab[data-page=files]');
  await page.implementation();
  await page.waitFor(() => window.Silinx.active?.id === 'summary', [], { what: 'the Design Summary' });
  await page.openProject('TasksOpenB');
  await page.waitFor(() => document.documentElement.dataset.task === 'edit', [], { what: 'Design' });
  assert.deepEqual(await where(), ['edit', 'design']);
  // the Implementation tab in front again, a reload: the app reopens the project at start-up where the user was, on that tab (#1191, #8388)
  await page.implementation();
  await page.waitFor(() => window.Silinx.active?.id === 'summary', [], { what: 'the Design Summary' });
  await page.reload();
  await page.waitFor(() => window.Silinx?.project?.name === 'TasksOpenB' && window.Silinx.active?.id === 'summary', [], { what: 'the project open again', timeout: 30000 });
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(await where(), ['edit', 'impl']);
  // a document opened right after the project opens: in front, not the Design Summary over it (#1191)
  await page.openProject('TasksOpenA');
  await page.eval(() => window.SilinxApp.openImpact());
  await page.waitFor(() => window.Silinx.active?.id === 'impact', [], { what: 'iMPACT in front' });
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(await page.eval(() => window.Silinx.active?.id), 'impact');
  await noWarnings(page);
}, { build: DEV });

// #8359: a project's reopened documents switch no task as it opens: one left with an Implement document in front (its
// Design Summary) opens straight in Design, its Design document in front, the task bar never in Implement on the way;
// the Design Summary stays Implement's, in front once Implement is chosen
uiTest('#8359 Tasks: a project left in Implement opens in Design, never showing Implement for an instant', E, async (page) => {
  await makeProject(env, { name: 'TasksBlinkA', template: 'blinky-fpga' });
  await makeProject(env, { name: 'TasksBlinkB', template: 'gates-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksBlinkA');
  await page.eval(() => window.SilinxApp.openFile('basys2/src/knight.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/knight.vhd', [], { what: 'knight.vhd' });
  await page.implementation();   // (its Design Summary brought forward, #8388)
  await page.waitFor(() => window.Silinx.active?.id === 'summary', [], { what: 'the Design Summary' });
  await page.openProject('TasksBlinkB');
  await page.waitFor(() => document.documentElement.dataset.task === 'edit', [], { what: 'Design' });
  // (every task the bar shows, from now on: each change, not only the last)
  await page.eval(() => { window.__tasks = []; new MutationObserver(() => { const t = document.documentElement.dataset.task; if (window.__tasks.at(-1) !== t) window.__tasks.push(t); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-task'] }); });
  await page.openProject('TasksBlinkA');
  await page.waitFor(() => window.Silinx?.project?.name === 'TasksBlinkA' && window.SilinxApp.findDoc('summary') && !document.documentElement.hasAttribute('data-restoring'), [], { what: 'reopened' });
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual((await page.eval(() => window.__tasks)).filter((t) => t !== 'edit'), [], 'Implement never shown');
  // (the document left in front, the Design Summary: Design's since #8388, Implement's before, which left knight.vhd in front)
  assert.deepEqual(await page.eval(() => [document.documentElement.dataset.task, window.Silinx.active?.id]), ['edit', 'summary']);
  // the Design page, then the Implementation tab chosen (#8388): its Design Summary in front, as choosing Implement did (#1372)
  await page.leftTab('design');
  await page.eval(() => window.SilinxApp.openFile('basys2/src/knight.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/knight.vhd', [], { what: 'knight.vhd' });
  await page.implementation();
  await page.waitFor(() => window.Silinx.active?.id === 'summary', [], { what: 'the Design Summary in front' });
  await noWarnings(page);
}, { build: DEV });

// #1218: the side panel, messages and maximize buttons in the header, right of the theme button, at its right end;
// none in the toolbar's task bar; they still fold and maximize
uiTest('#1218 Tasks: the layout buttons at the top right, after the theme button', E, async (page) => {
  await makeProject(env, { name: 'TasksView', template: 'gates-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksView');
  const where = () => page.eval(() => {
    const v = document.getElementById('task-view'), th = document.getElementById('settings-btn'), top = document.getElementById('topbar');
    const btns = [...v.querySelectorAll('.tb-btn')], r = btns.map((b) => b.getBoundingClientRect()), t = th.getBoundingClientRect();
    return {
      acts: btns.map((b) => b.dataset.act || b.dataset.cmd), inHeader: top.contains(v), afterSettings: th.nextElementSibling === v && r.every((x) => x.left >= t.right && Math.abs((x.top + x.bottom) / 2 - (t.top + t.bottom) / 2) < 2),
      rightEnd: top.getBoundingClientRect().right - r.at(-1).right < 24, inBar: document.querySelectorAll('#task-bar [data-act=side], #task-bar [data-act=console], #task-bar [data-act=max]').length,
    };
  });
  assert.deepEqual(await where(), { acts: ['side', 'console', 'split', 'max'], inHeader: true, afterSettings: true, rightEnd: true, inBar: 0 });
  // they still act
  await page.click('#task-view [data-act="side"]');
  assert.equal((await state(page)).side, 'folded');
  await page.click('#task-view [data-act="side"]');
  await page.click('#task-view [data-act="max"]');
  assert.equal((await state(page)).max, 'on');
  assert.equal(await page.eval(() => document.querySelector('#task-view [data-act="max"]').getAttribute('aria-pressed')), 'true');
  await page.click('#task-view [data-act="max"]');
  await noWarnings(page);
}, { build: DEV });

// #1260: no project open, Design in front (its Start page), every task's button off (#8388: Design's on before), no
// Implementation tab (no Emulate since #8051); a project closed brings Design back
uiTest('#1260 #8388 #8545 Tasks: with no project, every task button is off, no Simulation or Implementation tab, Design in front; a project closed on the Simulation tab brings the Start page back', E, async (page) => {
  await page.eval(() => localStorage.setItem('silinx.tasks', JSON.stringify({ task: 'sim' })));   // (a task kept from before)
  await tasksInterface(page);
  const btns = () => page.eval(() => Object.fromEntries([...document.querySelectorAll('#task-switch .task-btn')].map((b) => [b.dataset.task, !b.disabled])));
  await page.waitFor(() => document.documentElement.dataset.task === 'edit', [], { what: 'Design in front' });
  assert.deepEqual(await btns(), { edit: false, sim: false, impl: false, collab: false });
  const implTab = () => page.eval(() => !!document.getElementById('task-procs-tab')?.getClientRects().length);
  const simTab = () => page.eval(() => !!document.getElementById('task-sim-tab')?.getClientRects().length);
  assert.deepEqual([await implTab(), await simTab()], [false, false], 'no Implementation nor Simulation tab');
  // (drawn once the projects are listed: waited for, #1272)
  await page.waitFor(() => { const e = document.querySelector('#start-page .start-box'); return !!e && e.getClientRects().length > 0; }, [], { what: 'the Start page' });
  // a click on an off task does nothing
  await page.eval(() => document.querySelector('#task-switch .task-btn[data-task="sim"]').click());
  assert.equal(await page.eval(() => document.documentElement.dataset.task), 'edit');
  // a project: every task on
  await makeProject(env, { name: 'TasksNoPj', template: 'blinky-fpga' });
  await page.openProject('TasksNoPj');
  await page.waitFor(() => [...document.querySelectorAll('#task-switch .task-btn')].every((b) => !b.disabled), [], { what: 'the tasks on' });
  assert.deepEqual([await implTab(), await simTab()], [true, true], 'the Implementation and Simulation tabs');
  await page.implementation();
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.waitFor(() => document.getElementById('left').dataset.page === 'sim');
  // closed on the Simulation tab: Design, its Start page, the buttons off
  await page.eval(() => window.SilinxApp.closeProject());
  await page.waitFor(() => !window.Silinx.project && document.documentElement.dataset.task === 'edit', [], { what: 'Design after the close' });
  await page.waitFor(() => document.querySelector('#task-switch .task-btn[data-task="sim"]').disabled, [], { what: 'Simulate off' });
  assert.deepEqual(await btns(), { edit: false, sim: false, impl: false, collab: false });
  assert.deepEqual([await implTab(), await simTab(), await page.eval(() => document.getElementById('left').dataset.page)], [false, false, 'start'], 'its Start page, no Implementation nor Simulation tab');
  await noWarnings(page);
}, { build: DEV });

// #1398, #5939: Implement's I/O Pin Planning and Program FPGA, the project's and the device's menus' (a bar above its
// Processes before #5939); Program FPGA iMPACT's (the design implemented first when it is not); Portuguese
uiTest('#1398 #5939 Tasks ▸ the Implementation tab: I/O Pin Planning and Program FPGA in the project\'s and the device\'s menus, no bar; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TasksImplBar', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksImplBar');
  await page.implementation();
  const dev = 'Basys2';   // (its part its meta, as the Design pane's row's, #7660)
  await page.waitFor((d) => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent === d), [dev], { what: 'the device' });
  assert.equal(await page.eval(() => document.getElementById('task-impl-bar')), null);
  assert.deepEqual((await rowItems(page, '#procs', 'TasksImplBar')).slice(0, 2), ['I/O Pin Planning', 'Program FPGA']);
  // (the device's: Program FPGA first, its I/O Pin Planning among its own)
  const own = await rowItems(page, '#procs', dev);
  assert.deepEqual([own[0], own.includes('I/O Pin Planning')], ['Program FPGA', true]);
  await runRowItem(page, '#procs', 'TasksImplBar', 'I/O Pin Planning');
  await page.waitFor(() => window.Silinx.active?.id === 'pins' && document.documentElement.dataset.task === 'edit', [], { what: 'I/O Pin Planning, in Design (#8085)' });
  // Program FPGA: iMPACT opened beside, its Program FPGA run: not implemented yet, offered first
  await runRowItem(page, '#procs', dev, 'Program FPGA');
  await page.waitDialog('Program FPGA');
  await page.dialogButton('No');
  await page.waitNoDialog();
  assert.deepEqual(await page.eval(() => [window.Silinx.active?.id, document.documentElement.dataset.task, document.getElementById('left').dataset.page]), ['impact', 'edit', 'impl']);
  // an iMPACT open from before, without its Program FPGA to run from here: opened again, and run (#1421)
  await page.eval(() => { delete window.SilinxApp.findDoc('impact').program; });
  await runRowItem(page, '#procs', dev, 'Program FPGA');
  await page.waitDialog('Program FPGA');
  await page.dialogButton('No');
  await page.waitNoDialog();
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => document.querySelector('#task-procs-tab .tab-lbl')?.textContent !== 'Implementation', [], { what: 'Portuguese' });
    assert.deepEqual((await rowItems(page, '#procs', 'TasksImplBar')).slice(0, 2), ['Planeamento de Pinos de E/S', 'Programar FPGA']);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  await noWarnings(page);
}, { build: DEV });

// #1409: the four tasks' side panels alike: their width (as the viewer leaves it), background and text, their tabs'
// row (as high as the documents' tabs beside it) and label, the bar above the tree and its buttons, the tree's rows and
// how far in its first row starts; Simulate's with a simulation as with none; the Start page's buttons a bar as the
// others', its commands' icons shown; the Files page's rows as the trees'
for (const theme of ['light', 'dark']) uiTest(`#1409 #8545 Tasks (${theme}): the side panel's Design, Simulation and Implementation tabs alike (width, background, text, tabs, bars, rows)`, E, async (page) => {
  await makeProject(env, { name: `TasksAlike-${theme}`, template: 'blinky-fpga' });
  await page.setViewport(1440, 900);
  await page.eval((t) => localStorage.setItem('silinx.theme', t), theme);
  await tasksInterface(page);
  assert.equal(await page.eval(() => document.documentElement.dataset.theme), theme);
  await page.openProject(`TasksAlike-${theme}`);
  const look = (panel, tabs, lbl, bar, btn, row) => page.eval((p, t, l, b, bt, rw) => {
    const vis = (e) => e && e.getClientRects().length > 0;
    const q = (s) => [...document.querySelectorAll(s)].find(vis);
    const c = (s, f) => { const e = q(s); return e ? f(getComputedStyle(e), e.getBoundingClientRect()) : null; };
    return { width: c(p, (s, r) => Math.round(r.width)), bg: c(p, (s) => s.backgroundColor), text: c(p, (s) => s.fontSize),
      tabs: c(t, (s, r) => Math.round(r.height)), label: c(l, (s) => `${s.fontSize} ${s.fontWeight}`), bar: c(b, (s, r) => Math.round(r.height)),
      button: c(bt, (s, r) => `${Math.round(r.height)} ${s.fontSize}`), row: c(rw, (s, r) => `${Math.round(r.height)} ${s.fontSize}`),
      // (the first row's twisty from the panel's left edge, its selection as far from both edges)
      indent: Math.round(q(`${rw} .twisty`).getBoundingClientRect().left - q(p).getBoundingClientRect().left),
      inset: Math.round(q(rw).getBoundingClientRect().left - q(p).getBoundingClientRect().left) };
  }, panel, tabs, lbl, bar, btn, row);
  const docTabs = () => page.eval(() => Math.round(document.getElementById('doc-tabs').getBoundingClientRect().height));
  const go = (t) => page.task(t);   // (impl: Design's Implementation tab, #8388)
  await go('edit');
  // (the side panel made wider by the viewer: every task's the same)
  await page.eval(() => { document.getElementById('left').style.width = '380px'; });
  await go('impl');
  const impl = await look('#left', '#left-tabs', '#task-procs-tab .tab-lbl', '#task-impl-bar', '#task-impl-bar .btn', '#procs .row');
  // (the Design Summary open: the documents' tabs beside the side panel's, as high)
  await page.waitFor(() => document.querySelector('#doc-tabs .tab')?.getClientRects().length > 0, [], { what: 'the Design Summary' });
  assert.equal(await docTabs(), impl.tabs, 'the documents\' tabs as high as the side panel\'s');
  await go('edit');
  const edit = await look('#left', '#left-tabs', '#left-tabs .tab.active .tab-lbl', '#left .left-page:not([hidden]) > .task-bar', '#left .left-page:not([hidden]) > .task-bar .btn', '#hier .row');   // (no bar, #5939)
  await go('sim');
  await page.waitFor(() => document.getElementById('task-sim-panel')?.getClientRects().length > 0, [], { what: 'Simulate\'s panel' });
  const sim = await look('#left', '#left-tabs', '#task-sim-tab .tab-lbl', '#task-sim-panel .task-bar', '#task-sim-panel .task-bar .btn', '#task-sim-panel .row');   // (the side panel's own tab, #8545)
  assert.equal(impl.width, 380);
  // (no task's side panel has a bar since #5939: its commands its rows' menus)
  assert.deepEqual([impl.tabs, impl.bar, impl.button, impl.row, impl.indent, impl.inset], [38, null, null, '26 13px', 8, 6]);
  for (const [name, x] of Object.entries({ edit, sim })) assert.deepEqual(x, impl, `${name} as the Implementation tab's`);
  // a simulation: its side panel as with none (its width, tabs, bar, rows), its tabs as high as the documents' beside it
  await page.click('#task-sim-panel .task-sim-bench .row');
  await page.waitFor(() => [...document.querySelectorAll('#task-sim-host .isim-tree .row')].some((r) => r.getClientRects().length), [], { what: 'the simulation', timeout: 60000 });
  const running = await look('#left', '#left-tabs', '#task-sim-tab .tab-lbl', '#task-sim-host .task-bar', '#task-sim-host .task-bar .btn', '#task-sim-host .isim-left .isim-tree .row');
  assert.deepEqual(running, impl, 'the Simulation tab with a simulation as with none');
  // the Start page: no buttons (New Project… and Open Project… its Project Commands', #5939), its commands' icons shown
  // (none were: 0 px wide)
  await go('edit');
  // the Files page: its rows as the trees', its folders' icon the app's (its first folder the board's, sorted before the bench's, #6834, #7200)
  await page.leftTab('files');
  await page.waitFor(() => document.querySelector('#files-page tr[data-file]')?.getClientRects().length > 0, [], { what: 'the Files page' });
  assert.deepEqual(await page.eval(() => ({ rows: [...new Set([...document.querySelectorAll('#files-page tr:not(:first-child)')].map((t) => Math.round(t.getBoundingClientRect().height)))],
    folder: document.querySelector('#files-page .folder-row td').textContent, icon: !!document.querySelector('#files-page .folder-row .ico svg') })),
  { rows: [26], folder: 'basys2/', icon: true });
  // (the Start page: with no project open, #8874)
  await page.eval(() => window.SilinxApp.closeProject());
  await page.leftTab('start');
  await page.waitFor(() => document.querySelector('#start-page .start-box h3')?.getClientRects().length > 0, [], { what: 'the Start page' });
  const start = await page.eval(() => {
    return { buttons: document.querySelectorAll('#start-page .btn').length,
      // (the entries shown, #3479)
      icons: [...new Set([...document.querySelectorAll('#start-page .entry .ico')].filter((e) => e.getClientRects().length).map((e) => Math.round(e.getBoundingClientRect().width)))] };
  });
  assert.deepEqual(start, { buttons: 0, icons: [16] });
  await noWarnings(page);
});

// #1564: a maximized task whose last document is closed leaves maximize: its side panel and messages shown again with its
// page, kept; a document of several closed keeps it maximized
uiTest('#1564 Tasks: the last document of a maximized task closed shows the side panel and the messages again', E, async (page) => {
  await makeProject(env, { name: 'TasksMaxClose', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksMaxClose');
  const closeTab = () => page.click('#doc-tabs > .tab.active .tclose');
  const maximize = async () => { await page.click('#task-view [data-act="max"]'); assert.equal((await state(page)).max, 'on'); };
  const restored = async (t) => {
    await page.waitFor(() => document.documentElement.dataset.max === 'off', [], { what: `${t}: maximize left` });
    const s = await state(page);
    assert.deepEqual([s.task, s.side, s.console, s.empty], [t, 'open', 'open', true], t);
    assert.ok(await shown(page, '#left') && await shown(page, '#console-body'), t);
    assert.equal(await page.eval((t) => JSON.parse(localStorage.getItem('silinx.tasks')).tasks[t].max, t), false, `${t}: kept`);
  };
  // Design: two sources, maximized; one closed: still maximized; the last closed: the side panel and the messages
  await closeAll(page);
  await page.eval(() => window.SilinxApp.openFile('basys2/src/top.vhd'));
  await page.waitForSelector('.doc:not([hidden]) .cm-editor');
  await page.eval(() => window.SilinxApp.openFile('basys2/src/knight.vhd'));
  await page.waitFor(() => (window.Silinx.active?.title || '').includes('knight.vhd'), [], { what: 'the second source' });
  assert.equal((await state(page)).task, 'edit');
  await maximize();
  await closeTab();
  await page.waitFor(() => !(window.Silinx.active?.title || '').includes('knight.vhd'), [], { what: 'the second source closed' });
  assert.deepEqual([(await state(page)).max, (await state(page)).tabs.length], ['on', 1], 'one left: maximized');
  await closeTab();
  await restored('edit');
  // the Implementation tab (#8388: the Implement task before): its Design Summary maximized, closed
  await page.implementation();
  await page.waitFor(() => document.querySelector('#doc-tabs > .tab.active')?.textContent.includes('Design Summary'), [], { what: 'the Design Summary' });
  await maximize();
  await closeTab();
  await restored('edit');
  await page.leftTab('design');
  // Try it (the Board Emulator's until #8051 phase 6; Design's since #8051; on the bench's drawing, #8503): the board
  // maximized, closed
  await tryOwnOnBench(page);
  await maximize();
  await closeTab();
  await restored('edit');
  await noWarnings(page);
}, { build: DEV });

uiTest('#2492 #8545 Tasks: a document closed brings the last one before it forward, a simulation among them (one task)', E, async (page) => {
  await makeProject(env, { name: 'TasksCloseOwn', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksCloseOwn');
  // the documents in the order: top.vhd, the simulation, knight.vhd
  await closeAll(page);
  await page.eval(() => window.SilinxApp.openFile('basys2/src/top.vhd'));
  await page.waitForSelector('.doc:not([hidden]) .cm-editor');
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.click('#task-sim-panel .task-sim-bench .row.sel');
  await page.waitFor(() => window.Silinx.active?.id === 'isim:tb_top', [], { what: 'the simulation', timeout: 60000 });
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.eval(() => window.SilinxApp.openFile('basys2/src/knight.vhd'));
  await page.waitFor(() => (window.Silinx.active?.title || '').includes('knight.vhd'), [], { what: 'the second source' });
  assert.deepEqual(await page.eval(() => window.Silinx.docs.map((d) => d.id)), ['file:basys2/src/top.vhd', 'isim:tb_top', 'file:basys2/src/knight.vhd']);
  // knight.vhd closed: the simulation in front (#8545: the documents one list, no task's own), the Simulation tab with it
  await page.click('#doc-tabs > .tab.active .tclose');
  await page.waitFor(() => !window.Silinx.docs.some((d) => d.id === 'file:basys2/src/knight.vhd'), [], { what: 'the second source closed' });
  await page.waitFor(() => window.Silinx.active?.id === 'isim:tb_top', [], { what: 'the simulation in front' });
  let s = await state(page);
  assert.deepEqual([s.task, s.page, s.tabs, s.empty], ['edit', 'sim', ['top.vhd', 'SSim (tb_top)'], false]);
  // the simulation closed: top.vhd in front, its tab active, its editor shown
  await page.click('#doc-tabs > .tab.active .tclose');
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/top.vhd', [], { what: 'the source in front' });
  s = await state(page);
  assert.deepEqual([s.task, s.tabs, s.empty], ['edit', ['top.vhd'], false]);
  assert.ok(await shown(page, '#doc-tabs > .tab.active .tclose') && await shown(page, '.doc:not([hidden]) .cm-editor'));
  await noWarnings(page);
}, { build: DEV });

// #4021: Implement brought forward opens its Design Summary once summary.js is loaded, which may take a while (a
// loaded machine): by then the viewer may have opened a document or gone to another task, which stays in front, the
// summary behind it (it came over the UCF just opened, or took the viewer back to Implement from a simulation just
// started). summary.js held here (CDP's Fetch) until the viewer has moved on, then let through.
async function holdSummaryJs(page) {
  const held = [];
  const off = page.cdp.on((m) => { if (m.sessionId === page.sessionId && m.method === 'Fetch.requestPaused') held.push(m.params.requestId); });
  await page.send('Network.enable');
  await page.send('Network.setCacheDisabled', { cacheDisabled: true });
  await page.send('Fetch.enable', { patterns: [{ urlPattern: '*/js/summary.js*', requestStage: 'Request' }] });
  return {
    held: () => held.length,
    async release() {
      off();
      await page.send('Fetch.disable');
      for (const id of held) await page.send('Fetch.continueRequest', { requestId: id }).catch(() => {});
      await tick(300);   // (summary.js loaded: the Design Summary opened if it is still wanted, #4021)   // (and the app's next round: the tasks' refresh once a second)
    },
  };
}
const front = (page) => page.eval(() => ({ task: document.documentElement.dataset.task, active: window.Silinx.active?.id,
  shown: [...document.querySelectorAll('#workspace > .doc')].filter((d) => d.getClientRects().length).length }));
// (the constraints opened by I/O Pin Planning, Edit Constraints (Text) gone from the tree, #5642)
uiTest('#4021 #8085 #8388 Tasks: the Design Summary loaded late comes behind: I/O Pin Planning opened meanwhile from the Implementation tab stays in front', E, async (page) => {
  await makeProject(env, { name: 'TasksLateSummaryUcf', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  const hold = await holdSummaryJs(page);
  await page.openProject('TasksLateSummaryUcf');
  await page.implementation();
  assert.ok(hold.held() > 0, 'summary.js held');
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((e) => e.textContent === 'I/O Pin Planning' && e.getClientRects().length), [], { what: 'Implement\'s Processes' });
  await page.treeRow('#procs', 'I/O Pin Planning', { dbl: true, exact: true });
  await page.waitFor(() => window.Silinx.active?.id === 'pins' && window.Silinx.active.pinPlanner, [], { what: 'I/O Pin Planning' });
  await hold.release();
  await page.waitFor(() => window.Silinx.docs.some((d) => d.id === 'summary'), [], { what: 'the Design Summary opened' });
  assert.deepEqual(await front(page), { task: 'edit', active: 'pins', shown: 1 });
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#doc-tabs > .tab')].filter((t) => t.getClientRects().length).map((t) => t.querySelector('.tlabel').textContent).sort()),
    ['Design Summary', 'I/O Pin Planning'], 'the summary behind (in Design since #8388)');
  assert.ok(await page.eval(() => window.Silinx.docs.some((d) => d.id === 'summary')), 'the summary opened');
  await noWarnings(page);
}, { build: DEV, skip: chromeOnly });
uiTest('#4021 #8388 Tasks: the Design Summary loaded late takes no one back to Design: the simulation started meanwhile stays in front', E, async (page) => {
  await makeProject(env, { name: 'TasksLateSummarySim', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  const hold = await holdSummaryJs(page);
  await page.openProject('TasksLateSummarySim');
  const go = (t) => page.task(t);   // (impl: Design's Implementation tab, #8388)
  await go('impl');
  assert.ok(hold.held() > 0, 'summary.js held');
  await go('sim');
  await page.waitFor(() => document.querySelector('#task-sim-panel .task-sim-bench .row')?.getClientRects().length > 0, [], { what: 'Simulate\'s test benches' });
  await page.click('#task-sim-panel .task-sim-bench .row');
  const simShown = () => [...document.querySelectorAll('#task-sim-host .isim-tree .row')].some((r) => r.getClientRects().length);
  await page.waitFor(simShown, [], { what: 'the simulation', timeout: 30000 });
  await hold.release();
  assert.deepEqual({ ...await front(page), page: await page.eval(() => document.getElementById('left').dataset.page) }, { task: 'edit', active: 'isim:tb_top', shown: 1, page: 'sim' });
  assert.ok(await page.eval(simShown), 'the simulation still shown');
  // Design then shows the summary, behind no other of its documents
  await go('impl');
  await page.waitFor(() => window.Silinx.active?.id === 'summary' && window.Silinx.active.el.getClientRects().length > 0, [], { what: 'the Design Summary' });
  await noWarnings(page);
}, { build: DEV, skip: chromeOnly });
