// UI: the side panel's pages of boxes, Start, Collaboration and Teaching, alike (#6144), in both interfaces
// (SILINX_UI_INTERFACE): their padding, the boxes' insets, the gap between boxes, the headings' size, weight and margins,
// the rows' spacing; the Start page's own padding of the Silinx interface's Tasks layout (#1409's, its bar of buttons gone
// since #5939) gone; the Start page with no project open (its tab only then, #8874). Light and dark, in Portuguese, on a
// narrow screen (the drawer's); no warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

async function noWarnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]), ['']);
}
const PAGES = { start: 'start-page', collab: 'collab-page', teaching: 'teach-page' };
// a page's spacing as drawn: its padding, its first box's place in its host, the gap between two boxes, its headings' and
// rows' styles (the first heading's, the next ones', a row's)
const spacing = (page, id) => page.eval((id) => {
  const host = document.getElementById(id), c = (e) => getComputedStyle(e), px = (v) => Math.round(v * 10) / 10;
  const boxes = [...host.querySelectorAll('.start-box')], hr = host.getBoundingClientRect(), br = boxes[0].getBoundingClientRect();
  const heads = boxes.map((b) => b.querySelector('h3')), row = host.querySelector('.start-box .entry');
  const head = (h) => h && [c(h).marginTop, c(h).marginBottom, c(h).paddingBottom, c(h).fontSize, c(h).fontWeight, c(h).borderBottomWidth];
  return {
    padding: c(host.querySelector('.page')).padding,
    inset: [px(br.left - hr.left), px(br.top - hr.top)],
    gap: boxes.length > 1 ? px(boxes[1].getBoundingClientRect().top - br.bottom) : null,
    first: head(heads[0]), next: head(heads[1]),
    row: [c(row).paddingTop, c(row).paddingBottom, c(row).gap, c(row).fontSize, c(row).lineHeight],
  };
}, id);
// the three pages' spacing, each shown by its tab: the Start page's with no project open (its tab only then, #8874), the
// others' with the project `name` open
async function measure(page, name) {
  const out = {};
  const show = async (tab) => {
    await page.leftTab(tab);
    await page.waitFor((i) => document.getElementById(i).getClientRects().length > 0 && !!document.querySelector(`#${i} .start-box .entry`), [PAGES[tab]], { what: `the ${tab} page` });
    out[tab] = await spacing(page, PAGES[tab]);
  };
  await page.eval(() => window.SilinxApp.closeProject());
  await page.waitFor(() => !window.Silinx.project && document.documentElement.hasAttribute('data-no-project'), [], { what: 'no project' });
  await show('start');
  await page.openProject(name);
  await show('collab');
  await show('teaching');
  return out;
}
// every page as the Collaboration page (the Start and Collaboration pages have two boxes or more: their gap too)
function alike(m, what) {
  for (const tab of ['start', 'teaching']) {
    const { gap, next, ...rest } = m[tab], { gap: g, next: n, ...ref } = m.collab;
    assert.deepEqual(rest, ref, `${what}: the ${tab} page as the Collaboration page`);
    if (tab === 'start') assert.deepEqual([gap, next], [g, n], `${what}: the Start page's boxes apart as the Collaboration page's`);
  }
  assert.equal(m.start.first[0], '0px', `${what}: the first heading under the tabs`);
}

uiTest('#6144 the Start, Collaboration and Teaching pages alike: padding, boxes, headings, rows; light and dark; Portuguese', E, async (page) => {
  await page.eval(async () => { (await import('/core/build-channel.js')).setTeaching(true); (await import('/js/teaching-page.js')).showTeachingTab(); });   // (the tab hidden until it is mature, #7391: shown here)
  await page.setViewport(1366, 768);
  await makeProject(env, { name: 'SidePages', template: 'gates-fpga' });
  const light = await measure(page, 'SidePages');
  alike(light, 'light');
  // the pages' padding, the shared .page's: no padding of the Start page's own
  assert.ok(light.start.inset[0] >= 14, `the Start page's boxes inset as the others' (${light.start.inset[0]}px)`);
  // dark (web/css/silinx.css), as light
  await page.eval(async () => (await import('/js/silinx.js')).setTheme('dark'));
  try {
    await page.waitFor(() => document.documentElement.dataset.theme === 'dark', [], { what: 'dark' });
    assert.deepEqual(await measure(page, 'SidePages'), light, 'dark as light');
  } finally {
    await page.eval(async () => (await import('/js/silinx.js')).setTheme('light'));
  }
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => document.querySelector('#teach-page .start-box h3')?.textContent === 'Laboratórios e Exercícios', [], { what: 'Portuguese' });
    alike(await measure(page, 'SidePages'), 'Portuguese');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  await noWarnings(page);
});

// a narrow screen: the pages in the drawer, alike
uiTest('#6144 the three pages alike on a narrow screen', E, async (page) => {
  await page.eval(async () => { (await import('/core/build-channel.js')).setTeaching(true); (await import('/js/teaching-page.js')).showTeachingTab(); });   // (the tab hidden until it is mature, #7391: shown here)
  await makeProject(env, { name: 'SidePagesNarrow', template: 'gates-fpga' });
  await page.setViewport(820, 1180);
  try {
    alike(await measure(page, 'SidePagesNarrow'), 'narrow');
  } finally {
    await page.setViewport(1366, 768);
  }
  await noWarnings(page);
});
