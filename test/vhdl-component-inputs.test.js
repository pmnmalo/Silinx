// An input that an instance of a VHDL component leaves open, or out of its port map, takes the component's default, not the entity's (#11698): the
// values are GHDL 6.1's (--syn-binding).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { compiledOf } from './compiled-diff.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';

const S = 'std_logic_vector', L = 'library ieee; use ieee.std_logic_1164.all;\n', Q = `q : out ${S}(3 downto 0)`;
const entity = (port, generic = 'generic (n : positive := 4);') => `${L}entity s is ${generic} port (${port}; ${Q}); end; architecture a of s is begin q <= m; end;\n`;
const component = (port, generic = '') => `component s is ${generic} port (${port}; ${Q}); end component;`;
const m = (value, range = '(3 downto 0)') => `m : in ${S}${range}${value ? ` := ${value}` : ''}`;
const sourcesOf = ([ent, comp, body, use = '']) => [{ path: 't.vhd', lang: 'vhdl', text: `${ent}${L}${use}entity t is port (y : out ${S}(3 downto 0)); end;
architecture a of t is ${comp} begin
${body}
end;` }];
// [the messages, y]
function result(design) {
  const lib = compile(sourcesOf(design)), d = elaborate(lib, 't'), sim = new Simulator(d, {});
  sim.run(1000);
  return [[...lib.errors, ...d.diags, ...sim.log].map((x) => `${x.severity} ${x.line}: ${x.message ?? x.text}`), V.toBin(d.top.ports[0].sig.val)];
}
const ONES = entity(m('"1111"')), U = 'u : s port map (q => y);', N = 'generic (n : positive := 4);';
const CASES = [
  ['left out', '0101', ONES, component(m('"0101"')), U],
  ['open', '0101', ONES, component(m('"0101"')), 'u : s port map (m => open, q => y);'],
  ['the entity has none', '0101', entity(m()), component(m('"0101"')), U],
  ['given', '0011', ONES, component(m('"0101"')), 'u : s port map (m => "0011", q => y);'],
  ['of the entity itself', '1111', ONES, '', 'u : entity work.s port map (q => y);'],
  ['of a generic that the instance maps', '0001', entity(m("(others => '1')", '(n - 1 downto 0)')), component(m("(0 => '1', others => '0')", '(n - 1 downto 0)'), N), 'u : s generic map (n => 4) port map (q => y);'],
  ['of a generic of the component\'s default', '1111', entity(m('"0000"'), "generic (k : std_logic := '0');"), component(m("(k, '1', k, '1')"), "generic (k : std_logic := '1');"), U],
  ['no range', '0110', entity(m('"1111"', '')), component(m('"0110"', '')), U],
  ['a package\'s component, of its own constant', '1001', `${L}package p is constant K : ${S}(3 downto 0) := "1001"; ${component(m('K'))} end;\n${ONES}`, '', U, 'use work.p.all;\n'],
];

test('#11698 an input left open takes the component\'s default', () => {
  for (const [name, y, ...design] of CASES) assert.deepEqual([name, ...result(design)], [name, [], y]);
});
test('#11698 one that the component gives no default is not connected, whatever the entity gives', () => {
  assert.deepEqual(result([ONES, component(m()), U])[0], ["warning 6: input port 'm' of 'u' is not connected"]);
});
test('#11698 the synthesis builds the same', async () => {
  for (const [name, y, ...design] of CASES.filter((c) => ['left out', 'of a generic that the instance maps'].includes(c[0]))) {
    const c = await compiledOf(sourcesOf(design), 't');
    assert.ok(c, name);
    c.settle?.();
    assert.equal(Number(c.get('y')), parseInt(y, 2), name);
  }
});
