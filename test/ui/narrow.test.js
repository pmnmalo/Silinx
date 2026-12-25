// UI: narrow screens (#266, web/js/narrow.js): at 1024 px wide or less (an iPad in portrait, 820 × 1180
// or 768 × 1024) the side panel is docked beside the document (the Tasks layout), folded by the task's side
// button (#1463), the diagram editors' side panels go over the canvas (their toolbar's Symbols / Properties buttons), the
// canvas keeps most of the width, the link banner is one line with its whole text in its tip, the
// page never scrolls sideways; at 1180 × 820 (an iPad in landscape) and 1400 × 900 the layout is the
// desktop's, whatever was left open or closed on a narrow screen.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, chromeOnly, ROOT } from './harness.js';
import { BENCH_DOC, onBench } from './try-device.js';

let env;

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DOC = '.doc:not([hidden])';

// shown on the page (displayed, with a size)
const shown = (page, sel) => page.eval((s) => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0 && e.getBoundingClientRect().width > 0; }, sel);
const width = (page, sel) => page.eval((s) => Math.round(document.querySelector(s).getBoundingClientRect().width), sel);
const rect = (page, sel) => page.eval((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), height: Math.round(r.height) }; }, sel);
// (the Silinx interface, the Tasks layout: its side panel folded or opened by the task's side button, #1463)
const sideButton = (page) => page.click('#task-view [data-act="side"]');
// the page does not scroll sideways, nor does any toolbar overflow
const noSideScroll = (page) => page.eval(() => {
  const over = [...document.querySelectorAll('#topbar, #toolbar, .doc:not([hidden]) :is(.se-toolbar, .asm-toolbar)')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.id || e.className);
  return { page: document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth, over };
});
// the warnings of the page's console (console.warn) and of the Warnings tab: none
async function noWarnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]), ['']);
}

for (const [w, h] of [[820, 1180], [768, 1024]]) {
  uiTest(`narrow screen ${w}×${h}: the side panel, the schematic's panels over its canvas, no sideways scroll`, E, async (page) => {
    const pj = `Narrow_${w}`;
    await makeProject(env, { name: pj, template: 'gates-fpga' });
    await page.setViewport(w, h);
    await page.openProject(pj);
    // the Tasks layout: the side panel docked beside the document (at most 45 % of the width) (#1463)
    assert.ok(await shown(page, '#hier'));
    assert.ok(await width(page, '#left') <= 0.45 * w + 1);
    await page.treeRow('#hier', 'gates', { dbl: true, exact: true });
    await page.waitFor((d) => document.querySelector(`${d} .sch-editor .se-canvas`), [DOC], { what: 'the schematic editor' });
    // the hierarchy stays, the schematic beside it; folded, the schematic gets the width
    assert.ok(await shown(page, '#hier'));
    assert.ok(await page.eval((d) => document.querySelector(`${d} .se-canvas`).getBoundingClientRect().left >= document.getElementById('left').getBoundingClientRect().right - 1, DOC));
    await sideButton(page);
    await page.waitFor(() => document.documentElement.dataset.side === 'folded', [], { what: 'the side panel folded' });
    assert.ok(!(await shown(page, '#hier')));
    // the canvas has most of the width; the symbols and the properties are not beside it
    const canvas = await width(page, `${DOC} .se-canvas`);
    assert.ok(canvas >= 0.6 * w, `canvas ${canvas} px of ${w}`);
    assert.ok(canvas >= w - (70), `canvas ${canvas} px of ${w}`);   // the activity bar, the borders
    assert.ok(!(await shown(page, `${DOC} .se-left`)) && !(await shown(page, `${DOC} .se-right`)));
    assert.deepEqual(await noSideScroll(page), { page: true, over: [] });
    // Properties: the panel over the canvas (the canvas keeps its width), at its right; again: hidden
    await page.click(`${DOC} [data-panel=props]`);
    assert.ok(await shown(page, `${DOC} .se-right`));
    assert.equal(await width(page, `${DOC} .se-canvas`), canvas);
    const c = await rect(page, `${DOC} .se-canvas`), r = await rect(page, `${DOC} .se-right`);
    assert.equal(r.right, c.right);
    assert.ok(r.left > c.left + 0.3 * canvas, JSON.stringify({ c, r }));
    assert.equal(await page.eval(() => localStorage.getItem('silinx.narrow.props')), 'open');
    // Symbols: the palette over the canvas, at its left
    await page.click(`${DOC} [data-panel=symbols]`);
    const l = await rect(page, `${DOC} .se-left`);
    assert.equal(l.left, c.left);
    assert.equal(await width(page, `${DOC} .se-canvas`), canvas);
    assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} [data-panel]`)].map((b) => [b.dataset.panel, b.getAttribute('aria-pressed'), b.classList.contains('on')]), DOC),
      [['symbols', 'true', true], ['props', 'true', true]]);
    await page.click(`${DOC} [data-panel=symbols]`);
    await page.click(`${DOC} [data-panel=props]`);
    assert.ok(!(await shown(page, `${DOC} .se-left`)) && !(await shown(page, `${DOC} .se-right`)));
    assert.deepEqual(await page.eval(() => [localStorage.getItem('silinx.narrow.symbols'), localStorage.getItem('silinx.narrow.props')]), ['closed', 'closed']);
    // the side panel opened again: the hierarchy beside the schematic; kept over a reload
    await sideButton(page);
    await page.waitFor(() => document.documentElement.dataset.side === 'open', [], { what: 'the side panel open' });
    assert.ok(await shown(page, '#hier'));
    await page.reload();
    await page.waitFor(() => document.querySelector('#hier .row'), [], { what: 'the project reopened' });
    await page.waitFor((d) => document.querySelector(`${d} .sch-editor [data-panel=props]`), [DOC], { what: 'the schematic reopened' });
    assert.ok(await shown(page, '#hier'));
    assert.deepEqual(await noSideScroll(page), { page: true, over: [] });
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
    assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} [data-panel]`)].map((b) => `${b.textContent} | ${b.title}`), DOC), [
      '☰ Símbolos | Mostrar / esconder o painel dos símbolos', '☰ Propriedades | Mostrar / esconder o painel das propriedades']);
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
    await noWarnings(page);
  });
}

