// web/js/silinx.js: the interface and theme preferences, and the matching of the command palette;
// web/index.html + web/css/silinx.css: the interfaces share one page (the Silinx one alone since #6331).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }, configurable: true, writable: true });
let systemDark = false;
globalThis.matchMedia = () => ({ get matches() { return systemDark; }, addEventListener() {} });
globalThis.addEventListener ??= () => {};
globalThis.dispatchEvent ??= () => true;
globalThis.Event ??= class { constructor(type) { this.type = type; } };
const M = await import('../web/js/silinx.js');
const fakeRoot = () => ({ dataset: {}, style: {} });

test('preferences: the Silinx interface following the system theme by default; invalid values ignored', () => {
  mem.clear();
  assert.equal(M.getInterface(), 'silinx');
  assert.equal(M.getTheme(), 'system');
  mem.set(M.THEME_KEY, 'dark');
  assert.equal(M.getTheme(), 'dark');
  mem.set(M.UI_KEY, 'retro'); mem.set(M.THEME_KEY, 'purple');
  assert.equal(M.getInterface(), 'silinx');
  assert.equal(M.getTheme(), 'system');
  assert.equal(M.readPref('x', ['a', 'b'], 'b'), 'b');
});

test('#2451 #6331 a preference saved with an old id (modern) or a retired interface\'s (ise, classic) migrated once to the Silinx one', async () => {
  assert.deepEqual({ ...M.LEGACY_INTERFACES }, { modern: 'silinx' });
  assert.deepEqual({ ...M.RETIRED_INTERFACES }, { ise: 'silinx', classic: 'silinx' });
  for (const [old, now, retired] of [['modern', 'silinx', null], ['ise', 'silinx', 'ise'], ['classic', 'silinx', 'classic']]) {
    mem.clear(); mem.set(M.UI_KEY, old);
    const fresh = await import(`../web/js/silinx.js?migrate=${old}`);   // (on load: the module migrates it)
    assert.equal(mem.get(M.UI_KEY), now, `${old}: stored with the id shown`);
    assert.equal(fresh.getInterface(), now, old);
    assert.equal(fresh.retiredInterface(), retired, `${old}: the Console's line (web/js/app.js) only for a retired one`);
    assert.equal(fresh.migrateInterface(), now, `${old}: once (nothing left to migrate)`);
    assert.equal(fresh.retiredInterface(), retired, `${old}: still what this load migrated`);
  }
  // the ids now, a Tasks of before (#1131), anything else and nothing: left as they are
  for (const v of ['silinx', 'tasks', 'retro', 'constructor']) {
    mem.clear(); mem.set(M.UI_KEY, v);
    assert.equal(M.migrateInterface(), v, v);
    assert.equal(mem.get(M.UI_KEY), v, v);
  }
  mem.clear();
  assert.equal(M.migrateInterface(), null);
  assert.equal(mem.has(M.UI_KEY), false, 'nothing written');
  assert.equal(M.retiredInterface(), null, 'none on a load with none');
  // the development edition's key (dev/, #1243): its own preference migrated too
  mem.set('silinx.dev.ui', 'ise');
  assert.equal(M.migrateInterface('silinx.dev.ui'), 'silinx');
  assert.equal(mem.get('silinx.dev.ui'), 'silinx');
  // no storage (a private window's, blocked): no error
  const saved = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', { get() { throw new Error('blocked'); }, configurable: true });
  try { assert.equal(M.migrateInterface(), null); } finally { Object.defineProperty(globalThis, 'localStorage', { value: saved, configurable: true, writable: true }); }
  mem.clear();
});

test('#2451 #6331 the interfaces\' names: one per interface, the Silinx one alone (a proper name, the same in Portuguese)', async () => {
  assert.deepEqual(Object.keys(M.INTERFACE_NAMES), M.INTERFACES, 'one name per interface, in their order');
  assert.deepEqual(M.INTERFACES.map((id) => M.INTERFACE_NAMES[id].label), ['Silinx']);
  assert.ok(Object.isFrozen(M.INTERFACE_NAMES));
  const { LOCALES } = await import('../web/js/i18n.js');
  assert.deepEqual(M.INTERFACES.map((id) => LOCALES.pt.strings[M.INTERFACE_NAMES[id].label] ?? M.INTERFACE_NAMES[id].label), ['Silinx']);
  assert.equal(LOCALES.pt.strings['ISE style'], undefined, 'the retired one\'s name not translated any more');
  // the retired interface's Console line, in Portuguese too
  assert.equal(LOCALES.pt.strings['The ISE style interface is retired: Silinx opens in the Silinx interface.'], 'A interface ao estilo ISE foi retirada: o Silinx abre na interface Silinx.');
  // never AMD's trademark as an interface's name
  for (const { label } of Object.values(M.INTERFACE_NAMES)) assert.doesNotMatch(label, /Xilinx/);
});

