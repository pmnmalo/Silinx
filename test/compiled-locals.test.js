// The values run() keeps in its registers (#10655): Chrome's V8 gives up optimizing a run() with too many of them ("Function
// is too big to be optimized"), and the page then ran pong-fpga at 0.4 of real time, while Node's V8 took it. No clock here:
// the registers are counted in the generated code (run()'s own values less those a function inside it reads, which V8 keeps
// in run()'s context), and the results compared with the code split in functions, whose values are not run()'s.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLES, example } from './examples-lib.mjs';
import { designOf } from './compiled-diff.js';
import { compileNetlist, CompiledSim, netlistOf } from '../core/compiled-sim.js';
import { LOCALS } from '../core/compiled-helpers.js';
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

// run()'s values, and those of them that a function declared inside run() reads
function registers(code) {
  const run = code.slice(code.indexOf('function run(n) {'));
  const own = new Set([...run.slice(0, run.indexOf('run: for (;;)')).matchAll(/\b(v\d+) = V\d+/g)].map(m => m[1]));
  const held = new Set([...run.matchAll(/^ {2,}function \w+\([^)]*\) \{(.*)\}$/gm)].flatMap(m => m[1].match(/\bv\d+\b/g) || []));
  return { own: own.size, left: [...own].filter(v => !held.has(v)).length };
}

test("the examples' run() keeps no more than LOCALS values in its registers", async () => {
  const over = [];
  for (const name of EXAMPLES) {
    const ex = example(name), { json, top } = await netlistOf(designOf(ex.design, ex.project.top), { run: yosysNode });
    const model = compileNetlist(json, { top, watch: { probes: true } }), { own, left } = registers(model.code);
    // (every value found, or the count shows nothing: the generated code's form has changed)
    assert.equal(own, model.vars.length, `${name}: ${model.vars.length} values, ${own} found in run()`);
    assert.equal(left, Math.min(own, LOCALS), `${name}: ${left} values of ${own} in registers`);
    if (own > LOCALS) over.push(name);
  }
  // (the ones the limit is for; without them this test shows nothing)
  for (const name of ['pong-fpga', 'micro80-fpga']) assert.ok(over.includes(name), `${name} not above ${LOCALS} values: ${over}`);
});

test('a design of few values keeps them all in registers', async () => {
  const { own, left } = registers(compileNetlist(await netlist('many', { 'many.v': many(20) }), { top: 'many', clock: 'clk' }).code);
  assert.ok(own > 0 && own <= LOCALS);
  assert.equal(left, own);
});

test('a design of many values gives the same results as the code split in functions, whatever the runs', async () => {
  const json = await netlist('many', { 'many.v': many(120) });
  const model = compileNetlist(json, { top: 'many', clock: 'clk' }), split = compileNetlist(json, { top: 'many', clock: 'clk', split: 1 });
  assert.equal(registers(model.code).left, LOCALS);
  assert.equal(registers(split.code).own, 0);
  const a = new CompiledSim(model), b = new CompiledSim(split);
  // (the reference of its own: the counters' arithmetic)
  const r = Array.from({ length: 120 }, (_, i) => (4294967290 - i) >>> 0);
  for (const n of [1, 1, 2, 7, 100, 3]) {
    a.cycle(n); b.cycle(n);
    for (let c = 0; c < n; c++) { for (let i = 119; i > 0; i--) r[i] = (r[i] + ((r[i - 1] ^ i) >>> 0)) >>> 0; r[0] = (r[0] + 1) >>> 0; }
    const q = s => BigInt(s.bits(s.model.nets.get('q')));
    assert.equal(q(a), BigInt(r[119]));
    assert.equal(q(b), BigInt(r[119]));
  }
});