uiTest('narrow screen 820×1180: the FSM and Petri net editors, their properties over the canvas', E, async (page) => {
  await makeProject(env, { name: 'Narrow_fsm', template: 'traffic-fpga' });
  await page.setViewport(820, 1180);
  await page.openProject('Narrow_fsm');
  await page.eval(() => window.SilinxApp.openFsm('basys2/src/traffic.fsm.json'));
  await page.waitFor((d) => document.querySelector(`${d} .fsm-editor .asm-side`), [DOC], { what: 'the FSM editor' });
  // (the Silinx interface: its side panel docked, #1463, folded for the canvas's width)
  await sideButton(page);
  await page.waitFor(() => document.documentElement.dataset.side === 'folded', [], { what: 'the side panel folded' });
  const check = async (ed) => {
    const canvas = await width(page, `${DOC} ${ed} .asm-canvas-wrap`);
    assert.ok(canvas >= 0.6 * 820, `${ed}: canvas ${canvas} px`);
    assert.ok(!(await shown(page, `${DOC} ${ed} .asm-side`)));
    // the toolbar: a few rows at most
    const tb = await rect(page, `${DOC} ${ed} .asm-toolbar`);
    assert.ok(tb.height <= 120, `${ed}: toolbar ${tb.height} px high`);
    // Properties: the side panel over the canvas, at its right; again: hidden
    await page.click(`${DOC} ${ed} .asm-toolbar .narrow-only`);
    assert.ok(await shown(page, `${DOC} ${ed} .asm-side`));
    assert.equal(await width(page, `${DOC} ${ed} .asm-canvas-wrap`), canvas);
    const c = await rect(page, `${DOC} ${ed} .asm-canvas-wrap`), s = await rect(page, `${DOC} ${ed} .asm-side`);
    assert.ok(s.right === c.right && s.left > c.left + 0.3 * canvas, JSON.stringify({ c, s }));
    await page.click(`${DOC} ${ed} .asm-toolbar .narrow-only`);
    assert.ok(!(await shown(page, `${DOC} ${ed} .asm-side`)));
    assert.deepEqual(await noSideScroll(page), { page: true, over: [] });
  };
  await check('.fsm-editor');
  // a new Petri net (Tools ▸ Petri Net Editor…)
  await page.menu('Tools', 'Petri Net Editor…');
  await page.waitDialog('Add Source');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'ctl');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor((d) => document.querySelector(`${d} .petri-editor .pn-link`)?.dataset.hdl === 'ctl.vhd', [DOC], { what: 'the Petri net editor' });
  await check('.petri-editor');
  // the Properties button in Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  assert.equal(await page.eval((d) => document.querySelector(`${d} .petri-editor .narrow-only`).textContent, DOC), '☰ Propriedades');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  await noWarnings(page);
});

