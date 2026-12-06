// UI (#7611): the Parts panel's previews fitted together. A circuit opened draws every part's preview in its panel (291
// of them), each fitted to its drawing's box: measured one by one, each measure a layout of the whole page, the panel took
// a second and more as the circuit opened, at each refresh. Now the previews drawn meanwhile are measured off the page at
// once: the measures as a circuit opens counted (the hidden measuring drawings appended to the page): one for the panel as
// it is first drawn (main: one per part, 144 here), then at most one for each board's drawing loaded after it (#6815: its
// outline's preview drawn again); the previews' fits as before. No warnings.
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
  // (the measures counted from here: each a hidden drawing appended to the page, then removed; their count as each board's
  // drawing loads, before the panel draws it again)
  await page.eval(async () => {
    window.__measures = 0; window.__arts = [];
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.localName === 'svg' && n.style?.visibility === 'hidden') window.__measures++; })
      .observe(document.body, { childList: true });
    (await import('/js/circuit-draw-board.js')).onBoardArt(() => window.__arts.push(window.__measures));
  });
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  await page.waitFor((ed) => document.querySelectorAll(`${ed} button.circ-lib-part`).length > 200, [ED], { what: 'the panel\'s parts' });
  // (every preview fitted: its drawing's transform set)
  await page.waitFor((ed) => [...document.querySelectorAll(`${ed} button.circ-lib-part[data-part] svg.circ-pv:not(.circ-pv-sym)`)].every((s) => s.firstChild?.getAttribute('transform')), [ED], { what: 'every preview fitted' });
  const [parts, measures, arts] = await page.eval((ed) => [document.querySelectorAll(`${ed} button.circ-lib-part`).length, window.__measures, window.__arts], ED);
  assert.ok(parts > 200, `${parts} parts`);
  assert.equal(arts.length ? arts[0] : measures, 1, `the panel's ${parts} parts first drawn: ${arts.length ? arts[0] : measures} measures`);
  assert.ok(measures <= 1 + arts.length, `${measures} measures, ${arts.length} board drawings loaded`);
  const fits = await page.eval((ed, types) => Object.fromEntries(types.map((t) => [t, document.querySelector(`${ed} button.circ-lib-part[data-part="${t}"] svg > g`)?.getAttribute('transform')])), ED, Object.keys(FITS));
  assert.deepEqual(fits, FITS);
  assert.deepEqual(await warnings(page), []);
});
