// UI: the Silinx interface (the default, its layout by tasks: #1149; the only one since the ISE style one was retired,
// #6331, so no View ▸ Interface) — layout, light / dark theme (following the system), command palette, Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { TEXTS, untranslated } from './i18n-check.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const CTRL = 2;
// these tests start from the default interface: not when the suite runs in a forced one
const O = { skip: process.env.SILINX_UI_INTERFACE ? `interface forced to '${process.env.SILINX_UI_INTERFACE}' (SILINX_UI_INTERFACE)` : undefined };
const ui = (page) => page.eval(() => ({ ui: document.documentElement.dataset.ui, theme: document.documentElement.dataset.theme }));
// relative luminance of the computed background of an element (0 = black, 1 = white)
const LUM = `window.__lum = (sel) => {
  const m = getComputedStyle(document.querySelector(sel)).backgroundColor.match(/[\\d.]+/g).map(Number);
  return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255;
};`;

// the header's Settings (#1314): its entries, or one chosen (an entry of a submenu: item and sub)
async function settingsMenu(page, item, sub) {
  await page.closeMenus();
  await page.click('#settings-btn');
  await page.waitForSelector('body > .menu-popup .mi');
  const labels = await page.eval(() => [...document.querySelectorAll('body > .menu-popup:not(.sub) > .mi .lbl')].map((l) => l.textContent));
  if (!item) { await page.closeMenus(); return labels; }
  if (!sub) { await page.click('body > .menu-popup:not(.sub) > .mi', { index: labels.indexOf(item) }); return labels; }
  await page.hover(await page.point('body > .menu-popup:not(.sub) > .mi', { index: labels.indexOf(item) }));
  await page.waitForSelector('.menu-popup.sub .mi');
  const subs = await page.eval(() => [...document.querySelectorAll('.menu-popup.sub .mi .lbl')].map((l) => l.textContent));
  await page.click('.menu-popup.sub .mi', { index: subs.indexOf(sub) });
  return subs;
}

async function subMenu(page, menu, item, sub) {
  const items = await page.openMenu(menu);
  const idx = items.findIndex((x) => x.label === item);
  assert.ok(idx >= 0, `${menu} ▸ ${item}`);
  await page.hover(await page.point('body > .menu-popup > .mi', { index: idx }));
  await page.waitForSelector('.menu-popup.sub .mi');
  const subs = await page.eval(() => [...document.querySelectorAll('.menu-popup.sub .mi')].map((r) => ({ label: r.querySelector('.lbl').textContent, checked: r.querySelector('.chk').textContent === '✓' })));
  if (sub) await page.click('.menu-popup.sub .mi', { index: subs.findIndex((s) => s.label === sub) });
  else await page.closeMenus();
  return subs;
}

