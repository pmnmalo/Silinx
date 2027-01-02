// An overloaded function called with a value of a subtype (#12084): a subtype's values are of its base type (IEEE 1076-1993, 4.2 and 10.5), so the
// function is the one for that type, whichever is declared last. The values are GHDL 6.1.0's (--std=93 and --std=08).
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { runCells } from './diff-synth.js';

const USE = 'library ieee; use ieee.std_logic_1164.all;';
const TYPES = `type e is (p, q, w); subtype s is e range p to q; subtype s2 is s; type e2 is (h0, h1); type arr is array (0 to 1) of s; type rec is record z : s; end record;
type m is array (natural range <>) of bit_vector(1 downto 0); subtype m2 is m(0 to 1); subtype m3 is m2; type o is array (natural range <>) of bit_vector(1 downto 0); subtype o2 is o(0 to 1);
type fa is array (0 to 1) of integer; subtype fs is fa; type fb is array (0 to 1) of integer; type r is record a : bit; end record; subtype rs is r; type rr is record a : bit; end record;`;
const NAMES = `signal z : s := q; signal ze : e := q; signal z2 : s2; signal a : arr; signal c : rec; constant k : s := q; signal vm : m2; signal v3 : m3; signal vo : o2; signal vf : fs; signal vr : rs;
function g(x : e) return s is begin return p; end;`;
const f = (t, n) => `function f(x : ${t}) return integer is begin return ${n}; end;`;
// the text of a call for each of its two functions declared last: 1, the first type's, in both
const said = (x, [t, u], std) => [[f(t, 1), f(u, 2)], [f(u, 2), f(t, 1)]].map((fns) => {
  const text = `entity tb is end;\narchitecture t of tb is\n${TYPES}\n${NAMES}\n${fns.join(' ')}\nbegin\nprocess begin wait for 1 ns; report integer'image(${x}); wait; end process;\nend;`;
  const src = [{ path: 't.vhd', lang: 'vhdl', text, std, vhdl2008: std === '2008' }], run = simulate(src, 'tb', { until: 1e7 });
  assert.deepEqual([...(run.errors ?? []), ...run.design.diags, ...hdlCheck({ path: 't.vhd', sources: src, lint: false }).diags].map(d => d.message), [], x);
  return run.sim.log.map(l => l.text.trim()).join('|');
});

test('#12084 a value of a subtype of an enumeration calls the function for the enumeration, whatever the other is for and wherever it is declared', () => {
  for (const std of ['93', '2008']) {
    for (const u of ['bit', 'e2', 'integer', 'boolean', 'character']) assert.deepEqual(said('f(z)', ['e', u], std), ['1', '1'], u);
    for (const x of ["f(e'(z))", 'f(z2)', 'f(a(0))', 'f(c.z)', 'f(k)', 'f(g(p))', "f(s'succ(p))", "f(s'val(1))", "f(s'left)", "f(s'(p))"]) assert.deepEqual(said(x, ['e', 'bit'], std), ['1', '1'], x);
    for (const x of ['f(z)', 'f(ze)', 'f(p)']) assert.deepEqual(said(x, ['s', 'bit'], std), ['1', '1'], `${x}, declared for the subtype`);
  }
});

test('#12084 a value of a subtype of an array or of a record calls the function for its type', () => {
  for (const std of ['93', '2008']) for (const [x, t, u] of [['f(vm)', 'm', 'o'], ['f(v3)', 'm', 'o2'], ['f(vo)', 'o', 'm2'], ['f(vm(0 to 0))', 'm', 'o'], ['f(vf)', 'fa', 'fb'], ['f(vf)', 'fs', 'fb'], ['f(vr)', 'r', 'rr'], ['f(vr)', 'rs', 'rr']]) {
    assert.deepEqual(said(x, [t, u], std), ['1', '1'], `${x} of ${t} beside ${u}`);
  }
});

test('#12084 the circuit has the function for the enumeration, with no message', async () => {
  const text = `${USE}
entity t is port (clk : in std_logic; a : in std_logic_vector(1 downto 0); y : out std_logic_vector(3 downto 0)); end;
architecture r of t is
  type e is (p, q, w); subtype s is e range p to q; signal z : s;
  function f(x : e) return std_logic_vector is begin if x = p then return "0010"; end if; return "0100"; end;
  function f(x : bit) return std_logic_vector is begin return "0001"; end;
begin
  z <= p when a(0) = '0' else q;
  process (clk) begin if rising_edge(clk) then y <= f(z) xor (a(1) & "000"); end if; end process;
end;`, src = [{ path: 't.vhd', lang: 'vhdl', text }];
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources: src, lint: false }).diags.map(d => d.message), []);
  const lines = [], syn = await synthesizeOpen(elaborate(compile(src), 't'), { run: yosysNode, onLine: l => lines.push(l) });
  assert.deepEqual(lines.filter(l => /warning/i.test(l)), []);
  const out = runCells(readYosysJson(syn.files[`${syn.top}.json`], { top: syn.top }), { clocks: ['clk'], sim: {}, stim: [0n, 1n, 2n, 3n, 3n].map(a => ({ a })), outs: ['y'] });
  assert.deepEqual(out.slice(1).map(o => o.y.v), [2n, 4n, 10n, 12n]);
});
