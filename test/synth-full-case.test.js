// A case with every value an expression can have, as plain numbers or sized, in Verilog and in VHDL (#11900): the circuit, no latch, and what
// is written as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toVerilog } from '../core/synth-verilog.js';
import { designOf } from './compiled-diff.js';
import { diffSynth } from './diff-synth.js';

const V = ['c[7:4]', "4'd0", 'c[3:0]', "4'd9"];
const design = (sel, choices, { dflt = '', values = V } = {}) => [{ path: 't.sv', lang: 'verilog', text: `module t(input [7:0] c, output reg [3:0] q, output reg r);
  wire [1:0] s = c[1:0], m = c[3:2]; wire a = c[4], b = c[5];
  reg [3:0] v;
  always @(*) begin
    case (${sel}) ${choices.split(' ').map((x, i) => `${x}: v = ${values[i % 4]};`).join(' ')} ${dflt} endcase
    q = v; r = v[0] ^ a;
  end
endmodule
` }];
const run = sources => diffSynth({ name: 't', sources, top: 't', sim: { cycles: 200 }, seed: 1 });
const label = sources => toVerilog(designOf(sources, 't')).text.match(/case \((.*)\)\n/)[1];

const FULL = [
  ['a == b', '0 1'], ['!a', '1 0'], ['^s', '0 1'], ['a && b', '0 1'], ['s < m', '0 1'],
  ['s & m', '0 1 2 3'], ['s ^ m', '3 2 1 0'], ['s >> a', "0 1 2'd2 3"], ['a ? s : m', '0 1 2 3'],
  ['$signed(s) & $signed(m)', '0 1 -1 -2'], ['~$signed(s)', '-2 -1 0 1'], ['$signed(s) | $signed(m)', "0 1 2 2'd3"],
];
for (const [sel, choices] of FULL) {
  test(`#11900 case (${sel}) with ${choices}: the right circuit, no warning`, async () => {
    const r = await run(design(sel, choices));
    assert.equal(r.status, 'pass', r.reason);
    assert.deepEqual(r.warnings, []);
  });
}

// Yosys takes an operation on a part of a signal, written 2'(c >> 0), at 8 bits
const SIZED = "2'd0 2'd1 2'd2 2'd3";
const PARTS = [
  ['c[1:0] & c[3:2]', SIZED], ['{c[1:0] ^ c[3:2]}', SIZED], ["2'(c[1:0] | c[3:2])", SIZED], ['c[1:0] & c[3:2]', SIZED, 'default: ;'],
  ['$signed(c[1:0]) & $signed(c[3:2])', "2'sd0 2'sd1 -2'sd1 -2'sd2"], ['c[3:2] >> a', '0 1 2 3'],
];
for (const [sel, choices, dflt] of PARTS) {
  test(`#11900 case (${sel}) with ${choices} ${dflt ?? ''}: the right circuit, no warning`, async () => {
    const r = await run(design(sel, choices, { dflt }));
    assert.equal(r.status, 'pass', r.reason);
    assert.deepEqual(r.warnings, []);
  });
}

test('#11900 casez with every value by its wildcards', async () => {
  const [src] = design('c[1:0] & c[3:2]', "2'b0? 2'b1?");
  const r = await run([{ ...src, text: src.text.replace('case (', 'casez (') }]);
  assert.equal(r.status, 'pass', r.reason);
  assert.deepEqual(r.warnings, []);
});

for (const others of ['', 'when others => null;']) {
  test(`#11900 VHDL, an and of two vectors, every value ${others ? 'and others => null' : 'and no others'}`, async () => {
    const r = await run([{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.numeric_bit.all;
entity t is port (c : in unsigned(7 downto 0); q : out unsigned(3 downto 0)); end;
architecture a of t is subtype two is unsigned(1 downto 0); begin
  process (all) variable v : unsigned(3 downto 0); begin
    case two'(c(1 downto 0) and c(3 downto 2)) is
      when "00" => v := c(7 downto 4); when "01" => v := c(3 downto 0); when "10" => v := x"9"; when "11" => v := x"0"; ${others}
    end case;
    q <= v;
  end process;
end;
` }]);
    assert.equal(r.status, 'pass', r.reason);
    assert.deepEqual(r.warnings, []);
  });
}

test('#11900 a choice that the expression never has is left out, one given twice is the first', async () => {
  for (const choices of ['0 1 2 -1', '1 0 0 1']) {
    const r = await run(design('a == b', choices));
    assert.equal(r.status, 'pass', r.reason);
    assert.deepEqual(r.warnings, []);
  }
});

test('#11900 a value left out is a latch still, and says so', async () => {
  const r = await run(design('s & m', '0 1 2', { values: ['c[7:4]', 'c[3:0]', 'c[5:2]'] }));
  assert.equal(r.status, 'pass', r.reason);
  assert.equal(r.warnings.length, 1);
  assert.match(r.warnings[0], /^Warning: Latch inferred for signal/);
});

test('#11900 only such a case is written in a cast of its own', () => {
  assert.match(label(design('s & m', '0 1 2 3')), /^2'\(/);
  assert.match(label(design('s', '0 1 2 3')), /^32'\(s\)$/);                                 // a signal: Yosys sees its values
  assert.match(label(design('{a, b}', '0 1 2 3')), /^32'\(/);
  assert.doesNotMatch(label(design('s & m', '0 1 2')), /^2'\(/);                             // not every value
  assert.doesNotMatch(label(design('s + m', '0 1 2 3')), /^2'\(/);                           // it leaves its width (#11881)
});
