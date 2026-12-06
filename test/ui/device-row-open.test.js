// UI (#7569): a device's or a board's row double-clicked in the Design pane opens the bench's Circuit editor with its part
// selected, brought into view (its middle the view's), and its properties in the Properties panel (unfolded when it was
// folded): two devices of a multi-device project in turn, each brought to the middle. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
// the part's middle and the canvas's, on the screen; the editor's selection and its Properties' title
const shown = (page, id) => page.eval((ed, i) => {
  const r = document.querySelector(ed), a = r.querySelector(`.circ-world [data-kind=part][data-id="${i}"]`)?.getBoundingClientRect(), b = r.querySelector('.circ-canvas').getBoundingClientRect();
  return { sel: window.Silinx.active?.circuitEditor?.selection().map((x) => x.id), title: r.querySelector('.circ-selection h3')?.textContent ?? null, folded: r.classList.contains('props-folded'),
    off: a ? Math.round(Math.hypot(a.left + a.width / 2 - b.left - b.width / 2, a.top + a.height / 2 - b.top - b.height / 2)) : null };
}, ED, id);

uiTest('#7569 a device\'s row double-clicked: the bench opened, its part selected, in view, its properties shown', E, async (page) => {
  await makeProject(env, { name: 'DevOpen', template: 'uart-avr' });
  await page.setViewport(1440, 900);
  await page.openProject('DevOpen');
  await page.leftTab('design');
  await page.treeRow('#hier', 'fpga', { dbl: true, exact: true });
  await page.waitFor(() => window.Silinx.active?.path === 'bench.circ.json' && window.Silinx.active.circuitEditor?.selection().length === 1, [], { what: 'the bench, its part selected' });
  let s = await shown(page, 'F1');
  assert.deepEqual([s.sel, s.folded, s.off <= 2], [['F1'], false, true], JSON.stringify(s));
  assert.match(s.title ?? '', /^F1: /);
  // (folded: unfolded; the other device, elsewhere on the bench, brought to the middle in turn)
  await page.click(`${ED} .asm-side .asm-fold`);
  await page.leftTab('design');
  await page.treeRow('#hier', 'uno', { dbl: true, exact: true });
  await page.waitFor(() => window.Silinx.active?.circuitEditor?.selection()[0]?.id === 'M1', [], { what: 'the Arduino selected' });
  s = await shown(page, 'M1');
  assert.deepEqual([s.sel, s.folded, s.off <= 2], [['M1'], false, true], JSON.stringify(s));
  assert.match(s.title ?? '', /^M1: /);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});

// (#7623) the Properties panel folded, the bench then closed: its row double-clicked opens the bench again with the panel
// unfolded (its fold remembered, shown folded when the editor mounts); a single device's board row the same; on a narrow
// window, its ☰ panel shown over the canvas
uiTest('#7623 the Properties panel folded and the bench closed: a device\'s row double-clicked unfolds it; a single device\'s; narrow', E, async (page) => {
  await makeProject(env, { name: 'DevFold', template: 'uart-avr' });
  await page.setViewport(1440, 900);
  await page.openProject('DevFold');
  await page.leftTab('design');
  await page.treeRow('#hier', 'fpga', { dbl: true, exact: true });
  await page.waitFor(() => window.Silinx.active?.circuitEditor?.selection()[0]?.id === 'F1', [], { what: 'the bench, F1 selected' });
  await page.click(`${ED} .asm-side .asm-fold`);
  await page.waitFor((ed) => document.querySelector(ed).classList.contains('props-folded'), [ED], { what: 'folded' });
  // (another document in front, the bench behind it)
  await page.eval(() => window.SilinxApp.openFile('fpga/uart.vhd'));
  await page.waitFor(() => window.Silinx.active?.path === 'fpga/uart.vhd', [], { what: 'uart.vhd in front' });
  await page.leftTab('design');
  await page.treeRow('#hier', 'uno', { dbl: true, exact: true });
  await page.waitFor(() => window.Silinx.active?.circuitEditor?.selection()[0]?.id === 'M1', [], { what: 'the Arduino selected' });
  await new Promise((r) => setTimeout(r, 300));
  let s = await shown(page, 'M1');
  assert.deepEqual([s.sel, s.folded, s.off <= 2], [['M1'], false, true], JSON.stringify(s));
  await page.click(`${ED} .asm-side .asm-fold`);
  await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('circ:bench.circ.json')));
  await page.waitFor(() => !window.SilinxApp.findDoc('circ:bench.circ.json'), [], { what: 'the bench closed' });
  await page.leftTab('design');
  await page.treeRow('#hier', 'uno', { dbl: true, exact: true });
  await page.waitFor(() => window.Silinx.active?.circuitEditor?.selection()[0]?.id === 'M1', [], { what: 'the Arduino selected' });
  await new Promise((r) => setTimeout(r, 300));
  s = await shown(page, 'M1');
  assert.deepEqual([s.sel, s.folded, s.off <= 2], [['M1'], false, true], JSON.stringify(s));
  // a single device's board: folded, closed, its row double-clicked
  await makeProject(env, { name: 'DevFold1', template: 'blinky-fpga' });
  await page.openProject('DevFold1');
  await page.leftTab('design');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench' });
  if (!(await page.eval((ed) => document.querySelector(ed).classList.contains('props-folded'), ED))) await page.click(`${ED} .asm-side .asm-fold`);
  await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('circ:bench.circ.json')));
  await page.leftTab('design');
  await page.treeRow('#hier', 'Basys2', { dbl: true, exact: true });
  await page.waitFor(() => window.Silinx.active?.circuitEditor?.selection()[0]?.id === 'F1', [], { what: 'the board selected' });
  await new Promise((r) => setTimeout(r, 300));
  assert.equal((await shown(page, 'F1')).folded, false);
  // narrow: its ☰ panel over the canvas
  await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('circ:bench.circ.json')));
  await page.setViewport(700, 900);
  await page.leftTab('design');
  await page.treeRow('#hier', 'Basys2', { dbl: true, exact: true });
  await page.waitFor(() => window.Silinx.active?.circuitEditor?.selection()[0]?.id === 'F1', [], { what: 'the board selected, narrow' });
  await page.waitFor((ed) => document.querySelector(ed).classList.contains('side-open'), [ED], { what: 'its ☰ panel shown' });
  await page.setViewport(1440, 900);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});
