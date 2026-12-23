// UI (#6815): the Parts panel's Boards: every board part's thumbnail is its board's drawing (the FPGA boards' loaded when
// first drawn, #6433: their thumbnails drawn again then, not their outline kept; each drawn as its row comes near the list's
// view, #7616), the + VGA ones too, and the card shown for one is its drawing enlarged. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const ROWS = `${ED} button.circ-lib-part[data-group="Boards"]`;
const warnings = async (page) => (await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l));
// each board row's thumbnail: { part: [its drawing there, its elements, its drawing's larger side in the thumbnail] }
const thumbs = (page) => page.eval((q) => Object.fromEntries([...document.querySelectorAll(q)].map((r) => {
  const s = r.querySelector('svg'), art = s?.querySelector('g.circ-board-art');
  return [r.dataset.part, [!!art, s?.querySelectorAll('*').length ?? 0, art ? Math.round(Math.max(art.getBoundingClientRect().width, art.getBoundingClientRect().height)) : 0]];
})), ROWS);

uiTest('#6815 every board part\'s thumbnail its drawing, the FPGA boards\' once loaded, the + VGA ones too; its card the drawing enlarged', E, async (page) => {
  await makeProject(env, { name: 'Thumbs', template: 'adc-pmod' });
  await page.openProject('Thumbs');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  // (the Boards group open)
  if (!await page.eval((q) => !!document.querySelector(q), ROWS)) {
    await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-lib-title`)].find((x) => /^Boards/.test(x.textContent)).click(), ED);
  }
  const { PART_ORDER, PARTS } = await import('../../core/circuit-parts.js');
  const boards = PART_ORDER.filter((t) => PARTS[t].kind === 'board');
  await page.waitFor((q, n) => document.querySelectorAll(q).length === n, [ROWS, boards.length], { what: 'every board\'s row' });
  // (each one's drawing there once its row comes near the list's view, #7616, as its own loads: no outline kept; the first
  // row not drawn yet kept in view until it is, as a user who stops there: rows scrolled past between two frames are never
  // seen near the view, so not drawn, right for a user, waited for in vain on a slow machine)
  await page.waitFor((q) => {
    const r = [...document.querySelectorAll(q)].find((x) => !x.querySelector('svg g.circ-board-art'));
    r?.scrollIntoView({ block: 'center' });
    return !r;
  }, [ROWS], { what: 'every board drawn, each row in view until it is', timeout: 60000 });
  const t = await thumbs(page);
  assert.deepEqual(Object.keys(t).sort(), [...boards].sort());
  for (const b of boards) {
    const [drawn, n, w] = t[b];
    assert.ok(drawn && n >= 20 && w >= 25, `${b}: ${JSON.stringify(t[b])}`);
  }
  // (the + VGA ones with a module over their headers: their base board's drawing and their module; the iCEstick + VGA's
  // on a breadboard, not drawn on it, #8365)
  const { VGA_OVER } = await import('../../core/circuit-boards.js');
  for (const b of boards.filter((x) => /-vga$/.test(x) && VGA_OVER[PARTS[x].board])) assert.ok(await page.eval((q, p) => !!document.querySelector(`${q}[data-part="${p}"] svg .circ-vga`), ROWS, b), b);
  // (a card: the thumbnail enlarged, the drawing in it)
  await page.eval((q) => document.querySelector(`${q}[data-part="fpga-basys3"]`).scrollIntoView({ block: 'center' }), ROWS);
  await page.hover(await page.point(`${ROWS}[data-part="fpga-basys3"] .nm`));
  await page.waitFor(() => document.querySelector('.sym-tip'), [], { what: 'the Basys 3\'s card' });
  assert.ok(await page.eval(() => { const s = document.querySelector('.sym-tip svg'); return !!s?.querySelector('g.circ-board-art') && s.getBoundingClientRect().width > 100; }));
  assert.deepEqual(await warnings(page), []);
});
