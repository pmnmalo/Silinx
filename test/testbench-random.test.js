// The Test Bench Wizard's constrained-random stimulus (#8689, core/testbench-random.js, core/testbench.js's `random`):
// vectors drawn under constraints in sequences from a seed (the same seed, the same vectors; each sequence its own), the
// bins and the sequences as cover points; the bench compiled, elaborated and simulated in VHDL and in Verilog: its
// messages exact (the first mismatch with its cycle and the seed, TEST PASSED / FAILED with the seed), no warnings, and
// the Coverage report's counts of its cover points equal to the counts of the vectors made here; the refusals.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomVectors } from '../core/testbench-random.js';
import { generateTestbench } from '../core/testbench.js';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { startCoverage, coverageReport } from '../core/coverage.js';

const bus = (name, width, dir = 'in', kind = 'slv') => ({ name, dir, width, kind, left: width - 1, right: 0, desc: true, bus: true });
const PORTS = [{ name: 'clk', dir: 'in', width: 1, kind: 'sl' }, bus('op', 2), bus('a', 8), bus('b', 8), bus('y', 8, 'out')];
const INS = PORTS.filter(p => p.dir === 'in' && p.name !== 'clk');
const DUT = {
  vhdl: { path: 'alu.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity alu is port (clk : in std_logic; op : in std_logic_vector(1 downto 0); a, b : in std_logic_vector(7 downto 0); y : out std_logic_vector(7 downto 0)); end alu;
architecture rtl of alu is begin
  process (clk) begin
    if rising_edge(clk) then
      case op is
        when "00" => y <= std_logic_vector(unsigned(a) + unsigned(b));
        when "01" => y <= std_logic_vector(unsigned(a) - unsigned(b));
        when "10" => y <= a and b;
        when others => y <= a or b;
      end case;
    end if;
  end process;
end rtl;
` },
  verilog: { path: 'alu.v', lang: 'verilog', text: `module alu(input clk, input [1:0] op, input [7:0] a, input [7:0] b, output reg [7:0] y);
  always @(posedge clk)
    case (op)
      2'b00: y <= a + b;
      2'b01: y <= a - b;
      2'b10: y <= a & b;
      default: y <= a | b;
    endcase
endmodule
` },
};
const SPEC = { seed: 42, constraints: 'op dist {0 := 2, [1:3] :/ 2}; a inside {[0:15], 255}; b != 0;', sequences: [{ name: 'small', count: 6, constraints: 'b < 4;' }, { name: 'any', count: 10 }] };
const num = (bits) => parseInt(bits, 2);
// the ALU's outputs, as the reference here computes them; `wrong`: the vectors whose expected value is made wrong
const expected = (vectors, wrong = []) => vectors.map((v, k) => {
  const op = num(v.in.op), a = num(v.in.a), b = num(v.in.b);
  const y = ([a + b, a - b, a & b, a | b][op] & 255) ^ (wrong.includes(k) ? 1 : 0);
  return { y: y.toString(2).padStart(8, '0') };
});
function run(lang, wrong) {
  const { vectors, random } = randomVectors(INS, SPEC, lang);
  const exp = expected(vectors, wrong);
  const text = generateTestbench({ name: 'tb_alu', lang, uut: { name: 'alu', params: [] }, ports: PORTS, clock: { port: 'clk', periodNs: 20 }, reset: null, vectors: vectors.map((v, k) => ({ ...v, exp: exp[k] })), random });
  const files = [DUT[lang], { path: `tb_alu.${lang === 'vhdl' ? 'vhd' : 'v'}`, lang, text }];
  const lib = compile(files), design = elaborate(lib, 'tb_alu');
  assert.deepEqual([...lib.errors, ...design.diags].map(d => `${d.severity}: ${d.message}`), []);   // (no errors, no warnings)
  const sim = new Simulator(design, {});
  startCoverage(sim);
  sim.run();
  return { vectors, random, text, log: sim.log.filter(l => l.kind !== 'note' || !/^simulation finished/.test(l.text)).map(l => `${l.kind}: ${l.text}`), report: coverageReport(sim, files) };
}

test('#8689 constrained vectors: every constraint met in each sequence; the same seed the same vectors; each sequence its own', () => {
  const { vectors, random } = randomVectors(INS, SPEC);
  assert.equal(vectors.length, 16);
  vectors.forEach((v, k) => {
    const op = num(v.in.op), a = num(v.in.a), b = num(v.in.b);
    assert.ok(op <= 3 && (a <= 15 || a === 255) && b !== 0, `${k}`);
    if (k < 6) assert.ok(b < 4, `${k}`);
  });
  assert.ok(vectors.slice(6).some(v => num(v.in.b) >= 4));
  assert.deepEqual(random.phases, [{ name: 'small', from: 0, count: 6, constraints: 'b < 4;' }, { name: 'any', from: 6, count: 10, constraints: '' }]);
  assert.deepEqual(random.bins.map(b => [b.name, b.port, b.lo, b.hi]), [['op_0', 'op', 0n, 0n], ['op_1_to_3', 'op', 1n, 3n], ['a_0_to_15', 'a', 0n, 15n], ['a_255', 'a', 255n, 255n]]);
  assert.equal(random.constraints, 'op dist {0 := 2, [1:3] :/ 2}; a inside {[0:15], 255}; b != 0;');
  assert.deepEqual([random.seed, random.solved], [42, 'exact']);
  assert.deepEqual(randomVectors(INS, SPEC).vectors, vectors);
  assert.notDeepEqual(randomVectors(INS, { ...SPEC, seed: 43 }).vectors, vectors);
  // (the second sequence changed: the first's vectors as they were)
  const changed = randomVectors(INS, { ...SPEC, sequences: [SPEC.sequences[0], { name: 'any', count: 10, constraints: 'a == 3;' }] }).vectors;
  assert.deepEqual(changed.slice(0, 6), vectors.slice(0, 6));
  assert.ok(changed.slice(6).every(v => num(v.in.a) === 3));
  // (no sequences: one, random, of count; VHDL's names whatever their case; a signed input's values in two's complement)
  const one = randomVectors([bus('S', 4, 'in', 'signed')], { seed: 1, count: 20, constraints: 's inside {[-8:-5]};' });
  assert.deepEqual([one.random.constraints, one.random.phases], ['s inside {[-8:-5]};', [{ name: 'random', from: 0, count: 20, constraints: '' }]]);
  assert.deepEqual(one.random.bins.map(b => b.name), ['S_m8_to_m5']);
  assert.ok(one.vectors.every(v => ['1000', '1001', '1010', '1011'].includes(v.in.S)));
  assert.throws(() => randomVectors([bus('S', 4)], { constraints: 's < 3;' }, 'verilog'), { message: "constraint: unknown variable 's' in \"s < 3;\"" });
});

test('#8689 the bench in VHDL and in Verilog: TEST PASSED with the seed, the same vectors and messages in both', () => {
  for (const lang of ['vhdl', 'verilog']) {
    const r = run(lang, []);
    assert.deepEqual(r.log, [`${lang === 'vhdl' ? 'note' : 'print'}: TEST PASSED: 16 vector(s) (seed 42)`], lang);
    const c = lang === 'vhdl' ? '--' : '//';
    assert.ok(r.text.includes([`${c} Constrained-random stimulus, seed 42: the same seed gives the same vectors.`,
      `${c} Constraints: op dist {0 := 2, [1:3] :/ 2}; a inside {[0:15], 255}; b != 0;`,
      `${c} Sequence small: vectors 0 to 5, b < 4;`, `${c} Sequence any: vectors 6 to 15`].join('\n')), r.text);
  }
});

test('#8689 a mismatch: the first reported with its vector, its cycle and the seed, the others counted, TEST FAILED with the seed', () => {
  const v = run('vhdl', [7, 9]), w = run('verilog', [7, 9]);
  const x = v.vectors[7].in, y = expected(v.vectors)[7].y, bad = (num(y) ^ 1).toString(2).padStart(8, '0');
  // (no reset: the bench waits for the clock's first falling edge, then vector k is checked at the (k + 2)th)
  const first = `first mismatch: vector 7 (cycle 9, seed 42): op=${x.op} a=${x.a} b=${x.b} -> expected ${bad}, got ${y}`;
  assert.deepEqual(v.log, [`error: ${first}`, 'error: TEST FAILED: 2 of 16 vector(s) wrong (seed 42)']);
  assert.deepEqual(w.log, [`print: ${first}`, 'print: TEST FAILED: 2 of 16 vector(s) wrong (seed 42)']);
  // (combinational: the vector and the seed, no cycle)
  const { vectors, random } = randomVectors([bus('a', 2)], { seed: 3, count: 4 });
  const ports = [bus('a', 2), bus('q', 2, 'out')];
  const text = generateTestbench({ name: 'tb_buf', lang: 'verilog', uut: { name: 'buf2', params: [] }, ports, vectors: vectors.map(v => ({ ...v, exp: { q: '11' } })), random });
  const files = [{ path: 'buf2.v', lang: 'verilog', text: 'module buf2(input [1:0] a, output [1:0] q); assign q = a; endmodule\n' }, { path: 'tb_buf.v', lang: 'verilog', text }];
  const sim = new Simulator(elaborate(compile(files), 'tb_buf'), {});
  sim.run();
  const firstBad = vectors.findIndex(v => v.in.a !== '11');
  assert.equal(sim.log[0].text, `first mismatch: vector ${firstBad} (seed 3): a=${vectors[firstBad].in.a} -> expected 11, got ${vectors[firstBad].in.a}`);
});

test('#8689 the cover points: each bin and each sequence counted by the Coverage report as the vectors hold them, in VHDL and in Verilog', () => {
  const { vectors } = randomVectors(INS, SPEC);
  // (the counts made here: each bin's vectors, each sequence's)
  const by = (f) => vectors.filter(f).length;
  const want = [['op_0', by(v => num(v.in.op) === 0)], ['op_1_to_3', by(v => num(v.in.op) >= 1)], ['a_0_to_15', by(v => num(v.in.a) <= 15)],
    ['a_255', by(v => num(v.in.a) === 255)], ['sequence_small', 6], ['sequence_any', 10]];
  for (const lang of ['vhdl', 'verilog']) {
    const { report } = run(lang, []);
    assert.deepEqual(report.units[0].points.map(p => [p.name, p.count]), want, lang);
    assert.deepEqual(report.warnings, want.filter(([, n]) => !n).map(([nm]) => `cover point ${nm} (tb_alu.${lang === 'vhdl' ? 'vhd' : 'v'} line ${report.units[0].points.find(p => p.name === nm).line}) was never reached in tb_alu`));
  }
});

test('#8689 constrained stimulus\'s refusals', () => {
  const err = (inputs, spec) => { try { randomVectors(inputs, spec); } catch (e) { return e.message; } return 'no error'; };
  assert.equal(err([{ ...bus('d', 4), dir: 'inout' }], {}), 'constrained stimulus: the bidirectional port(s) d are not driven at random');
  assert.equal(err(INS, { sequences: [{ name: '1st', count: 2 }] }), "sequence 1: '1st' is not a name (a letter, then letters, digits and _)");
  assert.equal(err(INS, { sequences: [{ name: 'p', count: 0 }] }), 'sequence p: its count must be at least 1');
  assert.equal(err(INS, { sequences: [{ name: 'p', count: 2 }, { name: 'P', count: 2 }] }), 'sequence P: two sequences of one name');
  assert.equal(err(INS, { sequences: [{ name: 'p', count: 4000 }, { name: 'q', count: 97 }] }), 'constrained stimulus: 4097 vectors, more than 4096');
  assert.equal(err(INS, { constraints: 'a <;' }), "constraint: column 4: expected a value, found ';'");
  assert.equal(err(INS, { sequences: [{ name: 'p', count: 2, constraints: 'b > 300;' }] }), 'sequence p: constraint: b: "b > 300;" cannot all be met');
  assert.equal(err(INS, { sequences: [{ name: 'p', count: 2, constraints: 'b ==' }] }), 'sequence p: constraint: column 5: expected a value, found the end');
});
