// A process's variable in a generate, in its Verilog (#11693): a reg of the generate's block, one for each turn, as VHDL has it, not one of the module
// that all the turns write; and the initial value of an array declared there. The Verilog is simulated beside the VHDL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designOf } from './compiled-diff.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { translateSource } from '../core/translate.js';

const S = 'std_logic_vector';
const unit = (body) => `library ieee; use ieee.std_logic_1164.all;
entity t is port (c : in std_logic; s : in ${S}(3 downto 0); y : out ${S}(3 downto 0)); end;
architecture a of t is begin ${body} end;`;
function values(sources) {
  const d = designOf(sources, 't'), sim = new Simulator(d, {}), port = Object.fromEntries(d.top.ports.map((p) => [p.name, p.sig]));
  let time = 0;
  assert.deepEqual(d.diags.map((x) => x.message), []);
  return [5, 12, 3].map((s) => {
    sim.force(port.s, V.fromInt(BigInt(s), 4, false));
    for (const c of [0n, 1n]) { sim.force(port.c, V.fromInt(c, 1, false)); sim.run(time += 1000); }
    return V.toBin(port.y.val);
  });
}
// the translated text, in one line, its Verilog and the VHDL giving the values expected
function check(body, expected) {
  const vhdl = unit(body), r = translateSource(vhdl, { path: 't.vhd', to: 'verilog' });
  assert.deepEqual(r.errors, []);
  const text = r.text.replace(/\s+/g, ' '), declared = text.slice(0, text.indexOf('generate '));
  assert.doesNotMatch(declared.slice(declared.indexOf(');')), /\breg\b|initial/, 'nothing of the generate in the module');
  assert.deepEqual([values([{ path: 't.vhd', lang: 'vhdl', text: vhdl }]), values([{ path: 't.v', lang: 'verilog', text: r.text }])], [expected, expected], r.text);
  return text;
}

test('#11693 a variable of a process in a for generate: a reg of each turn', () => {
  assert.match(check("g : for j in 0 to 3 generate process (s) variable v : std_logic; begin v := s(j); if j mod 2 = 1 then v := '1'; end if; y(j) <= v; end process; end generate;",
    ['1111', '1110', '1011']), /begin : g reg v; always @\* begin v = s\[j\];/);
});
test('#11693 one kept from an edge to the next, with its initial value', () => {
  assert.match(check("g : for j in 0 to 3 generate process (c) variable v : std_logic := '1'; begin if rising_edge(c) then y(j) <= v; v := s(j); end if; end process; end generate;",
    ['1111', '0101', '1100']), /begin : g reg v = 1'b1; always @\(posedge c\)/);
});
test('#11693 generates in one another, two processes in one, and an if generate', () => {
  assert.match(check('g : for j in 0 to 1 generate h : for k in 0 to 1 generate process (s) variable v, w : std_logic; begin v := s(2*j+k); w := v; v := not w; y(2*j+k) <= v; end process; end generate; end generate;',
    ['1010', '0011', '1100']), /begin : h reg v; reg w; always/);
  assert.match(check('g : for j in 0 to 1 generate process (s) variable v : std_logic; begin v := s(j); y(j) <= v; end process; process (s) variable v : std_logic; begin v := not s(j); y(j+2) <= v; end process; end generate;',
    ['1001', '1100', '0011']), /begin : g reg v; reg v_2; always/);
  assert.match(check('g : if true generate process (s) variable v : std_logic; begin v := s(0); y <= (others => v); end process; end generate;',
    ['1111', '0000', '1111']), /begin : g reg v; always/);
});
test('#11693 the initial value of an array declared in a generate is given in its block, after it', () => {
  assert.match(check('g : for j in 0 to 1 generate type m_t is array (0 to 1) of std_logic_vector(1 downto 0); signal m : m_t := ("10", "11"); begin y(2 * j + 1 downto 2 * j) <= m(j); end generate;',
    ['1110', '1110', '1110']), /begin : g reg \[1:0\] m \[0:1\]; assign y\[2 \* j \+: 2\] = m\[j\]; initial begin m\[0\] = 2'b10; m\[1\] = 2'b11; end end/);
});
