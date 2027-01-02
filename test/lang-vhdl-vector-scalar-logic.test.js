// VHDL-2008's logical operators of a vector and a single std_logic, `v and en` (#11964): the single one beside each element, not beside the
// last alone. The values are GHDL 6.1.0's (--std=08).
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { hdlCheck } from '../core/hdl-check.js';
import { runCells } from './diff-synth.js';

const USE = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;';
const OPS = ['and', 'or', 'xor', 'nand', 'nor', 'xnor'];
const run = (d, s) => {
  const text = `${USE}
entity tb is end;
architecture a of tb is ${d}
function im(x : std_logic_vector) return string is variable s : string(1 to x'length); variable k : integer := 1; begin
  for i in x'range loop s(k) := std_logic'image(x(i))(2); k := k + 1; end loop; return s; end;
function im(x : unsigned) return string is begin return im(std_logic_vector(x)); end;
function im(x : signed) return string is begin return im(std_logic_vector(x)); end;
function im(x : bit_vector) return string is begin return im(to_stdlogicvector(x)); end;
begin process begin wait for 1 ns; ${s} wait; end process; end;`;
  const r = simulate([{ path: 't.vhd', text, vhdl2008: true }], 'tb', { until: 1e5 });
  assert.deepEqual([...(r.errors ?? []), ...r.design.diags].map(x => x.message), []);
  assert.deepEqual(r.sim.log.filter(l => l.kind === 'warning').map(l => l.text), []);
  return r.sim.log.map(l => l.text.trim());
};
const values = (d, list) => run(d, list.map(e => `report im(${e});`).join(' '));
const V = `signal v : std_logic_vector(3 downto 0) := "0110"; signal u : unsigned(3 downto 0) := "1001"; signal a : signed(3 downto 0) := "1010"; signal en : std_logic := '1'; signal z : std_logic := 'Z';`;

for (const [type, one] of [['std_logic_vector', 'std_logic'], ['unsigned', 'std_logic'], ['signed', 'std_logic'], ['bit_vector', 'bit']]) {
  test(`#11964 the six operators of a ${type} and a ${one}, on either side`, () => {
    const at = e => `signal v : ${type}(3 downto 0) := "0110"; signal en : ${one} := '${e}';`, both = OPS.flatMap(o => [`v ${o} en`, `en ${o} v`]);
    const twice = l => l.flatMap(x => [x, x]);
    assert.deepEqual(values(at(1), both), twice(['0110', '1111', '1001', '1001', '0000', '0110']));
    assert.deepEqual(values(at(0), both), twice(['0000', '0110', '0110', '1111', '1001', '1001']));
    assert.deepEqual(values(at(1), OPS.map(o => `v ${o} '1'`)), ['0110', '1111', '1001', '1001', '0000', '0110']);
  });
}

test('#11964 in an expression: a not, a slice, a sum, a resize, a joining, an unknown', () => {
  assert.deepEqual(values(V, ['v and not en', 'not v and en', 'en and v and "0011"', 'v(2 downto 1) xor en', 'v and v(0)', 'v and z', 'v or z', '(u and en) + 1', '(a or en) + 1', 'resize(a and en, 6)', 'resize(u and en, 6)', '(v and en) & en', 'v(3 downto 3) and en']),
    ['0000', '1001', '0010', '00', '0000', '0XX0', 'X11X', '1010', '0000', '111010', '001001', '01101', '0']);
  assert.deepEqual(run(V, ['(v and en) = v', '(a or en) = -1', '(u and en) > 3', '(en and v) /= v'].map(c => `if ${c} then report "T"; else report "F"; end if;`).join(' ')), ['T', 'T', 'T', 'F']);
});

test('#11964 a slice whose bounds are known at run time only', () => {
  assert.deepEqual(values(`signal v : std_logic_vector(7 downto 0) := "01101001"; signal en : std_logic := '1'; signal n : integer := 5;`, OPS.flatMap(o => [`v(n downto 2) ${o} en`, `en ${o} v(n downto 2)`])),
    ['1010', '1010', '1111', '1111', '0101', '0101', '0101', '0101', '0000', '0000', '1010', '1010']);
});

