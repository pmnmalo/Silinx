// Verify Property (#3177, core/verify-props.js): a state diagram's or an ASM chart's property proved by Yosys's SAT
// solver: never (a state never reached), reach (a state reached: the way there), exclusive (1-bit outputs never 1
// together); proved by induction, bounded, or the counterexample, in a drawing of each language; its test bench (the
// drawing's HDL with the property's assertion, then the bench) simulated: the property's message at the clock cycle the
// proof gives; the examples' drawings (traffic's state diagram, blinky's ASM chart); the refusals; the copy's HDL.
// The time limit (#3261): a check stopped in the real Yosys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { verifyProperty, propertyMessages, propertyBench, propertyCopy, propertyError } from '../core/verify-props.js';
import { generateFsm } from '../core/fsm-hdl.js';
import { generate } from '../core/asm.js';
import { simulate } from '../core/compile.js';
import { timeoutSaid } from './verify-timeout-said.js';

// A -go-> B -go-> C -> A; x in A and C, y in B and C; D never entered
const FSM = lang => ({
  version: 1, kind: 'fsm', name: 'xy', lang, clock: 'clk', reset: { name: 'rst', active: 'high', sync: true }, encoding: 'binary', style: '3process',
  inputs: [{ name: 'go', width: 1 }], outputs: [{ name: 'x', width: 1, default: '0' }, { name: 'y', width: 1, default: '0' }],
  states: [{ id: 's1', name: 'A', x: 0, y: 0, outputs: { x: '1' } }, { id: 's2', name: 'B', x: 200, y: 0, outputs: { y: '1' } },
    { id: 's3', name: 'C', x: 400, y: 0, outputs: { x: '1', y: '1' } }, { id: 's4', name: 'D', x: 200, y: 200, outputs: {} }],
  transitions: [{ id: 't1', from: 's1', to: 's2', cond: 'go' }, { id: 't2', from: 's2', to: 's3', cond: 'go' }, { id: 't3', from: 's3', to: 's1', cond: '' },
    { id: 't4', from: 's4', to: 's1', cond: '' }],
  initial: 's1',
});
const hdlOf = m => { const g = generateFsm(m, m.lang); return { path: `src/${g.filename}`, lang: g.lang, text: g.code }; };
const check = (m, property, depth) => verifyProperty([hdlOf(m)], { drawing: m, property, depth, run: yosysNode });
const msgs = (r, o) => propertyMessages(r, o).map(x => [x.kind, x.text.trim()]).filter(([, t]) => t);
// the property's test bench simulated: the messages of the drawing's copy (its property's), their times
function replay(r, srcs) {
  const b = propertyBench(r);
  const s = simulate([...srcs, { path: b.path, lang: r.copy.lang, text: b.text, role: 'simulation' }], b.name, { until: 1e15 });
  assert.deepEqual(s.errors, []);
  return s.sim.log.filter(l => l.kind === 'error').map(l => [l.time / 1000, l.text]);
}

test('exclusive: x and y both 1 in state C, at clock cycle 3, replayed (a VHDL drawing and a Verilog one)', async () => {
  for (const lang of ['vhdl', 'verilog']) {
    const m = FSM(lang);
    const r = await check(m, { kind: 'exclusive', outputs: ['x', 'y'] });
    assert.deepEqual([r.status, r.holds, r.cycle, r.warnings, r.cycles.slice(0, 2).map(c => c.in.go)], ['failed', false, 3, [], ['1', '1']], lang);
    assert.deepEqual(msgs(r, { bench: 'sim/verify_xy.vhd' }).slice(1), [
      ['info', 'Proving that \'xy\' never has x and y both 1: Yosys\'s SAT solver, at most 20 clock cycle(s), then a proof by induction (ABC\'s pdr when it does not succeed).'],
      ['err', 'ERROR:Verify - \'xy\' has x and y both 1 at clock cycle 3.'],
      ['info', 'The counterexample\'s test bench: sim/verify_xy.vhd (it replays the 3 clock cycle(s) in the simulator).'],
      ['err', 'Process "Verify Property" failed'],
    ], lang);
    // (C entered at the rising edge of cycle 2, 30 ns)
    assert.deepEqual(replay(r, [hdlOf(m)]), [[30, 'xy has two of x, y 1 together']], lang);
    const b = propertyBench(r);
    assert.equal(b.path, `sim/verify_xy.${lang === 'vhdl' ? 'vhd' : 'v'}`);
    assert.match(b.text, /^(--|\/\/) Counterexample of Verify \(Silinx\): 'xy' has x and y both 1 at clock cycle 3\.\n/);
  }
});