// #8598: the Part editor's Properties over the canvas behind its toolbar's ☰ button, as every editor's side panel
uiTest('#8598 narrow screen 820×1180: the Part editor, its properties over the canvas', E, async (page) => {
  const part = fs.readFileSync(path.join(ROOT, 'test/fixtures/parts/maj3.silinx-part.json'), 'utf8');
  await makeProject(env, { name: 'Narrow_part', start: 'circuit', top: '', files: { 'parts/maj3.silinx-part.json': part } });
  await page.setViewport(820, 1180);
  await page.openProject('Narrow_part');
  await page.eval(() => window.SilinxApp.openFile('parts/maj3.silinx-part.json'));
  await page.waitFor((d) => document.querySelector(`${d} .part-editor .part-pin`), [DOC], { what: 'the Part editor' });
  await sideButton(page);
  await page.waitFor(() => document.documentElement.dataset.side === 'folded', [], { what: 'the side panel folded' });
  const ed = `${DOC} .part-editor`;
  const canvas = await width(page, `${ed} .asm-canvas-wrap`);
  assert.ok(!(await shown(page, `${ed} .asm-side`)), 'the Properties not beside the canvas');
  await page.click(`${ed} .asm-toolbar .narrow-only`);
  assert.ok(await shown(page, `${ed} .asm-side`), 'its Properties shown');
  assert.equal(await width(page, `${ed} .asm-canvas-wrap`), canvas);
  const c = await rect(page, `${ed} .asm-canvas-wrap`), sd = await rect(page, `${ed} .asm-side`);
  assert.ok(sd.right === c.right && sd.left > c.left + 0.3 * canvas, JSON.stringify({ c, sd }));
  await page.click(`${ed} .asm-toolbar .narrow-only`);
  assert.ok(!(await shown(page, `${ed} .asm-side`)));
  assert.deepEqual(await noSideScroll(page), { page: true, over: [] });
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  assert.equal(await page.eval((x) => document.querySelector(`${x} .asm-toolbar .narrow-only`).textContent, ed), '☰ Propriedades');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  await noWarnings(page);
});

for (const [w, h] of [[1180, 820], [1400, 900]]) {
  uiTest(`wide screen ${w}×${h}: the desktop layout, whatever was closed on a narrow screen`, E, async (page) => {
    const pj = `Wide_${w}`;
    await makeProject(env, { name: pj, template: 'gates-fpga' });
    // everything closed on a narrow screen before
    await page.eval(() => { for (const k of ['silinx.narrow.props', 'silinx.narrow.symbols']) localStorage.setItem(k, 'closed'); });
    await page.reload();
    await page.setViewport(w, h);
    await page.openProject(pj);
    assert.ok(await shown(page, '#hier') && await shown(page, '#v-split'));
    assert.equal(await width(page, '#left'), 344);
    await page.treeRow('#hier', 'gates', { dbl: true, exact: true });
    await page.waitFor((d) => document.querySelector(`${d} .sch-editor .se-canvas`), [DOC], { what: 'the schematic editor' });
    // the Design pane stays
    assert.ok(await shown(page, '#hier'));
    // the symbols, the canvas and the properties side by side; no Symbols / Properties buttons
    const l = await rect(page, `${DOC} .se-left`), c = await rect(page, `${DOC} .se-canvas`), r = await rect(page, `${DOC} .se-right`);
    assert.ok(l.right <= c.left && c.right <= r.left, JSON.stringify({ l, c, r }));
    assert.deepEqual([await width(page, `${DOC} .se-left`), await width(page, `${DOC} .se-right`)], [190, 250]);
    assert.equal(await page.eval((d) => [...document.querySelectorAll(`${d} .narrow-only`)].filter((b) => b.getClientRects().length).length, DOC), 0);
    assert.deepEqual(await noSideScroll(page), { page: true, over: [] });
    // the FSM editor: its side panel beside the canvas
    await makeProject(env, { name: `${pj}_t`, template: 'traffic-fpga' });
    await page.openProject(`${pj}_t`);
    await page.eval(() => window.SilinxApp.openFsm('basys2/src/traffic.fsm.json'));
    await page.waitFor((d) => document.querySelector(`${d} .fsm-editor .asm-side`)?.getClientRects().length, [DOC], { what: 'the FSM editor' });
    const fc = await rect(page, `${DOC} .fsm-editor .asm-canvas-wrap`), fs = await rect(page, `${DOC} .fsm-editor .asm-side`);
    assert.ok(fc.right <= fs.left, JSON.stringify({ fc, fs }));
    assert.equal(await width(page, `${DOC} .fsm-editor .asm-side`), 250);
    assert.ok(!(await shown(page, `${DOC} .fsm-editor .narrow-only`)));
    assert.ok(await shown(page, '#hier'));
    await noWarnings(page);
  });
}

