// The MCP's simulate as Simulate's debugger on a test bench (#6650): the project's breakpoints on its VHDL and Verilog
// lines (set_process_properties simulation.breakpoints, as the editor's margin sets them), the run stopped at the first
// one reached with its process, time, delta, variables and calls; `pause`; `debug`'s steps (into, over, out, continue,
// cursor:N, cursor:FILE:N); their warnings and errors. blinky-fpga (VHDL and Verilog) and a VHDL test bench of its own.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

let tmp;
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };

const TB = `library ieee; use ieee.std_logic_1164.all;
entity tb is end;
architecture s of tb is
  signal clk : std_logic := '0';
  signal n : integer := 0;
begin
  clk <= not clk after 5 ns;
  process (clk)
    variable k : integer := 10;
  begin
    if rising_edge(clk) then
      k := k + 1;
      n <= k;
    end if;
  end process;
end;
`;

// the board-less project d's device folder (its chip's, #7297) and its test bench there: a test bench by its folder (#7310)
let D;
before(async () => {
  tmp = await scratchEnv('silinx-mcp-hdl-debug-');
  await ok('new_project_from_example', { name: 'b', example: 'blinky-fpga' });
  await ok('new_project', { name: 'd' });
  D = (await P.readProject('d')).constraints.split('/')[0];
  await ok('write_file', { project: 'd', path: `${D}/sim/tb.vhd`, text: TB });
  await ok('set_top', { project: 'd', sim_top: 'tb' });
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const SIM = 'Simulate Behavioral Model';

test('#6650 set_process_properties: a board project\'s breakpoints on its HDL lines, in its Simulation Properties; their errors', async () => {
  const r = await ok('set_process_properties', { project: 'b', simulation: { breakpoints: [{ file: 'basys2/src/counter.v', line: 25 }, { file: 'basys2/src/knight.vhd', line: 300 }] } });
  assert.equal(r.text, 'b: Simulate stops at its breakpoints basys2/src/counter.v:25, basys2/src/knight.vhd:300.');
  assert.deepEqual({ ...r.data, untrusted: undefined }, { untrusted: undefined, project: 'b', simulation: { breakpoints: [{ file: 'basys2/src/counter.v', line: 25 }, { file: 'basys2/src/knight.vhd', line: 300 }] } });
  assert.deepEqual((await ok('read_file', { project: 'b', path: 'silinx.json' })).text.includes('"breakpoints"'), true);
  await fails('set_process_properties', { project: 'b', simulation: { breakpoints: [{ file: 'basys2/src/none.v', line: 2 }] } }, 'simulation: basys2/src/none.v: no such file in the project');
  await fails('set_process_properties', { project: 'b', simulation: { breakpoints: [{ file: 'basys2/src/counter.v', line: 0 }] } }, 'simulation: breakpoints: [{ file, line }], a line from 1');
  await fails('set_process_properties', { project: 'b', simulation: { breakpoints: [], ms: 3 } }, 'simulation: the project \'b\' has no bench of several devices (another project\'s: { breakpoints, seed, plusargs } alone)');
  await fails('set_process_properties', { project: 'b', simulation: { breakpoints: [] }, optimization: 'area' }, 'simulation: given alone');
  // (none: said so, the property gone)
  const none = await ok('set_process_properties', { project: 'd', simulation: { breakpoints: [] } });
  assert.equal(none.text, 'd: Simulate has no breakpoints.');
});

test('#6650 simulate blinky-fpga: stopped at a Verilog breakpoint, then its steps into the VHDL, Continue, Run to Cursor; the breakpoint past its file\'s end warned', async () => {
  await ok('set_process_properties', { project: 'b', simulation: { breakpoints: [{ file: 'basys2/src/counter.v', line: 25 }, { file: 'basys2/src/knight.vhd', line: 300 }] } });
  const r = await ok('simulate', { project: 'b', time_ns: 2000, signals: ['led'], debug: ['into', 'over', 'out', 'continue', 'cursor:basys2/src/knight.vhd:34', 'cursor:27'] });
  assert.deepEqual(r.text.split('\n'), [
    `WARNING: ${SIM}: basys2/src/knight.vhd:300: no statement at this line or after it, the breakpoint left out`,
    `${SIM}: tb_top.uut.u_pre/always_19 stopped at basys2/src/counter.v:25 (breakpoint), at 130 ns, delta 1`,
    `${SIM}: tb_top.uut.u_display/always_31 stopped at basys2/src/sevenseg.v:32 (step), at 130 ns, delta 1`,
    `${SIM}: tb_top.uut.u_display/always_31 stopped at basys2/src/sevenseg.v:36 (step), at 130 ns, delta 1`,
    `${SIM}: tb_top.uut.u_speed/state_register stopped at basys2/src/speed_ctrl.vhd:103 (step), at 130 ns, delta 1`,
    `${SIM}: tb_top.uut.u_pre/always_19 stopped at basys2/src/counter.v:25 (breakpoint), at 170 ns, delta 1`,
    `${SIM}: tb_top.uut.u_pre/always_19 stopped at basys2/src/counter.v:25 (breakpoint), at 210 ns, delta 1`,
    `${SIM}: tb_top.uut.u_pre/always_19 stopped at basys2/src/counter.v:27 (Run to Cursor), at 230 ns, delta 1`,
    'Simulation of <tb_top> stopped at 230 ns (basys2/src/counter.v:27).',
    'led = "00000001"',
  ]);
  assert.equal(r.data.stoppedAtNs, 230);
  assert.deepEqual(r.data.stopped, { reason: 'cursor', file: 'basys2/src/counter.v', line: 27, timeNs: 230, delta: 1, process: 'always_19', scope: 'tb_top.uut.u_pre', variables: [], stack: [{ name: 'always_19', file: 'basys2/src/counter.v', line: 27 }] });
  assert.deepEqual(r.data.stops.map(s => `${s.file}:${s.line} ${s.reason}`), ['basys2/src/counter.v:25 breakpoint', 'basys2/src/sevenseg.v:32 step', 'basys2/src/sevenseg.v:36 step', 'basys2/src/speed_ctrl.vhd:103 step', 'basys2/src/counter.v:25 breakpoint', 'basys2/src/counter.v:25 breakpoint', 'basys2/src/counter.v:27 cursor']);
  // (the warning, the stops and the end as the console's messages: the end's line the stop's)
  assert.deepEqual(r.data.messages.filter(m => m.severity === 'warning').map(m => m.text), [`WARNING: ${SIM}: basys2/src/knight.vhd:300: no statement at this line or after it, the breakpoint left out`]);
  assert.deepEqual(r.data.messages.find(m => /^Simulation of/.test(m.text)).location, { file: 'basys2/src/counter.v', line: 27 });
  // (with no breakpoints: the run to its time, as before)
  await ok('set_process_properties', { project: 'b', simulation: { breakpoints: [] } });
  const plain = await ok('simulate', { project: 'b', time_ns: 2000, signals: ['led'] });
  assert.equal(plain.text, 'Simulation of <tb_top> stopped at 2000 ns.\nled = "00000010" (2 changes)');
  assert.equal(plain.data.stopped, undefined);
});

test('#6650 simulate: Pause at the run\'s end, a process\'s variables said; Step Over in its process', async () => {
  const r = await ok('simulate', { project: 'd', time_ns: 22, signals: ['n'], pause: true, debug: ['into', 'over'] });
  assert.deepEqual(r.text.split('\n'), [
    `${SIM}: tb/assign_7 stopped at ${D}/sim/tb.vhd:7 (Pause), at 25 ns, delta 0`,
    `${SIM}: tb/process_8 stopped at ${D}/sim/tb.vhd:11 (step), at 25 ns, delta 0`,
    `${SIM}: Variables: k = 12.`,
    `${SIM}: tb/process_8 stopped at ${D}/sim/tb.vhd:12 (step), at 25 ns, delta 0`,
    `${SIM}: Variables: k = 12.`,
    `Simulation of <tb> stopped at 25 ns (${D}/sim/tb.vhd:12).`,
    'n = x"C" (3 changes)',
  ]);
  assert.deepEqual(r.data.stopped.variables, [{ name: 'k', value: '12' }]);
});

test('#6650 simulate: debug\'s errors, and its steps after a run that did not stop warned', async () => {
  await fails('simulate', { project: 'd', time_ns: 20, debug: ['back'] }, 'debug: \'back\' is none of continue, into, over, out, cursor:N, cursor:FILE:N (N a line)');
  await fails('simulate', { project: 'd', time_ns: 20, pause: true, debug: ['cursor:99'] }, `debug: ${D}/sim/tb.vhd: no statement at line 99 or after it`);
  const r = await ok('simulate', { project: 'd', time_ns: 20, signals: ['n'], debug: ['into'] });
  assert.deepEqual(r.text.split('\n'), [`WARNING: ${SIM}: debug: the simulation is not stopped, the steps from 'into' on not taken`, 'Simulation of <tb> stopped at 20 ns.', 'n = x"C" (3 changes)']);
});

test('#8695 set_process_properties simulation.seed: Simulate\'s random seed; simulate draws $urandom from it, the same seed the same values, none the simulator\'s own; its errors', async () => {
  const URAND = 'module tbr;\n  integer k;\n  initial begin\n    for (k = 0; k < 4; k = k + 1) $display("%0d", $urandom % 1000);\n    $finish;\n  end\nendmodule\n';
  await ok('write_file', { project: 'd', path: `${D}/sim/tbr.v`, text: URAND });
  const run = async () => { const r = await ok('simulate', { project: 'd', top: 'tbr', time_ns: 100, signals: [] }); return { log: r.data.log.map(l => l.text).slice(0, 4), seeded: r.text.split('\n').includes(`Random seed: 77`) }; };
  const own = await run();
  assert.equal(own.seeded, false);
  assert.deepEqual(await run(), own, 'no seed: the same values run after run');
  let r = await ok('set_process_properties', { project: 'd', simulation: { seed: 77 } });
  assert.equal(r.text, 'd: Simulate\'s random seed is 77.');
  assert.deepEqual(r.data.simulation, { seed: 77 });
  assert.equal(JSON.parse((await ok('read_file', { project: 'd', path: 'silinx.json' })).text).system.simulate.seed, 77);
  const seeded = await run();
  assert.equal(seeded.seeded, true);
  assert.notDeepEqual(seeded.log, own.log);
  assert.deepEqual(await run(), seeded, 'the same seed, the same values');
  // (another seed, other values; breakpoints and seed together; none again: the simulator's own)
  await ok('set_process_properties', { project: 'd', simulation: { seed: 78 } });
  assert.notDeepEqual((await run()).log, seeded.log);
  r = await ok('set_process_properties', { project: 'd', simulation: { breakpoints: [], seed: null } });
  assert.equal(r.text, 'd: Simulate has no breakpoints; Simulate has no random seed of its own.');
  assert.deepEqual(await run(), own);
  assert.equal(JSON.parse((await ok('read_file', { project: 'd', path: 'silinx.json' })).text).system, undefined);
  for (const bad of [0, -1, 1.5, 2 ** 32, 'x']) await fails('set_process_properties', { project: 'd', simulation: { seed: bad } }, 'simulation: seed: a whole number from 1 to 4294967295 (none: the simulator\'s own)');
});
