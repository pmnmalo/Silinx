// A VHDL function whose returned values have different lengths (#10517; IEEE 1076-1993 7.3.3, 3.2.1): each result has its own, where it had the
// first argument's and lost its bits; the arguments constants or signals; in the simulation and in the circuit. The expected values are GHDL's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { toBin } from '../core/values.js';
import { hdlCheck } from '../core/hdl-check.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { runCells } from './diff-synth.js';

const LIB = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\n';
const two = (name, params, cond = 'b', type = 'std_logic_vector') => `function ${name}(${params}) return ${type} is begin if ${cond} then return "01"; end if; return "1000"; end;\n`;
const FUNCTIONS = two('f', 'b : boolean') + two('g', 'k : integer', 'k = 2') + two('l', 's : std_logic', "s = '1'") + two('h', 'v : std_logic_vector; b : boolean') +
  two('un', 'v : unsigned; b : boolean', 'b', 'unsigned') +
  `function sg(b : boolean) return signed is begin if b then return "11"; else return "1000"; end if; end;
function len(v : std_logic_vector) return integer is begin return v'length; end;
function rev(v : std_logic_vector) return std_logic_vector is variable r : std_logic_vector(v'reverse_range); begin for i in v'range loop r(i) := v(i); end loop; return r; end;
function pad(v : std_logic_vector) return std_logic_vector is begin if v'length = 4 then return v; else return "00" & v; end if; end;
function longer(p, q : std_logic_vector) return std_logic_vector is begin if p'length >= q'length then return p; end if; return q; end;
function first(v : std_logic_vector) return std_logic_vector is begin for i in v'range loop if v(i) = '1' then return "10"; end if; end loop; return v; end;
function three(v : std_logic_vector) return std_logic_vector is begin if v = "0000" then return "1001"; elsif v = "0001" then return "011"; end if; return "1"; end;
constant k1 : std_logic_vector := f(true);
constant k2 : std_logic_vector := f(false);
constant k4 : std_logic_vector(3 downto 0) := f(false);
function part(v : std_logic_vector; b : boolean) return std_logic_vector is begin if b then return v(1 downto 0); end if; return v; end;
function whole(v : std_logic_vector) return std_logic_vector is begin return part(v, false); end;
function chosen(v : std_logic_vector) return std_logic_vector is begin return h(v, v(0) = '1'); end;
`;
const wide = e => `std_logic_vector(resize(unsigned(${e}), 8))`, int = e => `std_logic_vector(to_unsigned(${e}, 8))`, is = e => `x"01" when ${e} else x"00"`;

// [the output, its value with a = "0000", with a = "0001"]
const LOST = [   // (wrong before, most with no message)
  ['"000000" & f(true)', 1, 1], ['"0000" & f(false)', 8, 8], [is('f(false) = "1000"'), 1, 1], [is('f(true) = "0001"'), 0, 0], [wide('f(false)'), 8, 8],
  [int('to_integer(unsigned(f(false)))'), 8, 8], ['"0000" & l(\'0\')', 8, 8], ['"0000" & h("111", false)', 8, 8], ['"0000" & k2', 8, 8], ['"0000" & k4', 8, 8],
  [int("k1'length * 16 + k2'length"), 36, 36], [int("k1'left * 16 + k2'right"), 3, 3], [int('len(h(a, true)) * 16 + len(h(a, false))'), 36, 36], [wide('g(2)'), 1, 1],
  // (the arguments signals)
  [wide("f(a(0) = '1')"), 8, 1], [is("f(a(0) = '1') = \"1000\""), 1, 0], [wide("l(a(0))"), 8, 1], [wide('g(to_integer(unsigned(a)) + 1)'), 8, 1], [int("len(h(a, a(0) = '1'))"), 4, 2],
  [wide("h(a, a(0) = '1') & \"0000\""), 128, 16],
  [wide("rev(h(a, a(0) = '1'))"), 1, 2], [wide('first(a)'), 0, 2], [wide('three(a)'), 9, 3],
  // (signed, and a rotation: of its own length)
  ["std_logic_vector(resize(sg(true), 8))", 255, 255], ["std_logic_vector(resize(sg(a(0) = '1'), 8))", 248, 255], [wide("rotate_left(un(unsigned(a), a(0) = '1'), 1)"), 1, 2],
  [wide("rotate_right(unsigned(h(a, a(0) = '1')), 1)"), 4, 2], ['"0000" & longer("01", "1000")', 8, 8],
];
const MADE = [   // (rotated, what is made of such a result: a sum, a concatenation, the result of a function that returns it)
  ["rotate_left(unsigned(part(a, false)) + 1, 1)", 2, 4], ['rotate_left(unsigned(whole(a)), 1)', 0, 2], ["rotate_left(unsigned(part(a, a(0) = '1')) + 1, 1)", 2, 1],
  ["rotate_right(unsigned(h(a, a(0) = '1') & '1'), 1)", 24, 5], ["rotate_right(unsigned(chosen(a)), 1)", 4, 2], ["rotate_left(unsigned(not h(a, a(0) = '1')), 1)", 14, 1],
].map(([e, ...w]) => [wide(e), ...w]);
const KEPT = [   // (right before: the first argument as long as the result, or the only one returned)
  ['"0000" & h(a, false)', 8, 8], ['"0000" & (h(a, false) and "1100")', 8, 8], ['"0000" & (not h(a, false))', 7, 7], ['"0000" & std_logic_vector(un(unsigned(a), false) + unsigned(a))', 8, 9],
  ['"0000" & std_logic_vector(rotate_left(un(unsigned(a), false), 1))', 1, 1], ['"0000" & std_logic_vector(un(unsigned(a), false) ror 1)', 4, 4],
  ['"0000" & std_logic_vector(shift_right(un(unsigned(a), false), 1))', 4, 4], ['std_logic_vector(un(unsigned(a), false) * 3)', 24, 24],
  ['"0000" & pad(a)', 0, 1], ['"0000" & std_logic_vector(rotate_left(unsigned(pad(a)), 1))', 0, 2], ['"0000" & std_logic_vector(rotate_right(unsigned(longer(a, "01")), 1))', 0, 8],
  ['"0000" & (longer(a, "1") or "1000")', 8, 9], ['h(a, false) & a', 128, 129], [is('un(unsigned(a), false) > 7'), 1, 1],
];
const design = cases => [{ path: 't.vhd', lang: 'vhdl', text: `${LIB}entity t is port (a : in std_logic_vector(3 downto 0); ${cases.map((_, i) => `y${i} : out std_logic_vector(7 downto 0)`).join('; ')}); end;
architecture r of t is
${FUNCTIONS}begin
${cases.map(([e], i) => `y${i} <= ${e};`).join('\n')}
end;` }];

