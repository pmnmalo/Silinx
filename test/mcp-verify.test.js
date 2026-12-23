// The MCP server's verify (#3177, server/mcp-verify.js): a project's module against a reference module of its simulation
// sources, through core/verify.js as the interface's Verify Equivalence: proved, bounded, a counterexample written as
// sim/verify_<module> (VHDL or Verilog), replayed by the simulator with the same difference (and simulate shows it
// too), written again by the next check; the refusals (a file of the user's in its place, wrong ports, no reference).
// With no reference: the module's own assertions proved (core/verify-assert.js), a failure's test bench (the module
// alone) replayed, the assertion's message in its simulation.
// The time limit (#3261, time_limit): a check stopped, its cycles checked.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { rewrite } from './mcp-rewrite-helper.js';
import { timeoutSaid } from './verify-timeout-said.js';


let tmp;
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

const CNT = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity cnt is port (clk, rst, en : in std_logic; q : out std_logic_vector(3 downto 0)); end cnt;
architecture rtl of cnt is
  signal c : unsigned(3 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then
      if rst = '1' then c <= (others => '0'); elsif en = '1' then c <= c + 1; end if;
    end if;
  end process;
  q <= std_logic_vector(c);
end rtl;
`;
const REF = top => `module cnt_ref (input clk, rst, en, output [3:0] q);
  reg [3:0] c = 0;
  assign q = c;
  always @(posedge clk) if (rst) c <= 0; else if (en) c <= ${top === 15 ? 'c + 1' : `(c == ${top}) ? 0 : c + 1`};
endmodule
`;
const HEAD = ['Started : "Verify Equivalence".', 'Verifying \'cnt\' against its reference \'cnt_ref\': a structural proof (Yosys\'s equivalence passes), else ABC\'s check over at most 20 clock cycle(s), then its proof (pdr).'];

before(async () => {
  tmp = await scratchEnv('silinx-mcp-verify-');
  await ok('new_project', { name: 'v' });
  await ok('write_file', { project: 'v', path: 'xc3s250e/src/cnt.vhd', text: CNT });
  await ok('set_top', { project: 'v', top: 'cnt' });
  await ok('write_file', { project: 'v', path: 'xc3s250e/sim/cnt_ref.v', text: REF(9) });
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('verify: a difference: the counterexample written as a test bench, replayed with the same difference, in VHDL and in Verilog', async () => {
  for (const [lang, ext, end] of [['vhdl', 'vhd', 'simulation finished ($failure) at 205 ns'], ['verilog', 'v', 'simulation finished ($finish) at 205 ns']]) {
    const r = await call('verify', { project: 'v', reference: 'cnt_ref', ...(lang === 'verilog' ? { language: lang } : {}) });
    assert.equal(r.isError, false, r.text);
    const bench = `xc3s250e/sim/verify_cnt.${ext}`;
    assert.equal(r.text, [...HEAD, 'ERROR:Verify - \'cnt\' differs from its reference \'cnt_ref\' at clock cycle 11: q = 1010, the reference\'s q = 0000.',
      `The counterexample's test bench: ${bench} (it replays the 11 clock cycle(s) in the simulator, both modules side by side).`,
      'Process "Verify Equivalence" failed', 'Simulation of verify_cnt:', '  clock cycle 11: q = 1010, the reference\'s q = 0000',
      '  VERIFY FAILED: \'cnt\' differs from its reference \'cnt_ref\' at clock cycle 11', `  ${end}`].join('\n'));
    assert.deepEqual([r.data.status, r.data.cycle, r.data.differs, r.data.testBench, r.data.counterexample.length, r.data.warnings], ['failed', 11, ['q'], bench, 11, []]);
    assert.equal((await P.readProject('v')).files.find(f => f.path === bench)?.role, 'sim');
    // the project's simulate on it: the same messages, the waves of both modules' outputs
    const s = await ok('simulate', { project: 'v', top: 'verify_cnt', time_ns: 1000, signals: ['q', 'ref_q'] });
    assert.deepEqual(s.data.log.map(l => l.text), r.data.replay);
    assert.deepEqual(s.data.warnings, []);
    await ok('delete_file', { project: 'v', path: bench });
  }
});

