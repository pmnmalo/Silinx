// VHDL's literals of more than one enumeration where the first correction (#11944) did not reach: a call of an overloaded function whose
// arguments are of several types is of the function that gives the type wanted (#12047), and an array indexed by an enumeration takes its
// literals wherever the other enumeration is declared (#12053). The values are GHDL 6.1.0's (--std=93; --std=08 where the test says so).
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { runCells } from './diff-synth.js';

const USE = 'library ieee; use ieee.std_logic_1164.all;', W3 = 'std_logic_vector(2 downto 0)';
const bench = (d, s) => `${USE}\nentity tb is end;\narchitecture a of tb is\n${d}\nbegin\nprocess begin ${s} wait; end process;\nend;`;
const source = (text, std) => [{ path: 't.vhd', lang: 'vhdl', text, ...(std && { std, vhdl2008: std === '2008' }) }];
// what the bench reports, with no message of any kind besides, Check Syntax's too
const said = (d, s, std) => {
  const src = source(bench(d, s), std), r = simulate(src, 'tb', { until: 1e6 });
  assert.deepEqual([...(r.errors ?? []), ...r.design.diags].map(x => x.message), []);
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources: src, lint: false }).diags.map(x => x.message), []);
  assert.deepEqual(r.sim.log.filter(l => l.kind === 'warning').map(l => l.text), []);
  return r.sim.log.map(l => l.text.trim());
};
const int = x => `integer'image(${x})`, say = (...x) => `wait for 1 ns; report ${x.join(' & ')};`;
const bits = x => [2, 1, 0].map(k => `std_logic'image(${x}(${k}))(2)`).join(' & ');

const S1 = `type s1 is (idle, run, last); type tab is array (s1 range idle to run) of ${W3};`, S2 = 'type s2 is (idle, load);';
test('#12053 a table indexed by an enumeration, declared before another with the same literal', () => {
  const both = say(bits('k(idle)'), bits('k(run)'));
  for (const d of [`${S1} ${S2}`, `${S2} ${S1}`]) {
    assert.deepEqual(said(`${d} constant k : tab := (idle => "101", run => "011"); signal q : s2;`, both), ['101011']);
    assert.deepEqual(said(`${d} signal k : tab;`, `k(idle) <= "110"; k(run) <= "010";${both}`), ['110010'], 'an index');
    assert.deepEqual(said(`${d} signal k : tab;`, `k <= (idle to run => "010");${both}`), ['010010'], 'a range of choices');
    assert.deepEqual(said(`${d} signal k : tab;`, `for i in k'range loop if i = idle then k(i) <= "011"; else k(i) <= "100"; end if; end loop;${both}`), ['011100'], "the array's range");
  }
  for (const t of [`type s1 is (idle, run); type tab is array (s1) of ${W3};`, `type s1 is (idle, run, last); subtype part is s1 range idle to run; type tab is array (part) of ${W3};`,
    `type s1 is (idle, run); type t0 is array (s1) of bit; type tab is array (t0'range) of ${W3};`]) assert.deepEqual(said(`${t} ${S2} constant k : tab := (idle => "101", run => "011");`, both), ['101011'], t);
});

test('#12053 the array in a package, the second enumeration in the architecture or in a process: the simulation and the circuit, with no warning', async () => {
  const text = `${USE}
package pk is type s1 is (run, idle); type tab is array (s1) of ${W3}; end;
${USE} use work.pk.all;
entity t is port (clk : in std_logic; q : out ${W3}; m : out std_logic); end;
architecture a of t is
  type s2 is (idle, load);
  constant k : tab := (idle => "101", run => "011");
  signal s : s1 := idle; signal z : s2 := idle;
begin
  process (clk) type s3 is (load, run, idle); variable w : s3 := idle; begin
    if rising_edge(clk) then
      if s = idle then s <= run; else s <= idle; end if;
      if w = idle then w := load; z <= load; elsif w = load then w := run; else w := idle; z <= idle; end if;
    end if;
  end process;
  q <= k(s); m <= '1' when z = idle else '0';
end;`;
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources: source(text) }).diags, []);
  const lines = [], syn = await synthesizeOpen(elaborate(compile(source(text)), 't'), { run: yosysNode, onLine: l => lines.push(l) });
  assert.deepEqual(lines.filter(l => /warning/i.test(l)), []);
  const out = runCells(readYosysJson(syn.files[`${syn.top}.json`], { top: syn.top }), { clocks: ['clk'], sim: {}, stim: Array(5).fill({}), outs: ['q', 'm'] });
  assert.deepEqual(out.map(o => `${o.q.v.toString(2).padStart(3, '0')} ${o.m.v}`), ['011 0', '101 0', '011 1', '101 0', '011 0']);
});
