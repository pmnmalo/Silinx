// UI (#7611): the Parts panel's previews fitted together. A circuit opened draws every part's preview in its panel (291
// of them), each fitted to its drawing's box: measured one by one, each measure a layout of the whole page, the panel took
// a second and more as the circuit opened, at each refresh. Now the previews drawn meanwhile are measured off the page at
// once: the measures as a circuit opens counted (the hidden measuring drawings appended to the page): one for the panel as
// it is first drawn and one for the boards near its view (#7616) (main: one per part, 112 here), then at most one for each
// board's drawing loaded after it (#6815: its outline's preview drawn again); the previews' fits as before. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const warnings = async (page) => (await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l));

// the fits of some parts' previews, as they were measured one by one (main before #7611)
const FITS = {
  'breadboard-half': 'translate(7.67,9.67) scale(0.0667)',
  'breadboard-full': 'translate(3.75,12.88) scale(0.0375)',
  supply: 'translate(44.15,10) scale(0.7)',
  button: 'translate(10.85,17) scale(0.5385)',
  led: 'translate(22.82,29.58) scale(0.4746)',
  'seg7-cc': 'translate(18.11,30.33) scale(0.22219999999999998)',
  'led-bar-10': 'translate(4.96,24.35) scale(0.24489999999999998)',
  resistor: 'translate(4.67,17) scale(0.5581)',
  potentiometer: 'translate(15.8,29.32) scale(0.56)',
};

uiTest('#7611 a circuit opened: its Parts panel\'s previews measured together, not one by one; each one\'s fit as before', E, async (page) => {
  await makeProject(env, { name: 'PartsFit', template: 'adc-pmod' });
  await page.openProject('PartsFit');
  // (the bench's board's own measure, where its connector pins' signals go, #8074, not the panel's: not counted)
  // (the measures counted from here: each a hidden drawing appended to the page, then removed; their count as each board's
  // drawing loads, before the panel draws it again)
  await page.eval(async () => {
    window.__measures = 0; window.__arts = [];
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.localName === 'svg' && n.style?.visibility === 'hidden' && !n.classList.contains('bd-pin-measure')) window.__measures++; })
      .observe(document.body, { childList: true });
    (await import('/js/circuit-draw-board.js')).onBoardArt(() => window.__arts.push(window.__measures));
  });
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  await page.waitFor((ed) => document.querySelectorAll(`${ed} button.circ-lib-part`).length > 200, [ED], { what: 'the panel\'s parts' });
  // (every preview fitted: its drawing's transform set)
  await page.waitFor((ed) => [...document.querySelectorAll(`${ed} button.circ-lib-part[data-part] svg.circ-pv:not(.circ-pv-sym):not(.circ-pv-wait)`)].every((s) => s.firstChild?.getAttribute('transform')), [ED], { what: 'every preview fitted' });
  const [parts, measures, arts] = await page.eval((ed) => [document.querySelectorAll(`${ed} button.circ-lib-part`).length, window.__measures, window.__arts], ED);
  assert.ok(parts > 200, `${parts} parts`);
  // (its rows, then the boards near the list's view, drawn together as they come near it, #7616)
  const first = arts.length ? arts[0] : measures;
  assert.ok(first >= 1 && first <= 2, `the panel's ${parts} parts first drawn: ${first} measures`);
  assert.ok(measures <= 2 + arts.length, `${measures} measures, ${arts.length} board drawings loaded`);
  const fits = await page.eval((ed, types) => Object.fromEntries(types.map((t) => [t, document.querySelector(`${ed} button.circ-lib-part[data-part="${t}"] svg > g`)?.getAttribute('transform')])), ED, Object.keys(FITS));
  assert.deepEqual(fits, FITS);
  assert.deepEqual(await warnings(page), []);
});

// #7616: the Boards group's thumbnails (each board's whole drawing, 22,000 elements in all) drawn as their rows come near the
// list's view, not all at once as a circuit opens: the boards drawn then counted, and the panel's elements; one scrolled to
// drawn then
uiTest('#7616 a circuit opened: only the boards near the Parts list\'s view drawn, the others as they are scrolled to', E, async (page) => {
  await makeProject(env, { name: 'BoardsNear', template: 'adc-pmod' });
  await page.openProject('BoardsNear');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  const ROWS = `${ED} button.circ-lib-part[data-group="Boards"]`;
  // (its Boards folded at first: one FPGA on its bench, a single device's, format 6, #7925; opened)
  await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-lib-title`)].some((t) => /^Boards \(\d+\)$/.test(t.textContent)), [ED], { what: 'the Boards' });
  if (!(await page.eval((q) => document.querySelectorAll(q).length, ROWS))) await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-lib-title`)].find((t) => /^Boards \(\d+\)$/.test(t.textContent)).click(), ED);
  await page.waitFor((q) => document.querySelectorAll(q).length > 60, [ROWS], { what: 'the boards\' rows' });
  await new Promise((r) => setTimeout(r, 500));
  const state = () => page.eval((q, ed) => {
    const rows = [...document.querySelectorAll(q)];
    return { rows: rows.length, drawn: rows.filter((r) => !r.querySelector('svg.circ-pv-wait')).length, elements: document.querySelector(`${ed} .circ-lib`).getElementsByTagName('*').length };
  }, ROWS, ED);
  const at = await state();
  assert.ok(at.drawn <= 20, `${at.drawn} of ${at.rows} boards drawn as the circuit opened`);
  assert.ok(at.elements < 12000, `the Parts list: ${at.elements} elements (all the boards drawn: about 26,000)`);
  // (the last board scrolled to: drawn, its board's drawing)
  const last = await page.eval((q) => { const r = [...document.querySelectorAll(q)].at(-1); r.scrollIntoView({ block: 'center' }); return r.dataset.part; }, ROWS);
  await page.waitFor((q, p) => !!document.querySelector(`${q}[data-part="${p}"] svg g.circ-board-art`), [ROWS, last], { what: `${last} drawn`, timeout: 30000 });
  assert.ok((await state()).drawn > at.drawn);
  assert.deepEqual(await warnings(page), []);
});
