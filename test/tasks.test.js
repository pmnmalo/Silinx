// web/js/tasks.js: the Tasks interface (#804): the task of a document, the arrangements, the kept state, the
// task's state dot; web/css/tasks.css: its rules apply in that interface only, with the Silinx look's colours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.addEventListener ??= () => {};
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
const T = await import('../web/js/tasks.js');
const SIM = await import('../web/js/tasks-sim.js');
const EMU = await import('../web/js/tasks-emu.js');
const IMPL = await import('../web/js/tasks-impl.js');
const CHECK = await import('../web/js/tasks-check.js');

// (#1172: no Program task, programming Implement's)
// (#8051: no Emulate task, Try it's board Design's)
// (#8388: no Implement task, Design's Implementation tab)
test('the two tasks, in the order of a lab session, with the names of the Silinx toolbar\'s steps', () => {
  assert.deepEqual(T.TASKS, ['edit', 'sim']);
  assert.deepEqual(T.TASKS.map((t) => T.TASK_LABEL[t]), ['Design', 'Simulate']);
  assert.equal(IMPL.IMPL_PAGE, 'impl');
});

test('taskOfDoc: each kind of document belongs to one task (the editors and the viewers of the design to Edit)', () => {
  const cases = {
    isim: 'sim', emulator: 'edit', impact: 'edit', capture: 'edit', 'syswaves:CoSim': 'sim', 'sysemu:emu.sys.json': 'edit', 'sysemu:bench.circ.json': 'edit', 'syssim:bench.circ.json': 'sim', 'circ:bench.circ.json': 'edit', 'file:emu.sys.json': 'edit',   // (#5337; the bench, #6678)
    summary: 'edit', pins: 'edit', 'pins:fpga': 'edit', fpgaview: 'edit', 'text:pong.pwr': 'edit', 'tech:pong': 'edit', 'rtl:pong': 'edit',   // (Design's since #8388, Implement's before, #802)
    'file:src/pong.v': 'edit', 'file:constraints/top.ucf': 'edit', 'file:pins.UCF': 'edit', 'file:fpga/top.xdc': 'edit', 'file:src/ucf.v': 'edit',   // (the constraints Design's, #8085; Implement's before, #1265)
    'asm:src/speed_ctrl.asm.json': 'edit', 'sch:src/gates.sch.json': 'edit', 'fsm:src/traffic.fsm.json': 'edit',
    'tt:src/lamps.bool.json': 'edit', 'ttsch:src/lamps.bool.json': 'edit', 'pn:src/net.pn.json': 'edit',
  };
  for (const [id, task] of Object.entries(cases)) assert.equal(T.taskOfDoc(id), task, id);
  // (Try it's board and the Board Emulator's: Design's, #8051, the Emulate task's before; on a narrow screen they fold
  // Design's side panel, #5299: isBoardDoc; the Board Emulator's document, `emulator`, none since #8051 retired it)
  assert.deepEqual(['emulator', 'sysemu:bench.circ.json', 'sysemu:x.sys.json', 'syssim:bench.circ.json', 'circ:bench.circ.json', 'file:emulator', undefined].map(T.isBoardDoc),
    [false, true, true, false, false, false, false]);
  // (a drawing running the bench's Try it: a board too, its `boardRun` while it runs, #8503; the bench drawing alone not)
  assert.deepEqual([{ id: 'sysemu:bench.circ.json' }, { id: 'circ:bench.circ.json', boardRun: true }, { id: 'circ:bench.circ.json' },
    { id: 'file:top.vhd', boardRun: false }, null, undefined].map(T.isBoardRun), [true, true, false, false, false, false]);
  // (an unknown id, or none: Edit, where the documents of the design are)
  assert.equal(T.taskOfDoc('something-new'), 'edit');
  assert.equal(T.taskOfDoc(undefined), 'edit');
  // (not a prefix match: a file whose path starts like an id is still a file)
  assert.equal(T.taskOfDoc('file:summary'), 'edit');
  // (a build file, a report the Design Summary opens: Design's since #8388, Implement's before, #802)
  assert.equal(T.taskOfDoc('file:build/open/top_stat.txt'), 'edit');
  assert.equal(T.taskOfDoc('file:build/top.syr'), 'edit');
  assert.deepEqual([...new Set(Object.keys(cases).map(T.taskOfDoc))].sort(), ['edit', 'sim'], 'no document of a task that is gone');
});

