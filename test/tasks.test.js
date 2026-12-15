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
const IMPL = await import('../web/js/tasks-impl.js');
const SIMTAB = await import('../web/js/tasks-sim-tab.js');
const CHECK = await import('../web/js/tasks-check.js');

// (#1172: no Program task, programming Implement's)
// (#8051: no Emulate task, Try it's board Design's)
// (#8388: no Implement task, the side panel's Implementation tab)
// (#8545: no Simulate task, the side panel's Simulation tab)
test('#8545 one task, Design: Simulate and Implement the side panel\'s tabs, with the names of the Silinx toolbar\'s steps', () => {
  assert.deepEqual(T.TASKS, ['edit']);
  assert.deepEqual(T.TASKS.map((t) => T.TASK_LABEL[t]), ['Design']);
  assert.equal(IMPL.IMPL_PAGE, 'impl');
  assert.equal(SIMTAB.SIM_PAGE, 'sim');
});

test('taskOfDoc: every document is Design\'s (the simulations too since #8545)', () => {
  const ids = ['isim', 'isim:tb_top', 'isim:tb_top@postsynth', 'emulator', 'impact', 'capture', 'syswaves:CoSim', 'syssim:bench.circ.json', 'circ:bench.circ.json', 'file:emu.sys.json',   // (#5337; the bench, #6678)
    'summary', 'pins', 'pins:fpga', 'fpgaview', 'text:pong.pwr', 'tech:pong', 'rtl:pong',   // (Design's since #8388, Implement's before, #802)
    'file:src/pong.v', 'file:constraints/top.ucf', 'file:pins.UCF', 'file:fpga/top.xdc', 'file:src/ucf.v',   // (the constraints Design's, #8085; Implement's before, #1265)
    'asm:src/speed_ctrl.asm.json', 'sch:src/gates.sch.json', 'fsm:src/traffic.fsm.json',
    'tt:src/lamps.bool.json', 'ttsch:src/lamps.bool.json', 'pn:src/net.pn.json', 'something-new', undefined, 'file:summary', 'file:build/top.syr'];
  for (const id of ids) assert.equal(T.taskOfDoc(id), 'edit', id);
  // (a drawing running the bench's Try it: a board, its `boardRun` while it runs, #8503; the bench drawing alone not; Try
  // it's own view's document, sysemu:, gone with #8372 phase 6: a board no more)
  assert.deepEqual([{ id: 'sysemu:bench.circ.json' }, { id: 'circ:bench.circ.json', boardRun: true }, { id: 'circ:bench.circ.json' },
    { id: 'file:top.vhd', boardRun: false }, null, undefined].map(T.isBoardRun), [false, true, false, false, false, false]);
  assert.equal('isBoardDoc' in T, false);
  // (the simulations, the Simulation tab's: their Instances and Objects there, #8545)
  assert.deepEqual(['isim:tb', 'isim', 'syswaves:CoSim', 'syssim:bench.circ.json', 'file:isim.v', 'isimx', 'summary', undefined].map((id) => SIMTAB.isSimDoc(id && { id })),
    [true, true, true, true, false, false, false, false]);
});

test('#8545 simLeftDoc: the Simulation tab shows the simulation in front, else the one it showed while open, else the last one opened', () => {
  const a = { id: 'isim:tb_a' }, b = { id: 'isim:tb_b' }, src = { id: 'file:src/top.vhd' }, sum = { id: 'summary' };
  assert.equal(SIMTAB.simLeftDoc([a, b, src], b, a), b, 'the one in front');
  assert.equal(SIMTAB.simLeftDoc([a, b, src], src, a), a, 'a source in front: the one it showed, beside it (#1343)');
  assert.equal(SIMTAB.simLeftDoc([a, b, src], src, null), b, 'none shown yet: the last one');
  assert.equal(SIMTAB.simLeftDoc([b, src], src, a), b, 'the one it showed closed: the last one');
  assert.equal(SIMTAB.simLeftDoc([src, sum], src, a), null, 'none open: the test benches\' tree');
  assert.equal(SIMTAB.simLeftDoc([], null, null), null);
  assert.equal(SIMTAB.simLeftDoc([a], b, null), a, 'one in front no more open: not it');
});

test('readState: the kept state checked; anything else falls back to Design and the defaults', () => {
  const empty = { edit: {} };
  assert.deepEqual(T.readState(null), { task: 'edit', tasks: empty });
  assert.deepEqual(T.readState('not json'), { task: 'edit', tasks: empty });
  assert.deepEqual(T.readState('[1,2]'), { task: 'edit', tasks: empty });
  assert.deepEqual(T.readState(JSON.stringify({ task: 'run', tasks: { edit: { side: 'yes', max: 1 } } })), { task: 'edit', tasks: empty });
  const kept = { v: T.STATE_V, task: 'edit', tasks: { edit: { side: true, console: false, max: true, doc: 'file:a.v', extra: 3 }, emu: { doc: 7 }, bogus: { side: true } } };
  assert.deepEqual(T.readState(JSON.stringify(kept)), { task: 'edit', tasks: { edit: { side: true, console: false, max: true, doc: 'file:a.v' } } });
  // (kept with no version, #1415: Design's as it was left)
  assert.deepEqual(T.readState(JSON.stringify({ task: 'edit', tasks: { edit: { side: false } } })).tasks, { edit: { side: false } });
  // (the Emulate task of before, #8051: Design in front, its kept state dropped)
  const emu = T.readState(JSON.stringify({ v: T.STATE_V, task: 'emu', tasks: { emu: { side: false }, edit: { side: true, narrowSide: false } } }));
  assert.deepEqual(emu, { task: 'edit', tasks: { edit: { side: true, narrowSide: false } } });
  // the Implement task of before (#8388) and the Program task, Implement's (#1172): Design, its Implementation tab in front;
  // Implement's own arrangement dropped
  const impl = T.readState(JSON.stringify({ v: T.STATE_V, task: 'impl', tasks: { impl: { side: false, max: true, doc: 'summary' }, edit: { console: false } } }));
  assert.deepEqual(impl, { task: 'edit', page: 'impl', tasks: { edit: { console: false } } });
  assert.deepEqual(T.readState(JSON.stringify({ task: 'prog' })), { task: 'edit', page: 'impl', tasks: empty });
  // the Simulate task of before (#8545): Design, its Simulation tab in front; Simulate's own arrangement dropped
  const sim = T.readState(JSON.stringify({ v: T.STATE_V, task: 'sim', tasks: { sim: { side: false, max: true, doc: 'isim:tb' }, edit: { side: true, doc: 'file:a.v' } } }));
  assert.deepEqual(sim, { task: 'edit', page: 'sim', tasks: { edit: { side: true, doc: 'file:a.v' } } });
  assert.equal(T.readState(JSON.stringify({ task: 'edit' })).page, undefined, 'Design: no page');
});