test('verify: written again by the next check; the reference fixed: proved; a depth too small: bounded', async () => {
  await ok('verify', { project: 'v', reference: 'cnt_ref' });
  await ok('verify', { project: 'v', reference: 'cnt_ref', depth: 30 });   // (its own test bench, replaced)
  await ok('verify', { project: 'v', reference: 'cnt_ref', language: 'verilog' });   // (the VHDL one replaced by the Verilog one)
  assert.deepEqual((await P.readProject('v')).files.filter(f => /verify_cnt/.test(f.path)).map(f => f.path), ['xc3s250e/sim/verify_cnt.v']);
  await ok('verify', { project: 'v', reference: 'cnt_ref' });
  await ok('write_file', { project: 'v', path: 'xc3s250e/sim/cnt_ref.v', text: REF(15) });
  const p = await ok('verify', { project: 'v', module: 'cnt', reference: 'cnt_ref' });
  assert.equal(p.text, [...HEAD, 'Proved: \'cnt\' gives the outputs of \'cnt_ref\' for every input sequence (signal by signal by induction, the signals matched by name).', 'Process "Verify Equivalence" completed successfully'].join('\n'));
  // (the proof's method, #3262)
  assert.deepEqual(p.data, { project: 'v', module: 'cnt', reference: 'cnt_ref', status: 'proved', depth: 20, method: 'structural', errors: [], warnings: [] });
  await ok('write_file', { project: 'v', path: 'xc3s250e/sim/cnt_ref.v', text: REF(9) });
  const b = await ok('verify', { project: 'v', reference: 'cnt_ref', depth: 5 });
  // (the difference after the depth, ABC's pdr's: its clock cycle, #3262)
  assert.deepEqual([b.data.status, b.data.beyond, b.text.split('\n').slice(2)], ['bounded', 11, ['WARNING:Verify - no difference in the first 5 clock cycle(s), but ABC\'s pdr finds one at clock cycle 11: a depth of 11 shows it.',
    'Process "Verify Equivalence" completed successfully with 1 warning(s)']]);
  // test_bench false: the counterexample only
  await ok('delete_file', { project: 'v', path: 'xc3s250e/sim/verify_cnt.vhd' });
  const n = await ok('verify', { project: 'v', reference: 'cnt_ref', test_bench: false });
  assert.deepEqual([n.data.testBench, n.data.replay], [null, []]);
  assert.ok(!(await P.readProject('v')).files.some(f => f.path === 'xc3s250e/sim/verify_cnt.vhd'));
});

test('verify: the refusals', async () => {
  const r = await call('verify', { project: 'v', reference: 'nothing' });
  assert.deepEqual([r.isError, r.text], [true, ['Started : "Verify Equivalence".', 'ERROR:Verify - the reference \'nothing\' is not a module of the project', 'Process "Verify Equivalence" failed'].join('\n')]);
  assert.deepEqual(r.data.errors, ['the reference \'nothing\' is not a module of the project']);
  // a file of the user's where the test bench goes: left as it is
  await ok('write_file', { project: 'v', path: 'xc3s250e/sim/verify_cnt.vhd', text: '-- mine\n' });
  const m = await call('verify', { project: 'v', reference: 'cnt_ref' });
  assert.deepEqual([m.isError, m.text], [true, 'verify: xc3s250e/sim/verify_cnt.vhd exists and is not a test bench of Verify: rename it, or give test_bench false']);
  assert.equal(await P.readFile('v', 'xc3s250e/sim/verify_cnt.vhd'), '-- mine\n');
  const none = await call('verify', { project: 'v' });
  assert.deepEqual([none.isError, none.text], [true, ['Started : "Verify Assertions".', 'ERROR:Verify - \'cnt\' has no assertion to prove (VHDL: assert … severity warning, error or failure, or a liveness property, assert always (a -> eventually! b) @rising_edge(clk); Verilog: assert (…), assert property (@(posedge clk) …) or a liveness property, assert property (@(posedge clk) a |-> s_eventually b))', 'Process "Verify Assertions" failed'].join('\n')]);
  assert.equal((await call('verify', { project: 'nope', reference: 'x' })).text, 'verify: no project \'nope\' in the workspace');
});