// #1149: the Silinx interface is the Tasks one (its layout by tasks, data-layout="tasks"): the header with the search and
// the task switcher, Design's pages as tabs above its panel, the document and console tabs on top, the task's empty state
// #1314: the header's Settings, in place of the light / dark switch: About, Language, Theme (Interface once there are two
// interfaces, #6331), Skin (#6347), Device Languages… (#7192, #7243), the update checks,
// the keyboard shortcuts, Pen and Touch Test… (#9160), Tell Us Who You Are, Help & Feedback (#6938: test/ui/feedback.test.js); in Portuguese
uiTest('#1314 #6331 the header\'s Settings: About, Language, Theme, Check for Updates, Keyboard Shortcuts, Tell Us Who You Are; Portuguese', E, async (page) => {
  assert.equal(await page.eval(() => document.getElementById('theme-btn')), null, 'no light / dark switch');
  assert.deepEqual(await settingsMenu(page), ['About Silinx', 'Language', 'Theme', 'Skin', 'Boolean Notation', 'Schematic Symbols', 'Device Languages…', 'Toolchain Settings…', 'Check for Updates…', 'Check for Updates at Start-up', 'Keyboard Shortcuts', 'Pen and Touch Test…', 'Tell Us Who You Are…', 'Help & Feedback']);
  await settingsMenu(page, 'About Silinx');
  await page.waitDialog('About Silinx');
  await page.key('Escape');
  await page.waitNoDialog();
  await settingsMenu(page, 'Toolchain Settings…');
  await page.waitDialog('Toolchain Settings');
  await page.key('Escape');
  await page.waitNoDialog();
  await settingsMenu(page, 'Keyboard Shortcuts');
  await page.waitDialog('Keyboard Shortcuts');
  await page.key('Escape');
  await page.waitNoDialog();
  assert.deepEqual(await settingsMenu(page, 'Theme', 'Light'), ['System', 'Light', 'Dark']);
  await page.waitFor(() => document.documentElement.dataset.theme === 'light');
  assert.deepEqual(await settingsMenu(page, 'Language', 'Português'), ['English', 'Português']);
  await page.waitFor(() => document.getElementById('settings-btn').title === 'Definições', [], { what: 'Portuguese' });
  assert.deepEqual(await settingsMenu(page), ['Acerca do Silinx', 'Idioma', 'Tema', 'Aspeto', 'Notação Booleana', 'Símbolos Esquemáticos', 'Linguagens dos Dispositivos…', 'Definições da Toolchain…', 'Procurar Atualizações…', 'Procurar Atualizações no Arranque', 'Atalhos de Teclado', 'Teste de Caneta e Toque…', 'Diga-nos Quem É…', 'Ajuda e Comentários']);
  // (Keyboard Shortcuts' drawing keys in Portuguese, #4123)
  await settingsMenu(page, 'Atalhos de Teclado');
  await page.waitDialog('Atalhos de Teclado');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-body tr')].slice(-4).map((r) => [...r.cells].map((c) => c.textContent))), [['F1 (esquemático)', 'Informação do Símbolo selecionado'], ['R / Del (circuito)', 'Rodar / apagar a peça selecionada'], ['Esc (circuito)', 'Terminar o fio, parar Experimentar, ou voltar a Selecionar'], ['Esc (diagrama de estados, ASM, rede de Petri)', 'Voltar à seta (uma ferramenta de adicionar fica ativa a cada clique até lá)']]);
  await page.key('Escape');
  await page.waitNoDialog();
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
}, { ui: 'silinx' });

