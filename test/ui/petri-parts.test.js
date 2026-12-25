// UI: the parts of the Petri net editor (#405: out of mountPetriEditor in web/js/petri-editor.js): the drawing
// (petri-draw.js: the places with their tokens, the transitions, the arcs), the side panel (petri-side.js: a place
// selected and its fields, its tokens changed and drawn, the net's fields, the problems) and the bottom panel
// (petri-sim.js: the simulation's marking and outputs after a clock step, the analysis) on a new net.
// The toolbar (petri-toolbar.js, #3218): its tools, Delete, the zoom, Check, the ⋮ menu.
// The editor's whole use: test/ui/petri.test.js.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { newPetri } from '../../core/petri.js';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .petri-editor';

uiTest('#405 Petri net editor parts: the drawing, the side panel, the simulation and the analysis', E, async (page) => {
  await makeProject(env, { name: 'PnParts', top: '', files: { 'xc3s250e/src/ctl.pn.json': JSON.stringify(newPetri('ctl', 'vhdl'), null, 2) } });
  await page.openProject('PnParts');
  await page.eval(() => window.SilinxApp.openPetri('xc3s250e/src/ctl.pn.json'));
  await page.waitFor((ed) => window.Silinx.active?.id === 'pn:xc3s250e/src/ctl.pn.json' && document.querySelector(`${ed} .pn-place`), [ED], { what: 'the Petri net editor' });
  const ev = (fn, ...a) => page.eval(fn, ED, ...a);
  // ---- the drawing: two places (idle with its token), two transitions, four arcs; the status line
  assert.deepEqual(await ev((ed) => [...document.querySelectorAll(`${ed} .pn-place`)].map((g) => [g.dataset.id, g.querySelector('.pn-name').textContent, g.querySelectorAll('.pn-token').length])),
    [['p1', 'idle', 1], ['p2', 'work', 0]]);
  assert.deepEqual(await ev((ed) => [...document.querySelectorAll(`${ed} .pn-trans`)].map((g) => [g.querySelector('.pn-name').textContent, g.querySelector('.pn-guard')?.textContent ?? ''])),
    [['start', '[go]'], ['done', '[!go]']]);
  assert.equal(await ev((ed) => document.querySelector(`${ed} .pn-place[data-id=p2] .pn-outs`).textContent), 'busy=1');
  assert.equal(await ev((ed) => document.querySelectorAll(`${ed} .pn-arc`).length), 4);
  assert.equal(await ev((ed) => document.querySelector(`${ed} .asm-info`).textContent), '2 places · 2 transitions · 4 arcs');
  // ---- the side panel: nothing selected, nothing said (#2735); the place idle selected: its fields; 3 initial tokens: three dots drawn
  assert.equal(await ev((ed) => document.querySelector(`${ed} .pn-selection`).hidden), true);
  // no hint line, no status line; the counts at the toolbar's right, the zoom beside its tools (#2735)
  assert.deepEqual(await ev((ed) => [!!document.querySelector(`${ed} .asm-hint`), !!document.querySelector(`${ed} .asm-status`), document.querySelector(`${ed} .asm-zoom`).parentElement.parentElement.classList.contains('pn-toolbar')]), [false, false, true]);
  const at = await ev((ed) => { const r = document.querySelector(`${ed} .pn-place[data-id=p1] circle`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 4 }; });
  await page.click(at);
  await page.waitFor((ed) => document.querySelector(`${ed} .pn-selection h3`)?.textContent === 'Place idle', [ED], { what: 'idle selected' });
  assert.deepEqual(await ev((ed) => [...document.querySelectorAll(`${ed} .pn-selection .asm-label`)].map((l) => l.textContent)), ['Name', 'Initial tokens', 'Capacity', 'Outputs while marked']);
  await page.fill(`${ED} .pn-selection input[type=number]`, '3', { index: 0 });
  await page.key('Tab');
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .pn-place[data-id=p1] .pn-token`).length === 3, [ED], { what: 'three tokens drawn' });
  // (the capacity follows the tokens)
  assert.equal(await ev((ed) => document.querySelectorAll(`${ed} .pn-selection input[type=number]`)[1].value), '3');
  // (the net's section: not folding, no details in the panel, #2735)
  assert.deepEqual(await ev((ed) => [document.querySelectorAll(`${ed} .asm-side details`).length, document.querySelector(`${ed} .pn-net h3`).textContent]), [0, 'Net']);
  assert.deepEqual(await ev((ed) => [...document.querySelectorAll(`${ed} .pn-net .asm-label`)].map((l) => l.textContent)),
    ['Module name', 'Inputs', 'Outputs', 'Clock', 'Reset (synchronous, to the initial marking)', 'Description']);
  assert.equal(await ev((ed) => document.querySelectorAll(`${ed} .asm-problems li`).length + document.querySelectorAll('#console-errors .diag, #console-warnings .diag').length), 0);
  // ---- the simulation: the marking, go on and a clock step: start fires (idle 3 -> 2, work 1), busy
  await page.click(`${ED} .pn-tab-btn`, { text: 'Try it' });
  await page.waitFor((ed) => document.querySelector(`${ed} .pn-marking`)?.textContent === 'idle=3  work=0', [ED], { what: 'the initial marking' });
  await page.click(`${ED} .pn-sim-ins .fsm-bit`);
  await page.click(`${ED} .asm-codebar .asm-btn`, { text: '⏭ Clock step' });
  await page.waitFor((ed) => document.querySelector(`${ed} .pn-marking`)?.textContent === 'idle=2  work=1', [ED], { what: 'start fired' });
  assert.equal(await ev((ed) => document.querySelector(`${ed} .pn-log`).textContent), 'clock: start');
  // ---- the analysis (no </> HDL button, #2250)
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .pn-tab-btn`)].map((b) => b.textContent), ED), ['Try it', '∑ Analysis']);
  await page.click(`${ED} .tb-more-btn`);   // (Analysis in the toolbar's menu, #2259)
  await page.click(`${ED} .pn-tab-btn`, { text: '∑ Analysis' });
  await page.waitFor((ed) => document.querySelector(`${ed} .pn-an-props`), [ED], { what: 'the analysis' });
  assert.deepEqual(await ev((ed) => [...document.querySelectorAll(`${ed} .pn-an-props th`)].map((t) => t.textContent)), ['Bounded', 'Deadlocks', 'Live', 'Reversible', 'Conservative']);
  assert.deepEqual(await ev((ed) => [...document.querySelectorAll(`${ed} .pn-an-places tr`)].slice(1).map((r) => r.firstChild.textContent)), ['idle', 'work']);
});

