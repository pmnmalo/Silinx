// UI (#8348): a guided lab's and an exercise's toolbars look as the editors' (docs/UI-GUIDELINES.md): their buttons
// flat, of the editors' toolbar buttons' height, border and background (the Circuit editor's, the reference), one row;
// the lab's Steps panel's title as an editor's Properties'. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, ROOT } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const EX = path.join(ROOT, 'exercises/counter4');
const read = (f) => fs.readFileSync(path.join(EX, f), 'utf8');

// the computed look of the toolbar buttons under `bar` (shown, not the ⋮ menu's), and whether they sit on one row
const look = (page, bar) => page.eval((b) => {
  const shown = [...document.querySelectorAll(`.doc:not([hidden]) ${b} .asm-btn`)].filter((x) => x.getClientRects().length && !x.closest(".tb-more-menu") && !x.matches(".tb-more-btn, .on, .active, [aria-pressed=true]"));
  const style = (x) => { const s = getComputedStyle(x); return { height: s.height, border: s.borderTopStyle, background: s.backgroundColor, radius: s.borderTopLeftRadius }; };
  return { n: shown.length, styles: [...new Set(shown.map((x) => JSON.stringify(style(x))))].map((x) => JSON.parse(x)), rows: new Set(shown.map((x) => Math.round(x.getBoundingClientRect().top))).size };
}, bar);

uiTest('#8348 a lab\'s and an exercise\'s toolbars: the editors\' flat buttons, on one row', E, async (page) => {
  await makeProject(env, { name: 'labbar', board: 'basys2', top: 'counter4',
    files: { 'basys2/src/counter4.vhd': read('ref/counter4.vhd'), 'counter4.exercise.json': read('counter4.exercise.json'), 'tests/count.vec': read('tests/count.vec'),
      'half.circ.json': JSON.stringify({ name: 'half', parts: [] }) } });
  await page.setViewport(1440, 900);
  await page.openProject('labbar');
  // the reference: the Circuit editor's toolbar buttons
  await page.eval(() => window.SilinxApp.openFile('half.circ.json'));
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .circuit-editor .asm-toolbar .asm-btn'), [], { what: 'the circuit editor' });
  const ref = (await look(page, '.circuit-editor .asm-toolbar')).styles[0];
  assert.equal(ref.border, 'none', 'the reference: flat buttons');
  // the exercise
  await page.menu('Project', 'Exercise…');
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .ex')?.dataset.ready === '1', [], { what: 'the exercise' });
  const ex = await look(page, '.ex-bar');
  assert.ok(ex.n >= 3, 'its buttons shown');
  assert.deepEqual(ex.styles, [ref], 'the exercise\'s buttons look as the editors\'');
  assert.equal(ex.rows, 1, 'on one row');
  // a guided lab
  await page.menu('Project', 'Guided Labs…');
  await page.waitDialog('Guided Labs');
  await page.click('.dlg-overlay .lab-pick');
  await page.waitNoDialog();
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .lab')?.dataset.ready === '1', [], { what: 'the lab' });
  const lab = await look(page, '.lab-bar');
  assert.ok(lab.n >= 3, 'its buttons shown');
  assert.deepEqual(lab.styles, [ref], 'the lab\'s buttons look as the editors\'');
  assert.equal(lab.rows, 1, 'on one row');
  // (its Steps panel's title as the Circuit editor's Properties')
  const cap = (sel) => page.eval((s) => { const c = getComputedStyle(document.querySelector(s)); return [c.height, c.textTransform, c.fontSize]; }, sel);
  const labCap = await cap('.doc:not([hidden]) .lab-side .asm-cap');
  await page.eval(() => window.SilinxApp.openFile('half.circ.json'));
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .circuit-editor'), [], { what: 'the circuit editor again' });
  assert.deepEqual(labCap, await cap('.doc:not([hidden]) .circuit-editor .asm-side .asm-cap'));
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
});
