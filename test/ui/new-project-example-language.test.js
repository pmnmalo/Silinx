// UI (#6270): New Project from an example takes the example's Preferred Language: Start from clock (Verilog) shows Verilog
// in the page's Preferred Language, the summary says it, and the project made is Verilog (before #6270: the field's
// VHDL-93 written over the example's); blinky's VHDL-2008, the example's (#6841); the language changed after choosing the example, the
// user's. The MCP's new_project_from_example keeps it too (test/mcp-settings.test.js #6147). Both interfaces, no warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const warnings = async page => (await page.consoleText()).split('\n').filter(l => /WARNING|ERROR/.test(l));
// a field of the page by its label: its value, or set as the user does
const field = (page, label) => page.eval(l => [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find(x => x.textContent === l).nextElementSibling.value, label);
const choose = (page, label, value) => page.eval((l, v) => { const s = [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find(x => x.textContent === l).nextElementSibling; s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, label, value);
const summary = page => page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre')?.textContent ?? null);

// New Project ▸ Board ▸ Start from `example`, the name `name`: its Preferred Language now; finish(): its summary, the
// project made
async function fromExample(page, example, name) {
  await page.menu('File', 'New Project…');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
  await page.click('.dlg-overlay .kind-card[data-mode=board] input');
  await page.dialogButton('Next >');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .new-project-page'), [], { what: 'Create New Project' });
  await choose(page, 'Start from:', example);
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  return { lang: async () => field(page, 'Preferred Language:'), async finish() {
    await page.dialogButton('Next >');
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main pre'), [], { what: 'Project Summary' });
    const s = await summary(page);
    await page.dialogButton('Finish');
    await page.waitNoDialog();
    await page.waitFor(n => window.Silinx.project?.name === n, [name], { what: 'the project' });
    return { summary: s, pj: await page.eval(() => ({ preferredLanguage: window.Silinx.project.preferredLanguage ?? null, vhdlStandard: window.Silinx.project.vhdlStandard ?? null })) };
  } };
}

uiTest('#6270 regression: New Project from the clock example is Verilog, the page and the summary saying so; blinky VHDL-2008; a language chosen after it the user\'s', E, async (page) => {
  const clock = await fromExample(page, 'clock-fpga', 'ClockLang');
  await page.waitFor(() => [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find(x => x.textContent === 'Preferred Language:').nextElementSibling.value === 'verilog', [], { what: 'Verilog shown, the example\'s' });
  const c = await clock.finish();
  assert.match(c.summary, /Preferred Language: Verilog$/);
  assert.equal(c.pj.preferredLanguage, 'verilog');
  const blinky = await fromExample(page, 'blinky-fpga', 'BlinkyLang');
  await page.waitFor(() => [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find(x => x.textContent === 'Preferred Language:').nextElementSibling.value === 'vhdl-2008', [], { what: 'VHDL-2008 shown, the example\'s' });
  assert.equal(await blinky.lang(), 'vhdl-2008');
  const b = await blinky.finish();
  assert.match(b.summary, /Preferred Language: VHDL-2008$/);
  assert.deepEqual([b.pj.preferredLanguage === 'verilog', b.pj.vhdlStandard], [false, '2008']);
  // (pong, Verilog, then VHDL-2008 chosen: the user's)
  const pong = await fromExample(page, 'pong-fpga', 'PongLang');
  await page.waitFor(() => [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find(x => x.textContent === 'Preferred Language:').nextElementSibling.value === 'verilog', [], { what: 'Verilog shown' });
  await choose(page, 'Preferred Language:', 'vhdl-2008');
  const p = await pong.finish();
  assert.match(p.summary, /Preferred Language: VHDL-2008$/);
  assert.deepEqual([p.pj.preferredLanguage === 'verilog', p.pj.vhdlStandard], [false, '2008']);
  assert.deepEqual(await warnings(page), []);
});

uiTest('#6416 New Project, an empty project: VHDL-93 preselected (core\'s DEFAULT_LANGUAGE), the summary saying it, the project VHDL-93; no warning', E, async (page) => {
  const { DEFAULT_LANGUAGE } = await import('../../core/preferred-language.js');
  assert.equal(DEFAULT_LANGUAGE, 'vhdl-93');
  const empty = await fromExample(page, 'empty', 'EmptyLang');
  assert.equal(await empty.lang(), DEFAULT_LANGUAGE);
  const e = await empty.finish();
  assert.match(e.summary, /Preferred Language: VHDL-93$/);
  assert.deepEqual(e.pj, { preferredLanguage: 'vhdl', vhdlStandard: null });
  assert.deepEqual(await warnings(page), []);
});
