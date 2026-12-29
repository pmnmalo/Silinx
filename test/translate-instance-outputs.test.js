// A signal whose bits an instance's outputs and a process give, in its Verilog (#11671, core/translate-drivers.js): the process's come from a reg
// of its own, as Verilog connects no output to a reg. The Verilog is simulated beside the VHDL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designOf } from './compiled-diff.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { translateSource } from '../core/translate.js';

const S = 'std_logic_vector', L = 'library ieee; use ieee.std_logic_1164.all;\n';
const SUBS = `${L}entity sub is port (d : in std_logic; q : out std_logic); end; architecture a of sub is begin q <= not d; end;
${L}entity two is port (d : in std_logic; q : out ${S}(1 downto 0)); end; architecture a of two is begin q <= d & '1'; end;
${L}entity io is port (d : in std_logic; q : inout std_logic); end; architecture a of io is begin q <= d; end;\n`;
const top = (body, decls = '', head = '') => `${SUBS}${head}${L}${head && 'use work.p.all;\n'}entity t is port (c : in std_logic; s : in ${S}(3 downto 0); y : out ${S}(3 downto 0)); end;
architecture a of t is ${decls} begin ${body} end;`;
const translated = (vhdl) => translateSource(vhdl, { path: 't.vhd', to: 'verilog' });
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
// the translated Verilog of the last module, simulated as the VHDL
function check(vhdl, expected) {
  const r = translated(vhdl);
  assert.deepEqual(r.errors, []);
  assert.deepEqual([values([{ path: 't.vhd', lang: 'vhdl', text: vhdl }]), values([{ path: 't.v', lang: 'verilog', text: r.text }])], [expected, expected], r.text);
  return r.text.slice(r.text.indexOf('module t ('));
}
const CLOCKED = "process (c) begin if rising_edge(c) then y(3 downto 1) <= s(3 downto 1); end if; end process;", COMB = 'process (s) begin y(3 downto 1) <= s(3 downto 1); end process;';
const U = 'u : entity work.sub port map (d => s(0), q => y(0));', component = 'component sub is port (d : in std_logic; q : out std_logic); end component;';

test('#11671 an output of an instance beside a process: the port is a wire, the process\'s bits from a reg of its own', () => {
  for (const [body, decls, head] of [[`${U} ${CLOCKED}`], [`${U} ${COMB}`], [`u : sub port map (d => s(0), q => y(0)); ${COMB}`, component],
    [`u : sub port map (d => s(0), q => y(0)); ${COMB}`, '', `${L}package p is ${component} end;\n`]]) {
    const text = check(top(body, decls, head), ['0100', '1101', '0010']);
    for (const l of ['output wire [3:0] y', 'reg [3:0] y_value;', 'y_value[3:1]', 'assign y[3:1] = y_value[3:1];', '.q(y[0])']) assert.ok(text.includes(l), `${l}\n${text}`);
  }
});
test('#11671 an inout, a part of a vector, and an instance in a generate, are so too', () => {
  for (const [body, expected, part] of [
    [`u : entity work.io port map (d => s(0), q => y(0)); ${COMB}`, ['0101', '1100', '0011'], '3:1'],
    ['u : entity work.two port map (d => s(0), q => y(1 downto 0)); process (s) begin y(3 downto 2) <= s(1 downto 0); end process;', ['0111', '0001', '1111'], '3:2'],
    ['g : for i in 0 to 1 generate u : entity work.sub port map (d => s(i), q => y(i)); end generate; process (s) begin y(3 downto 2) <= s(1 downto 0); end process;', ['0110', '0011', '1100'], '3:2'],
  ]) {
    const text = check(top(body), expected);
    for (const l of ['output wire [3:0] y', `assign y[${part}] = y_value[${part}];`]) assert.ok(text.includes(l), `${l}\n${text}`);
  }
});
test('#11671 a signal of the architecture with an initial value: the process\'s reg starts at it', () => {
  const text = check(top('y <= w; u : entity work.sub port map (d => s(0), q => w(0)); process (c) begin if rising_edge(c) then w(3 downto 1) <= s(3 downto 1); end if; end process;',
    `signal w : ${S}(3 downto 0) := "0000";`), ['0100', '1101', '0010']);
  for (const l of ['wire [3:0] w;', "reg [3:0] w_value = 4'b0000;", 'assign w[3:1] = w_value[3:1];']) assert.ok(text.includes(l), `${l}\n${text}`);
});
test('#11671 an instance that only reads the signal leaves the process\'s reg as it is', () => {
  const text = check(top('u : entity work.sub port map (d => w(0), q => y(0)); y(3 downto 1) <= "000"; process (s) begin for i in 0 to 3 loop w(i) <= s(3 - i); end loop; end process;', `signal w : ${S}(3 downto 0);`), ['0001', '0000', '0001']);
  assert.ok(text.includes('reg [3:0] w;'), text);
  assert.doesNotMatch(text, /_value/);
});
test('#11671 a process whose bits a loop chooses, beside an instance\'s output, is refused', () => {
  assert.deepEqual(translated(top(`${U} process (s) begin for i in 1 to 3 loop y(i) <= s(i); end loop; end process;`)).errors.map((e) => e.message),
    ["what a process gives to 'y' (which of its bits is not constant, and something else gives it too) cannot be translated to Verilog"]);
});
