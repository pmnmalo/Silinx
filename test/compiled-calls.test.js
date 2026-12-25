// How the compiled engine calls run() on a design of many values (#10655, #10683): Chrome's V8 refuses to optimize, for good, a
// run() it replaces while it runs when its stack frame is over 4 KB ("Function is too big to be optimized"): the page then
// ran pong-fpga at 0.4 of real time, while Node's V8 took it. In calls too short for that replacement it is compiled for
// its next call, all its values in registers. No clock here: the calls are counted, with their cycles, and the values that
// are not in run()'s registers; the results compared with the code split in functions, and with the design's arithmetic.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLES, example } from './examples-lib.mjs';
import { designOf } from './compiled-diff.js';
import { compileNetlist, CompiledSim, netlistOf, portBit } from '../core/compiled-sim.js';
import { PIECE, SHORT, WIDE } from '../core/compiled-helpers.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const netlist = async (top, files) => JSON.parse((await yosysNode(['-q', '-p',
  `read_verilog -sv ${Object.keys(files).join(' ')}; prep -flatten -top ${top}; memory -nomap; opt_clean -purge; write_json o.json`], files))['o.json']);
// `n` counters of 32 bits, each stepped by the one before it: every one above 2^31 at the start
const many = (n) => `module many(input clk, output [31:0] q);
  ${Array.from({ length: n }, (_, i) => `reg [31:0] r${i} = 32'd${4294967290 - i};`).join('\n  ')}
  always @(posedge clk) begin
    r0 <= r0 + 1;
    ${Array.from({ length: n - 1 }, (_, i) => `r${i + 1} <= r${i + 1} + (r${i} ^ 32'd${i + 1});`).join('\n    ')}
  end
  assign q = r${n - 1};
endmodule`;

// run()'s values, and those of them that a function declared inside run() reads (V8 keeps them out of the registers)
function registers(code) {
  const run = code.slice(code.indexOf('function run(n) {'));
  const own = new Set([...run.slice(0, run.indexOf('run: for (;;)')).matchAll(/\b(v\d+) = V\d+/g)].map(m => m[1]));
  const held = new Set([...run.matchAll(/^ {2,}function \w+\([^)]*\) \{(.*)\}$/gm)].flatMap(m => m[1].match(/\bv\d+\b/g) || []));
  return { own: own.size, left: [...own].filter(v => !held.has(v)).length };
}
// the cycles of each call of run() that cycle(n) makes
function calls(cs, n) {
  const run = cs.inst.run, got = [];
  cs.inst.run = k => { got.push(k); return run(k); };
  try { cs.cycle(n); } finally { cs.inst.run = run; }
  return got;
}
const sum = a => a.reduce((x, y) => x + y, 0);

test('every example: its values all in registers, its calls of run() short when they are many', async () => {
  const wide = [];
  for (const name of EXAMPLES) {
    const ex = example(name), { json, top } = await netlistOf(designOf(ex.design, ex.project.top), { run: yosysNode });
    const model = compileNetlist(json, { top, watch: { probes: true } }), { own, left } = registers(model.code);
    // (every value found, or the count shows nothing: the generated code's form has changed)
    assert.equal(own, model.vars.length, `${name}: ${model.vars.length} values, ${own} found in run()`);
    assert.equal(left, own, `${name}: ${left} values of ${own} in registers`);
    const got = calls(new CompiledSim(model), 20001), most = own > WIDE ? SHORT : PIECE;
    assert.equal(Math.max(...got), most, `${name}: ${own} values`);
    assert.equal(sum(got), 20001);
    if (own > WIDE) wide.push(name);
  }
  // (the ones the short calls are for; without them this test shows nothing)
  for (const name of ['pong-fpga', 'micro80-fpga']) assert.ok(wide.includes(name), `${name} not above ${WIDE} values: ${wide}`);
});

test('a call is shorter than the 500 run()s after which V8 replaces one that runs', () => assert.ok(SHORT < 500));

test('a design of many values: the cycles asked for, whatever their number, and the results of the code split in functions', async () => {
  const json = await netlist('many', { 'many.v': many(120) });
  const model = compileNetlist(json, { top: 'many', clock: 'clk' }), split = compileNetlist(json, { top: 'many', clock: 'clk', split: 1 });
  assert.ok(model.vars.length > WIDE);
  assert.equal(registers(split.code).own, 0);
  const a = new CompiledSim(model), b = new CompiledSim(split);
  // (the reference of its own: the counters' arithmetic)
  const r = Array.from({ length: 120 }, (_, i) => (4294967290 - i) >>> 0);
  for (const [n, want] of [[0, [0]], [1, [1]], [SHORT - 1, [SHORT - 1]], [SHORT, [SHORT]], [SHORT + 1, [SHORT, 1]], [2 * SHORT, [SHORT, SHORT]], [2 * SHORT + 7, [SHORT, SHORT, 7]]]) {
    assert.deepEqual(calls(a, n), want, `cycle(${n})`);
    b.cycle(n);
    for (let c = 0; c < n; c++) { for (let i = 119; i > 0; i--) r[i] = (r[i] + ((r[i - 1] ^ i) >>> 0)) >>> 0; r[0] = (r[0] + 1) >>> 0; }
    for (const s of [a, b]) assert.equal(BigInt(s.bits(s.model.nets.get('q'))), BigInt(r[119]), `after cycle(${n})`);
  }
  assert.equal(a.cycles, b.cycles);
});

// a design of `n` counters, held by a button, their last one's low bits on LEDs, a strobe that captures them
const board = (n) => `module board(input clk, input btn, input [3:0] sw, output [7:0] led, output strobe);
  ${Array.from({ length: n }, (_, i) => `reg [31:0] r${i} = 32'd${4294967290 - i};`).join('\n  ')}
  always @(posedge clk) if (!btn) begin
    r0 <= r0 + sw + 1;
    ${Array.from({ length: n - 1 }, (_, i) => `r${i + 1} <= r${i + 1} + (r${i} ^ 32'd${i + 1});`).join('\n    ')}
  end
  assign led = r${n - 1}[7:0];
  assign strobe = r0[5];
