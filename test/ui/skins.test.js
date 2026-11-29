// UI: the window's skin (#6347, web/js/skins.js, web/js/skin-pref.js, web/css/skins.css). The tests run with no skin
// (the harness stores "No Skin", whatever the date); here View ▸ Skin chooses one: its accent on the frame (the top bar,
// the side panel, the documents' tabs) and never on a document or the console, its bar, its drawings in their places
// (no click taken), its logo, in light and dark; No Skin clears it all; Automatic follows the date (31 December: New
// Year); ?skin=off wins over the choice; the motion only when the system allows it; the labels in Portuguese; nothing
// written to the console. The user's own skins: hostile files refused, each with its reason in the console (no button
// taken from their text), nothing kept or shown; a good one imported, listed with its name as text (a name of HTML runs
// nothing), exported as the manifest that passed, removed; kept skins changed outside Silinx checked again at start;
// no request to another host.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest, waitDownload } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// View ▸ Skin's item by its label, run as a click runs it (one that opens a dialog, …: not waited for)
const choose = (page, label) => page.eval(async (l) => {
  const { skinMenu } = await import('/js/skin-pref.js');
  const run = skinMenu().submenu.find((x) => x !== '-' && x.label === l).action();
  if (!l.endsWith('…')) await run;
}, label);
// what the page shows: the attributes, the accent where it is read, the bar, the drawings' places
const look = (page) => page.eval(() => {
  const root = document.documentElement, $ = (s) => document.querySelector(s), cs = (el, p) => getComputedStyle(el, p);
  const accent = (s) => cs($(s)).getPropertyValue('--m-accent').trim();
  const bar = $('#topbar'), logo = $('#titlebar .app-logo');
  return {
    skin: root.dataset.skin ?? null, motion: root.dataset.skinMotion ?? null, logoColours: 'skinLogo' in root.dataset,
    props: [...root.style].filter((p) => p.startsWith('--skin-')).sort(),
    accent: { topbar: accent('#topbar'), left: accent('#left'), tabs: accent('#doc-tabs'), workspace: accent('#workspace'), console: accent('#console-wrap'), body: accent('body') },
    barBg: cs(bar).backgroundColor, band: /data:image\/svg\+xml/.test(cs(bar).backgroundImage),
    strip: { h: cs(bar, '::after').height, img: /data:image\/svg\+xml/.test(cs(bar, '::after').backgroundImage), events: cs(bar, '::after').pointerEvents },
    cap: /data:image\/svg\+xml/.test(cs(logo, '::before').backgroundImage), badge: /data:image\/svg\+xml/.test(cs(logo, '::after').backgroundImage),
    badgeEvents: cs(logo, '::after').pointerEvents, logoFg: cs(logo).color,
    stored: localStorage.getItem('silinx.skin'),
  };
});

