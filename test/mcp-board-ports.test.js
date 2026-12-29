// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP's lines of a port on another kind's part of its board, or on none (#8356, core/board-constraints.js), as the
// interface says them: new_project_from_example on the Spartan-3E Starter Kit (clock-fpga's four buttons on its four, its
// display on its headers, nothing said, #8997) and on the GateMate EVB + VGA (its display left unconnected, said); set_design_properties onto the Nexys3 with its Basys2 constraints kept (the dialog's No:
// the ports on its VGA connector's, its PS/2's, its buttons' pins said), then check_drawing (Check Circuit's warnings, at the
// board part) and check_constraints (each at its line); with update_constraints, none; on its own board, none.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-board-ports-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const lines = (t) => t.split('\n');
const OTHER = 'its constraints are another board\'s (Update Constraints, or I/O Pin Planning)';
const N3 = ['an<2> on M13, its DP, not a digit\'s anode', 'an<3> on K14, its PS2_MOUSE_DATA, not a digit\'s anode', 'clk on B8, its BTN0, not a clock', 'led<2> on P7, its VGA_VSYNC, not an LED',
  'seg<3> on N11, its LED5, not a display\'s segment', 'seg<5> on L13, its PS2_MOUSE_CLK, not a display\'s segment'];

test('#8356 new_project_from_example on the Spartan-3E Starter Kit: clock-fpga\'s buttons on its four, its display on its headers, nothing said; on a board with no pin for it, left unconnected, said; their benches checked with no warning', async () => {
  const r = await ok('new_project_from_example', { example: 'clock-fpga', name: 'S3e', board: 's3e-starter' });
  assert.deepEqual(r.data.warnings, []);
  assert.doesNotMatch(r.text, /WARNING/);
  const c = await ok('check_drawing', { project: 'S3e', file: 'bench.circ.json', inside: true });
  assert.match(c.text, /btn<0> at BTN_EAST \(H13\), btn<1> at BTN_NORTH \(V4\), btn<2> at BTN_SOUTH \(K17\), btn<3> at BTN_WEST \(D18\), /);
  assert.match(c.text, /H13 → BTN_EAST \(btn<0>\), V4 → BTN_NORTH \(btn<1>\), K17 → BTN_SOUTH \(btn<2>\), D18 → BTN_WEST \(btn<3>\), /);
  // (#8997: its display's twelve on the headers J1, J2 and J4, in its ports' order)
  for (const x of ['B4 → J1_1 (seg<0>)', 'E7 → J2_3 (seg<6>)', 'F7 → J2_4 (an<0>)', 'D7 → J4_1 (an<1>)', 'C7 → J4_2 (an<2>)', 'F8 → J4_3 (an<3>)', 'E8 → J4_4 (dp)']) assert.ok(c.text.includes(x), x);
  assert.equal(lines(c.text).at(-1), 'Process "Check Circuit" of bench.circ.json completed successfully.', 'no warnings');
  const e = await ok('new_project_from_example', { example: 'clock-fpga', name: 'Evb', board: 'gatemate-evb-vga' });
  const W = 'WARNING: gatemate_evb_vga/constraints/digital_clock.ccf: the Cologne Chip GateMate FPGA Evaluation Board + VGA has no part for seg<0..6>, an<0..3>, dp: left unconnected (I/O Pin Planning puts them on a connector\'s pins)';
  assert.equal(lines(e.text).at(-1), W);
  assert.deepEqual(e.data.warnings, [W]);
  assert.equal(lines((await ok('check_drawing', { project: 'Evb', file: 'bench.circ.json', inside: true })).text).at(-1), 'Process "Check Circuit" of bench.circ.json completed successfully.', 'no warnings');
  // (on its own board, the Basys2: every port on its part, nothing said)
  const own = await ok('new_project_from_example', { example: 'clock-fpga', name: 'Own' });
  assert.deepEqual(own.data.warnings, []);
  assert.doesNotMatch(own.text, /WARNING/);
});

test('#8356 set_design_properties onto the Nexys3 with the Basys2\'s constraints kept: the ports on other kinds\' parts said, by check_drawing and check_constraints too; with update_constraints, none', async () => {
  await ok('new_project_from_example', { example: 'clock-fpga', name: 'Kept' });
  const r = await ok('set_design_properties', { project: 'Kept', board: 'nexys3' });
  assert.equal(lines(r.text).at(-1), 'WARNING: nexys3/constraints/digital_clock.ucf puts 6 port(s) on parts of the Digilent Nexys3 of another kind: clk on B8, its BTN0, not a clock; led<2> on P7, its VGA_VSYNC, not an LED; seg<3> on N11, its LED5, not a display\'s segment; seg<5> on L13, its PS2_MOUSE_CLK, not a display\'s segment; an<2> on M13, its DP, not a digit\'s anode; an<3> on K14, its PS2_MOUSE_DATA, not a digit\'s anode: its pins are another board\'s (Update Constraints, or I/O Pin Planning)');
  // (Check Circuit's: each at the board part, after the signals and the chip)
  const c = await ok('check_drawing', { project: 'Kept', file: 'bench.circ.json', inside: true });
  assert.deepEqual(lines(c.text).slice(2), [...N3.map((x) => `WARNING: nexys3 (Digilent Nexys3): ${x}: ${OTHER}`), 'Process "Check Circuit" of bench.circ.json completed successfully with 6 warning(s).']);
  assert.deepEqual(c.data.warnings.map((w) => w.item), Array(6).fill('F1'));
  assert.match(c.text, /P7 → VGA_VSYNC \(led<2>\)/);   // (the drawing as the constraints have it)
  // (Check Constraints: each at its line)
  const k = await ok('check_constraints', { project: 'Kept' });
  assert.match(k.text, /WARNING:.*led<2> on P7, the Digilent Nexys3's VGA_VSYNC, not an LED: its pins are another board's \(Update Constraints, or I\/O Pin Planning\)/);
  assert.equal(k.data.warnings.filter((w) => /another board's/.test(w.message)).length, 6);
  // (its pins the board's: nothing said)
  await ok('new_project_from_example', { example: 'clock-fpga', name: 'Upd' });
  const u = await ok('set_design_properties', { project: 'Upd', board: 'nexys3', update_constraints: true });
  assert.doesNotMatch(u.text, /another kind/);
  const cu = await ok('check_drawing', { project: 'Upd', file: 'bench.circ.json' });
  assert.equal(lines(cu.text).at(-1), 'Process "Check Circuit" of bench.circ.json completed successfully.', 'no warnings');
});