test('effectiveTheme: system follows the OS, light and dark are fixed', () => {
  assert.equal(M.effectiveTheme('system', true), 'dark');
  assert.equal(M.effectiveTheme('system', false), 'light');
  assert.equal(M.effectiveTheme('light', true), 'light');
  assert.equal(M.effectiveTheme('dark', false), 'dark');
});

test('applyPrefs puts data-ui and data-theme on the root, following the theme (#2676)', () => {
  mem.clear();
  const r = fakeRoot();
  systemDark = true;
  assert.deepEqual(M.applyPrefs(r), { ui: 'silinx', theme: 'system', shown: 'dark' });
  assert.equal(r.dataset.ui, 'silinx'); assert.equal(r.dataset.theme, 'dark'); assert.equal(r.style.colorScheme, 'dark');
  systemDark = false;
  M.applyPrefs(r);
  assert.equal(r.dataset.theme, 'light');
  mem.set(M.THEME_KEY, 'dark');
  M.applyPrefs(r);
  assert.equal(r.dataset.theme, 'dark');
  assert.equal(r.style.colorScheme, 'dark');
  mem.set(M.THEME_KEY, 'light');
  assert.equal(M.applyPrefs(r).shown, 'light');
  mem.set(M.THEME_KEY, 'system');
  systemDark = true;
  assert.deepEqual(M.applyPrefs(r), { ui: 'silinx', theme: 'system', shown: 'dark' });
  systemDark = false;
  assert.equal(M.applyPrefs(r).shown, 'light');
});

// #1149: the Tasks interface became the Silinx one (the default, in every build): its look and its layout by tasks;
// a stored 'tasks' (the Tasks interface of before, #1131) the Silinx interface; no third one to choose
test('#1149 #6331 the Silinx interface is the Tasks one, the only one: data-ui silinx, data-layout tasks; a stored tasks or ise read as silinx', () => {
  mem.clear();
  assert.deepEqual(M.INTERFACES, ['silinx']);
  globalThis.document = { documentElement: fakeRoot() };
  assert.equal(M.getInterface(), 'silinx', 'the default');
  const r = fakeRoot();
  mem.set(M.THEME_KEY, 'dark');
  assert.deepEqual(M.applyPrefs(r), { ui: 'silinx', theme: 'dark', shown: 'dark' });
  assert.deepEqual([r.dataset.ui, r.dataset.layout, r.dataset.theme], ['silinx', 'tasks', 'dark']);
  for (const stored of ['tasks', 'ise', 'retro']) {
    mem.set(M.UI_KEY, stored);
    assert.equal(M.getInterface(), 'silinx', stored);
    assert.deepEqual([M.applyPrefs(r).ui, r.dataset.ui, r.dataset.layout], ['silinx', 'silinx', 'tasks'], stored);
  }
  // the retired ISE style interface, the Tasks one of before: not to choose
  mem.set(M.UI_KEY, 'silinx');
  for (const id of ['ise', 'tasks']) {
    M.setInterface(id);
    assert.deepEqual([mem.get(M.UI_KEY), document.documentElement.dataset.ui, document.documentElement.dataset.layout], ['silinx', undefined, undefined], id);
  }
  M.setInterface('silinx');
  assert.deepEqual([mem.get(M.UI_KEY), document.documentElement.dataset.ui, document.documentElement.dataset.layout], ['silinx', 'silinx', 'tasks']);
});

