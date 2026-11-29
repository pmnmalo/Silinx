// UI: the window's skin (#6347, web/js/skins.js, web/js/skin-pref.js, web/css/skins.css). The tests run with no skin
// (the harness stores "No Skin", whatever the date); here View ▸ Skin chooses one: its accent on the frame (the top bar,
// the side panel, the documents' tabs) and never on a document or the console, its bar, its drawings in their places
// (no click taken), its logo, in light and dark; No Skin clears it all; Automatic follows the date (31 December: New
// Year); ?skin=off wins over the choice; the motion only when the system allows it; the labels in Portuguese; nothing
// written to the console.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// View ▸ Skin's item by its label, run as a click runs it
const choose = (page, label) => page.eval(async (l) => {
  const { skinMenu } = await import('/js/skin-pref.js');
  await skinMenu().submenu.find((x) => x !== '-' && x.label === l).action();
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
  assert.deepEqual(items, { label: 'Skin', sub: ['Automatic (by Date)', '✓ No Skin', '-', 'Winter Holidays', 'New Year', 'Carnival', 'Easter', 'Summer', 'Autumn'], inView: true, inSettings: true });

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
