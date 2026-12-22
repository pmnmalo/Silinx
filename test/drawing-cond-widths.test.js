// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The widths in the drawings' conditions: a bitwise operator on more than a bit written as itself in every notation
// (core/cond-notation.js, #9438), ~ and + on sized literals in the generated VHDL (core/asm-emit.js, #9439), a comparison
// in an xor read from VHDL (core/asm-trees.js, #9440). The machines simulated as drawings and as generated VHDL and
// Verilog, for every value of their inputs, against the truth worked out by hand here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fsmFromHdl, asmToFsm, generateFsm, normalizeFsm, parseCond, evalCond, validateFsm } from '../core/fsm.js';
import { asmFromHdl } from '../core/asm-from-hdl.js';
import { generate, validate as validateAsm } from '../core/asm.js';
import { petriToFsm } from '../core/petri-fsm.js';
import { newPetri } from '../core/petri.js';
import { NOTATION_IDS, showCond, showCondText } from '../core/expr-notation.js';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { runHdl, runModel } from './fsm-sim.js';

const W = { a: 1, b: 1, k: 4, m: 3 };
const widthOf = (n) => W[n];
const INPUTS = Object.entries(W).map(([name, width]) => ({ name, width }));
// every value of the inputs, twice each (the state follows the condition a clock later)
const ALL = Array.from({ length: 1 << 9 }, (_, v) => ({ a: v & 1, b: (v >> 1) & 1, k: (v >> 2) & 15, m: v >> 6 }));

/** A machine of two states, y in S1: S1 the state after a clock where the condition holds. */
const machine = (cond) => normalizeFsm({
  name: 'd', lang: 'vhdl', inputs: INPUTS, outputs: [{ name: 'y', width: 1, default: '0' }],
  states: [{ id: 's0', name: 'S0', outputs: {} }, { id: 's1', name: 'S1', outputs: { y: '1' } }], initial: 's0',
  transitions: [{ id: 't0', from: 's0', to: 's1', cond }, { id: 't1', from: 's0', to: 's0', cond: 'else' }, { id: 't2', from: 's1', to: 's1', cond }, { id: 't3', from: 's1', to: 's0', cond: 'else' }],
});
/** y at each of the vectors: whether truth held at the one before. */
const expected = (truth) => ALL.map((_, i) => (i && truth(ALL[i - 1]) ? '1' : '0'));
/** The messages of compiling and elaborating the HDL of d. */
const messages = (lang, text) => {
  const lib = compile([{ path: lang === 'vhdl' ? 'd.vhd' : 'd.v', text }]), d = elaborate(lib, 'd');
  return [...lib.errors, ...d.diags, ...designChecks(lib, d, { lint: true })].map((e) => `${e.severity}: ${e.message}`);
};
/** The machine as drawn and as generated, against the truth. */
function same(m, truth, what) {
  const want = expected(truth);
  const read = m.transitions.map((t) => t.cond).join(' ');
  const unused = INPUTS.filter((i) => !new RegExp(`\\b${i.name}\\b`).test(read)).map((i) => `warning: Input <${i.name}> is never used.`);
  // (its notes: a state that stays where no transition is true, as the source's says or not)
  assert.deepEqual(validateFsm(m).filter((d) => d.severity !== 'info'), [], what);
  assert.deepEqual(runModel(m, ALL), want, `${what}: the drawing`);
  for (const lang of ['vhdl', 'verilog']) {
    const g = generateFsm({ ...m, lang }, lang);
    assert.deepEqual(messages(lang, g.code), unused, `${what}: ${lang}`);
    assert.deepEqual(runHdl(g.code, lang, m, ALL), want, `${what}: ${lang}`);
  }
}