test('verify with no reference: the module\'s assertions; one that fails replayed, its message; fixed: proved', async () => {
  await ok('new_project', { name: 'a' });
  const text = CNT.replace('    if rising_edge(clk) then\n', '    if rising_edge(clk) then\n      assert c /= 9 report "c reached 9" severity error;\n');
  await ok('write_file', { project: 'a', path: 'xc3s250e/src/cnt.vhd', text });
  await ok('set_top', { project: 'a', top: 'cnt' });
  const r = await ok('verify', { project: 'a' });
  assert.equal(r.text, ['Started : "Verify Assertions".', 'Proving the 1 assertion(s) of \'cnt\': Yosys\'s SAT solver, at most 20 clock cycle(s), then a proof by induction (ABC\'s pdr when it does not succeed).',
    'ERROR:Verify - an assertion of \'cnt\' fails at clock cycle 10: xc3s250e/src/cnt.vhd:8: c reached 9.',
    'The counterexample\'s test bench: xc3s250e/sim/verify_cnt.vhd (it replays the 10 clock cycle(s) in the simulator).', 'Process "Verify Assertions" failed',
    'Simulation of verify_cnt:', '  c reached 9', '  VERIFY: 10 clock cycle(s) replayed'].join('\n'));
  assert.deepEqual([r.data.reference, r.data.status, r.data.cycle, r.data.failure, r.data.asserts, r.data.assumes, r.data.testBench, r.data.counterexample.length, r.data.warnings],
    [null, 'failed', 10, { file: 'xc3s250e/src/cnt.vhd', line: 8, text: 'c reached 9' }, 1, 0, 'xc3s250e/sim/verify_cnt.vhd', 10, []]);
  const s = await ok('simulate', { project: 'a', top: 'verify_cnt', time_ns: 1000, signals: ['q'] });
  assert.deepEqual(s.data.log.map(l => l.text), r.data.replay);
  // saturating at 9: proved
  await ok('write_file', { project: 'a', path: 'xc3s250e/src/cnt.vhd', text: text.replace("elsif en = '1' then", "elsif en = '1' and c /= 9 then").replace('assert c /= 9 report "c reached 9"', 'assert c <= 9 report "c above 9"') });
  const p = await ok('verify', { project: 'a', module: 'cnt', depth: 8 });
  assert.deepEqual(p.data, { project: 'a', module: 'cnt', reference: null, status: 'proved', depth: 8, asserts: 1, assumes: 0, induction: 2, errors: [], warnings: [] });
  assert.equal(p.text.split('\n')[2], 'Proved: the assertions of \'cnt\' hold for every input sequence (by induction over 2 clock cycle(s)).');
});

test('verify with a property: a state diagram\'s state never reached (failed, replayed), reached (the way there); the refusals', async () => {
  await ok('new_project_from_example', { example: 'traffic-fpga', name: 'tp' });
  const r = await ok('verify', { project: 'tp', module: 'traffic', property: 'never', state: 'NIGHT' });
  assert.equal(r.text, ['Started : "Verify Property".', 'Proving that \'traffic\' never reaches state NIGHT: Yosys\'s SAT solver, at most 20 clock cycle(s), then a proof by induction (ABC\'s pdr when it does not succeed).',
    'ERROR:Verify - \'traffic\' reaches state NIGHT at clock cycle 2.', 'The counterexample\'s test bench: basys2/sim/verify_traffic.vhd (it replays the 2 clock cycle(s) in the simulator).',
    'Process "Verify Property" failed', 'Simulation of verify_traffic:', '  traffic reaches state NIGHT', '  VERIFY: 2 clock cycle(s) replayed'].join('\n'));
  assert.deepEqual([r.data.status, r.data.holds, r.data.cycle, r.data.testBench, r.data.property, r.data.warnings], ['failed', false, 2, 'basys2/sim/verify_traffic.vhd', { kind: 'never', state: 'NIGHT' }, []]);
  const s = await ok('simulate', { project: 'tp', top: 'verify_traffic', time_ns: 1000, signals: ['phase'] });
  assert.deepEqual(s.data.log.map(l => l.text), r.data.replay);
  const w = await ok('verify', { project: 'tp', module: 'traffic', property: 'reach', state: 'WALK' });
  assert.deepEqual([w.data.status, w.data.holds, w.data.cycle, w.text.split('\n')[2]], ['failed', true, 4, '\'traffic\' reaches state WALK at clock cycle 4.']);
  assert.equal((await call('verify', { project: 'tp', module: 'top', property: 'never', state: 'X' })).text, 'verify: property: \'top\' is not the module of a state diagram or an ASM chart of the project');
  assert.equal((await call('verify', { project: 'tp', module: 'traffic', property: 'never', state: 'X', reference: 'top' })).text, 'verify: give a reference or a property, not both');
  const x = await call('verify', { project: 'tp', module: 'traffic', property: 'exclusive', outputs: ['phase', 'q'] });
  assert.deepEqual([x.isError, x.data.errors], [true, ['\'phase\' is not a 1-bit output of \'traffic\' (its 1-bit outputs: none)']]);
});