// a project opened (#1557): the side panel and the messages shown, whatever was left folded or maximized: every task's
// side panel and messages open, no document maximized (Emulate's side panel, folded for its board on a narrow screen,
// #1463, #5299, gone with its task, #8051)
for (const [w, h] of [[1400, 900], [820, 1180]]) {
  uiTest(`${w}×${h}: a project opened shows the side panel and the messages, whatever was left folded (#1557)`, E, async (page) => {
    const pj = `Opened_${w}`;
    await makeProject(env, { name: pj, template: 'gates-fpga' });
    await makeProject(env, { name: `${pj}_b`, template: 'blinky-fpga' });
    await page.setViewport(w, h);
    await page.openProject(pj);
    const task = (t) => page.eval((t) => [...document.querySelectorAll(`.task-btn[data-task="${t}"]`)].find((b) => b.getClientRects().length).click(), t);
    const arranged = () => page.eval(() => {
      const d = document.documentElement.dataset;
      return { task: d.task, side: d.side, console: d.console, max: d.max };
    });
    // (one task, Design, since #8545: Simulate brings its Simulation tab forward, as Implement's tab, #8388)
    // Design's side panel and messages folded, its document maximized
    await task('edit');
    await page.waitFor(() => document.documentElement.dataset.task === 'edit', [], { what: 'edit' });
    if ((await arranged()).side === 'open') await page.click('#task-view [data-act="side"]');
    if ((await arranged()).console === 'open') await page.click('#task-view [data-act="console"]');
    await page.click('#task-view [data-act="max"]');
    assert.deepEqual(await arranged(), { task: 'edit', side: 'folded', console: 'folded', max: 'on' });
    await page.openProject(`${pj}_b`);
    await page.waitFor(() => document.documentElement.dataset.task === 'edit', [], { what: 'Design in front' });
    for (const [t, tab] of [['edit', 'design'], ['sim', 'sim']]) {
      await task(t);
      await page.waitFor((tab) => document.documentElement.dataset.task === 'edit' && document.getElementById('left').dataset.page === tab, [tab], { what: t });
      assert.deepEqual(await arranged(), { task: 'edit', side: 'open', console: 'open', max: 'off' }, t);
      assert.ok(await shown(page, '#left'), t);
      assert.ok(await shown(page, '#console-body'), t);
    }
    // kept
    const kept = await page.eval(() => JSON.parse(localStorage.getItem('silinx.tasks')).tasks);
    assert.deepEqual([kept.edit.side, kept.edit.console, kept.edit.max, kept.edit.narrowSide], [true, true, false, undefined]);
    // still folded by the viewer afterwards
    await task('edit');
    await page.click('#task-view [data-act="side"]');
    assert.equal((await arranged()).side, 'folded');
    await noWarnings(page);
  });
}