test('readState: the kept state checked; anything else falls back to Edit and the defaults', () => {
  const empty = { edit: {}, sim: {} };
  assert.deepEqual(T.readState(null), { task: 'edit', tasks: empty });
  assert.deepEqual(T.readState('not json'), { task: 'edit', tasks: empty });
  assert.deepEqual(T.readState('[1,2]'), { task: 'edit', tasks: empty });
  assert.deepEqual(T.readState(JSON.stringify({ task: 'run', tasks: { sim: { side: 'yes', max: 1 } } })), { task: 'edit', tasks: empty });
  const kept = { v: T.STATE_V, task: 'sim', tasks: { sim: { side: true, console: false, max: true, doc: 'isim', extra: 3 }, emu: { doc: 7 }, bogus: { side: true } } };
  assert.deepEqual(T.readState(JSON.stringify(kept)), {
    task: 'sim',
    tasks: { edit: {}, sim: { side: true, console: false, max: true, doc: 'isim' } },
  });
  // kept before Simulate's side panel changed (no version): its side's state dropped, the panel open (#1415)
  const old = { task: 'sim', tasks: { sim: { side: false, doc: 'isim' }, edit: { side: false } } };
  assert.deepEqual(T.readState(JSON.stringify(old)).tasks, { edit: { side: false }, sim: { doc: 'isim' } });
  assert.deepEqual(T.readState(JSON.stringify({ ...old, v: T.STATE_V })).tasks.sim, { side: false, doc: 'isim' }, 'kept since: kept');
  // (the Emulate task of before, #8051: Design in front, its kept state dropped)
  const emu = T.readState(JSON.stringify({ v: T.STATE_V, task: 'emu', tasks: { emu: { side: false }, edit: { side: true, narrowSide: false } } }));
  assert.deepEqual(emu, { task: 'edit', tasks: { edit: { side: true, narrowSide: false }, sim: {} } });
  // the Implement task of before (#8388) and the Program task, Implement's (#1172): Design, its Implementation tab in front;
  // Implement's own arrangement dropped
  const impl = T.readState(JSON.stringify({ v: T.STATE_V, task: 'impl', tasks: { impl: { side: false, max: true, doc: 'summary' }, edit: { console: false } } }));
  assert.deepEqual(impl, { task: 'edit', page: 'impl', tasks: { edit: { console: false }, sim: {} } });
  assert.deepEqual(T.readState(JSON.stringify({ task: 'prog' })), { task: 'edit', page: 'impl', tasks: empty });
  assert.equal(T.readState(JSON.stringify({ task: 'sim' })).page, undefined, 'another task: no page');
});

test('arrangement: the task in front gets the space; what the viewer left wins', () => {
  assert.deepEqual(T.arrangement('edit'), { side: true, console: true, max: false });
  assert.deepEqual(T.arrangement('sim'), { side: true, console: true, max: false });   // (#1408, #1429)
  assert.deepEqual(T.arrangement('sim', { side: true, max: true, doc: 'isim' }), { side: true, console: true, max: true, doc: 'isim' });
  assert.deepEqual(T.arrangement('edit', { side: false }), { side: false, console: true, max: false });   // (folded by the viewer: kept)
  // (on a narrow screen too: the side panel docked, not a drawer closed when the task comes to the front, #1463)
  assert.deepEqual(T.arrangement('edit', {}, true), { side: true, console: true, max: false });
  assert.deepEqual(T.arrangement('sim', { side: true }, true, true), { side: true, console: true, max: false });
  // (but Design's folded there at first while a board is open, #5299: the Emulate task's before #8051, the board its room,
  // the viewer's choice there kept apart: narrowSide; on a wide screen, or no board open, no change)
  assert.deepEqual(T.arrangement('edit', { side: true }, true, true), { side: false, console: true, max: false });
  assert.deepEqual(T.arrangement('edit', { side: false, narrowSide: true }, true, true), { side: true, narrowSide: true, console: true, max: false });
  assert.equal(T.arrangement('edit', { side: true, narrowSide: false }, false, true).side, true);
  assert.equal(T.arrangement('edit', { side: true, narrowSide: false }, true, false).side, true);
  assert.deepEqual(T.OWN_SIDE, ['sim']);
});