uiTest('#6347 View ▸ Skin: a skin on the frame only, in light and dark; No Skin; Automatic by the date; ?skin=off', E, async (page) => {
  const consoleBefore = await page.consoleText();
  const base = await look(page);
  // the tests' start: no skin, stored so
  assert.equal(base.skin, null);
  assert.equal(base.stored, 'none');
  assert.deepEqual(base.props, []);
  assert.equal(base.band, false);
  const plain = base.accent.workspace;
  assert.deepEqual(base.accent, { topbar: plain, left: plain, tabs: plain, workspace: plain, console: plain, body: plain });
  // View ▸ Skin (and the header's Settings) list the choices, Silinx's skins once loaded
  const items = await page.eval(async () => {
    const { skinMenu } = await import('/js/skin-pref.js');
    const { settingsItems } = await import('/js/menus.js');
    const m = skinMenu(), view = window.SilinxApp.S.menus.find((x) => x.label === 'View');
    const viewItems = typeof view.items === 'function' ? view.items() : view.items;
    return { label: m.label, sub: m.submenu.map((x) => (x === '-' ? '-' : `${x.checked ? '✓ ' : ''}${x.label}`)),
      inView: viewItems.some((x) => x?.label === 'Skin'), inSettings: settingsItems().some((x) => x?.label === 'Skin') };
  });
  assert.deepEqual(items, { label: 'Skin', sub: ['Automatic (by Date)', '✓ No Skin', '-', 'Winter Holidays', 'New Year', 'Carnival', 'Easter', 'Summer', 'Autumn', '-', 'New Skin…', 'Edit Skin…', 'Import Skin…', 'Export Skin…', 'Remove Skin…'], inView: true, inSettings: true });

  // Winter Holidays: the accent on the frame, not on the document or the console; the drawings in their places
  await choose(page, 'Winter Holidays');
  let w = await look(page);
  assert.equal(w.skin, 'winter');
  assert.equal(w.stored, 'winter');
  assert.equal(w.motion, 'twinkle');
  assert.equal(w.logoColours, false);
  assert.deepEqual(w.accent, { topbar: '#18704a', left: '#18704a', tabs: '#18704a', workspace: plain, console: plain, body: plain });
  assert.deepEqual([w.band, w.strip, w.cap, w.badge, w.badgeEvents], [true, { h: '9px', img: true, events: 'none' }, true, false, 'none']);
  assert.equal(w.barBg, base.barBg, 'the light bar as it was');
  // dark: the skin's dark accent and its bar
  await page.eval(async () => (await import('/js/silinx.js')).setTheme('dark'));
  w = await look(page);
  assert.deepEqual([w.accent.topbar, w.accent.workspace === w.accent.topbar, w.barBg], ['#5cc98f', false, 'rgb(15, 28, 26)']);
  await page.eval(async () => (await import('/js/silinx.js')).setTheme('light'));

  // New Year: the logo's colours, its badge
  await choose(page, 'New Year');
  w = await look(page);
  assert.deepEqual([w.skin, w.motion, w.logoColours, w.logoFg, w.badge, w.cap, w.strip.h], ['new-year', 'sparkle', true, 'rgb(59, 38, 0)', true, false, '2px']);
  assert.equal(w.accent.topbar, '#8a5d00');

  // No Skin: everything as it was
  await choose(page, 'No Skin');
  assert.deepEqual(await look(page), base);

  // Automatic: the date's skin (and none outside the windows)
  await choose(page, 'Automatic (by Date)');
  const byDate = await page.eval(async () => {
    const { applySkin } = await import('/js/skins.js'), root = document.documentElement;
    const on = (y, m, d) => applySkin(root, new Date(y, m - 1, d, 12))?.id ?? null;
    return [on(2026, 11, 30), on(2026, 12, 1), on(2026, 12, 31), on(2027, 1, 2), on(2027, 1, 3), root.dataset.skin ?? null];
  });
  assert.deepEqual(byDate, [null, 'winter', 'new-year', 'new-year', null, null]);
  // ?skin=off: no skin, whatever the choice
  await choose(page, 'Winter Holidays');
  const off = await page.eval(async () => {
    const { applySkin } = await import('/js/skins.js');
    history.replaceState(null, '', `${location.pathname}?skin=off${location.hash}`);
    const s = applySkin();
    history.replaceState(null, '', `${location.pathname}${location.hash}`);
    return [s, document.documentElement.dataset.skin ?? null];
  });
  assert.deepEqual(off, [null, null]);
  await choose(page, 'No Skin');
  assert.equal(await page.consoleText(), consoleBefore, 'nothing written to the console');
});

uiTest('#6347 the skin\'s motion only when the system allows it; its labels in Portuguese', E, async (page) => {
  // every animation of web/css/skins.css is inside @media (prefers-reduced-motion: no-preference)
  const anims = await page.eval(() => {
    const sheet = [...document.styleSheets].find((s) => /\/css\/skins\.css$/.test(s.href || ''));
    const out = [];
    const walk = (rules, media) => { for (const r of rules) { if (r.cssRules && r.conditionText !== undefined) walk(r.cssRules, r.conditionText); else if (r.style?.animationName) out.push([r.selectorText, media]); } };
    walk(sheet.cssRules, null);
    return out;
  });
  assert.equal(anims.length, 3);
  for (const [sel, media] of anims) assert.match(media || '', /prefers-reduced-motion:\s*no-preference/, sel);
  // reduced motion asked for: the twinkle of Winter Holidays' lights stops (Chrome's emulation of the media feature)
  await choose(page, 'Winter Holidays');
  const anim = () => page.eval(() => getComputedStyle(document.querySelector('#topbar'), '::after').animationName);
  const reduce = await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }).then(() => true, () => false);
  if (reduce) {
    assert.equal(await anim(), 'none');
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    assert.equal(await anim(), 'skin-twinkle');
    await page.send('Emulation.setEmulatedMedia', { features: [] });
  }
  await choose(page, 'No Skin');
  // the labels in Portuguese
  const pt = await page.eval(async () => {
    const { LOCALES } = await import('/js/i18n.js');
    return ['Skin', 'Automatic (by Date)', 'No Skin', 'Winter Holidays', 'New Year', 'Carnival', 'Easter', 'Summer', 'Autumn'].map((l) => LOCALES.pt.strings[l]);
  });
  assert.deepEqual(pt, ['Aspeto', 'Automático (pela data)', 'Sem aspeto', 'Festas de inverno', 'Ano Novo', 'Carnaval', 'Páscoa', 'Verão', 'Outono']);
});