// #2169: the project closed shows the side panel again (the Start page in it), whatever was left folded: in the Silinx
// interface (the Tasks layout) Design's side panel open, no document maximized, kept so that the saved choice does not
// fold it again (a reload)
for (const [w, h] of [[1400, 900], [820, 1180]]) {
  uiTest(`${w}×${h}: Close Project shows the side panel again, whatever was left folded (#2169)`, E, async (page) => {
    const pj = `Closed_${w}`;
    await makeProject(env, { name: pj, template: 'gates-fpga' });
    await page.setViewport(w, h);
    await page.openProject(pj);
    const narrow = w < 1024;
    const arranged = () => page.eval(() => {
      const d = document.documentElement.dataset;
      return { task: d.task, side: d.side, max: d.max };
    });
    const startShown = () => page.eval(() => !document.querySelector('.left-page[data-page=start]').hidden);
    // Design's side panel folded, its document maximized
    await page.waitFor(() => document.documentElement.dataset.task === 'edit', [], { what: 'Design in front' });
    if ((await arranged()).side === 'open') await sideButton(page);
    await page.click('#task-view [data-act="max"]');
    assert.deepEqual(await arranged(), { task: 'edit', side: 'folded', max: 'on' });
    assert.equal(await shown(page, '#left'), false);
    assert.equal(JSON.parse(await page.eval(() => localStorage.getItem('silinx.tasks'))).tasks.edit.side, false);
    await page.eval(async () => { await window.SilinxApp.closeProject(); });
    await page.waitFor(() => !window.SilinxApp.S.project, [], { what: 'the project closed' });
    const visible = async (what) => {
      assert.ok(await shown(page, '#left'), what);
      assert.ok(await startShown(), what);
      assert.deepEqual(await arranged(), { task: 'edit', side: 'open', max: 'off' }, what);
    };
    await visible('closed');
    // kept: the saved "folded" does not fold it again
    assert.deepEqual(JSON.parse(await page.eval(() => localStorage.getItem('silinx.tasks'))).tasks.edit.side, true);
    await noWarnings(page);
    // (the reloaded page's Warnings tab has the start-up checks' lines of the machine: its console only, below)
    // (#2528: the reload's wait ends with the start-up checks' answer; the Start page comes with the projects' list, which
    // a slow machine gives later: the list held here so that it does, the test waiting for the start-up to end)
    const held = chromeOnly ? null : await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      const orig = window.fetch;
      window.fetch = async (u, o) => { if (String(u).endsWith('/api/projects')) await new Promise((r) => setTimeout(r, 1000)); return orig(u, o); };
    })();` });
    await page.reload();
    if (held) await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: held.identifier });
    await page.setViewport(w, h);
    await page.waitFor(() => !document.querySelector('.left-page[data-page=start]').hidden, [], { what: 'the start-up done: the Start page, the projects listed' });
    await visible('reloaded');
    // still folded by the viewer afterwards
    await sideButton(page); assert.equal((await arranged()).side, 'folded'); await sideButton(page);
    assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  });
}

// #5299, #8051: on a tablet in portrait Try it's board opens in the Design task, which folds its side panel for the board
// (its room, as Emulate's did, #1463); the board stopped shows it again, the Design pane in it (on the bench's drawing, #8503)
uiTest('narrow screen 820×1180: Try it\'s board in Design folds the side panel; stopped, the Design pane shown again (#5299, #8051, #8503)', E, async (page) => {
  await makeProject(env, { name: 'Narrow_emu', template: 'blinky-fpga' });
  await page.setViewport(820, 1180);
  await page.openProject('Narrow_emu');
  const from = await page.eval(() => document.querySelectorAll('#console-log .ln').length);
  assert.equal(await page.eval(() => document.querySelector('.task-btn[data-task="emu"]')), null, 'no Emulate task');
  assert.equal(await page.eval(() => document.documentElement.dataset.side), 'open');
  // the device's Try it on the bench's drawing (#8372; the System Emulator's view's before #8503)
  await page.leftTab('design');
  await page.eval(() => { import('/js/try-it.js').then((m) => m.tryIt({})); });
  await onBench(page, { what: 'Try it\'s board' });
  await page.waitFor(() => document.documentElement.dataset.side === 'folded', [], { what: 'the side panel folded for the board' });
  assert.equal(await page.eval(() => document.documentElement.dataset.task), 'edit');
  assert.deepEqual(await noSideScroll(page), { page: true, over: [] });
  // (stopped by its panel's ✕: the drawing stays, the board gone)
  await page.click('.doc:not([hidden]) .circ-simbar .try-close');
  await page.waitFor((d) => !window.SilinxApp.findDoc(d).circuitEditor.simulating(), [BENCH_DOC], { what: 'the board stopped' });
  await page.waitFor(() => document.documentElement.dataset.side === 'open', [], { what: 'the side panel shown again' });
  assert.ok(await shown(page, '#hier'), 'the Design pane shown again');
  const log = await page.eval((k) => [...document.querySelectorAll('#console-log .ln')].slice(k).map((l) => l.textContent).filter((t) => t.trim()), from);
  // the console: the Check Syntax and Try it's lines, nothing else
  assert.deepEqual(log, ['Started : "Check Syntax".', ...['v:counter', 'vhd:knight', 'vhd:speed_ctrl', 'vhd:bcd_counter', 'v:sevenseg', 'vhd:top'].map((f) => {
    const [x, n] = f.split(':');
    return x === 'v' ? `Analyzing Verilog file "basys2/src/${n}.v" into library work` : `Parsing VHDL file "basys2/src/${n}.vhd" into library work`;
  }), 'Elaborating top module <top>: 53 signals, 26 processes.', 'Process "Check Syntax" completed successfully',
  'Try it: top on its board', 'Try it: basys2: compiling…',
  'basys2: not simulated: the gates\' and wires\' delays; clocks other than the main one.',   // (what its engine leaves out, #5499)
  'Try it: basys2: basys2: Clock clk: 50 MHz on the board',   // (its clock said once, #8496)
  'Try it: basys2: basys2 ready, 1 board(s).',
  // (its engine said, #8135)
  'Try it: basys2: basys2: the design is compiled (its netlist, by Yosys) and runs at up to the board\'s clock rate; registers without an initial value start at 0, as on the FPGA; the event-driven engine shows X values and the design\'s messages. Each display digit keeps the last pattern it showed between its refreshes, as your eye does on the real board.']);
  await noWarnings(page);
});
