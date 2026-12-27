// The Implementation tab's rows of an FPGA (#11281, core/tool-descriptors.js fpgaRows, the maintainer's rule: the same list, order
// and names alone on the bench or beside others): on a board of each toolchain, the rows alone against those of a bench's device, the
// ones still owed on a bench by their name; its marks: the build's reports', out of date with its own build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ICE40_TARGETS, ECP5_TARGETS, GOWIN_TARGETS, GATEMATE_TARGETS, MACHXO_TARGETS, NEXUS_TARGETS, XC7_TARGETS, ZYNQ_TARGETS, MISTRAL_TARGETS, S3E_KIT_TARGETS, TARGETS } from './examples-lib.mjs';
import { nodeDevice, nodeRefusal } from '../core/bench-fpga-project.js';
import { nodeIdError } from '../core/bench-doc.js';
import { isName } from '../core/ident.js';
import { EXTRA_STEPS, OWED_ROWS, deviceMark, fpgaRows, reportMarks, rowId, toolOf, worstMark } from '../core/tool-descriptors.js';

const ALL = { TARGETS, S3E_KIT_TARGETS, ICE40_TARGETS, ECP5_TARGETS, GOWIN_TARGETS, GATEMATE_TARGETS, MACHXO_TARGETS, NEXUS_TARGETS, XC7_TARGETS, ZYNQ_TARGETS, MISTRAL_TARGETS };
const ACTIONS = Object.fromEntries(['rtl', 'tech', 'check', 'cmodel', 'trce', 'xpwr', 'pin2ucf', 'fpgaview', 'config', 'impact', 'capture', 'capture-settings', 'capture-view'].map((id) => [id, () => `ran ${id}`]));
const PARTS = { summary: { id: 'summary', label: 'Design Summary/Reports' }, constraints: { id: 'pins', label: 'I/O Pin Planning' } };
const rowsOf = (tool, more = {}) => fpgaRows(tool, { parts: PARTS, actions: ACTIONS, runFlow: (s) => s, report: (label, r) => [label, r.file], ...more });
// the rows as drawn: each its depth and its name
const lines = (rows, d = 0) => rows.flatMap((r) => [`${'  '.repeat(d)}${r.label}`, ...lines(r.children || [], d + 1)]);
const flat = (rows) => rows.flatMap((r) => [r, ...flat(r.children || [])]);
// the rows a bench's device has not yet, by their name: #11281's parts 2 and 4
const OWED = {
  2: ['Translate', 'Map', EXTRA_STEPS.pin2ucf],
  4: ['Analyze Design Using the Logic Analyzer', 'Logic Analyzer Settings', 'View the Last Capture'],
};

test('#11281 every toolchain\'s boards: a device has the same rows, in the same order, with the same names, alone and beside another', () => {
  assert.deepEqual([...new Set(Object.values(OWED_ROWS))].sort(), [2, 4]);
  const seen = new Set();
  for (const [list, targets] of Object.entries(ALL)) for (const t of targets) {
    const what = `${list} ${t.board} ${t.variant ?? ''}`, tool = toolOf(nodeDevice({ id: 'aa', kind: 'fpga', ...t }), true);
    seen.add(tool.id);
    const alone = lines(rowsOf(tool)), beside = lines(rowsOf(tool, { node: 'aa' }));
    const owed = new Set(Object.values(OWED).flat());
    assert.deepEqual(beside, alone.filter((l) => !owed.has(l.trim())), what);
    assert.ok(beside.length >= 10, what);
  }
  assert.deepEqual([...seen].sort(), ['silinx', 'silinx-ecp5', 'silinx-gatemate', 'silinx-gowin', 'silinx-ice40', 'silinx-machxo2', 'silinx-mistral', 'silinx-nexus', 'silinx-xc7']);
});