test('#3261 verify\'s time_limit: blinky\'s ASM chart stopped after 3 s (timeout, the cycles checked by then said, none on a slow machine); a limit out of range refused', async () => {
  await ok('new_project_from_example', { example: 'blinky-fpga', name: 'bt' });
  // (its chart with a debounce of a million cycles in 22-bit counters, as before #4377 counted ticks in 2 bits:
  // WAIT_RELEASE out of reach in 200 cycles, a check longer than 3 s)
  const asm = JSON.parse(fs.readFileSync(new URL('../examples/blinky-fpga/src/speed_ctrl.asm.json', import.meta.url), 'utf8'));
  asm.generics.find(g => g.name === 'DEBOUNCE').default = 1000000;
  for (const x of asm.registers) if (/^cnt_/.test(x.name)) x.width = 22;
  await rewrite(ok, { project: 'bt', path: 'basys2/src/speed_ctrl.asm.json', text: JSON.stringify(asm, null, 2) + '\n' });
  const t0 = Date.now();
  const r = await ok('verify', { project: 'bt', module: 'speed_ctrl', property: 'reach', state: 'WAIT_RELEASE', depth: 200, time_limit: 3 });
  assert.ok(Date.now() - t0 < 30000, 'stopped at its limit');   // (unlimited, a quarter of its cycles take 25 s)
  const k = r.data.checked;
  assert.ok(Number.isInteger(k) && k >= 0 && k < 200, String(k));   // (none is right too, #10120; some, with a Yosys that stands in: test/mcp-verify-timeout.test.js)
  assert.deepEqual([r.data.status, r.data.holds, r.data.timeLimit, r.data.testBench, r.data.errors, r.data.warnings], ['timeout', false, 3, undefined, [], []]);
  assert.equal(r.text, ['Started : "Verify Property".', 'Proving that \'speed_ctrl\' reaches state WAIT_RELEASE: Yosys\'s SAT solver, at most 200 clock cycle(s), then a proof by induction (ABC\'s pdr when it does not succeed).',
    ...timeoutSaid('Verify Property', 3, k, '\'speed_ctrl\' does not reach state WAIT_RELEASE')].join('\n'));
  const bad = await call('verify', { project: 'v', reference: 'cnt_ref', time_limit: 0 });
  assert.deepEqual([bad.isError, bad.data.errors], [true, ['the time limit must be a number of seconds, more than 0 and at most 3600']]);
});

test('#8774 verify: the assertions induction leaves bounded proved by ABC\'s pdr; a failure after the depth, the depth that shows it', async () => {
  await ok('new_project', { name: 'u' });
  const up = assume => `module up (input clk, input en, output reg [4:0] c = 0);
  always @(posedge clk) if (en) c <= c + 5'd1;
${assume ? '  always @(posedge clk) assume (!(en && c == 5\'d9));\n' : ''}  always @(posedge clk) assert (c != 5'd20);
endmodule
`;
  await ok('write_file', { project: 'u', path: 'xc3s250e/src/up.v', text: up(true) });
  await ok('set_top', { project: 'u', top: 'up' });
  let r = await ok('verify', { project: 'u', depth: 5 });
  assert.deepEqual(r.text.split('\n').slice(1), ['Proving the 1 assertion(s) of \'up\' (1 assumption(s) taken as true): Yosys\'s SAT solver, at most 5 clock cycle(s), then a proof by induction (ABC\'s pdr when it does not succeed).',
    'Proved: the assertions of \'up\' hold for every input sequence (by an inductive invariant, ABC\'s pdr).', 'Process "Verify Assertions" completed successfully']);
  assert.deepEqual([r.data.status, r.data.method, r.data.induction], ['proved', 'pdr', undefined]);
  await ok('write_file', { project: 'u', path: 'xc3s250e/src/up.v', text: up(false) });
  r = await ok('verify', { project: 'u', depth: 5 });
  assert.equal(r.text.split('\n')[2], 'WARNING:Verify - no assertion fails in the first 5 clock cycle(s), but ABC\'s pdr finds one failing later: a depth of 22 shows its counterexample.');
  assert.deepEqual([r.data.status, r.data.beyond, r.data.warnings], ['bounded', 22, []]);
});