test('setInterface / setTheme store valid values and notify the listeners', () => {
  mem.clear();
  globalThis.document = { documentElement: fakeRoot() };
  const seen = [];
  const off = M.onPrefsChange((p) => seen.push(p));
  M.setInterface('silinx');
  M.setTheme('dark');
  M.setTheme('neon');            // ignored
  M.setInterface('ise');         // ignored (retired, #6331)
  M.setInterface('retro');       // ignored
  off();
  M.setTheme('light');           // no longer heard
  assert.equal(mem.get(M.UI_KEY), 'silinx');
  assert.equal(mem.get(M.THEME_KEY), 'light');
  assert.deepEqual(seen.map((p) => [p.ui, p.theme]), [['silinx', 'system'], ['silinx', 'dark']]);
  M.setInterface('silinx'); M.setTheme('dark');
  M.toggleTheme();
  assert.equal(mem.get(M.THEME_KEY), 'light');
  M.toggleTheme();
  assert.equal(mem.get(M.THEME_KEY), 'dark');
  delete globalThis.document;
});

test('fuzzyScore: substrings first (word starts best), then letters that follow each other or start words', () => {
  const s = M.fuzzyScore;
  assert.equal(s('', 'anything'), 0);
  assert.ok(s('sim', 'View Simulation') > 1000, 'substring at a word start');
  assert.ok(s('sim', 'View Simulation') > s('ula', 'View Simulation'), 'word start beats the middle of a word');
  assert.ok(s('SIM', 'view simulation') > 1000, 'case-insensitive');
  assert.ok(s('nsou', 'Project New Source…') > 0, 'n(ew) sou(rce)');
  assert.ok(s('st', 'Set as Top Module') > 0, 's(et) t(op)');
  assert.equal(s('sim', 'Process Implement Top Module'), null, 'scattered letters do not match');
  assert.equal(s('xyz', 'View Theme Dark'), null);
  assert.ok(s('new sou', 'Project New Source…') > 1000, 'a substring with its space');
  assert.ok(s('newsou', 'Project New Source…') > 0, 'n-e-w s-o-u without the space');
  assert.ok(s('main', 'src/main.vhd') > s('main', 'src/domain_main.vhd'), 'earlier match, shorter text');
});

test('rankEntries: best first, ties in their order, English text also matches, limit', () => {
  const es = [
    { text: 'Ver Simulação', en: 'View Simulation' },
    { text: 'Processo Simular Modelo Comportamental', en: 'Process Simulate Behavioral Model' },
    { text: 'Ajuda Acerca do Silinx', en: 'Help About Silinx' },
    { text: 'src/sim_top.vhd' },
  ];
  assert.deepEqual(M.rankEntries(es, ''), es, 'empty query: everything, in order');
  assert.deepEqual(M.rankEntries(es, '   ', 2), es.slice(0, 2));
  const r = M.rankEntries(es, 'simul');
  assert.deepEqual(r.map((e) => e.en || e.text), ['View Simulation', 'Process Simulate Behavioral Model']);
  assert.deepEqual(M.rankEntries(es, 'about').map((e) => e.en), ['Help About Silinx'], 'English text in the Portuguese interface');
  assert.deepEqual(M.rankEntries(es, 'acerca').map((e) => e.en), ['Help About Silinx'], 'translated text');
  assert.deepEqual(M.rankEntries(es, 'sim_top').map((e) => e.text), ['src/sim_top.vhd']);
  assert.deepEqual(M.rankEntries(es, 'zzz'), []);
});

test('menuCommands: enabled items with an action, submenus as paths, separators and empties skipped', () => {
  let called = '';
  const menus = [
    { label: 'File', items: () => [
      { label: 'New Project…', action: () => { called = 'new'; }, shortcut: 'Ctrl+N' },
      '-', null,
      { label: 'Close Project', action: () => {}, disabled: () => true },
      { label: 'Recent Projects', submenu: [{ label: 'blinky', action: () => { called = 'blinky'; } }] },
    ] },
    { label: 'View', items: [
      { label: 'Theme', submenu: [{ label: 'Dark', checked: true, action: () => {} }, { label: 'Light', action: () => {}, disabled: true }] },
      { label: 'No action here' },
    ] },
  ];
  const cmds = M.menuCommands(menus);
  assert.deepEqual(cmds.map((c) => c.path), ['File › New Project…', 'File › Recent Projects › blinky', 'View › Theme › Dark']);
  assert.deepEqual(cmds[1].group, ['File', 'Recent Projects']);
  assert.equal(cmds[0].shortcut, 'Ctrl+N');
  assert.equal(cmds[2].checked, true);
  cmds[1].action();
  assert.equal(called, 'blinky');
  assert.deepEqual(M.menuCommands(null), []);
});