test('never: an unreachable state proved by induction; a reached one, its counterexample', async () => {
  const m = FSM('vhdl');
  const r = await check(m, { kind: 'never', state: 'D' });
  assert.deepEqual([r.status, r.holds, r.induction, r.warnings], ['proved', true, 1, []]);
  assert.deepEqual(msgs(r).slice(2), [['ok', 'Proved: \'xy\' never reaches state D, for every input sequence (by induction over 1 clock cycle(s)).'], ['ok', 'Process "Verify Property" completed successfully']]);
  const c = await check(m, { kind: 'never', state: 'C' });
  assert.deepEqual([c.status, c.holds, c.cycle], ['failed', false, 3]);
  assert.equal(msgs(c)[2][1], 'ERROR:Verify - \'xy\' reaches state C at clock cycle 3.');
  assert.deepEqual(replay(c, [hdlOf(m)]), [[30, 'xy reaches state C']]);
});

test('reach: the way to a state (it holds), a state never reached (an error), too deep for the depth (a warning)', async () => {
  const m = FSM('verilog');
  const r = await check(m, { kind: 'reach', state: 'C' });
  assert.deepEqual([r.status, r.holds, r.cycle], ['failed', true, 3]);
  assert.deepEqual(msgs(r, { bench: 'sim/verify_xy.v' }).slice(2), [
    ['ok', '\'xy\' reaches state C at clock cycle 3.'],
    ['info', 'The way there as a test bench: sim/verify_xy.v (it replays the 3 clock cycle(s) in the simulator).'],
    ['ok', 'Process "Verify Property" completed successfully'],
  ]);
  const d = await check(m, { kind: 'reach', state: 'D' });
  assert.deepEqual([d.status, d.holds], ['proved', false]);
  assert.deepEqual(msgs(d).slice(2), [['err', 'ERROR:Verify - \'xy\' never reaches state D, for any input sequence (proved by induction over 1 clock cycle(s)).'], ['err', 'Process "Verify Property" failed']]);
  const b = await check(m, { kind: 'reach', state: 'C' }, 2);
  // (ABC's pdr finds the way after the depth, #8774: the depth that shows it, the 3 clock cycles above)
  assert.deepEqual([b.status, b.holds, b.beyond, msgs(b).slice(2)], ['bounded', false, 3, [['warn', 'WARNING:Verify - \'xy\' does not reach state C in the first 2 clock cycle(s), but ABC\'s pdr finds it reached later: a depth of 3 shows the way there.'], ['ok', 'Process "Verify Property" completed successfully with 1 warning(s)']]]);
});

