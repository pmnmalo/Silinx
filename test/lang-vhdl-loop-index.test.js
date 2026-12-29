// An index made of a loop's variable, outside its vector in a turn that is reached (#11614): the elaboration, which the synthesis and Check Syntax
// share, warns, as for a constant index, where the simulation stops for some input; and says nothing where it never does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designOf } from './compiled-diff.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';

const S = 'std_logic_vector';
const unit = (body) => `library ieee; use ieee.std_logic_1164.all;
entity t is port (e : in std_logic; z : in ${S}(1 to 4); n : in integer range 0 to 3; y : out ${S}(3 downto 0)); end;
architecture a of t is type m_t is array (1 to 3) of ${S}(3 downto 0);
function f(x : ${S}) return ${S} is variable r : ${S}(3 downto 0); begin for i in x'length - 1 downto 0 loop r(i) := x(i); end loop; return r; end;
function g(x : ${S}) return ${S} is alias a : ${S}(x'length - 1 downto 0) is x; variable r : ${S}(3 downto 0); begin for i in a'range loop r(i) := a(i); end loop; return r; end;
function h(x : ${S}) return ${S} is variable r : ${S}(3 downto 0); begin if x'ascending then for i in x'range loop r(i-1) := x(i); end loop; else for i in 3 downto 0 loop r(i) := x(i); end loop; end if; return r; end;
begin process (z, e, n) variable v : integer; variable m : m_t; begin
y <= z; v := 0; ${body}
end process; end;`;
const design = (body) => designOf([{ path: 't.vhd', lang: 'vhdl', text: unit(body) }], 't');
// whether the simulation stops at an index or a slice for one of the inputs
function stops(body) {
  for (let c = 0; c < 128; c++) {
    const d = design(body), sim = new Simulator(d, {}), port = Object.fromEntries(d.top.ports.map((p) => [p.name.toLowerCase(), p.sig]));
    sim.force(port.z, V.fromInt(BigInt(c & 15), 4, false));
    sim.force(port.e, V.fromInt(BigInt(c >> 4 & 1), 1, false));
    sim.force(port.n, V.fromInt(BigInt(c >> 5), 32, true));
    let said = '';
    try { sim.run(1000); } catch (x) { said = x.message; }
    if (/out of range/.test(said) || sim.log.some((l) => /out of range/.test(l.text))) return true;
  }
  return false;
}
const check = (cases) => {
  for (const [name, body, ...warnings] of cases) assert.deepEqual([name, design(body).diags.map((d) => `${d.severity} ${d.line}: ${d.message}`), stops(body)], [name, warnings.map((w) => `warning ${w}`), warnings.length > 0]);
};

test('#11614 an index of a loop outside its vector or array, in a turn that is reached: a warning', () => {
  check([
    ['read', 'for i in 3 downto 0 loop y(i) <= z(i); end loop;', "8: index 0 out of range for 'z'"],
    ['written', 'for i in 1 to 4 loop y(i) <= z(i); end loop;', "8: index 4 out of range for 'y'"],
    ['an array', 'for i in 0 to 3 loop m(i) := z; end loop;', "8: index 0 out of range for 'm'"],
    ['two loops', 'for i in 0 to 1 loop for j in 0 to 2 loop y(i*2+j) <= z(1); end loop; end loop;', "8: index 4 out of range for 'y'"],
    ['a slice', 'for i in 0 to 1 loop y(2*i+1 downto 2*i) <= z(2*i+2 to 2*i+3); end loop;', "8: slice out of range for 'z'"],
    ['in a branch of a signal', "for i in 0 to 3 loop if e = '1' then y(i) <= z(i); end if; end loop;", "8: index 0 out of range for 'z'"],
    ['read before its guard', "for i in 0 to 3 loop if z(i) = '1' and i /= 0 then y(i) <= '1'; end if; end loop;", "8: index 0 out of range for 'z'"],
    ['before an exit', 'for i in 1 to 9 loop y(i-1) <= z(i); exit when i = 5; end loop;', "8: index 5 out of range for 'z'", "8: index 4 out of range for 'y'"],
    ["a function's parameter, ascending", 'y <= f(z);', "4: index 0 out of range for 'x'"],
    ['the same function called twice: once', 'y <= f(z); y <= f(z);', "4: index 0 out of range for 'x'"],
  ]);
});
test('#11614 one that no turn reaches says nothing', () => {
  check([
    ['inside', 'for i in 1 to 4 loop y(4-i) <= z(i); end loop;'],
    ['two loops', 'for i in 0 to 1 loop for j in 0 to 1 loop y(i*2+j) <= z(i*2+j+1); end loop; end loop;'],
    ['a loop of no turns', 'for i in 0 to 3 loop for j in 0 to i-1 loop y(j) <= z(i); end loop; end loop;'],
    ['if', "for i in 0 to 3 loop if i > 0 then y(i) <= z(i); else y(0) <= '0'; end if; end loop;"],
    ['and', "for i in 0 to 3 loop if i /= 0 and z(i) = '1' then y(i) <= '1'; end if; end loop;"],
    ['or', "for i in 0 to 3 loop if i = 0 or z(i) = '1' then y(i) <= '1'; end if; end loop;"],
    ['case', 'for i in 0 to 3 loop case i is when 0 => null; when others => y(i) <= z(i); end case; end loop;'],
    ['next', 'for i in 0 to 3 loop next when i = 0; y(i) <= z(i); end loop;'],
    ['exit', 'for i in 1 to 9 loop exit when i = 4; y(i) <= z(i); end loop;'],
    ['mod', 'for i in 0 to 7 loop y(i mod 4) <= z(i mod 4 + 1); end loop;'],
    ['a null slice', 'for i in 0 to 3 loop y(i downto i+1) <= z(i+1 to i); end loop;'],
    ["a signal's subtype", 'for i in 0 to 4 loop if i < n then y(i) <= z(i+1); end if; end loop;'],
    ['a function with a range of its own', 'y <= g(z);'],
    ["a function's branch by 'ascending", 'y <= h(z);'],
  ]);
});
test('#11614 where a variable decides it, nothing is said', () => {
  check([
    ['a guard', 'for i in 0 to 3 loop if v > 0 then y(i) <= z(i); end if; v := v + 1; end loop;'],
    ['an exit', 'for i in 1 to 9 loop exit when v = 4; y(i-1) <= z(i); v := v + 1; end loop;'],
  ]);
});
test('#11614 a long loop and a long chain of elsif are followed in little time', { timeout: 60000 }, () => {
  const chain = Array.from({ length: 1500 }, (_, k) => `${k ? 'elsif' : 'if'} n = ${k} then y(i mod 4) <= z(i mod 4);`).join('\n');
  assert.deepEqual(design(`for i in 0 to 100000 loop ${chain} end if; end loop;`).diags.map((d) => [d.severity, d.message]).slice(0, 1), [['warning', "index 0 out of range for 'z'"]]);
});