test('index.html: the page (header, activity bar icons, empty state, early theme script)', () => {
  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8');
  for (const id of ['topbar', 'titlebar', 'toolbar', 'palette-btn', 'settings-btn', 'ws-empty', 'left-tabs', 'doc-tabs', 'console-wrap'])
    assert.match(html, new RegExp(`id="${id}"`), id);
  assert.match(html, /<link rel="stylesheet" href="\/css\/silinx.css">/);
  // (#6593: the title bar the logo alone, the ISE style one's hidden "<project> - [<document>]" gone)
  assert.match(html, /<div id="titlebar"><span class="app-logo" data-no-i18n>S<\/span><\/div>/);
  for (const f of ['web/index.html', 'web/css/silinx.css', 'web/css/app.css', 'web/js/project.js']) assert.doesNotMatch(fs.readFileSync(path.join(ROOT, f), 'utf8'), /(?<!isim-)title-text/, f);
  // the interface and theme are set before the first paint (no flash of the other look)
  const head = html.slice(0, html.indexOf('</head>'));
  // (under the keys of this edition: the site's dev/ its own, web/js/prefs.js, #1243)
  assert.match(head, /var k = \/\\\/dev\\\/\/\.test\(location\.pathname\) \? 'silinx\.dev\.' : 'silinx\.';/);
  assert.match(head, /localStorage\.getItem\(k \+ 'ui'\)/);
  assert.match(head, /prefers-color-scheme: dark/);
  // (the theme: #2676)
  assert.match(head, /d\.setAttribute\('data-theme', dark \? 'dark' : 'light'\);/);
  for (const page of ['start', 'design', 'files', 'teaching', 'collab']) assert.match(html, new RegExp(`data-page="${page}"${page === 'teaching' ? ' hidden' : ''} role="tab"`), page);   // (Teaching, #3533, hidden until the build says it is a development one, #10119; Collaboration, #4215)
  assert.doesNotMatch(html, /data-page="libraries"|id="libs-page"/);   // (the Libraries pane removed, #7387)
  assert.equal((html.match(/class="ico-inline tab-ico" data-icon="m\w+"/g) || []).length, 5);
});

// (the page is the same file in every build: the tab is in it hidden, and showTeachingTab() shows it in the development build)
test('#10119 the page\'s Teaching tab: hidden in a release, shown in the development build', async () => {
  const { setTeaching, teachingOn } = await import('../core/teaching-tab.js');
  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8'), src = fs.readFileSync(path.join(ROOT, 'web/js/teaching-page.js'), 'utf8');
  const [, attrs] = /<div class="tab" data-page="teaching"([^>]*)>/.exec(html);
  const [, body] = /^export function showTeachingTab\(\) \{\n([\s\S]*?)^\}/m.exec(src);
  // the page as it starts in a build, `on` its teachingOn(): the tab hidden as index.html has it, then the page's own function
  const hiddenIn = (on) => {
    const tab = { hidden: /\bhidden\b/.test(attrs) };
    assert.equal(tab.hidden, true, 'before the page\'s script: hidden');
    setTeaching(on);
    new Function('document', 'teachingOn', body)({ querySelector: (q) => (q === '#left-tabs .tab[data-page="teaching"]' ? tab : null) }, teachingOn);
    return tab.hidden;
  };
  try { assert.deepEqual([hiddenIn(false), hiddenIn(true)], [true, false]); } finally { setTeaching(false); }
});