endmodule`;

for (const [what, n, wide] of [['many', 120, true], ['few', 20, false]]) {
  test(`a design of ${what} values: the same state, counts, edges and probe after the same cycles in calls of any length, stopped anywhere`, async () => {
    const json = await netlist('board', { 'board.v': board(n) }), bit = (p, i = 0) => portBit(json, 'board', p, i);
    const leds = Array.from({ length: 8 }, (_, i) => bit('led', i));
    const model = compileNetlist(json, { top: 'board', clock: 'clk', watch: { probes: true, levels: leds.map(b => ({ bit: b, on: 1 })), pairs: [], edges: [{ bit: bit('strobe'), capture: leds }] } });
    assert.equal(model.vars.length > WIDE, wide);
    // a: cycle(), stopped after each part; one: each part one call of run(), however long; each: a cycle a call
    const a = new CompiledSim(model), one = new CompiledSim(model), each = new CompiledSim(model);
    for (const s of [a, one, each]) s.probe(0, s.model.nets.get('led'));
    const all = { a: [], one: [], each: [] };
    // (the parts end where a breakpoint, a time limit or a button stops the run: a call's end, just before and after it,
    // its middle, several calls and a half)
    for (const [k, [cycles, btn, sw]] of [[SHORT, 0, 0], [SHORT / 2, 0, 5], [1, 1, 5], [SHORT - 1, 1, 0], [SHORT + 1, 0, 15], [3 * SHORT + SHORT / 2, 0, 2], [0, 1, 2], [37, 1, 9], [2 * SHORT + 3, 0, 9]].entries()) {
      for (const s of [a, one, each]) { s.set('btn', btn); s.set('sw', sw); }
      const got = calls(a, cycles);
      assert.equal(sum(got), cycles);
      assert.ok(got.every(c => c <= (wide ? SHORT : PIECE)), `part ${k}: ${got}`);
      assert.equal(got.length, wide ? Math.max(1, Math.ceil(cycles / SHORT)) : 1, `part ${k}: ${got}`);
      one.inst.run(cycles);
      for (let c = 0; c < cycles; c++) each.inst.run(1);
      if (!cycles) each.inst.run(0);
      for (const [name, s] of [['one', one], ['each', each]]) assert.deepEqual(a.inst.vals(), s.inst.vals(), `part ${k}, ${name}`);
      // (what was counted: read after some of the stops only; of an edge, the value captured, the one that is read: its
      // cycle is from the start of its call of run())
      if (k % 3 === 2) for (const [name, s] of [['a', a], ['one', one], ['each', each]]) {
        const { counts, edges } = s.take();
        all[name].push({ counts, edges: edges.filter((_, i) => i % 2), probes: s.probes.take() });
      }
    }
    assert.ok(all.a.some(t => t.edges.length) && all.a.some(t => t.probes.length) && all.a.every(t => sum(t.counts) > 0));
    assert.deepEqual(all.a, all.one);
    assert.deepEqual(all.a, all.each);
  });
}