test('#9438 a bitwise operator on more than a bit keeps its sign in every notation; on a bit it is the notation\'s', () => {
  const cases = {
    "(k & 4'b0100) != 0": ["(k & 4'b0100) != 0", "(k & 4'b0100) != 0", "(k & 4'b0100) != 0", "(k & 4'b0100) /= 0", "(k & 4'b0100) != 0"],
    "~k == 4'b0011": ["~k == 4'b0011", "~k == 4'b0011", "~k == 4'b0011", "~k = 4'b0011", "~k == 4'b0011"],
    'k && !m': ['k.m̅', 'k./m', 'k ∧ ¬m', 'k and not m', 'k && !m'],
    'k | m[1:0]': ['k | m[1:0]', 'k | m[1:0]', 'k | m[1:0]', 'k | m[1:0]', 'k | m[1:0]'],
    'a & ~b | m[2]': ['a.b̅ + m[2]', 'a./b + m[2]', 'a ∧ ¬b ∨ m[2]', '(a and not b) or m[2]', '(a & ~b) | m[2]'],
    "(a & b) == 1'b1": ["(a.b) == 1'b1", "(a.b) == 1'b1", "(a ∧ b) == 1'b1", "(a and b) = 1'b1", "(a & b) == 1'b1"],
  };
  // (#9441: an AND in an XOR in parentheses)
  cases['(a && b) ^ m[0]'] = ['(a.b) ⊕ m[0]', '(a.b) ⊕ m[0]', '(a ∧ b) ⊕ m[0]', '(a and b) xor m[0]', '(a & b) ^ m[0]'];
  for (const [src, want] of Object.entries(cases)) assert.deepEqual(NOTATION_IDS.map((n) => showCond(parseCond(src).ast, n, widthOf).normalize('NFC')), want.map((x) => x.normalize('NFC')), src);
  // (no widths given: a signal is a bit, but in a comparison; a literal and a slice have theirs)
  assert.equal(showCondText("(k & 4'b0100) != 0 && a & b", 'slash'), "((k & 4'b0100) != 0).a.b");
  assert.equal(showCondText('m[1:0] & a', 'slash'), 'm[1:0] & a');
});

test('#9438 any condition on signals of 1, 3 and 4 bits written in each notation reads back with the same truth table (600 at random)', () => {
  let s = 9438;
  const r = (n) => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s % n; };
  const LITS = [[4n, 4], [1n, 1], [5n, 3], [0n, null], [2n, null]];
  const make = (d) => {
    const c = d > 3 ? r(4) : r(16);
    if (c < 2) return { k: 'id', name: Object.keys(W)[r(4)] };
    if (c === 2) return r(2) ? { k: 'sel', name: 'k', hi: 2, lo: 1 } : { k: 'sel', name: 'm', hi: 1, lo: 1 };
    if (c === 3) { const [v, w] = LITS[r(5)]; return { k: 'lit', v, w, base: w ? 'b' : 'd' }; }
    if (c < 7) return { k: 'un', op: ['!', '~', '~'][c - 4], a: make(d + 1) };
    const op = ['&&', '||', '&', '|', '^', '==', '!=', '<', '+'][c - 7];
    return { k: 'bin', op, a: make(d + 1), b: make(d + 1) };
  };
  const envs = ALL.map((v) => Object.fromEntries(Object.entries(v).map(([n, x]) => [n, BigInt(x)])));
  const truth = (ast) => envs.map((e) => (evalCond(ast, e, widthOf) ? 1 : 0)).join('');
  // (a '+' alone is an OR in a condition: written only in a comparison, where it adds)
  const adds = (x, cmp = false) => x.k === 'bin' ? (x.op === '+' && !cmp) || [x.a, x.b].some((y) => adds(y, ['==', '!=', '<'].includes(x.op) || (cmp && x.op === '+'))) : x.k === 'un' && adds(x.a, false);
  let n = 0;
  while (n < 600) {
    const ast = make(0);
    if (adds(ast)) continue;
    n++;
    const want = truth(ast);
    for (const id of NOTATION_IDS) {
      const text = showCond(ast, id, widthOf), p = parseCond(text);
      if (/\d\.\d/.test(text.replaceAll('\u0305', ''))) continue;   // (two literals: 1.0, a number)
      assert.equal(p.error, undefined, text);
      assert.equal(truth(p.ast), want, `${id}: ${text}`);
    }
  }
});

const VERILOG = (cond) => `module d(input clk, input rst, input a, input b, input [3:0] k, input [2:0] m, output reg y);
  localparam S0 = 1'b0, S1 = 1'b1;
  reg state, next;
  always @(posedge clk or posedge rst) if (rst) state <= S0; else state <= next;
  always @* begin
    next = state; y = 1'b0;
    case (state)
      S0: if (${cond}) next = S1; else next = S0;
      S1: begin y = 1'b1; if (${cond}) next = S1; else next = S0; end
    endcase
  end
endmodule
`;
const VHDL = (cond) => `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity d is port (clk, rst, a, b : in std_logic; k : in std_logic_vector(3 downto 0); m : in std_logic_vector(2 downto 0); y : out std_logic); end entity;
architecture rtl of d is
  type state_t is (S0, S1); signal state, nxt : state_t;
begin
  process (clk, rst) begin if rst = '1' then state <= S0; elsif rising_edge(clk) then state <= nxt; end if; end process;
  process (state, a, b, k, m) begin
    nxt <= state; y <= '0';
    case state is
      when S0 => if ${cond} then nxt <= S1; else nxt <= S0; end if;
      when S1 => y <= '1'; if ${cond} then nxt <= S1; else nxt <= S0; end if;
    end case;
  end process;
end architecture;
`;