// a skin's file, by its name, in a folder of the test's own
const SVG_NS = 'http://www.w3.org/2000/svg';
const skinJson = (id, extra = {}) => JSON.stringify({ format: 'silinx-skin', version: 1, id, name: `Class ${id}`, accent: { light: '#0a6f80', dark: '#52cfe0' }, ...extra });
const svgOf = (body) => `<svg xmlns="${SVG_NS}" width="20" height="10">${body}</svg>`;
// View ▸ Skin ▸ Import Skin… with a file
async function importSkin(page, file) {
  await choose(page, 'Import Skin…');
  await page.waitDialog('Import Skin');
  await page.setFiles('.dlg-overlay input[data-field=skin-file]', [file]);
  await page.dialogButton('Import');
  await page.waitNoDialog();
}
const stored = (page) => page.eval(() => localStorage.getItem('silinx.skins'));

uiTest('#6347 the user\'s own skins: hostile files refused, one imported, exported, removed; kept ones checked again; no request out', E, async (page) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-skins-'));
  const put = (name, text) => { const f = path.join(dir, name); fs.writeFileSync(f, text); return f; };
  // the hostile files, and what the console says of each
  const hostile = [
    ['evil-script.json', skinJson('evil', { band: svgOf('<script>window.__pwned = 1</script>') }), '"band": the SVG has an element <script>, which a skin\'s drawing may not have'],
    ['evil-onload.json', skinJson('evil', { badge: svgOf('<rect onload="window.__pwned = 1"/>') }), '"badge": <rect> has an attribute onload, which a skin\'s drawing may not have'],
    ['evil-url.json', skinJson('evil', { band: svgOf('<rect fill="url(https://e.example/track.png)"/>') }), '"band": <rect>\'s fill "url(https://e.example/track.png)" is not a value it may have'],
    ['evil-entity.json', skinJson('evil', { cap: `<!DOCTYPE svg [<!ENTITY a "aaaa">]>${svgOf('')}` }), '"cap": the SVG has a DOCTYPE, an entity or a CDATA section'],
    ['evil-css.json', skinJson('evil', { accent: { light: '#000000;}body{display:none}', dark: '#52cfe0' } }), '"accent.light" is not a colour as #rrggbb'],
    ['evil-huge.json', `${skinJson('evil')}${' '.repeat(70000)}`, 'the skin\'s file is over 64 KB'],
    ['evil-code.json', 'alert(1)', 'the skin\'s file is not JSON ('],
    ['winter.json', skinJson('winter'), 'the skin\'s id "winter" is taken'],
  ];
  for (const [name, text, why] of hostile) {
    await importSkin(page, put(name, text));
    await page.waitFor((n) => window.__console().includes(`The skin file '${n}' was not imported: `), [name], { what: `${name} refused` });
    const line = await page.eval((n) => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).find((t) => t.includes(`'${n}'`)), name);
    assert.ok(line.includes(`was not imported: ${why}`), `${name}: ${line}`);
  }
  assert.equal(await stored(page), null, 'nothing kept');
  assert.equal(await page.eval(() => document.documentElement.dataset.skin ?? null), null, 'no skin shown');
  assert.equal(await page.eval(() => document.querySelectorAll('#console-log .ln-action').length), 0, 'no button from a file\'s text');

  // a good one: kept, chosen, listed by its name as text; a name of HTML runs nothing
  const band = svgOf('<rect width="20" height="10" fill="#0a6f80" opacity=".3"/>');
  await importSkin(page, put('class-12b.json', skinJson('class-12b', { band, name: '<img src=x onerror="window.__pwned = 1">' })));
  await page.waitConsole(/Skin "<img src=x onerror="window\.__pwned = 1">" imported from 'class-12b\.json' and shown \(View ▸ Skin\)\./);
  assert.equal(await page.eval(() => document.documentElement.dataset.skin), 'class-12b');
  assert.match(await page.eval(() => getComputedStyle(document.querySelector('#topbar')).backgroundImage), /data:image\/svg\+xml/);
  const menu = await page.eval(async () => (await import('/js/skin-pref.js')).skinMenu().submenu.map((x) => (x === '-' ? '-' : `${x.checked ? '✓ ' : ''}${x.label}${x.raw ? ' [raw]' : ''}${x.disabled ? ' [off]' : ''}`)));
  assert.deepEqual(menu.slice(-8), ['-', '✓ <img src=x onerror="window.__pwned = 1"> [raw]', '-', 'New Skin…', 'Edit Skin…', 'Import Skin…', 'Export Skin…', 'Remove Skin…']);
  assert.equal(await page.eval(() => window.__pwned ?? null), null, 'the name ran nothing');
  assert.equal(await page.eval(() => document.querySelectorAll('img[src="x"]').length), 0);
  const kept = JSON.parse(await stored(page));
  assert.deepEqual([kept.length, kept[0].id, kept[0].band], [1, 'class-12b', band]);

  // exported: the manifest that passed, which imports back the same
  await choose(page, 'Export Skin…');
  await page.waitDialog('Export Skin');
  await page.dialogButton('Export');
  await page.waitNoDialog();
  const f = await waitDownload(page, 'class-12b.silinx-skin.json');
  assert.deepEqual(JSON.parse(fs.readFileSync(f, 'utf8')), kept[0]);
  await page.waitConsole(/Skin ".+" exported as class-12b\.silinx-skin\.json\./);

  // removed: the choice back to Automatic, nothing kept
  await choose(page, 'Remove Skin…');
  await page.waitDialog('Remove Skin');
  await page.dialogButton('Remove');
  await page.waitNoDialog();
  await page.waitConsole(/Skin ".+" removed from this browser\./);
  assert.deepEqual([JSON.parse(await stored(page)), await page.eval(() => localStorage.getItem('silinx.skin'))], [[], 'auto']);
  const after = await page.eval(async () => (await import('/js/skin-pref.js')).skinMenu().submenu.slice(-5).map((x) => `${x.label}${x.disabled ? ' [off]' : ''}`));
  assert.deepEqual(after, ['New Skin…', 'Edit Skin… [off]', 'Import Skin…', 'Export Skin… [off]', 'Remove Skin… [off]']);

  // kept skins changed outside Silinx: checked again at start, the bad one left out and said
  await page.eval((good) => {
    localStorage.setItem('silinx.skins', JSON.stringify([JSON.parse(good), { ...JSON.parse(good), id: 'bad', accent: { light: 'red', dark: '#52cfe0' } }]));
  }, skinJson('kept-one'));
  await page.eval(async () => (await import('/js/skins.js')).startSkins());
  await page.waitConsole(/WARNING: A skin kept in this browser was left out: "accent\.light" is not a colour as #rrggbb\./);
  const names = await page.eval(async () => (await import('/js/skin-pref.js')).skinMenu().submenu.filter((x) => x.raw).map((x) => x.label));
  assert.deepEqual(names, ['Class kept-one']);
  await page.eval(() => { localStorage.removeItem('silinx.skins'); localStorage.setItem('silinx.skin', 'none'); });
  await page.eval(async () => (await import('/js/skins.js')).startSkins());

  // no request to another host, nothing run
  const out = await page.eval(() => performance.getEntriesByType('resource').map((e) => e.name).filter((u) => !u.startsWith(location.origin) && !u.startsWith('data:') && !u.startsWith('blob:')));
  assert.deepEqual(out, []);
  assert.equal(await page.eval(() => window.__pwned ?? null), null);
  // the new labels in Portuguese
  const pt = await page.eval(async () => {
    const { LOCALES } = await import('/js/i18n.js');
    return ['Import Skin…', 'Export Skin…', 'Remove Skin…', 'Import Skin', 'Skin file:', 'Skin:'].map((l) => LOCALES.pt.strings[l]);
  });
  assert.deepEqual(pt, ['Importar Aspeto…', 'Exportar Aspeto…', 'Remover Aspeto…', 'Importar Aspeto', 'Ficheiro do aspeto:', 'Aspeto:']);
  fs.rmSync(dir, { recursive: true, force: true });
});