test('openedState: a project opened shows every task\'s side panel and messages, no document maximized (#1557)', () => {
  const kept = T.readState(JSON.stringify({ v: T.STATE_V, task: 'sim', tasks: {
    edit: { side: false, console: false, max: true, doc: 'file:src/top.vhd', narrowSide: true }, sim: { console: false, max: true, doc: 'isim' } } }));
  const opened = T.openedState(kept);
  assert.deepEqual(opened, { task: 'sim', tasks: {
    edit: { side: true, console: true, max: false, doc: 'file:src/top.vhd' }, sim: { side: true, console: true, max: false, doc: 'isim' } } });
  for (const t of T.TASKS) assert.deepEqual(T.arrangement(t, opened.tasks[t]), { ...opened.tasks[t], side: true, console: true, max: false }, t);
  // (on a narrow screen with a board open Design's side panel back to its default, folded: the board its room, #1463)
  assert.equal(T.arrangement('edit', opened.tasks.edit, true, true).side, false);
  for (const t of T.TASKS) assert.equal(T.arrangement(t, opened.tasks[t], true).side, true, t);
  // (nothing kept before: the same; the kept state not changed in place)
  assert.deepEqual(T.openedState(T.readState(null)).tasks.edit, { side: true, console: true, max: false });
  assert.deepEqual(kept.tasks.edit, { side: false, console: false, max: true, doc: 'file:src/top.vhd', narrowSide: true });
  // (read back as kept)
  assert.deepEqual(T.readState(JSON.stringify({ ...opened, v: T.STATE_V })), opened);
});

test('closedState: the project closed shows Design\'s side panel, no document maximized; the other tasks as kept (#2169)', () => {
  const kept = T.readState(JSON.stringify({ v: T.STATE_V, task: 'sim', tasks: {
    edit: { side: false, console: false, max: true, doc: 'file:src/top.vhd' }, sim: { side: false, max: true } } }));
  const closed = T.closedState(kept);
  assert.deepEqual(closed, { task: 'sim', tasks: {
    edit: { side: true, console: false, max: false, doc: 'file:src/top.vhd' }, sim: { side: false, max: true } } });
  assert.equal(T.arrangement('edit', closed.tasks.edit).side, true);
  // (nothing kept before: the same; the kept state not changed in place)
  assert.deepEqual(T.closedState(T.readState(null)).tasks.edit, { side: true, max: false });
  assert.deepEqual(kept.tasks.edit, { side: false, console: false, max: true, doc: 'file:src/top.vhd' });
  // (read back as kept)
  assert.deepEqual(T.readState(JSON.stringify({ ...closed, v: T.STATE_V })), closed);
});

test('#854 docDetail: the module and the model a single document\'s title says; the tasks whose document is single', () => {
  assert.deepEqual(T.SINGLE, []);   // (Simulate: its tabs, several simulations, #1161; Try it's board its tab, #1426, #8051)
  assert.deepEqual(T.docDetail('SSim (top)'), { module: 'top', model: null });
  assert.deepEqual(T.docDetail('SSim (tb_pong, Post-Synthesis)'), { module: 'tb_pong', model: 'Post-Synthesis' });
  assert.deepEqual(T.docDetail('Board Emulator (pong, Post-Place & Route)'), { module: 'pong', model: 'Post-Place & Route' });
  assert.deepEqual(T.docDetail('iMPACT'), { module: null, model: null });
  assert.deepEqual(T.docDetail(undefined), { module: null, model: null });
});

test('#800 simTarget: Simulate runs the simulation top, else the first test bench, else the top; the models', () => {
  const mods = [{ name: 'top', role: 'design' }, { name: 'knight', role: 'design' }, { name: 'tb_top', role: 'sim' }];
  assert.equal(SIM.simTarget({ top: 'top', simTop: 'tb_top' }, mods), 'tb_top');
  assert.equal(SIM.simTarget({ top: 'top', simTop: '' }, mods), 'tb_top');
  assert.equal(SIM.simTarget({ top: 'top', simTop: 'gone' }, mods), 'tb_top');
  assert.equal(SIM.simTarget({ top: 'top' }, mods.filter((m) => m.role !== 'sim')), 'top');
  assert.equal(SIM.simTarget({ top: 'gone' }, mods.filter((m) => m.role !== 'sim')), null);
  assert.equal(SIM.simTarget(null, []), null);
  assert.deepEqual(SIM.SIM_MODELS.map(([v]) => v), ['', 'postsynth', 'posttrans', 'postmap', 'postpar']);
});