test('the examples\' drawings: traffic\'s state diagram reaches WALK at cycle 4; blinky\'s ASM chart leaves IDLE only after its debouncing', async () => {
  const read = (ex, f) => fs.readFileSync(new URL(`../examples/${ex}/src/${f}`, import.meta.url), 'utf8');
  const traffic = JSON.parse(read('traffic-fpga', 'traffic.fsm.json'));
  const srcT = [{ path: 'src/traffic.vhd', lang: 'vhdl', text: read('traffic-fpga', 'traffic.vhd') }];
  const w = await verifyProperty(srcT, { drawing: traffic, property: { kind: 'reach', state: 'WALK' }, run: yosysNode });
  assert.deepEqual([w.status, w.holds, w.cycle, w.warnings], ['failed', true, 4, []]);
  assert.deepEqual(replay(w, srcT), [[50, 'traffic reaches state WALK']]);   // (the edge of cycle 3)
  const asm = JSON.parse(read('blinky-fpga', 'speed_ctrl.asm.json'));
  const srcB = [{ path: 'src/speed_ctrl.vhd', lang: 'vhdl', text: read('blinky-fpga', 'speed_ctrl.vhd') }];
  const i = await verifyProperty(srcB, { drawing: asm, property: { kind: 'never', state: 'IDLE' }, run: yosysNode });
  assert.deepEqual([i.status, i.cycle], ['failed', 1]);
  const r = await verifyProperty(srcB, { drawing: asm, property: { kind: 'reach', state: 'WAIT_RELEASE' }, depth: 5, run: yosysNode });
  assert.deepEqual([r.status, r.holds], ['bounded', false]);
});

test('the refusals; the copy: the module renamed, the assertion before its end, the project\'s HDL unchanged', async () => {
  const m = FSM('vhdl');
  assert.equal(propertyError(m, { kind: 'never', state: 'Z' }), '\'Z\' is not a state of \'xy\' (its states: A, B, C, D)');
  assert.equal(propertyError(m, { kind: 'reach' }), 'the property \'reach\' needs a state');
  assert.equal(propertyError(m, { kind: 'exclusive', outputs: ['x'] }), 'the property \'exclusive\' needs two 1-bit outputs or more');
  assert.equal(propertyError(m, { kind: 'exclusive', outputs: ['x', 'go'] }), '\'go\' is not a 1-bit output of \'xy\' (its 1-bit outputs: x, y)');
  assert.equal(propertyError(m, { kind: 'exclusive', outputs: ['x', 'x'] }), 'the property \'exclusive\' names an output twice');
  assert.equal(propertyError(m, { kind: 'sometimes' }), 'a property is one of never, reach, exclusive, returns');
  const e = await check(m, { kind: 'never', state: 'Z' });
  assert.deepEqual(msgs(e), [['hdr', 'Started : "Verify Property".'], ['err', 'ERROR:Verify - \'Z\' is not a state of \'xy\' (its states: A, B, C, D)'], ['err', 'Process "Verify Property" failed']]);
  const v = propertyCopy(m, { kind: 'never', state: 'D' });
  assert.deepEqual([v.name, v.path, v.lang], ['xy_props', 'sim/xy_props.vhd', 'vhdl']);
  assert.match(v.text, /\nentity xy_props is\n/);
  assert.match(v.text, /    verify_property : assert state_reg \/= S_D report "xy reaches state D" severity error;\n\nend architecture rtl;/);
  const g = propertyCopy(FSM('verilog'), { kind: 'exclusive', outputs: ['x', 'y'] });
  assert.match(g.text, /\nmodule xy_props/);
  assert.match(g.text, /    always @\* verify_property: assert \(!\(\(x && y\)\)\) else \$error\("xy has two of x, y 1 together"\);\n\nendmodule\n$/);
  assert.doesNotMatch(hdlOf(m).text, /verify_property|xy_props/);
});

// blinky's chart with a debounce of a million cycles in 22-bit counters (as it was before #4377 counted ticks in 2
// bits): WAIT_RELEASE out of reach in 200 cycles, a check longer than 3 s
const slowChart = (text) => {
  const asm = JSON.parse(text);
  asm.generics.find(g => g.name === 'DEBOUNCE').default = 1000000;
  for (const r of asm.registers) if (/^cnt_/.test(r.name)) r.width = 22;
  return asm;
};