test('#11281 a Basys2 beside another: its rows, its reports under their steps', () => {
  const tool = toolOf(nodeDevice({ id: 'aa', kind: 'fpga', board: 'basys2' }), true), rows = rowsOf(tool, { node: 'aa' });
  assert.deepEqual(lines(rows), ['Design Summary/Reports', 'I/O Pin Planning', 'Synthesize - Yosys', '  View RTL Schematic', '  View Technology Schematic', '  Check Syntax', '  View C Model', '  View Synthesis Report',
    'Implement Design', '  Place & Route', '    Generate Post-Place & Route Static Timing', '    Generate Text Power Report', '    View Implemented Design (FPGA)', '  View Static Timing Report',
    'Generate Programming File', 'Configure Target Device', '  Manage Configuration Project (iMPACT)']);
  // (each row's id its device's: two devices' never one, a device alone's its own)
  const ids = (node) => flat(rowsOf(tool, { node })).map((r) => r.id);
  assert.ok(ids('aa').every((id) => id.startsWith('impl-') && id.endsWith('-aa')));
  assert.equal(new Set([...ids('aa'), ...ids('bb'), ...ids(null)]).size, ids('aa').length * 2 + ids(null).length);
  assert.deepEqual([rowId('synth', 'aa'), rowId('synth')], ['impl-synth-aa', 'synth']);
  // (what they run: the steps, the reports' files)
  const run = (id) => flat(rows).find((r) => r.id === rowId(id, 'aa')).run();
  assert.deepEqual([run('par'), run('bitgen'), run('rtl')], [['synth', 'translate', 'map', 'par'], ['synth', 'translate', 'map', 'par', 'bitgen'], 'ran rtl']);
  assert.deepEqual([run('synrep'), run('timrep')], [['View Synthesis Report', 'open/{top}_stat.txt'], ['View Static Timing Report', 'open/timing.txt']]);
});

test('#11281 a Zynq with no module of its own, and a C source\'s module: the same rows left out alone and beside another', () => {
  const tool = toolOf(nodeDevice({ id: 'z', kind: 'fpga', board: 'zybo-z7', variant: '20' }), true), { cmodel, ...c } = ACTIONS;
  for (const more of [{ module: false }, { actions: c }]) {
    const alone = lines(rowsOf(tool, more)), beside = lines(rowsOf(tool, { ...more, node: 'z' }));
    assert.deepEqual(beside, alone.filter((l) => !Object.values(OWED).flat().includes(l.trim())));
    assert.ok(!beside.some((l) => /View C Model/.test(l)));
  }
  assert.ok(!lines(rowsOf(tool, { module: false })).some((l) => /I\/O Pin Planning|View RTL Schematic|Check Syntax/.test(l)));
});

test('#11281 a device\'s marks: its build\'s reports\', this session\'s first, out of date with its own build', () => {
  const rep = { summary: { synthesized: true, mapped: true, routed: true, timingMet: false, bitstream: true }, synthesis: { warnings: 2 }, map: { utilization: [{ name: 'Number of warnings', used: 0 }] } };
  const built = reportMarks(rep);
  assert.deepEqual(built, { synth: 'warn', translate: 'ok', map: 'ok', par: 'warn', impl: 'warn', bitgen: 'ok' });
  assert.deepEqual([reportMarks(null), reportMarks({ available: false }), reportMarks({ summary: { synthesized: true } })], [{}, {}, { synth: 'ok' }]);
  assert.deepEqual([worstMark('ok', null, 'warn'), worstMark('err', 'ok'), worstMark()], ['warn', 'err', 'ok']);
  // [this session's, the build's, the plan's state] -> the row's
  for (const [now, was, state, want] of [
    ['running', 'ok', 'out of date', 'running'], [null, 'ok', 'up to date', 'ok'], [null, 'warn', 'out of date', 'stale'], ['ok', null, 'not built', 'ok'],
    ['err', 'ok', 'up to date', 'ok'], ['err', null, 'not built', 'err'], ['err', 'ok', 'out of date', 'err'], ['stale', 'warn', 'up to date', 'warn'], [undefined, undefined, undefined, null],
  ]) assert.equal(deviceMark(now, was, state), want, JSON.stringify([now, was, state]));
  // (a row's mark drawn after its name: its status; none its own when nothing is kept)
  const rows = rowsOf(toolOf({ part: 'xc3s250e' }, true), { node: 'aa', mark: (id) => (id === 'synth' ? 'warn' : null) });
  assert.deepEqual(flat(rows).filter((r) => r.status).map((r) => r.id), ['impl-synth-aa']);
});

test('#11281 a device\'s marks are found by its id at the end of a row\'s: an id has no hyphen, a row\'s may', () => {
  for (const id of ['a-b', 'fpga-', '-b', 'a.b', 'a b']) {
    assert.equal(isName(id), false, id);
    assert.equal(nodeRefusal({ id, kind: 'fpga', board: 'basys2', module: 'top', pins: { a: 'P1' } }), nodeIdError(id), id);
  }
  // (of ids one the end of the other, each its own rows)
  const node = ['b', 'a_b', 'bb'], all = node.flatMap((n) => ['synth', 'capture-view', 'ps-compile'].map((r) => [n, rowId(r, n)]));
  for (const n of node) assert.deepEqual(all.filter(([, k]) => k.endsWith(`-${n}`)).map(([x]) => x), [n, n, n]);
});