test('#3707 #2299 #4362 modelChoices: the models of the project\'s tool (the iCE40\'s, ECP5\'s, Gowin\'s and 7-series\' post-synthesis and post-place & route), Behavioral only where its flow makes none; every one with no tool', async () => {
  const T = await import('../web/js/tool-descriptors.js');
  const all = ['', 'postsynth', 'posttrans', 'postmap', 'postpar'], np = ['', 'postsynth', 'postpar'];
  for (const [tool, want] of [[T.ISE, all], [T.SILINX, all], [T.SILINX_ICE40, np], [T.SILINX_ECP5, np], [T.SILINX_GOWIN, np], [T.SILINX_GATEMATE, ['', 'postsynth']], [T.SILINX_XC7, np], [T.VIVADO, ['']], [T.NO_FLOW, ['']], [null, all]]) {
    assert.deepEqual(SIM.modelChoices(tool).map(([v]) => v), want, tool?.id);
  }
});

test('#917 simChoices: the test benches, then the design\'s modules with the top first', () => {
  const mods = [{ name: 'top', role: 'design' }, { name: 'knight', role: 'design' }, { name: 'tb_top', role: 'sim' }, { name: 'counter', role: 'design' }, { name: 'tb_a', role: 'sim' }];
  assert.deepEqual(SIM.simChoices({ top: 'top' }, mods), { benches: ['tb_a', 'tb_top'], design: ['top', 'counter', 'knight'] });
  assert.deepEqual(SIM.simChoices({ top: 'knight' }, mods).design, ['knight', 'counter', 'top']);
  assert.deepEqual(SIM.simChoices(null, []), { benches: [], design: [] });
});

test('#801 #1021 #1999 #6816 boardZoom: as large as fits the room, at most 1.5, at least 0.3 (the whole board in a short frame); nothing to measure: 1', () => {
  const board = { w: 700, h: 520 };
  assert.equal(EMU.boardZoom({ w: 1400, h: 1040 }, board), 1.5);                       // (a lab desktop: larger, not huge)
  assert.equal(EMU.boardZoom({ w: 1000, h: 520 }, board), 1);
  assert.equal(EMU.boardZoom({ w: 1000, h: 650 }, board), 1.25);                       // (the height decides)
  assert.equal(EMU.boardZoom({ w: 900, h: 1000 }, board), 1.28);                       // (the width: to the hundredth below, 1.2857…)
  // (a room too small: smaller, down to 0.3, then the task's area scrolls; #801 made it 0.75, 0.5, 0.3, #1021 never
  // below 1, #1999 0.7, which cut a tall board in a short frame, #6816)
  assert.equal(EMU.boardZoom({ w: 1300, h: 390 }, board), 0.75);
  assert.equal(EMU.boardZoom({ w: 630, h: 1000 }, board), 0.9);
  assert.equal(EMU.boardZoom({ w: 350, h: 1000 }, board), 0.5);
  assert.equal(EMU.boardZoom({ w: 1000, h: 260 }, board), 0.5);                        // (a short frame: the height decides)
  assert.equal(EMU.boardZoom({ w: 70, h: 52 }, board), 0.3);
  assert.equal(EMU.MIN_ZOOM, 0.3);
  // (a zoom of the user's own, #6816: by steps of 1.25, to the hundredth, from 0.3 to 3; the status line's text)
  assert.deepEqual([EMU.zoomStep(1, 1), EMU.zoomStep(1, -1), EMU.zoomStep(0.7, 1), EMU.zoomStep(2.8, 1), EMU.zoomStep(0.35, -1)], [1.25, 0.8, 0.88, 3, 0.3]);
  assert.deepEqual([EMU.zoomText(0.7, true), EMU.zoomText(1.25, false)], ['Zoom 70 % (fit)', 'Zoom 125 %']);
  // (a phone, #5121: to the width alone, the room's height unbounded, down to 0.3: a Basys2's 840 px in a 375 px screen)
  assert.equal(EMU.PHONE_MIN_ZOOM, 0.3);
  assert.equal(EMU.boardZoom({ w: 335, h: Infinity }, { w: 840, h: 556 }, EMU.PHONE_MIN_ZOOM), 0.39);
  assert.equal(EMU.boardZoom({ w: 390, h: Infinity }, { w: 860, h: 720 }, EMU.PHONE_MIN_ZOOM), 0.45);
  assert.equal(EMU.boardZoom({ w: 100, h: Infinity }, board, EMU.PHONE_MIN_ZOOM), 0.3);
  assert.equal(EMU.boardZoom({ w: 2000, h: Infinity }, board, EMU.PHONE_MIN_ZOOM), 1.5);
  assert.equal(EMU.boardZoom({ w: 0, h: 500 }, board), 1);
  assert.equal(EMU.boardZoom({ w: 800, h: 600 }, { w: 0, h: 0 }), 1);
  assert.equal(EMU.boardZoom(null, board), 1);
});