test('silinx.css: the Silinx look applies only under data-ui="silinx"; the ISE style look hides its parts', () => {
  const css = fs.readFileSync(path.join(ROOT, 'web/css/silinx.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  // shared parts (both interfaces): the palette, the empty state, the header wrapper, the m-* controls, kbd keys; the dark
  // theme's tokens and the documents' dark rules (#2676)
  const shared = /^(\.pal\b|\.pal-|#ws-empty|#topbar$|\.m-|\.ws-|#app kbd$|html:not\(\[data-ui="silinx"\]\)|html\[data-theme="dark"\]( |$)|html:not\(\[data-theme="dark"\]\) \.m-moon$)/;
  // the selectors of a rule, split at the commas outside parentheses (:is(a, b))
  const parts = (sel) => { const out = []; let depth = 0, cur = ''; for (const c of sel) { if (c === ',' && !depth) { out.push(cur.trim()); cur = ''; continue; } depth += c === '(' ? 1 : c === ')' ? -1 : 0; cur += c; } out.push(cur.trim()); return out; };
  const selectors = [...css.matchAll(/(^|[{}])\s*([^{}@][^{}]*)\{/g)].map((m) => m[2].trim()).filter((x) => x && !x.startsWith('@'));
  const loose = selectors.filter((sel) => !parts(sel).every((p) => p.startsWith('html[data-ui="silinx"]') || shared.test(p)));
  assert.deepEqual(loose, []);
  // every theme token has a dark value
  const light = css.slice(css.indexOf('html[data-ui="silinx"] {'), css.indexOf('}', css.indexOf('html[data-ui="silinx"] {')));
  const dark = css.slice(css.indexOf('html[data-theme="dark"] {'));
  // (the sizes, lengths only or another token, are the same in both themes: the radius, the rows', bars' and controls' sizes, #1409)
  const tokens = [...light.matchAll(/(--m-[\w-]+):\s*([^;]+);/g)].filter((m) => !/^([\d.]+px( [\d.]+px)*|var\(--m-[\w-]+\))$/.test(m[2].trim())).map((m) => m[1]);
  assert.ok(tokens.includes('--m-bg') && !tokens.includes('--m-radius') && !tokens.includes('--m-row-h'), tokens.join(' '));
  for (const t of tokens) assert.ok(dark.slice(0, dark.indexOf('}')).includes(`${t}:`), `${t} has a dark value`);
  assert.match(css, /html:not\(\[data-ui="silinx"\]\) #top-actions/);
});

// #159: the colours of the pages and dialogs are theme.css's variables, each with a dark value
test('theme.css: the pages\' own colours have a dark value; no colour written in the code of the pages (dark theme, #159)', () => {
  const theme = fs.readFileSync(path.join(ROOT, 'web/css/theme.css'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'web/css/silinx.css'), 'utf8');
  const own = theme.slice(theme.indexOf('--note-bg:'), theme.indexOf('}', theme.indexOf('--note-bg:')));
  const vars = [...own.matchAll(/(--[\w-]+):/g)].map((m) => m[1]);
  assert.deepEqual(vars, ['--note-bg', '--note-border', '--try-it-bar', '--try-it-line', '--try-it-body', '--code-bg', '--frame', '--frame-light', '--frame-lighter',
    '--field-bg', '--field-fg', '--field-border', '--field-bad-bg', '--pin-name', '--drive-bg', '--release-bg', '--expected-bg', '--grey-1', '--grey-2', '--grey-3', '--grey-4', '--grey-5', '--grey-6', '--grey-7',
    '--error-fg', '--error-fg-2', '--log-error', '--log-warning']);
  const start = css.indexOf('html[data-theme="dark"] {');
  const dark = css.slice(start, css.indexOf('}', start));
  assert.deepEqual(vars.filter((v) => !dark.includes(`  ${v}: `)), [], 'a dark value for each');
  // the colours written in the scripts: only these, on purpose (the board emulator's board and LEDs, the FPGA
  // view's colour of a module on its chip, the logo; the emulator's in its board and painting modules since #405)
  const found = [];
  for (const f of fs.readdirSync(path.join(ROOT, 'web/js')).filter((x) => x.endsWith('.js')).sort()) {
    const src = fs.readFileSync(path.join(ROOT, 'web/js', f), 'utf8');
    for (const m of src.matchAll(/\b(background|backgroundColor|color|border\w*|outline)\s*(:|=)\s*['`][^'`]*(#[0-9a-fA-F]{3,8}\b|rgba?\()[^'`]*['`]/g)) found.push(`${f}: ${m[0]}`);
  }
  // (an LED's colour, the board's: written by no script since #4684; the old view's emulator-paint.js gone with #8372 phase 6)
  assert.deepEqual(found, [
    "about-dialog.js: background: '#c4161c'",
    "about-dialog.js: color: '#fff'",
    "fpgaview.js: color = '#4e79a7'",
  ]);
  // the Try it panel's boxes' style sheet: the page's parts (not a board's, a monitor's or a terminal's) in theme colours
  // (the Board Emulator's bar, status line, log and board note gone with its layouts, #8540)
  const emu = fs.readFileSync(path.join(ROOT, 'web/js/emulator-style.js'), 'utf8');   // (its module since #8051 phase 6b)
  // a selector as a RegExp of its text: every RegExp character escaped, the backslash too (CodeQL js/incomplete-sanitization, #2623)
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const s of ['.emu-log .error', '.a\\:b[c] > (d)+e?', 'x\\.y']) assert.match(s, new RegExp(`^${esc(s)}$`), s);
  for (const sel of ['.emu-box h4', '.emu-box td', '.emu-vga-stat', '.emu-serial-bar']) {
    const rules = [...emu.matchAll(new RegExp(`(^|\\} )${esc(sel)} \\{([^}]*)\\}`, 'gm'))].map((m) => m[2]);
    assert.ok(rules.length, sel);
    for (const r of rules) assert.doesNotMatch(r, /#[0-9a-fA-F]{3,8}\b/, `${sel}: ${r}`);
  }
});

// #6333: the retired ISE style interface's style sheets gone: ise-dark.css (#2676) neither in the page nor on the disk, no
// rule of the style sheets for it (data-ui="ise", or the interfaces but the Silinx one, or a page with no layout by tasks),
// but silinx.css's hiding of the Silinx interface's own parts in another interface
test('#6333 the ISE style interface\'s style sheets removed: no ise-dark.css, no rule but the Silinx one\'s for another interface', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'web/css/ise-dark.css')), false);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8'), /ise-dark/);
  const found = [];
  for (const f of fs.readdirSync(path.join(ROOT, 'web/css')).filter((x) => x.endsWith('.css')).sort()) {
    const css = fs.readFileSync(path.join(ROOT, 'web/css', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of css.matchAll(/[^{}]*(data-ui="ise"|:not\(\[data-ui="silinx"\]\)|:not\(\[data-layout="tasks"\]\))[^{}]*\{/g)) found.push(`${f}: ${m[0].trim()}`);
  }
  assert.deepEqual(found, [
    'silinx.css: html:not([data-ui="silinx"]) #top-actions, html:not([data-ui="silinx"]) .m-steps,\nhtml:not([data-ui="silinx"]) .tab-ico, html:not([data-ui="silinx"]) #ws-empty {',
  ]);
});

// #6334: the code only the ISE style layout reached gone: the scripts read the interface (data-ui) and the layout
// (data-layout) only in the registry and its hooks for another interface; Import Source… is the device row's, the PS
// row's and the device menu's, never Add Copy of Source…; the module's menu has no Create Test Bench (Wizard)… (its test
// benches the Test page's); the Implementation view's flow files' rows (flow-files-tree.js) gone
test('#6334 the ISE style layout\'s code removed: data-ui and data-layout read by the hooks only, Import Source…, no Create Test Bench (Wizard)… in the module\'s menu', () => {
  const js = (f) => fs.readFileSync(path.join(ROOT, 'web/js', f), 'utf8');
  const reads = [];
  for (const f of fs.readdirSync(path.join(ROOT, 'web/js')).filter((x) => x.endsWith('.js') && !x.startsWith('i18n')).sort()) {
    for (const m of js(f).matchAll(/^.*dataset\.(layout|ui)\b.*$/gm)) reads.push(`${f}: ${m[1]}`);
  }
  assert.deepEqual(reads, ['isim.js: layout', 'print-view.js: ui', 'silinx.js: ui', 'silinx.js: layout',
    'split-view.js: layout', 'tasks-prog.js: layout', 'tasks.js: layout']);
  for (const f of ['design-bench.js', 'device-menu.js', 'design.js', 'design-menus.js', 'wizards.js']) assert.doesNotMatch(js(f), /Add Copy of Source|'Association:'/, f);
  // (one Add Source, #6417: the device row's and the PS row's [Add Source], the device's menu's, no Import Source)
  assert.equal((js('design-bench.js').match(/title: 'Add Source…'/g) || []).length, 2, 'the device row\'s and the PS row\'s [Add Source]');
  assert.match(js('device-menu.js'), /\{ label: 'Add Source…', action: wizard\('newSourceWizard'/);
  for (const f of ['design-bench.js', 'device-menu.js', 'design.js', 'design-menus.js', 'menus.js', 'tasks-menus.js', 'wizards.js']) assert.doesNotMatch(js(f), /'(New|Import) Source…'|addSourceTitle/, f);
  const menu = js('design-menus.js').match(/function moduleContextMenu[\s\S]*?\n}\n/)[0];   // (the Design pane's menus, #7198)
  assert.doesNotMatch(menu, /Create Test Bench \(Wizard\)/);
  assert.match(menu, /'Verify Assertions…'/);
  assert.equal(fs.existsSync(path.join(ROOT, 'web/js/flow-files-tree.js')), false);
  assert.match(fs.readFileSync(path.join(ROOT, 'web/js/print-view.js'), 'utf8'), /dataset\.ui \|\| 'silinx'/);
});

// #6411: the ISE style interface's menu bar removed: none in the page, no build of it (ui.js menuBar, its F10 / Alt keyboard);
// the menus' definitions kept (the command palette, Settings, the MCP's parity and the tests read them)
test('#6411 no menu bar: not in the page, not built; the menus\' definitions kept', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  assert.doesNotMatch(read('web/index.html'), /id="menubar"/);
  assert.doesNotMatch(read('web/js/ui.js'), /export function menuBar|\.menubar|'F10'/);
  const menus = read('web/js/menus.js');
  assert.doesNotMatch(menus, /menuBar\(/);
  assert.match(menus, /panes\.menus = \[/);
  assert.doesNotMatch(read('web/js/tasks.js'), /\$\('menubar'\)/);
  for (const f of fs.readdirSync(path.join(ROOT, 'web/css')).filter((x) => x.endsWith('.css'))) assert.doesNotMatch(read(`web/css/${f}`).replace(/\/\*[\s\S]*?\*\//g, ''), /menubar/, f);
});

// #6412: the ISE style interface's view select (Implementation / Simulation) and the splitter above its Processes removed:
// the view is the app's state alone (setView), set by the tasks
test('#6412 no view select and no processes splitter: not in the page, not read by the scripts or the style sheets', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  assert.doesNotMatch(read('web/index.html'), /class="view-select"|id="left-split"|name="view"/);
  for (const f of fs.readdirSync(path.join(ROOT, 'web/js')).filter((x) => x.endsWith('.js'))) assert.doesNotMatch(read(`web/js/${f}`), /input\[name=view|left-split|view-select/, f);
  for (const f of fs.readdirSync(path.join(ROOT, 'web/css')).filter((x) => x.endsWith('.css'))) assert.doesNotMatch(read(`web/css/${f}`).replace(/\/\*[\s\S]*?\*\//g, ''), /view-select|left-split/, f);
});

// #6413: the ISE style interface's status bar removed (its texts shown nowhere in the Silinx interface: each document has
// its own status line): not in the page; app.js's status(), the device's and the storage's texts gone
test('#6413 no application status bar: not in the page, nothing writes to it', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  assert.doesNotMatch(read('web/index.html'), /id="statusbar"|status-text|status-device|status-storage/);
  for (const f of fs.readdirSync(path.join(ROOT, 'web/js')).filter((x) => x.endsWith('.js'))) assert.doesNotMatch(read(`web/js/${f}`), /statusbar|status-text|status-device|status-storage|updateStorageStatus|hdlStatus/, f);
  assert.doesNotMatch(read('web/js/app.js'), /export function status\(/);
  for (const f of fs.readdirSync(path.join(ROOT, 'web/css')).filter((x) => x.endsWith('.css'))) assert.doesNotMatch(read(`web/css/${f}`).replace(/\/\*[\s\S]*?\*\//g, ''), /#statusbar|#status-storage/, f);
});

test('the Keyboard Shortcuts dialog lists the command palette', () => {
  const src = fs.readFileSync(path.join(ROOT, 'web/js/wizards.js'), 'utf8');
  assert.match(src, /\['Ctrl\/Cmd\+K', 'Command palette: search commands and files'\]/);
});