test('#8774 verify: a liveness property; proved, or the loop that fails it, its test bench written and replayed', async () => {
  await ok('new_project', { name: 'l' });
  const t = busy => `module t (input clk, input req, output o);
${busy}
  assign o = busy;
  assert property (@(posedge clk) req |-> s_eventually busy);
endmodule
`;
  await ok('write_file', { project: 'l', path: 'xc3s250e/src/t.v', text: t('  reg busy = 0;\n  always @(posedge clk) busy <= req;') });
  await ok('set_top', { project: 'l', top: 't' });
  let r = await ok('verify', { project: 'l' });
  assert.equal(r.text.split('\n')[2], 'Proved: the liveness property of \'t\' holds for every input sequence (no loop of its states leaves an obligation open: ABC\'s pdr).');
  assert.deepEqual([r.data.status, r.data.asserts, r.data.lives, r.data.live], ['proved', 0, 1, { status: 'proved', method: 'pdr' }]);
  await ok('write_file', { project: 'l', path: 'xc3s250e/src/t.v', text: t('  reg [1:0] k = 0;\n  always @(posedge clk) if (!req) k <= k + 1\'b1;\n  wire busy = (k == 2\'d3);') });
  r = await call('verify', { project: 'l' });
  assert.deepEqual(r.text.split('\n').slice(2, 5), ['ERROR:Verify - a liveness property of \'t\' fails: xc3s250e/src/t.v:6: its obligation stays open forever when clock cycles 2 to 2 repeat, after the 1 before them.',
    'The counterexample\'s test bench: xc3s250e/sim/verify_t.v (it replays the 3 clock cycle(s), the loop twice, in the simulator).', 'Process "Verify Assertions" failed']);
  assert.deepEqual([r.isError, r.data.status, r.data.live, r.data.testBench, r.data.counterexample.length],
    [false, 'failed', { status: 'failed', property: { file: 'xc3s250e/src/t.v', line: 6 }, loop: { from: 2, to: 2 } }, 'xc3s250e/sim/verify_t.v', 3]);
  assert.ok(r.data.replay.includes('VERIFY: 3 clock cycle(s) replayed'), r.text);
});

test('#8774 verify with the property returns: traffic\'s lights kept away from CARS by a timer never done, its loop replayed', async () => {
  await ok('new_project_from_example', { example: 'traffic-fpga', name: 'tr' });
  const r = await ok('verify', { project: 'tr', module: 'traffic', property: 'returns', state: 'CARS' });
  assert.equal(r.text, ['Started : "Verify Property".', 'Proving that \'traffic\' always returns to state CARS: ABC\'s bmc3 for a loop of at most 20 clock cycle(s), then its pdr.',
    'ERROR:Verify - \'traffic\' keeps away from state CARS while clock cycles 2 to 2 repeat forever, after the 1 before them.',
    'The counterexample\'s test bench: basys2/sim/verify_traffic.vhd (it replays the 3 clock cycle(s), the loop twice, in the simulator).',
    'Process "Verify Property" failed', 'Simulation of verify_traffic:', '  VERIFY: 3 clock cycle(s) replayed'].join('\n'));
  assert.deepEqual([r.data.status, r.data.holds, r.data.cycle, r.data.live, r.data.property], ['failed', false, 3, { status: 'failed', loop: { from: 2, to: 2 } }, { kind: 'returns', state: 'CARS' }]);
});

test('#8774 verify compositional: the counters proved alone, then the top with each replaced by its assertion; the refusal', async () => {
  await ok('new_project', { name: 'cp' });
  await ok('write_file', { project: 'cp', path: 'xc3s250e/src/cnt.v', text: "module cnt (input clk, input en, output reg [3:0] c = 0);\n  always @(posedge clk) if (en) c <= (c == 4'd9) ? 4'd0 : c + 1'b1;\n  always @(posedge clk) assert (c <= 4'd9);\nendmodule\n" });
  await ok('write_file', { project: 'cp', path: 'xc3s250e/src/top.v', text: "module top (input clk, input a, output [3:0] x);\n  cnt u1 (.clk(clk), .en(a), .c(x));\n  always @(posedge clk) assert (x != 4'd15);\nendmodule\n" });
  await ok('set_top', { project: 'cp', top: 'top' });
  const r = await ok('verify', { project: 'cp', compositional: true });
  assert.deepEqual(r.text.split('\n').slice(1, 3), ['Proving \'top\' part by part: first the modules it instantiates that have assertions, each alone.',
    '\'cnt\' (u1): proved by induction over 2 clock cycle(s): its instances replaced by its assertions.']);
  assert.deepEqual([r.data.status, r.data.parts, r.data.whole, r.data.asserts, r.data.assumes], ['proved', [{ module: 'cnt', instances: ['u1'], status: 'proved', induction: 2 }], undefined, 1, 1]);
  assert.equal((await call('verify', { project: 'cp', compositional: true, reference: 'cnt' })).text, 'verify: compositional is for the module\'s own assertions: no reference nor property');
});