test('#802 implementationEnded: Implement\'s dot from running to done, with or without warnings', () => {
  assert.equal(IMPL.implementationEnded('running', 'ok'), true);
  assert.equal(IMPL.implementationEnded('running', 'warn'), true);
  assert.equal(IMPL.implementationEnded('running', 'err'), false);
  assert.equal(IMPL.implementationEnded('ok', 'ok'), false);
  assert.equal(IMPL.implementationEnded(null, 'ok'), false);
  assert.equal(IMPL.implementationEnded('running', 'running'), false);
});

test('taskDot: the worst status of the task\'s processes (errors, then running, out of date, warnings, done)', () => {
  assert.equal(T.taskDot('edit', {}), null);
  assert.equal(T.taskDot('edit', { check: 'ok' }), 'ok');
  assert.equal(T.taskDot('edit', { 'sim-check': 'err' }), null);        // the Simulation view's check is Simulate's
  assert.equal(T.taskDot('sim', { 'sim-check': 'warn' }), 'warn');
  assert.equal(T.taskDot('impl', { synth: 'ok', map: 'ok', par: 'stale', bitgen: 'warn' }), 'stale');
  assert.equal(T.taskDot('impl', { synth: 'ok', par: 'running' }), 'running');
  assert.equal(T.taskDot('impl', { 'synth-open': 'ok', translate: 'err', par: 'running' }), 'err');
  assert.equal(T.taskDot('impl', { synth: null, bitgen: 'ok' }), 'ok');
  assert.equal(T.taskDot('emu', { check: 'ok', synth: 'ok' }), null);
});

test('checkLines: a schematic\'s Check in the console below, as a process\'s messages (#993)', () => {
  const E = { severity: 'error', message: 'Net n1 has 2 drivers' }, W = { severity: 'warning', message: 'Input A is not connected' };
  assert.deepEqual(CHECK.checkLines('Check Schematic', 'gates', [E, W]), [
    { text: '\nStarted : "Check Schematic" of gates.\n', cls: 'hdr' },
    { text: 'ERROR: Net n1 has 2 drivers', cls: 'err', diag: E },
    { text: 'WARNING: Input A is not connected', cls: 'warn', diag: W },
    { text: '\nProcess "Check Schematic" failed', cls: 'err' },
  ]);
  assert.deepEqual(CHECK.checkLines('Check Schematic', 'gates', [W]).at(-1), { text: '\nProcess "Check Schematic" completed successfully with 1 warning(s)', cls: 'ok' });
  assert.deepEqual(CHECK.checkLines('Check Schematic', 'gates', []).map((l) => l.text.trim()), ['Started : "Check Schematic" of gates.', 'Process "Check Schematic" completed successfully']);
  assert.deepEqual(CHECK.checkLines('Check Schematic', 'x', [{ severity: 'info', message: 'm' }])[1], { text: 'INFO: m', cls: '', diag: { severity: 'info', message: 'm' } });
});

test('taskTitle: the task button\'s tooltip says what its dot means (#991)', () => {
  assert.equal(T.taskTitle('edit', null), 'Design');
  assert.equal(T.taskTitle('edit', 'ok'), 'Design — done, no warnings');
  assert.equal(T.taskTitle('sim', 'warn'), 'Simulate — done with warnings');
  assert.equal(T.taskTitle('sim', 'err'), 'Simulate — errors');
  assert.equal(T.taskTitle('sim', 'stale'), 'Simulate — out of date (a source changed)');
  assert.equal(T.taskTitle('edit', 'running'), 'Design — running…');
  // every state a dot can have (taskDot) has its text
  for (const s of ['ok', 'warn', 'err', 'stale', 'running']) assert.ok(T.DOT_TEXT[s], s);
});

test('the task bar (#8388): Implement and Collaborate Design\'s tabs, their tooltips; the button pressed by the task and the tab in front', () => {
  assert.equal(T.taskTitle('impl', null), 'Implement');
  assert.equal(T.taskTitle('impl', 'warn'), 'Implement — done with warnings');
  assert.equal(T.taskTitle('collab', null), 'Collaborate');
  assert.deepEqual(['start', 'design', 'impl', 'files', 'collab', 'teaching'].map((p) => T.barButton('edit', p)), ['edit', 'edit', 'impl', 'edit', 'collab', 'edit']);
  // (Simulate's own side panel: its button, whatever Design's tab)
  assert.deepEqual(['impl', 'collab', 'design'].map((p) => T.barButton('sim', p)), ['sim', 'sim', 'sim']);
});