test('#9438 an HDL module, a chart and a Petri net converted in each notation: a condition on vectors holds as before', () => {
  for (const [cond, truth] of [["(k & 4'b0100) != 0", (v) => (v.k & 4) !== 0], ["~k == 4'b0011", (v) => v.k === 12], ['k && !m', (v) => v.k !== 0 && v.m === 0]]) {
    assert.deepEqual(runHdl(VERILOG(cond), 'verilog', machine('a'), ALL), expected(truth), `${cond}: the source`);
    for (const notation of NOTATION_IDS) {
      same(fsmFromHdl(VERILOG(cond), { path: 'd.v', notation }).model, truth, `${notation}: ${cond}`);
      const { model } = asmFromHdl(VERILOG(cond), { path: 'd.v', notation });
      assert.deepEqual(validateAsm(model), []);
      same(asmToFsm(model, { notation }), truth, `${notation}: ${cond}, by its chart`);
    }
    const net = { ...newPetri('d'), inputs: INPUTS, outputs: [], places: [{ id: 'p0', name: 'P0', tokens: 1, x: 0, y: 0 }, { id: 'p1', name: 'P1', tokens: 0, x: 0, y: 0 }],
      transitions: [{ id: 't0', name: 'T0', guard: cond, x: 0, y: 0 }], arcs: [{ id: 'a0', from: 'p0', to: 't0' }, { id: 'a1', from: 't0', to: 'p1' }] };
    for (const notation of NOTATION_IDS) {
      const go = petriToFsm(net, { notation }).fsm.transitions.find((t) => t.from !== t.to);
      for (const v of ALL) assert.equal(evalCond(parseCond(go.cond).ast, Object.fromEntries(Object.entries(v).map(([n, x]) => [n, BigInt(x)])), widthOf), truth(v), `${notation}: ${go.cond}`);
    }
  }
});

test('#9439 the generated VHDL: ~ of a sized literal and the sum of two at the width of their context, as the Verilog', () => {
  const cases = [
    ["(k & ~2'd1) == 0", (v) => (v.k & 14) === 0], ["(m | ~1'b1) == 3'd6", (v) => (v.m | 6) === 6], ["k == ~2'd1", (v) => v.k === 14], ["~4'd1 == k", (v) => v.k === 14],
    ["k == 4'd9 + 4'd9", (v) => v.k === 2], ["k == 2'd3 + 2'd3", (v) => v.k === 6], ["m == 3'd2 - 3'd4", (v) => v.m === 6], ["k == 9 + 2", (v) => v.k === 11],
    ["k == (4'd9 + 4'd9 | 4'd1)", (v) => v.k === 3], ["(k ^ ~(2'd1 + 2'd2)) == 4'd0", (v) => v.k === 12],
  ];
  for (const [cond, truth] of cases) same(machine(cond), truth, cond);
  // an ASM chart's decision too
  const chart = asmFromHdl(VERILOG("k == ~2'd1"), { path: 'd.v' }).model;
  for (const lang of ['vhdl', 'verilog']) {
    const { code } = generate({ ...chart, lang }, lang);
    assert.deepEqual(messages(lang, code), ['a', 'b', 'm'].map((n) => `warning: Input <${n}> is never used.`), lang);
    assert.deepEqual(runHdl(code, lang, machine('a'), ALL), expected((v) => v.k === 14), `the chart: ${lang}`);
  }
});

test('#9440 a comparison in an xor, an and, an or read from VHDL keeps its width', () => {
  const cases = [
    [`((not m) = "000") xor (a = '1')`, (v) => (v.m === 7) !== (v.a === 1)],
    [`((not k) = "0011") xor ((not m) = "001")`, (v) => (v.k === 12) !== (v.m === 6)],
    [`(unsigned(m) + 1 = 0) xor (b = '1')`, (v) => (v.m === 7) !== (v.b === 1)],
    [`(((not m) = "000") xor (a = '1')) or (b = '1')`, (v) => (v.m === 7) !== (v.a === 1) || v.b === 1],
  ];
  for (const [cond, truth] of cases) {
    assert.deepEqual(runHdl(VHDL(cond), 'vhdl', machine('a'), ALL), expected(truth), `${cond}: the source`);
    for (const notation of [null, ...NOTATION_IDS]) same(fsmFromHdl(VHDL(cond), { path: 'd.vhd', notation }).model, truth, `${notation}: ${cond}`);
  }
});