uiTest('#3218 the Petri net editor\'s toolbar (petri-toolbar.js): its tools, Delete, the zoom, Check, the ⋮ menu, Undo', E, async (page) => {
  await makeProject(env, { name: 'PnToolbar', top: '', files: { 'xc3s250e/src/ctl.pn.json': JSON.stringify(newPetri('ctl', 'vhdl'), null, 2) } });
  await page.openProject('PnToolbar');
  await page.eval(() => window.SilinxApp.openPetri('xc3s250e/src/ctl.pn.json'));
  await page.waitFor((ed) => window.Silinx.active?.id === 'pn:xc3s250e/src/ctl.pn.json' && document.querySelector(`${ed} .pn-place`), [ED], { what: 'the Petri net editor' });
  const ev = (fn, ...a) => page.eval(fn, ED, ...a);
  // ---- its groups in order: the tools (select active), Delete, the zoom, Check, Try it; then ☰ Properties and the ⋮ menu
  assert.deepEqual(await ev((ed) => [...document.querySelectorAll(`${ed} .pn-toolbar .pn-tool`)].map((b) => [b.textContent, b.classList.contains('active')])),
    [['', true], ['Place', false], ['Transition', false], ['Arc', false], ['Inhibitor', false]]);
  // (the view fitted by its button, the first fit's moment apart: the level read after it)
  await page.waitFor((ed) => document.querySelector(`${ed} .pn-canvas`).getBoundingClientRect().width > 10, [ED], { what: 'the canvas sized' });
  await page.click(`${ED} [title^="Zoom to Full View"]`);
  const zoom = await ev((ed) => document.querySelector(`${ed} .asm-zoom`).textContent);
  assert.match(zoom, /^\d+%$/);
  assert.deepEqual(await ev((ed) => [...document.querySelectorAll(`${ed} .pn-toolbar > .asm-group`)].map((g) => g.textContent)),
    ['PlaceTransitionArcInhibitor', '', zoom, 'Check', 'Try it', '☰ Properties']);
  // ---- the Place tool: a click on the drawing adds a place (p3, named p1), selected; Delete removes it; Undo brings it back
  await page.click(`${ED} .pn-tool`, { text: 'Place' });
  assert.equal(await ev((ed) => document.querySelector(`${ed} .pn-tool.active`).textContent), 'Place');
  const at = await ev((ed) => { const r = document.querySelector(`${ed} .pn-canvas`).getBoundingClientRect(); return { x: r.left + 40, y: r.bottom - 40 }; });
  await page.click(at);
  await page.waitFor((ed) => document.querySelector(`${ed} .pn-place[data-id=p3]`) && document.querySelector(`${ed} .pn-selection h3`)?.textContent === 'Place p1', [ED], { what: 'the place added' });
  await page.click(`${ED} .asm-danger`);
  await page.waitFor((ed) => !document.querySelector(`${ed} .pn-place[data-id=p3]`), [ED], { what: 'the place deleted' });
  await page.eval(() => window.Silinx.active.petriEditor.undo());
  await page.waitFor((ed) => !!document.querySelector(`${ed} .pn-place[data-id=p3]`), [ED], { what: 'Undo' });
  // ---- the zoom: zoom in, its level shown
  await page.click(`${ED} [title^="Zoom In"]`);
  await page.waitFor((ed, z) => parseInt(document.querySelector(`${ed} .asm-zoom`).textContent, 10) > parseInt(z, 10), [ED, zoom], { what: 'zoomed in' });
  // ---- Check: its lines in the console, the place added joined to nothing its only warning
  await page.click(`${ED} .pn-check`);
  await page.waitConsole(/Process "Check Petri Net" completed successfully with 1 warning\(s\)/);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^WARNING/.test(l.trim())).map((l) => l.trim()), ['WARNING: place p1 is not connected']);
  // ---- the ⋮ menu: Analysis, PNML ⇩, PNML ⇧
  await page.click(`${ED} .tb-more-btn`);
  assert.deepEqual(await ev((ed) => [...document.querySelectorAll(`${ed} .tb-more-menu button`)].map((b) => b.textContent)), ['∑ Analysis', 'PNML ⇩', 'PNML ⇧']);
});

