// The examples' switches on the iCEBreaker + VGA (#10607), a board with none: they go on the buttons `btn` leaves, BTN1..BTN3
// (active high) then BTN_N (active low), all of a top's at one level, the one it is given (SW_LOW). Where BTN_N is sw<0> SW_LOW is
// true; where it would be a higher switch, beside BTN1..BTN3, it is left with no pin. A switch with no pin is off in Try it,
// whatever the level: selftest-fpga's LEDs on both engines, lock-fpga's digit the same pins. The MCP server's New Project and Try it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { switchOnButtonLow, topForBoard } from '../core/board-generics.js';
import { emulationBoards } from '../core/bench-emu.js';
import { boardAutoAssign } from '../packages/silinx-fpga/src/ucf.js';
import { resolveBoard } from '../core/devices.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-ice-vga-sw-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function ok(name, args) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  return r.structuredContent;
}

// each example's switches on their pins (BTN1..BTN3: 20, 19, 18; BTN_N: 10), and its SW_LOW as its top has it (null: none)
const WANT = {
  'gates-fpga': [{ 0: '20', 1: '19', 2: '18' }, null], 'traffic-fpga': [{ 0: '19', 1: '18' }, 'false'], 'blinky-fpga': [{ 0: '18' }, 'false'],
  'pong-fpga': [{ 0: '10' }, '1'], 'stopwatch-fpga': [{ 0: '10' }, 'true'], 'clock-fpga': [{ 0: '10' }, '1'], 'vga-fpga': [{ 0: '10' }, 'true'],
  'isqrt-fpga': [{ 0: '20', 1: '19', 2: '18' }, 'false'], 'uart-fpga': [{}, null], 'micro80-fpga': [{ 0: '20', 1: '19', 2: '18' }, 'false'],
  'lock-fpga': [{ 0: '10' }, 'true'], 'selftest-fpga': [{ 0: '10' }, 'true'],
};
for (const [example, [pins, level]] of Object.entries(WANT)) {
  test(`#10607 ${example} on the iCEBreaker + VGA: its switches on parts of one level, the one its top is given`, async () => {
    const name = example.replace('-', '_');
    await ok('new_project_from_example', { name, example, board: 'icebreaker-vga' });
    const pj = await P.readProject(name), pcf = await P.readFile(name, pj.constraints);
    const got = Object.fromEntries([...pcf.matchAll(/^set_io\s.*?\bsw(?:\[(\d+)\])?\s+(\d+)\s*(?:#.*)?$/gm)].map((m) => [m[1] ?? 0, m[2]]));
    assert.deepEqual(got, pins);
    const texts = await Promise.all(pj.files.filter((f) => f.role !== 'sim').map((f) => P.readFile(name, f.path)));
    const sw = texts.map((t) => /^\s*(?:Generic \()?\s*(?:parameter\s+)?SW_LOW\s*(?::\s*boolean\s*:)?=\s*(\w+)/im.exec(t)?.[1]).find(Boolean) ?? null;
    assert.equal(sw, level);
  });
}

test('#10607 selftest-fpga tried there: its LEDs, its switches\', are off at rest, those with no pin too, on both engines, no warnings', async () => {
  for (const engine of ['compiled', 'event']) {
    const r = await ok('try_it', { project: 'selftest_fpga', device: 'icebreaker_vga', time_ns: 2e5, engines: { icebreaker_vga: engine } });
    assert.deepEqual([r.boards.icebreaker_vga.leds, r.warnings ?? []], [[0, 0, 0, 0, 0], []], engine);
  }
});

test('#10607 a switch with no pin rests off: at 1 where the design takes them active low, not driven otherwise; a wired one not', () => {
  const port = (name, w, direction = 'input') => [name, { direction, bits: Array.from({ length: w }, (_, i) => i + 2) }];
  const restOf = (levels, wires = []) => emulationBoards({ nodes: [{ id: 'f', kind: 'fpga', board: 'icebreaker-vga', pins: { clk: '35', 'sw<0>': '10' } }] },
    { netlists: { f: { top: 't', levels, json: { modules: { t: { ports: Object.fromEntries([port('clk', 1), port('sw', 4), port('btn', 2), port('a', 2), port('led', 2, 'output')]) } } } } }, plan: { wires } })[0].rest?.sort();
  assert.deepEqual(restOf({ sw: true }), ['sw[1]', 'sw[2]', 'sw[3]']);
  assert.deepEqual(restOf({ sw: true, btn: true }, [{ from: 'x.y', to: 'f.sw[2]' }]), ['btn[0]', 'btn[1]', 'sw[1]', 'sw[3]']);
  assert.equal(restOf({ sw: false }), undefined);
  assert.equal(restOf({}), undefined);
});

test('#10607 switchOnButtonLow: the level of the button a top\'s first switch goes on; undefined on a board with switches, or with none in the top', () => {
  const vhdl = (btn, sw) => ({ lang: 'vhdl', text: `entity t is port (\n${btn ? ` btn : in STD_LOGIC_VECTOR (${btn - 1} downto 0);\n` : ''}${sw ? ` sw : in STD_LOGIC_VECTOR (${sw - 1} downto 0); -- sw : in STD_LOGIC\n` : ''} led : out STD_LOGIC);\nend;` });
  const verilog = (btn, sw) => ({ lang: 'verilog', text: `module t (\n input wire [${btn - 1}:0] btn, /* input sw */\n input ${sw > 1 ? `[${sw - 1}:0] ` : ''}sw,\n output led);\nendmodule` });
  const ice = resolveBoard('icebreaker-vga');
  assert.deepEqual([vhdl(3, 1), vhdl(4, 2), vhdl(2, 4), vhdl(0, 8), vhdl(5, 1), vhdl(3, 0), verilog(3, 2), verilog(1, 1)].map((f) => switchOnButtonLow(ice, f)),
    [true, true, false, false, true, undefined, true, false]);
  assert.equal(switchOnButtonLow(ice, { lang: 'vhdl', text: 'entity t is port (btn : in std_logic_vector(2 downto 0); sw : in std_logic); end;' }), true);
  assert.equal(switchOnButtonLow(ice, null), undefined);
  for (const board of ['icebreaker', 'mimas-v2']) assert.equal(switchOnButtonLow(resolveBoard(board), vhdl(3, 1)), undefined, board);
  // (a top from a board whose switches read '0' when on: false again where its switches are on BTN1..BTN3)
  const top = { path: 't.vhd', lang: 'vhdl', text: 'entity t is\n  generic ( SW_LOW : boolean := true );\n  port ( sw : in STD_LOGIC_VECTOR (3 downto 0) );\nend;' };
  assert.deepEqual(topForBoard([top], 't', ice).values, { SW_LOW: false });
});

test('#10607 boardAutoAssign by direction: a switch bus on the buttons left keeps one level; another input goes on every button as before', () => {
  const ice = resolveBoard('icebreaker-vga'), bus = (name, width) => ({ name, dir: 'in', width, msb: width - 1, lsb: 0 });
  const locs = (...ports) => { const r = boardAutoAssign(ports, ice, { byDirection: true }); return [Object.values(r.assignments).map((a) => a.loc), r.unmatched]; };
  assert.deepEqual(locs(bus('sw', 4)), [['20', '19', '18'], ['sw[3..]']]);
  assert.deepEqual(locs(bus('btn', 3), bus('sw', 2)), [['20', '19', '18', '10'], ['sw[1..]']]);
  assert.deepEqual(locs(bus('a', 4)), [['20', '19', '18', '10'], []]);
});