test('tasks.css: its rules apply in the Tasks interface only (or to its own elements), with the Silinx look\'s colours', () => {
  const css = fs.readFileSync(path.join(ROOT, 'web/css/tasks.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const parts = (sel) => { const out = []; let depth = 0, cur = ''; for (const c of sel) { if (c === ',' && !depth) { out.push(cur.trim()); cur = ''; continue; } depth += c === '(' ? 1 : c === ')' ? -1 : 0; cur += c; } out.push(cur.trim()); return out; };
  const selectors = [...css.matchAll(/(^|[{}])\s*([^{}@][^{}]*)\{/g)].map((m) => m[2].trim()).filter((x) => x && !x.startsWith('@'));
  assert.ok(selectors.length > 20);
  const own = /^(html\[data-layout="tasks"\]|#task-|\.task-|#mc-)/;   // (#mc-: the message centre's own elements, #798)
  assert.deepEqual(selectors.filter((sel) => !parts(sel).every((p) => own.test(p))), []);
  // its own elements are hidden in the other interfaces
  assert.match(css, /#task-switch, #task-tabs, #task-bar, #task-view, #task-empty \{ display: none; \}/);
  assert.match(css, /^#mc-last \{ display: none; \}/m);   // (the message centre's other rules: every interface's, messages.css, #925)
  // colours: the Silinx look's tokens only (light and dark), no colour written here
  assert.deepEqual(css.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(/g), null);
});

test('index.html: the Silinx interface (the Tasks one, #1149) before the first paint (data-ui silinx, data-layout tasks), its stylesheet', () => {
  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8');
  assert.match(html, /<link rel="stylesheet" href="\/css\/silinx.css">\n<link rel="stylesheet" href="\/css\/tasks.css">/);
  const script = html.slice(html.indexOf('<script>'), html.indexOf('</script>'));
  // run the early script with each kept interface: the attributes it puts on <html>
  const run = (ui, { pathname = '/', store = { 'silinx.ui': ui, 'silinx.theme': 'dark' } } = {}) => {
    const attrs = {};
    const d = { setAttribute: (k, v) => { attrs[k] = v; }, hasAttribute: () => false };
    new Function('document', 'localStorage', 'window', 'matchMedia', 'location', script.replace('<script>', ''))(
      { documentElement: d }, { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } }, {}, () => ({ matches: false }), { pathname });
    return attrs;
  };
  // (the Silinx interface, the default, is the Tasks one, #1149: a stored tasks, or anything; the retired ISE style
  // one's ise or classic too, #6331: left for web/js/silinx.js to migrate, with its Console line)
  const silinx = { 'data-ui': 'silinx', 'data-layout': 'tasks', 'data-theme': 'dark' };
  for (const ui of ['silinx', 'tasks', 'ise', 'classic', 'retro', null]) assert.deepEqual(run(ui), silinx, String(ui));
  const retired = { 'silinx.ui': 'ise', 'silinx.theme': 'dark' };
  run(null, { store: retired });
  assert.equal(retired['silinx.ui'], 'ise', 'not rewritten here');
  // the site's development edition (dev/) reads its own keys (#1243): not the stable edition's
  const both = { 'silinx.ui': 'silinx', 'silinx.theme': 'light', 'silinx.dev.ui': 'silinx', 'silinx.dev.theme': 'dark' };
  assert.deepEqual(run(null, { pathname: '/Silinx/dev/', store: both }), silinx);
  assert.deepEqual(run(null, { pathname: '/Silinx/', store: both }), { ...silinx, 'data-theme': 'light' });
  // #2451 a preference saved with an old id: shown with its new one and stored so, once (web/js/silinx.js LEGACY_INTERFACES)
  const old = { 'silinx.ui': 'modern', 'silinx.dev.ui': 'modern', 'silinx.theme': 'dark', 'silinx.dev.theme': 'dark' };
  assert.deepEqual(run(null, { store: old }), silinx);
  assert.deepEqual(run(null, { pathname: '/Silinx/dev/', store: old }), silinx);
  assert.deepEqual([old['silinx.ui'], old['silinx.dev.ui']], ['silinx', 'silinx']);
  const kept = { 'silinx.ui': 'tasks', 'silinx.theme': 'dark' };
  assert.deepEqual(run(null, { store: kept }), silinx);
  assert.equal(kept['silinx.ui'], 'tasks', 'only the old ids rewritten');
});