// #9171: a transition's name where its arcs leave it clear (its right; t2's, an arc arriving over its right and one leaving
// over its left, above its bar), each name with a halo of the canvas's colour
uiTest('#9171 Petri net: a transition\'s name clear of its arcs, with a halo', E, async (page) => {
  const net = { ...newPetri('ring', 'vhdl'),
    places: [{ id: 'p1', name: 'p1', x: 100, y: 150, tokens: 1 }, { id: 'p2', name: 'p2', x: 300, y: 150, tokens: 0 }],
    transitions: [{ id: 't1', name: 't1', x: 200, y: 80 }, { id: 't2', name: 't2', x: 200, y: 220 }],
    arcs: [{ id: 'a1', from: 'p1', to: 't1' }, { id: 'a2', from: 't1', to: 'p2' }, { id: 'a3', from: 'p2', to: 't2' }, { id: 'a4', from: 't2', to: 'p1' }] };
  await makeProject(env, { name: 'PnLabels', top: '', files: { 'xc3s250e/src/ring.pn.json': JSON.stringify(net, null, 2) } });
  await page.openProject('PnLabels');
  await page.eval(() => window.SilinxApp.openPetri('xc3s250e/src/ring.pn.json'));
  await page.waitFor((ed) => window.Silinx.active?.id === 'pn:xc3s250e/src/ring.pn.json' && document.querySelectorAll(`${ed} .pn-trans`).length === 2, [ED], { what: 'the Petri net editor' });
  // (each name's box against its bar's: t1's right of it, t2's above it, centred)
  const where = await page.eval((ed) => [...document.querySelectorAll(`${ed} .pn-trans`)].map((g) => {
    const bar = g.querySelector('.pn-bar').getBoundingClientRect(), n = g.querySelector('.pn-name'), r = n.getBoundingClientRect();
    return [n.textContent, r.left >= bar.right ? 'right' : r.bottom <= bar.top ? 'above' : 'other', n.getAttribute('text-anchor') ?? 'start'];
  }), ED);
  assert.deepEqual(where, [['t1', 'right', 'start'], ['t2', 'above', 'middle']]);
  // (no arc's line over t2's name: none of the arcs' lines' points inside its box)
  const crossed = await page.eval((ed) => {
    const r = document.querySelector(`${ed} .pn-trans[data-id=t2] .pn-name`).getBoundingClientRect();
    return [...document.querySelectorAll(`${ed} .pn-arc-line`)].some((p) => {
      const L = p.getTotalLength(), M = p.getScreenCTM();
      return Array.from({ length: 41 }, (_, k) => p.getPointAtLength(L * k / 40).matrixTransform(M)).some((q) => q.x >= r.left && q.x <= r.right && q.y >= r.top && q.y <= r.bottom);
    });
  }, ED);
  assert.equal(crossed, false);
  assert.deepEqual(await page.eval((ed) => { const s = getComputedStyle(document.querySelector(`${ed} .pn-trans .pn-name`)); return [s.paintOrder, s.strokeWidth]; }, ED), ['stroke', '3px']);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

uiTest('#10794 the net\'s Reset field says asynchronous when its file does, in Portuguese too', E, async (page) => {
  await makeProject(env, { name: 'PnReset', top: '', files: { 'xc3s250e/src/ctl.pn.json': JSON.stringify({ ...newPetri('ctl', 'vhdl'), reset: { name: 'rst', active: 'high', sync: false } }, null, 2) } });
  await page.openProject('PnReset');
  await page.eval(() => window.SilinxApp.openPetri('xc3s250e/src/ctl.pn.json'));
  await page.waitFor((ed) => window.Silinx.active?.id === 'pn:xc3s250e/src/ctl.pn.json' && document.querySelector(`${ed} .pn-net .asm-label`), [ED], { what: 'the Petri net editor' });
  const reset = () => page.eval((ed) => [...document.querySelectorAll(`${ed} .pn-net .asm-label`)].map((l) => l.textContent).find((x) => /^Reset/.test(x)), ED);
  assert.equal(await reset(), 'Reset (asynchronous, to the initial marking)');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  assert.equal(await reset(), 'Reset (assíncrono, para a marcação inicial)');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
});