uiTest('Silinx interface by default: the Tasks layout, header with search and the tasks, Design\'s tabs on top, tabs on top, empty state', E, async (page) => {
  await page.waitForSelector('#start-page .start-box');
  assert.deepEqual(await ui(page), { ui: 'silinx', theme: 'light' });
  const L = await page.eval(() => {
    const r = (id) => document.getElementById(id).getBoundingClientRect();
    const vis = (sel) => { const e = document.querySelector(sel); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none'; };
    return {
      layout: [document.documentElement.dataset.layout, document.documentElement.dataset.task],
      // (no menu bar: the toolbar in the header, in one line with the title and the search, #1321)
      header: Math.abs(r('titlebar').top - r('toolbar').top) < 12 && Math.abs(r('palette-btn').top - r('toolbar').top) < 12,
      tasks: [...document.querySelectorAll('#task-switch .task-btn')].map((b) => b.textContent.trim()),
      // Design's pages: a row of tabs above its panel
      pages: { dir: getComputedStyle(document.getElementById('left-tabs')).flexDirection, above: r('left-tabs').top < r('left-pages').top, icons: document.querySelectorAll('#left-tabs .tab-ico svg').length },
      tabsOnTop: r('doc-tabs').top < r('workspace').top,
      consoleTabsOnTop: r('console-tabs').top < r('console-body').top,
      empty: [vis('#task-empty'), document.querySelector('#task-empty h2')?.textContent],
      project: document.getElementById('title-project'),
      titlebar: document.getElementById('titlebar').innerText,
      iseTitle: vis('#title-text'),
    };
  });
  assert.deepEqual(L.layout, ['tasks', 'edit']);
  assert.ok(L.header, 'the toolbar in the header, in one line with the title and the search');
  assert.deepEqual(L.tasks, ['Design', 'Simulate', 'Implement', 'Collaborate']);   // (no Program: Implement's, #1172; no Emulate, #8051; Implement and Collaborate Design's tabs, #8388)
  assert.deepEqual(L.pages, { dir: 'row', above: true, icons: await page.eval(() => document.querySelectorAll('#left-tabs .tab').length) });
  assert.ok(L.tabsOnTop, 'document tabs above the editor');
  assert.ok(L.consoleTabsOnTop, 'Console / Errors / Warnings above the log');
  assert.deepEqual(L.empty, [true, 'Start'], 'no project: Start\'s empty state (#8388)');
  assert.equal(L.project, null, 'no project chip in the header (#1042)');
  assert.doesNotMatch(L.titlebar, /Silinx|\d+\.\d+\.\d+/, 'no product and version in the header (#987)');
  assert.equal(L.iseTitle, false);
  // a project: Design's empty state goes away with its first document
  await makeProject(env, { name: 'SilinxPj', template: 'blinky-fpga' });
  await page.openProject('SilinxPj');
  await page.eval(() => window.SilinxApp.openFile('basys2/src/top.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/top.vhd' && window.Silinx.active.editor, [], { what: 'the editor' });
  assert.equal(await page.eval(() => document.getElementById('task-empty').getClientRects().length), 0);
  // Design's pages are reachable with the keyboard
  await page.eval(() => document.querySelector('#left-tabs .tab[data-page=files]').focus());
  await page.key('Enter');
  assert.equal(await page.eval(() => document.querySelector('#left-tabs .tab.active').dataset.page), 'files');
  await page.leftTab('design');
  assert.equal(await page.eval(() => document.querySelector('.left-page[data-page=design]').hidden), false);
}, O);

// #6331: the ISE style interface retired, the Silinx one the only one: no View ▸ Interface to choose (the menu comes back
// with a second interface); setInterface('ise') does nothing
uiTest('#6331 View ▸ Interface: none, the Silinx interface the only one; the retired ISE style one not to choose', E, async (page) => {
  await page.waitForSelector('#start-page .start-box');
  const view = (await page.openMenu('View')).map((x) => x.label);
  await page.closeMenus();
  assert.ok(view.includes('Theme') && view.includes('Language'), view.join(' | '));
  assert.ok(!view.includes('Interface'), view.join(' | '));
  await page.eval(async () => (await import('/js/silinx.js')).setInterface('ise'));
  assert.deepEqual(await page.eval(() => [document.documentElement.dataset.ui, document.documentElement.dataset.layout, localStorage.getItem('silinx.ui')]), ['silinx', 'tasks', null]);
}, O);

// #987: the Silinx header does not show the product and version (Silinx 15.12.0): the logo and the project; the product
// and version the logo's tooltip and the window's title
uiTest('#987 the header: the project, not the product and version', E, async (page) => {
  const head = () => page.eval(() => ({ text: document.getElementById('titlebar').innerText.replace(/\s+/g, ' ').trim(),
    logo: document.querySelector('#titlebar .app-logo').title, window: document.title }));
  const none = await head();
  assert.doesNotMatch(none.text, /Silinx|\d+\.\d+\.\d+/);
  assert.match(none.logo, /^Silinx \S/);
  assert.match(none.window, /^Silinx \S+( \(.*\))?$/);   // (no \"Project Navigator\" in the tab, #3224)
  await makeProject(env, { name: 'HeadPj', template: 'gates-fpga' });
  await page.openProject('HeadPj');
  const pj = await head();
  assert.doesNotMatch(pj.text, /Silinx|\d+\.\d+\.\d+/);
  assert.match(pj.window, /^HeadPj — Silinx \S/);
  assert.equal(pj.text, 'S');   // (no project chip, #1042; the project in the window's title and in Design)
}, O);

uiTest('theme: follows the system, View ▸ Theme ▸ Dark / Light / System, header button; remembered', E, async (page) => {
  await page.waitForSelector('#start-page .start-box');
  await page.eval(LUM);
  assert.ok(await page.eval(() => window.__lum('body')) > 0.9, 'light by default');
  // the system switches to dark: the page follows (theme = System)
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await page.waitFor(() => document.documentElement.dataset.theme === 'dark', [], { what: 'dark from the system' });
  assert.ok(await page.eval(() => window.__lum('body')) < 0.15, 'dark background');
  assert.ok(await page.eval(() => window.__lum('#topbar')) < 0.15, 'dark header');
  assert.equal(await page.eval(() => getComputedStyle(document.documentElement).colorScheme), 'dark');
  // View ▸ Theme ▸ Light: fixed, whatever the system says
  let subs = await subMenu(page, 'View', 'Theme');
  assert.deepEqual(subs, [{ label: 'System', checked: true }, { label: 'Light', checked: false }, { label: 'Dark', checked: false }]);
  await subMenu(page, 'View', 'Theme', 'Light');
  await page.waitFor(() => document.documentElement.dataset.theme === 'light');
  assert.equal(await page.eval(() => localStorage.getItem('silinx.theme')), 'light');
  // the header's Settings ▸ Theme ▸ Dark (#1314: in place of the light / dark switch)
  await settingsMenu(page, 'Theme', 'Dark');
  await page.waitFor(() => document.documentElement.dataset.theme === 'dark');
  assert.equal(await page.eval(() => localStorage.getItem('silinx.theme')), 'dark');
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  assert.equal((await ui(page)).theme, 'dark', 'a chosen theme ignores the system');
  // remembered, and set before the first paint (the early script of index.html)
  await page.reload();
  assert.equal((await ui(page)).theme, 'dark');
  // an editor in the dark theme: a dark editor
  await makeProject(env, { name: 'DarkPj', template: 'blinky-fpga' });
  await page.openProject('DarkPj');
  await page.eval(() => window.SilinxApp.openFile('basys2/src/top.vhd'));
  await page.waitForSelector('.doc:not([hidden]) .cm-editor');
  await page.eval(LUM);
  assert.ok(await page.eval(() => window.__lum('.doc:not([hidden]) .cm-editor')) < 0.15, 'dark editor');
  // back to System
  await subMenu(page, 'View', 'Theme', 'System');
  await page.waitFor(() => document.documentElement.dataset.theme === 'light');
  assert.equal(await page.eval(() => localStorage.getItem('silinx.theme')), 'system');
}, O);

uiTest('command palette: Ctrl+K, search, arrow keys, Enter runs a command or opens a file, Escape, header button', E, async (page) => {
  await makeProject(env, { name: 'PalPj', template: 'blinky-fpga' });
  await page.openProject('PalPj');
  await page.key('k', { modifiers: CTRL });
  await page.waitForSelector('.pal-overlay .pal-input');
  assert.equal(await page.eval(() => document.activeElement.className), 'pal-input');
  const all = await page.eval(() => document.querySelectorAll('.pal-item').length);
  assert.ok(all > 20, `${all} commands and files`);
  assert.equal(await page.eval(() => document.querySelector('.pal-input').getAttribute('aria-activedescendant')), 'pal-0');
  // a command: About
  await page.type('about');
  await page.waitFor(() => document.querySelector('.pal-item.sel .pal-label')?.textContent === 'About Silinx', [], { what: 'About first' });
  await page.key('Enter');
  await page.waitDialog('About Silinx');
  assert.equal(await page.eval(() => document.querySelectorAll('.pal-overlay').length), 0);
  await page.key('Escape');
  await page.waitNoDialog();
  // a file: arrows move the selection, Enter opens it
  await page.click('#palette-btn');
  await page.waitForSelector('.pal-overlay .pal-input');
  await page.type('top');
  await page.waitFor(() => [...document.querySelectorAll('.pal-item')].some((e) => e.classList.contains('pal-file')));
  const files = await page.eval(() => [...document.querySelectorAll('.pal-item')].map((e, i) => [i, e.classList.contains('pal-file'), e.querySelector('.pal-label').textContent]));
  const target = files.find(([, f, l]) => f && l === 'basys2/src/top.vhd');
  assert.ok(target, `basys2/src/top.vhd listed: ${JSON.stringify(files)}`);
  for (let i = 0; i < target[0]; i++) await page.key('ArrowDown');
  assert.equal(await page.eval(() => document.querySelector('.pal-item.sel .pal-label').textContent), 'basys2/src/top.vhd');
  await page.key('Enter');
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/top.vhd', [], { what: 'top.vhd open' });
  // nothing found; Escape closes; a click outside closes
  await page.key('k', { modifiers: CTRL });
  await page.waitForSelector('.pal-overlay');
  await page.type('qqqzzz');
  await page.waitFor(() => !document.querySelector('.pal-empty').hidden);
  assert.equal(await page.eval(() => document.querySelector('.pal-empty').textContent), 'No matching commands or files');
  await page.key('Escape');
  await page.waitFor(() => !document.querySelector('.pal-overlay'));
  await page.key('p', { modifiers: CTRL | 8 });   // Ctrl+Shift+P
  await page.waitForSelector('.pal-overlay');
  await page.click({ x: 20, y: 600 });
  await page.waitFor(() => !document.querySelector('.pal-overlay'));
  // disabled menu items are not offered; a checked item shows its mark
  await page.key('k', { modifiers: CTRL });
  await page.waitForSelector('.pal-overlay');
  await page.type('implementation');
  const impl = await page.eval(() => [...document.querySelectorAll('.pal-item')].map((e) => [e.querySelector('.pal-kind').textContent, e.querySelector('.pal-label').textContent, !!e.querySelector('.pal-check')]));
  assert.deepEqual(impl[0], ['View', 'Implementation', true]);
  await page.key('Escape');
  // not while a dialog is open
  await page.menu('Help', 'Keyboard Shortcuts');
  await page.waitDialog('Keyboard Shortcuts');
  assert.match(await page.eval(() => document.querySelector('.dlg-body').textContent), /Ctrl\/Cmd\+KCommand palette/);
  // the drawings' keys too (#4123): the schematic's F1, the circuit's R, Del and Esc, an add tool's Esc
  const rows = await page.eval(() => [...document.querySelectorAll('.dlg-body tr')].slice(-4).map((r) => [...r.cells].map((c) => c.textContent)));
  assert.deepEqual(rows, [['F1 (schematic)', 'Symbol Info of the selected symbol'], ['R / Del (circuit)', 'Turn / delete the selected part'], ['Esc (circuit)', 'End the wire, stop Try it, or back to Select'], ['Esc (state diagram, ASM chart, Petri net)', 'Back to the arrow (an add tool stays on for every click until then)']]);
  await page.key('k', { modifiers: CTRL });
  assert.equal(await page.eval(() => document.querySelectorAll('.pal-overlay').length), 0);
  await page.key('Escape');
}, O);

uiTest('Portuguese: the Silinx header, buttons, empty state and palette are translated', E, async (page) => {
  await page.waitForSelector('#start-page .start-box');
  await page.eval(TEXTS);
  const en = await page.eval(() => window.__uiTexts(document.getElementById('app')));
  await subMenu(page, 'View', 'Language', 'Português');
  await page.waitFor(() => document.documentElement.lang === 'pt');
  const pt = await page.eval(() => window.__uiTexts(document.getElementById('app')));
  assert.deepEqual(untranslated(en, pt), []);   // (the first task too: Projetar, #4953)
  const T = await page.eval(() => ({
    search: document.querySelector('.m-search-text').textContent,
    tasks: [...document.querySelectorAll('#task-switch .task-btn')].map((b) => b.textContent.trim()),
    empty: document.querySelector('#task-empty p').textContent,
    settings: document.getElementById('settings-btn').getAttribute('title'),
  }));
  assert.deepEqual(T, {
    // (Projetar: the Design task, a verb as its neighbours, not the Design pane's Projeto, #4953)
    search: 'Procurar comandos e ficheiros…', tasks: ['Projetar', 'Simular', 'Implementar', 'Colaborar'],
    empty: 'Abra ou crie um projeto.', settings: 'Definições',
  });
  assert.deepEqual((await subMenu(page, 'Ver', 'Tema')).map((s) => s.label), ['Sistema', 'Claro', 'Escuro']);
  // the palette in Portuguese: found by the Portuguese and by the English name
  await page.key('k', { modifiers: CTRL });
  await page.waitForSelector('.pal-overlay');
  assert.equal(await page.eval(() => document.querySelector('.pal-input').placeholder), 'Procurar comandos e ficheiros…');
  await page.type('acerca');
  await page.waitFor(() => /Acerca/.test(document.querySelector('.pal-item.sel .pal-label')?.textContent || ''), [], { what: 'Acerca found' });
  await page.eval(() => { const i = document.querySelector('.pal-input'); i.value = ''; i.dispatchEvent(new Event('input')); });
  await page.type('about');
  await page.waitFor(() => /Acerca/.test(document.querySelector('.pal-item.sel .pal-label')?.textContent || ''), [], { what: 'About found in Portuguese' });
  assert.match(await page.eval(() => document.querySelector('.pal-foot').textContent), /para navegar.*para executar.*para fechar/);
  await page.key('Escape');
}, O);
