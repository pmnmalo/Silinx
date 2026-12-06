// UI (#6815): the Parts panel's Boards: every board part's thumbnail is its board's drawing (the FPGA boards' loaded when
// first drawn, #6433: their thumbnails drawn again then, not their outline kept), the + VGA ones too, and the card shown
// for one is its drawing enlarged. No warnings.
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
  // (each one's drawing there, as its own loads: no outline kept)
  await page.waitFor((q) => [...document.querySelectorAll(q)].every((r) => r.querySelector('svg g.circ-board-art')), [ROWS], { what: 'every board drawn', timeout: 60000 });
  const t = await thumbs(page);
  assert.deepEqual(Object.keys(t).sort(), [...boards].sort());
  for (const b of boards) {
    const [drawn, n, w] = t[b];
    assert.ok(drawn && n >= 20 && w >= 25, `${b}: ${JSON.stringify(t[b])}`);
  }
  // (the + VGA ones: their base board's drawing and their module)
  for (const b of boards.filter((x) => /-vga$/.test(x))) assert.ok(await page.eval((q, p) => !!document.querySelector(`${q}[data-part="${p}"] svg .circ-vga`), ROWS, b), b);
  // (a card: the thumbnail enlarged, the drawing in it)
  await page.eval((q) => document.querySelector(`${q}[data-part="fpga-basys3"]`).scrollIntoView({ block: 'center' }), ROWS);
  await page.hover(await page.point(`${ROWS}[data-part="fpga-basys3"] .nm`));
  await page.waitFor(() => document.querySelector('.sym-tip'), [], { what: 'the Basys 3\'s card' });
  assert.ok(await page.eval(() => { const s = document.querySelector('.sym-tip svg'); return !!s?.querySelector('g.circ-board-art') && s.getBoundingClientRect().width > 100; }));
  assert.deepEqual(await warnings(page), []);
});

// #7610: the thumbnails measured together, not each with a layout of the page of its own (a hidden SVG appended to the
// page's body for each, which with a bench open took seconds: one pass of the panel's first draw, one for the boards'
// drawings that load together); the boards' drawings loaded told together, not one by one (the panel and the editor
// drawn again for each, some 40 times)
uiTest('#7610 an open bench\'s Parts panel: its thumbnails measured together, the boards\' drawings loaded told together', E, async (page) => {
  await makeProject(env, { name: 'Passes', template: 'adc-pmod' });
  await page.openProject('Passes');
  await page.eval(async () => {
    window.__passes = [];
    new MutationObserver((ms) => {
      for (const m of ms) for (const n of m.addedNodes) if (n.tagName === 'svg' && /visibility:hidden/.test(n.getAttribute('style') ?? '')) window.__passes.push(n);
    }).observe(document.body, { childList: true });
    // (the boxes read: as many as before, in fewer passes)
    window.__boxes = 0;
    const box = SVGGraphicsElement.prototype.getBBox;
    SVGGraphicsElement.prototype.getBBox = function getBBox(...a) { window.__boxes++; return box.apply(this, a); };
    window.__told = 0;
    (await import('/js/circuit-draw-board.js')).onBoardArt(() => { window.__told++; });
  });
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  const { PART_ORDER, PARTS } = await import('../../core/circuit-parts.js');
  const boards = PART_ORDER.filter((t) => PARTS[t].kind === 'board');
  await page.waitFor((q, n) => document.querySelectorAll(q).length === n && [...document.querySelectorAll(q)].every((r) => r.querySelector('svg g.circ-board-art')), [ROWS, boards.length],
    { what: 'every board drawn', timeout: 60000 });
  const { passes, boxes, told, rows } = await page.eval((ed) => ({ passes: window.__passes.length, boxes: window.__boxes, told: window.__told, rows: document.querySelectorAll(`${ed} .circ-lib-part`).length }), ED);
  // (the first draw's pass, then one each time drawings were told; the old code: a pass for every box, some 150)
  assert.ok(rows > 200, `${rows} rows`);
  assert.ok(told >= 1 && told <= 10, `the boards' drawings told ${told} times (${boards.length} boards)`);
  assert.ok(passes >= 2 && passes <= told + 1, `${passes} passes (told ${told} times)`);
  assert.ok(boxes >= boards.length + 50, `${boxes} boxes`);
  assert.deepEqual(await warnings(page), []);
});