for (const [what, cases] of [['a value of its own length, where its bits were lost', LOST], ['a rotation of what is made of one', MADE], ['what was right stays right', KEPT]]) {
  const sources = design(cases), outs = cases.map((_, i) => `y${i}`), want = [1, 2].map(k => cases.map(c => `${c[0]}: ${c[k]}`));
  test(`#10517 the simulation: ${what}; no warnings`, () => {
    assert.deepEqual(hdlCheck({ path: 't.vhd', sources, lint: false }).diags.map(d => `${d.line} ${d.severity}: ${d.message}`), []);
    const ports = ['a', ...outs], tb = { path: 'b.vhd', lang: 'vhdl', text: `${LIB}entity tb is end;\narchitecture q of tb is signal a : std_logic_vector(3 downto 0) := "0000"; signal ${outs.join(', ')} : std_logic_vector(7 downto 0);
begin u : entity work.t port map (${ports.join(', ')}); a <= "0001" after 10 ns; end;` };
    const d = elaborate(compile([...sources, tb]), 'tb'), sim = new Simulator(d);
    assert.deepEqual(d.diags.map(x => x.message), []);
    const got = [5000, 15000].map(at => { sim.run(at); return outs.map((y, i) => `${cases[i][0]}: ${parseInt(toBin(d.signals.find(s => s.name === y).val), 2)}`); });
    assert.deepEqual(got, want);
  });
  test(`#10517 the circuit: ${what}; no warnings`, { timeout: 300000 }, async () => {
    const r = await synthesizeOpen(elaborate(compile(sources), 't'), { family: 'spartan3e', run: yosysNode });
    assert.deepEqual(r.warnings, []);
    const got = runCells(readYosysJson(r.files[`${r.top}.json`], { top: r.top }), { clocks: [], sim: {}, stim: [{ a: 0n }, { a: 1n }], outs });
    assert.deepEqual(got.map(o => outs.map((y, i) => `${cases[i][0]}: ${o[y].x ? 'x' : o[y].v}`)), want);
  });
}

test('#10517 a target of a length that no result has: the warning of a width mismatch, as before; none for one of them', () => {
  const said = (target, e) => hdlCheck({ path: 't.vhd', lint: false, sources: [{ path: 't.vhd', lang: 'vhdl', text: `${LIB}entity t is port (a : in std_logic_vector(3 downto 0); y : out std_logic_vector(7 downto 0)); end;
architecture r of t is
${FUNCTIONS}begin
y(${target} downto 0) <= ${e};
end;` }] }).diags.map(d => `${d.severity}: ${d.message}`);
  assert.deepEqual([7, 3, 1].map(n => said(n, 'h(a, true)')), [[`warning: width mismatch: target is 8 bits, value is 2 bits`], [`warning: width mismatch: target is 4 bits, value is 2 bits`], []]);
  for (const e of ["h(a, a(0) = '1')", "f(a(0) = '1')"]) {
    assert.deepEqual([said(7, e), said(2, e)], [8, 3].map(w => [`warning: width mismatch: target is ${w} bits, value is 4 bits`]), e);
    assert.deepEqual([said(3, e), said(1, e)], [[], []], e);
  }
});

test('#10517 a function that calls itself keeps its turns\' lengths (#10695), no warnings', () => {
  const d = elaborate(compile(design([['"0000" & rec(a)', 0, 1]]).map(s => ({ ...s, text: s.text.replace('begin\ny0', 'function rec(v : std_logic_vector) return std_logic_vector is begin if v\'length = 1 then return v; end if; return rec(v(v\'high downto v\'low + 1)) & v(v\'low); end;\nbegin\ny0') }))), 't');
  assert.deepEqual(d.diags.map(x => x.message), []);
});