test('arrangement: the task gets the space; what the viewer left wins', () => {
  assert.deepEqual(T.arrangement('edit'), { side: true, console: true, max: false });
  assert.deepEqual(T.arrangement('edit', { side: false }), { side: false, console: true, max: false });   // (folded by the viewer: kept)
  assert.deepEqual(T.arrangement('edit', { side: true, max: true, doc: 'isim:tb' }), { side: true, console: true, max: true, doc: 'isim:tb' });
  // (on a narrow screen too: the side panel docked, not a drawer closed when the task comes to the front, #1463)
  assert.deepEqual(T.arrangement('edit', {}, true), { side: true, console: true, max: false });
  // (but folded there at first while a board is open, #5299: the Emulate task's before #8051, the board its room, the viewer's
  // choice there kept apart: narrowSide; on a wide screen, or no board open, no change)
  assert.deepEqual(T.arrangement('edit', { side: true }, true, true), { side: false, console: true, max: false });
  assert.deepEqual(T.arrangement('edit', { side: false, narrowSide: true }, true, true), { side: true, narrowSide: true, console: true, max: false });
  assert.equal(T.arrangement('edit', { side: true, narrowSide: false }, false, true).side, true);
  assert.equal(T.arrangement('edit', { side: true, narrowSide: false }, true, false).side, true);
  assert.equal('OWN_SIDE' in T, false, 'no task with a side panel of its own (Simulate\'s, #800, gone with #8545)');
});

test('openedState: a project opened shows the side panel and messages, no document maximized (#1557)', () => {
  const kept = T.readState(JSON.stringify({ v: T.STATE_V, task: 'edit', tasks: {
    edit: { side: false, console: false, max: true, doc: 'file:src/top.vhd', narrowSide: true } } }));
  const opened = T.openedState(kept);
  assert.deepEqual(opened, { task: 'edit', tasks: { edit: { side: true, console: true, max: false, doc: 'file:src/top.vhd' } } });
  assert.deepEqual(T.arrangement('edit', opened.tasks.edit), { ...opened.tasks.edit, side: true, console: true, max: false });
  // (on a narrow screen with a board open the side panel back to its default, folded: the board its room, #1463)
  assert.equal(T.arrangement('edit', opened.tasks.edit, true, true).side, false);
  assert.equal(T.arrangement('edit', opened.tasks.edit, true).side, true);
  // (nothing kept before: the same; the kept state not changed in place)
  assert.deepEqual(T.openedState(T.readState(null)).tasks.edit, { side: true, console: true, max: false });
  assert.deepEqual(kept.tasks.edit, { side: false, console: false, max: true, doc: 'file:src/top.vhd', narrowSide: true });
  // (read back as kept)
  assert.deepEqual(T.readState(JSON.stringify({ ...opened, v: T.STATE_V })), opened);
});

test('closedState: the project closed shows the side panel, no document maximized (#2169)', () => {
  const kept = T.readState(JSON.stringify({ v: T.STATE_V, task: 'edit', tasks: {
    edit: { side: false, console: false, max: true, doc: 'file:src/top.vhd' } } }));
  const closed = T.closedState(kept);
  assert.deepEqual(closed, { task: 'edit', tasks: { edit: { side: true, console: false, max: false, doc: 'file:src/top.vhd' } } });
  assert.equal(T.arrangement('edit', closed.tasks.edit).side, true);
  // (nothing kept before: the same; the kept state not changed in place)
  assert.deepEqual(T.closedState(T.readState(null)).tasks.edit, { side: true, max: false });
  assert.deepEqual(kept.tasks.edit, { side: false, console: false, max: true, doc: 'file:src/top.vhd' });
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

test('the task bar (#8388, #8545): Simulate, Implement and Collaborate the side panel\'s tabs, their tooltips; the button pressed by the tab in front', () => {
  assert.equal(T.taskTitle('sim', null), 'Simulate');
  assert.equal(T.taskTitle('sim', 'err'), 'Simulate — errors');
  assert.equal(T.taskTitle('impl', null), 'Implement');
  assert.equal(T.taskTitle('impl', 'warn'), 'Implement — done with warnings');
  assert.equal(T.taskTitle('collab', null), 'Collaborate');
  assert.deepEqual(['start', 'design', 'sim', 'impl', 'files', 'collab', 'teaching'].map((p) => T.barButton('edit', p)), ['edit', 'edit', 'sim', 'impl', 'edit', 'collab', 'edit']);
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