// New Skin… / Edit Skin…'s dialog: its JSON set, Save pressed; the dialog's reason when it stays open
async function writeJson(page, text) {
  await page.eval((t) => { const a = document.querySelector('.dlg-overlay textarea[data-field=skin-json]'); a.value = t; a.dispatchEvent(new Event('input')); }, text);
  await page.dialogButton('Save');
}
const dialogReason = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay .hint')].pop()?.textContent ?? null);

uiTest('#6347 New Skin… and Edit Skin…: a skin\'s JSON from a small example, hostile JSON refused in the dialog, an edit saved', E, async (page) => {
  // New Skin…: the example's JSON, which saves as it is
  await choose(page, 'New Skin…');
  await page.waitDialog('New Skin');
  const example = await page.eval(() => document.querySelector('.dlg-overlay textarea[data-field=skin-json]').value);
  assert.equal(JSON.parse(example).id, 'my-skin');
  // hostile or broken JSON: the dialog stays open, its reason beside the text, nothing kept
  const bad = [
    [JSON.stringify({ ...JSON.parse(example), band: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><script>window.__pwned = 1</script></svg>' }),
      'Not saved: "band": the SVG has an element <script>, which a skin\'s drawing may not have.'],
    [JSON.stringify({ ...JSON.parse(example), accent: { light: 'red;}body{display:none', dark: '#52cfe0' } }), 'Not saved: "accent.light" is not a colour as #rrggbb.'],
    [JSON.stringify({ ...JSON.parse(example), id: 'winter' }), 'Not saved: the skin\'s id "winter" is taken.'],
  ];
  for (const [text, why] of bad) {
    await writeJson(page, text);
    assert.equal(await page.topDialogTitle(), 'New Skin');
    assert.equal(await dialogReason(page), why);
  }
  await writeJson(page, '{ "format": ');
  assert.match(await dialogReason(page), /^Not saved: the skin's file is not JSON \(/);
  assert.equal(await stored(page), null);
  // the example as it was: saved, kept, shown
  await writeJson(page, example);
  await page.waitNoDialog();
  await page.waitConsole(/Skin "My Skin" made and shown \(View ▸ Skin\)\./);
  assert.equal(await page.eval(() => document.documentElement.dataset.skin), 'my-skin');
  assert.deepEqual(JSON.parse(await stored(page)).map((m) => m.id), ['my-skin']);
  // Edit Skin…: its JSON, the accent changed: saved in its place, shown
  await choose(page, 'Edit Skin…');
  await page.waitDialog('Edit Skin');
  await page.dialogButton('Edit');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay textarea[data-field=skin-json]'), [], { what: 'the JSON' });
  const mine = JSON.parse(await page.eval(() => document.querySelector('.dlg-overlay textarea[data-field=skin-json]').value));
  assert.equal(mine.id, 'my-skin');
  await writeJson(page, JSON.stringify({ ...mine, name: 'Class 12 B', accent: { light: '#6247b8', dark: '#b9a4ff' } }));
  await page.waitNoDialog();
  await page.waitConsole(/Skin "Class 12 B" saved and shown \(View ▸ Skin\)\./);
  assert.equal(await page.eval(() => getComputedStyle(document.querySelector('#topbar')).getPropertyValue('--m-accent').trim()), '#6247b8');
  assert.deepEqual(JSON.parse(await stored(page)).map((m) => `${m.id}:${m.name}`), ['my-skin:Class 12 B']);
  // a second New Skin…: its example's id free
  await choose(page, 'New Skin…');
  await page.waitDialog('New Skin');
  assert.equal(JSON.parse(await page.eval(() => document.querySelector('.dlg-overlay textarea[data-field=skin-json]').value)).id, 'my-skin-2');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.equal(await page.eval(() => window.__pwned ?? null), null);
  await page.eval(async () => { localStorage.removeItem('silinx.skins'); localStorage.setItem('silinx.skin', 'none'); await (await import('/js/skins.js')).startSkins(); });
  // the labels in Portuguese
  const pt = await page.eval(async () => {
    const { LOCALES } = await import('/js/i18n.js');
    return ['New Skin…', 'Edit Skin…', 'New Skin', 'Edit Skin'].map((l) => LOCALES.pt.strings[l]);
  });
  assert.deepEqual(pt, ['Novo Aspeto…', 'Editar Aspeto…', 'Novo Aspeto', 'Editar Aspeto']);
});
