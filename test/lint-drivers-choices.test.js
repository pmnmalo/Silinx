// The turns of a loop whose choices are a casez's, a casex's or a range, and of one that changes its own variable in its body
// (#11344): the bits that two blocks have in common are Multi-source with their lines; bits apart are no error. The bits followed
// are those that the simulation assigns, on loops made at random.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designChecks } from '../core/lint.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { compile, elaborate } from '../core/compile.js';
import { targetsOf } from '../core/lint-loops.js';
import { Simulator } from '../core/simulator.js';
import { diffSynth } from './diff-synth.js';

const CK = 'always @(posedge clk)';
const v = (body, pad = false) => [{ path: 't.v', lang: 'verilog', text: `module t(input clk, ${pad ? 'inout p, ' : ''}input [3:0] a, c, output reg [3:0] q);
integer i, j; ${pad ? "assign p = c[0] ? a[0] : 1'bz;" : ''}
${body}
endmodule
` }];
const h = (body) => [{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; entity t is port (clk : in std_logic; a, c : in std_logic_vector(3 downto 0); q : out std_logic_vector(3 downto 0)); end;
architecture x of t is begin
${body}
end;
` }];
const check = (files) => { const lib = compile(files); return designChecks(lib, elaborate(lib, 't'), { sources: files }).filter((d) => d.check === 'multi-driver').map((d) => `${d.line} ${d.severity} ${d.message}`); };
const MULTI = 'Multi-source in Unit <t> on signal <q>; this signal is connected to multiple drivers (lines 3 and 4).';
const loop = (body, step = 'i = i + 1') => `${CK} for (i = 0; i < 4; ${step}) begin ${body} end`;
const pick = (kind, choice) => loop(`${kind} (i[1:0]) ${choice}: q[i] <= a[i]; default: ; endcase`);
const OWN = loop('q[i] <= a[i]; i = i + 1;'), TWO = loop('q[i] <= a[i]; if (i == 1) i = i + 1;');   // (bits 0 and 2; 0, 1 and 3)
const range = (choice) => `process (clk) begin if rising_edge(clk) then for i in 0 to 3 loop case i is when ${choice} => q(i) <= a(i); when others => null; end case; end loop; end if; end process;`;
const bit = (n) => `${CK} q[${n}] <= c[${n}];`, vbit = (n) => `process (clk) begin if rising_edge(clk) then q(${n}) <= c(${n}); end if; end process;`;

// [the first block, a bit that it assigns, one that it does not]
const FORMS = [
  [pick('casez', "2'b0?"), 1, 2], [pick('casez', "2'b?1"), 3, 2], [pick('casez', "2'b0z"), 1, 3], [pick('casex', "2'b0x"), 1, 2], [pick('casex', "2'bx1"), 1, 0], [pick('casez', "2'b00, 2'b1?"), 3, 1],
  [OWN, 2, 1], [TWO, 3, 2], [loop('if (a[0]) i = i + 1; else i = i + 1; q[i] <= a[i];', 'i = i + 1'), 3, 2],
];
const VHDL = [[range('0 to 1'), 1, 2], [range('3 downto 2'), 2, 1], [range('0 | 2 to 3'), 3, 1]];

test('#11344 a casez, a casex, a range and a loop that changes its variable: a bit in common is Multi-source, in the check and in the build, beside an inout or not', () => {
  for (const pad of [false, true]) for (const [first, both] of FORMS) {
    assert.deepEqual(check(v(`${first}\n${bit(both)}`, pad)), [`4 error ${MULTI}`], first);
    assert.deepEqual(flowFrontEnd(v(`${first}\n${bit(both)}`, pad), 't').errors, [`t.v:4 ${MULTI}`], first);
  }
  for (const [first, both] of VHDL) {
    assert.deepEqual(check(h(`${first}\n${vbit(both)}`)), [`4 error ${MULTI}`], first);
    assert.deepEqual(flowFrontEnd(h(`${first}\n${vbit(both)}`), 't').errors, [`t.vhd:4 ${MULTI}`], first);
  }
});

test('#11344 bits apart: nothing is said, in the check nor in the build', { timeout: 300000 }, async () => {
  for (const pad of [false, true]) for (const [first, , apart] of FORMS) {
    const files = v(`${first}\n${bit(apart)}`, pad);
    assert.deepEqual([check(files), flowFrontEnd(files, 't').errors], [[], []], first);
  }
  for (const [first, , apart] of VHDL) {
    const files = h(`${first}\n${vbit(apart)}`);
    assert.deepEqual([check(files), flowFrontEnd(files, 't').errors], [[], []], first);
  }
  const r = await diffSynth({ name: 'range', sources: h(`${VHDL[0][0]}\nprocess (clk) begin if rising_edge(clk) then q(3 downto 2) <= c(3 downto 2); end if; end process;`), top: 't', sim: { cycles: 60 } });
  assert.deepEqual([r.status, r.mismatch ?? null, r.warnings], ['pass', null, []], r.reason ?? '');
});

const first = (files) => elaborate(compile(files), 't').procs.find((x) => x.kind === 'process');
test('#11344 a variable whose value the circuit decides: its turns are not known, nothing is said', () => {
  for (const body of ['q[i] <= a[i]; if (a[0]) i = i + 1;', 'q[i] <= a[i]; i = i + a[0];', 'q[i] <= a[i]; i[0] = a[1];', 'q[i] <= a[i]; {j, i} = {32\'d0, 28\'d0, a};', 'q[i] <= a[i]; case (a) 1: i = i + 1; default: ; endcase'])
    assert.equal(targetsOf(first(v(loop(body)))), null, body);
  assert.deepEqual(check(v(`${loop('q[i] <= a[i]; if (a[0]) i = i + 1;')}\n${bit(2)}`)), []);
});

test('#11344 the bits followed are those that the simulation assigns: 600 loops made at random', () => {
  let seed = 12345;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; }, one = (list) => list[rnd(list.length)];
  const choice = (k) => (k === 'case' ? `3'd${rnd(8)}` : `3'b${Array.from({ length: 3 }, () => one(['0', '1', k === 'casez' ? '?' : 'x'])).join('')}`);
  const stmt = (deep) => {
    const r = rnd(9), s = () => `begin ${stmt(deep + 1)} end`;
    if (r < 2 || deep > 3) return "q[i[2:0]] <= 1'b1;";
    if (r === 2) return `if (i ${one(['==', '<', '>', '!='])} ${rnd(8)}) ${s()} else ${s()}`;
    if (r < 5) { const k = one(['case', 'casez', 'casex']); return `${k} (i[2:0]) ${choice(k)}, ${choice(k)}: ${s()} ${choice(k)}: ${s()} default: ${one([';', "q[7 - i[2:0]] <= 1'b1;"])} endcase`; }
    if (r === 5) return `${s()} ${s()}`;
    return r === 6 ? `i = i + ${1 + rnd(2)};` : r === 7 ? `begin i = i + 1; ${stmt(deep + 1)} end` : `if (a[${rnd(4)}]) i = i + 1; else i = i + 1;`;
  };
  for (let n = 0; n < 600; n++) {
    const body = `for (i = ${rnd(3)}; i < ${4 + rnd(5)}; i = i + ${1 + rnd(2)}) begin ${stmt(0)} ${stmt(1)} end`;
    const d = elaborate(compile([{ path: 't.v', lang: 'verilog', text: `module t; reg clk = 0; reg [3:0] a = 5; reg [7:0] q = 0; integer i;\n${CK} ${body}\ninitial begin #5 clk = 1; #5 $display("%b", q); $finish; end\nendmodule\n` }]), 't');
    const bits = new Set(targetsOf(d.procs.find((x) => x.kind === 'process')).filter(({ target: L }) => L.base?.name === 'q').map(({ target: L }) => Number(L.index.val.v)));
    const sim = new Simulator(d);
    sim.run(100000);
    assert.equal([7, 6, 5, 4, 3, 2, 1, 0].map((k) => (bits.has(k) ? 1 : 0)).join(''), sim.log.map((x) => x.message ?? x.text ?? x)[0], body);
  }
});
