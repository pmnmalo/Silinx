// An input with a default that a VHDL instance leaves open, in its Verilog (#11680, core/translate-open-inputs.js): the default is written in the
// port map, as an open input floats there. The Verilog is simulated beside the VHDL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designOf } from './compiled-diff.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { translateSource } from '../core/translate.js';

const S = 'std_logic_vector', L = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\n', D = 'n - 1 downto 0';
const SUB = `${L}entity sub is generic (n : integer := 4; k : std_logic := '1'); port (d : in ${S}(${D}); en : in std_logic := '1';
  m : in ${S}(${D}) := (others => '1'); c : in integer range 0 to 7 := 3; e : in std_logic := k; q : out ${S}(${D})); end;
architecture a of sub is begin q <= std_logic_vector(unsigned(d and m) + c) when en = '1' and e = '1' else (others => '0'); end;`;
const vhdl = (path, text) => ({ path, lang: 'vhdl', text });
const design = (body, decls = '', sub = SUB) => [vhdl('t.vhd', `${L}entity t is port (d : in ${S}(3 downto 0); q : out ${S}(3 downto 0)); end;
architecture a of t is ${decls} begin\n${body}\nend;`), vhdl('sub.vhd', sub)];
const translated = (sources) => sources.map((s) => translateSource(s.text, { path: s.path, to: 'verilog', sources }));
function values(sources) {
  const d = designOf(sources, 't'), sim = new Simulator(d, {}), port = Object.fromEntries(d.top.ports.map((p) => [p.name, p.sig]));
  assert.deepEqual(d.diags.map((x) => x.message), []);
  const got = [5, 12].map((v, i) => { sim.force(port.d, V.fromInt(BigInt(v), 4, false)); sim.run((i + 1) * 10000); return V.toBin(port.q.val); });
  assert.deepEqual(sim.log, []);
  return got;
}
const verilog = (sources) => translated(sources).map((r, i) => { assert.deepEqual(r.errors, []); return { path: `${i}.v`, lang: 'verilog', text: r.text }; });
const portMap = (text) => [...text.slice(text.indexOf(') u (') < 0 ? text.indexOf(' u (') : text.indexOf(') u (')).matchAll(/\.(\w+)\((.*?)\),?$/gm)].map((m) => `${m[1]} ${m[2]}`);

test('#11680 an input left out, or open, has its entity\'s default, with the instance\'s generics', () => {
  for (const [body, expected, ports] of [
    ['u : entity work.sub port map (d => d, q => q);', ['1000', '1111'], ['d d', 'q q', "en 1'b1", "m {4{1'b1}}", "c 3'd3", "e 1'b1"]],
    ['u : entity work.sub port map (d => d, en => open, m => open, c => open, e => open, q => q);', ['1000', '1111'], ['d d', "en 1'b1", "m {4{1'b1}}", "c 3'd3", "e 1'b1", 'q q']],
    ["u : entity work.sub generic map (n => 4, k => '0') port map (d => d, q => q);", ['0000', '0000'], ['d d', 'q q', "en 1'b1", "m {4{1'b1}}", "c 3'd3", "e 1'b0"]],
    ['u : entity work.sub port map (d => d, m => "0011", q => q);', ['0100', '0011'], ['d d', "m 4'b0011", 'q q', "en 1'b1", "c 3'd3", "e 1'b1"]],
  ]) {
    const sources = design(body), v = verilog(sources);
    assert.deepEqual(portMap(v[0].text), ports);
    assert.deepEqual([body, values(sources), values(v)], [body, expected, expected]);
  }
});
test('#11680 of a component: its default, and the entity\'s for an input that it has not', () => {
  const decl = `component sub is generic (n : integer := 4); port (d : in ${S}(${D}); en : in std_logic := '1'; m : in ${S}(${D}) := "0101"; c : in integer range 0 to 7 := 1; q : out ${S}(${D})); end component;`;
  const v = verilog(design('u : sub port map (d => d, q => q);', decl));
  assert.deepEqual(portMap(v[0].text), ['d d', 'q q', "en 1'b1", "m 4'b0101", "c 3'd1", "e 1'b1"]);
  assert.deepEqual(values(design('u : sub port map (d => d, q => q);', decl)), ['0110', '0101']);   // (#11698; as GHDL 6.1 --syn-binding)
  assert.deepEqual(values(v), ['0110', '0101']);
});
test('#11680 one with no default stays open, and an output; a default that reads what the file has not is refused', () => {
  const none = `${L}entity sub is port (d, f : in ${S}(3 downto 0); o : out std_logic; q : out ${S}(3 downto 0)); end; architecture a of sub is begin q <= d; o <= f(0); end;`;
  assert.deepEqual(portMap(translated(design('u : entity work.sub port map (d => d, f => open, o => open, q => q);', '', none))[0].text), ['d d', 'f ', 'o ', 'q q']);
  const pkg = `${L}package p is constant K : std_logic := '1'; end;\n${L}use work.p.all;\nentity sub is port (d : in ${S}(3 downto 0); en : in std_logic := K; q : out ${S}(3 downto 0)); end; architecture a of sub is begin q <= d; end;`;
  assert.deepEqual(translated(design('u : entity work.sub port map (d => d, q => q);', '', pkg))[0].errors,
    [{ line: 4, message: "the default of the input 'en' of 'u' (it reads 'k', which is not of this file) cannot be translated to Verilog" }]);
});