test('#3261 the time limit: blinky\'s ASM chart, reaching WAIT_RELEASE within 200 cycles, stopped after 3 s (Yosys\'s worker thread terminated): the cycles checked by then', async () => {
  const asm = slowChart(fs.readFileSync(new URL('../examples/blinky-fpga/src/speed_ctrl.asm.json', import.meta.url), 'utf8'));
  const t0 = Date.now();
  const r = await verifyProperty([{ path: 'src/speed_ctrl.vhd', lang: 'vhdl', text: generate(asm, 'vhdl').code }], { drawing: asm, property: { kind: 'reach', state: 'WAIT_RELEASE' }, depth: 200, timeLimit: 3, run: yosysNode });
  assert.ok(Date.now() - t0 < 30000, 'stopped at its limit');   // (unlimited, a quarter of its cycles take 25 s)
  assert.deepEqual([r.status, r.holds, r.timeLimit, r.errors, r.warnings], ['timeout', false, 3, [], []]);
  assert.ok(Number.isInteger(r.checked) && r.checked >= 0 && r.checked < 200, String(r.checked));   // (none on a slow machine is right too, #10120; some: test/verify-limit.test.js)
  assert.deepEqual(msgs(r).slice(1).map(([, t]) => t), [
    'Proving that \'speed_ctrl\' reaches state WAIT_RELEASE: Yosys\'s SAT solver, at most 200 clock cycle(s), then a proof by induction (ABC\'s pdr when it does not succeed).',
    ...timeoutSaid('Verify Property', 3, r.checked, '\'speed_ctrl\' does not reach state WAIT_RELEASE'),
  ]);
  assert.deepEqual(msgs(r).slice(1).map(([kind]) => kind), r.checked ? ['info', 'warn', 'ok'] : ['info', 'err', 'err']);
});

// #8774: returns, a liveness property: proved (B and C left at once: A again whatever go does, staying in A too), or
// its loop (B kept while go is 0), in a VHDL drawing (its PSL comment) and a Verilog one (s_eventually); its bench replayed
test('returns: the machine always returns to a state, proved; or the loop that keeps it away, its bench replayed', async () => {
  for (const lang of ['vhdl', 'verilog']) {
    const m = FSM(lang);
    let r = await check(m, { kind: 'returns', state: 'A' });
    assert.deepEqual([r.status, r.holds, r.live.loop, r.warnings], ['failed', false, { from: 2, to: 2 }, []], lang);
    assert.deepEqual(r.cycles.map(c => c.in.go), ['1', '0', '0'], lang);
    assert.deepEqual(msgs(r, { bench: 'sim/verify_xy.vhd' }).slice(1), [
      ['info', 'Proving that \'xy\' always returns to state A: ABC\'s bmc3 for a loop of at most 20 clock cycle(s), then its pdr.'],
      ['err', 'ERROR:Verify - \'xy\' keeps away from state A while clock cycles 2 to 2 repeat forever, after the 1 before them.'],
      ['info', 'The counterexample\'s test bench: sim/verify_xy.vhd (it replays the 3 clock cycle(s), the loop twice, in the simulator).'],
      ['err', 'Process "Verify Property" failed'],
    ], lang);
    assert.deepEqual(replay(r, [hdlOf(m)]), [], lang);
    assert.match(propertyBench(r).text, /^(--|\/\/) Counterexample of Verify \(Silinx\): 'xy' keeps away from state A while clock cycles 2 to 2 repeat, after the 1 before them \(the loop twice\)\.\n/, lang);
    assert.match(r.copy.text, lang === 'vhdl' ? /\n {4}-- psl assert always \(eventually! \(state_reg = S_A\)\) @rising_edge\(clk\);\n/
      : /\n {4}assert property \(@\(posedge clk\) s_eventually \(state_reg == S_A\)\);\n/, lang);
    const left = { ...m, transitions: m.transitions.map(t => (t.id === 't2' ? { ...t, cond: '' } : t)) };
    r = await check(left, { kind: 'returns', state: 'A' });
    assert.deepEqual([r.status, r.holds], ['proved', true], lang);
    assert.deepEqual(msgs(r)[2], ['ok', 'Proved: \'xy\' always returns to state A, for every input sequence (no loop of its states keeps it away: ABC\'s pdr).'], lang);
  }
  assert.equal(propertyError(FSM('vhdl'), { kind: 'returns' }), 'the property \'returns\' needs a state');
});