test('#11964 the circuit gives the same, with no warning', async () => {
  const text = `${USE}
entity t is port (v : in std_logic_vector(3 downto 0); en : in std_logic; q, r, s, x, y, z : out std_logic_vector(3 downto 0); w : out signed(5 downto 0)); end;
architecture a of t is begin
  q <= v and en; r <= en or v; s <= v xor en; x <= en nand v; y <= v nor en; z <= en xnor v; w <= resize(signed(v) and en, 6);
end;`, lines = [];
  const syn = await synthesizeOpen(elaborate(compile([{ path: 't.vhd', lang: 'vhdl', text, vhdl2008: true }]), 't'), { run: yosysNode, onLine: l => lines.push(l) });
  assert.deepEqual(lines.filter(l => /warning/i.test(l)), []);
  const out = runCells(readYosysJson(syn.files[`${syn.top}.json`], { top: syn.top }), { clocks: [], sim: {}, stim: [{ v: 6n, en: 1n }, { v: 6n, en: 0n }, { v: 10n, en: 1n }], outs: ['q', 'r', 's', 'x', 'y', 'z', 'w'] });
  assert.deepEqual(out.map(o => ['q', 'r', 's', 'x', 'y', 'z', 'w'].map(n => o[n].v.toString(2).padStart(n === 'w' ? 6 : 4, '0')).join(' ')),
    ['0110 1111 1001 1001 0000 0110 000110', '0000 0110 0110 1111 1001 1001 000000', '1010 1111 0101 0101 0000 1010 111010']);
});

test('#11964 Check Syntax takes it in VHDL-2008, and says so in VHDL-93', () => {
  const text = `library ieee; use ieee.std_logic_1164.all;
entity t is port (v : in std_logic_vector(3 downto 0); en : in std_logic; q : out std_logic_vector(3 downto 0)); end;
architecture a of t is begin q <= v and en; end;`;
  const said = vhdl2008 => hdlCheck({ path: 't.vhd', sources: [{ path: 't.vhd', lang: 'vhdl', text, vhdl2008 }] }).diags.map(x => `${x.severity}: ${x.message}`);
  assert.deepEqual(said(true), []);
  assert.deepEqual(said(false), ["error: No 'and' takes a std_logic_vector and a std_logic: convert one of them to the type of the other. (VHDL-2008 accepts it)"]);
});

test("#12048 a single value that begins with a literal, ('1' and b) xnor v, is one bit beside each of the vector's", () => {
  const B = `signal b : std_logic := '1'; signal h : std_logic := '0'; signal v, r : std_logic_vector(2 downto 0) := "001"; signal u, w : unsigned(2 downto 0) := "001"; signal o : std_logic; signal bv, br : bit_vector(2 downto 0) := "001"; signal bb : bit := '1';`;
  const into = [["r <= ('1' and b) xnor v;", 'im(r)', '001'], ["r <= (not ('1' and b)) or v;", 'im(r)', '001'], ["r <= (not '1') xnor v;", 'im(r)', '110'], ["r <= (b and '1') and v;", 'im(r)', '001'], ["r <= v xnor ('1' and b);", 'im(r)', '001'],
    ["r <= v or (not '1');", 'im(r)', '001'], ["r <= '1' and v;", 'im(r)', '001'], ["r <= v xor '1';", 'im(r)', '110'], ["r <= ('1' and '0') xor v;", 'im(r)', '001'], ["r <= ('1' xor b) nor v;", 'im(r)', '110'], ["r <= (('1' and b) or h) xor v;", 'im(r)', '110'],
    ["r <= ('1' and b) xor (v xor ('0' or b));", 'im(r)', '001'], ["r <= '1' xor b xor v;", 'im(r)', '001'], ["r <= (not '0') & \"01\";", 'im(r)', '101'], ["w <= ('1' and b) xnor u;", 'im(w)', '001'], ["w <= u xor (not '1');", 'im(w)', '001'],
    ["br <= ('1' and bb) xnor bv;", 'im(br)', '001'], ["o <= '1' and b;", "std_logic'image(o)", "'1'"]];
  assert.deepEqual(run(B, into.map(([s, x]) => `${s} wait for 1 ns; report ${x};`).join(' ')), into.map(x => x[2]));
});

test('#12048 the circuit gives the same, with no warning', async () => {
  const text = `${USE}
entity t is port (v : in std_logic_vector(2 downto 0); b : in std_logic; q, r, s : out std_logic_vector(2 downto 0)); end;
architecture a of t is begin q <= ('1' and b) xnor v; r <= (not ('1' and b)) or v; s <= (not '1') xnor v; end;`, lines = [], src = [{ path: 't.vhd', lang: 'vhdl', text, vhdl2008: true }];
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources: src, lint: false }).diags.map(x => x.message), []);
  const syn = await synthesizeOpen(elaborate(compile(src), 't'), { run: yosysNode, onLine: l => lines.push(l) });
  assert.deepEqual(lines.filter(l => /warning/i.test(l)), []);
  const out = runCells(readYosysJson(syn.files[`${syn.top}.json`], { top: syn.top }), { clocks: [], sim: {}, stim: [{ v: 1n, b: 1n }, { v: 1n, b: 0n }], outs: ['q', 'r', 's'] });
  assert.deepEqual(out.map(o => ['q', 'r', 's'].map(n => o[n].v.toString(2).padStart(3, '0')).join(' ')), ['001 001 110', '110 111 110']);
});
