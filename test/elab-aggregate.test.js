// The aggregates of the elaboration (#11599: packages/silinx-hdl/src/elab-aggregate.js, out of elab-expr.js): each kind of type an
// aggregate is bound for, in VHDL and in Verilog, its values worked out by hand, no diagnostic; and the errors, word for word.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../packages/silinx-hdl/src/compile.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';
import { bindAggregate } from '../packages/silinx-hdl/src/elab-aggregate.js';

const vhdl = (decls, body) => simulate([{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity tb is end;
architecture a of tb is
  type rec is record a : std_logic; n : integer; v : std_logic_vector(3 downto 0); end record;
  type ints is array (natural range <>) of integer;
  type mem is array (0 to 3) of std_logic_vector(3 downto 0);
${decls}
begin
  process begin
${body}
    wait;
  end process;
end;` }], 'tb');
const said = r => { assert.deepEqual([r.errors, r.design.diags], [[], []]); return r.sim.log.map(e => e.text); };
const error = (decls, body = '    null;') => vhdl(decls, body).errors.map(e => e.message);
const ALL = `  function s(v : std_logic_vector) return string is variable r : string(1 to v'length); variable k : integer := 1; begin
    for i in v'range loop if v(i) = '1' then r(k) := '1'; else r(k) := '0'; end if; k := k + 1; end loop; return r; end;`;

test('#11599 aggregates: the module exports its binder', () => assert.equal(typeof bindAggregate, 'function'));

test('#11599 aggregates of a vector: positional, by index, a range and others, either direction', () => {
  assert.deepEqual(said(vhdl(`${ALL}
  constant a : std_logic_vector(3 downto 0) := ('1', '0', '1', '1');
  constant b : std_logic_vector(7 downto 0) := (7 => '1', 3 downto 2 => '1', others => '0');
  constant c : std_logic_vector(0 to 7) := (7 => '1', 2 to 3 => '1', others => '0');
  constant d : std_logic_vector(99 downto 0) := (99 => '1', others => '0');`,
  '    report s(a); report s(b); report s(c); report s(d(99 downto 96)) & s(d(3 downto 0));')),
  ['1011', '10001100', '00110001', '10000000']);
});

test('#11599 aggregates of an array and of one with no bounds: positional, by index, others', () => {
  assert.deepEqual(said(vhdl(`${ALL}
  constant m : mem := (1 => "0110", 2 to 3 => "1001", others => "1111");
  constant p : ints := (10, 20, 30);
  constant q : ints := (5 => 50, 4 => 40);`,
  "    report s(m(0)) & s(m(1)) & s(m(3)); report integer'image(p'low) & integer'image(p'high) & integer'image(p(1)); report integer'image(q'low) & integer'image(q'high) & integer'image(q(5));")),
  ['111101101001', '0220', '4550']);
});

test('#11599 aggregates of a record and of a string', () => {
  assert.deepEqual(said(vhdl(`${ALL}
  constant r : rec := ('1', 7, "0101");
  constant t : rec := (n => 9, v => "0011", others => '0');
  constant x : string(1 to 5) := (2 => 'b', 4 to 5 => 'z', others => '-');`,
  "    report integer'image(r.n) & s(r.v); report integer'image(t.n) & s(t.v); report x;")),
  ['70101', '90011', '-b-zz']);
});

test('#11599 aggregates in SystemVerilog: a structure by position and by name', async () => {
  await loadInterfaces();
  const r = simulate([{ path: 't.sv', lang: 'verilog', text: `module tb;
  typedef struct packed { logic [3:0] a; logic [7:0] b; } p_t;
  typedef struct { int n; logic [3:0] v; } u_t;
  p_t p; u_t u;
  initial begin p = '{4'h5, 8'hA3}; u = '{v: 4'h9, n: 12}; $display("%h %0d %h", p, u.n, u.v); end
endmodule` }], 'tb');
  assert.deepEqual(said(r), ['5a3 12 9']);
});

test('#11599 aggregates: the errors', () => {
  assert.deepEqual(error("  constant q : ints := (1 => 5, 3 => 7);"), ['aggregate has no element for index 2']);
  assert.deepEqual(error("  constant q : ints := (0 => 5, others => 7);"), ['aggregate with others needs a constrained target']);
  assert.deepEqual(error("  constant q : ints := (0 to 2000000000 => 5);"), ['array too large (2000000001 elements)']);
  assert.deepEqual(error("  constant r : rec := (z => '1', others => '0');"), ["record has no field 'z'"]);
  assert.deepEqual(error("  constant x : string(1 to 3) := (1 => 'a', 2 => 'b');"), ['string aggregate: no value for character 3']);
});
