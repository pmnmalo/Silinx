// A VHDL function that calls itself (#10695, #10811, packages/silinx-hdl/src/elab-length.js bindTurns): each of its turns has the
// lengths of its own, in the event simulator and in the compiled engine (Yosys's netlist), for a number of turns known when
// it runs; and what is said when it cannot be told.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { compiledOf, designOf } from './compiled-diff.js';

const S = 'std_logic_vector';
const vhdl = (functions, body) => [{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is port (c : in ${S}(4 downto 0); k : in integer range 0 to 3; j : in integer; y : out ${S}(4 downto 0)); end t;
architecture a of t is
${functions}
begin
${body}
end a;
` }];
const out = (e) => `y <= ${S}(resize(unsigned(${e}), 5));`;
const low = (c, n) => c & (2 ** n - 1), parity = (x) => x.toString(2).replaceAll('0', '').length & 1;
const reversed = (c, n) => parseInt(low(c, n).toString(2).padStart(n, '0').split('').reverse().join(''), 2);
// a function's body, its last turn left by an if with an else or without
const either = (head, cond, last, next) => [[' with an else', `else return ${next}; end if;`], [' with no else', `end if; return ${next};`]]
  .map(([name, rest]) => [name, `${head} is begin if ${cond} then return ${last}; ${rest} end f;`]);
const LOW = either(`function f(v : ${S}; n : natural) return ${S}`, 'n = 0', 'v(0 downto 0)', 'v(n downto n) & f(v, n - 1)');
const REVERSE = either(`function f(v : ${S}) return ${S}`, "v'length = 1", 'v', "f(v(v'left - 1 downto v'right)) & v(v'left)");
const TURN = either(`function f(v : ${S}; n : natural) return ${S}`, 'n = 0', 'v', `f(${S}(rotate_left(unsigned(v), 1)), n - 1)`);
const PARITY = either(`function f(v : ${S}; n : integer) return std_logic`, 'n = 0', 'v(0)', 'v(n) xor f(v, n - 1)');
const EACH = (e) => `process (c) begin for i in 0 to 4 loop y(i) <= ${e}; end loop; end process;`;
const parities = (c) => [0, 1, 2, 3, 4].reduce((r, i) => r | (parity(low(c, i + 1)) << i), 0);

// [name, functions, body, the value of y]
const FORMS = [
  ...LOW.flatMap(([n, f]) => [
    [`a result one bit longer each turn, the number of turns a signal${n}`, f, out('f(c, k)'), (c, k) => low(c, k + 1)],
    [`a result one bit longer each turn, their number constant${n}`, f, out('f(c, 3)'), (c) => low(c, 4)],
  ]),
  ...REVERSE.flatMap(([n, f]) => [
    [`a shorter part of its parameter each turn${n}`, f, out('f(c)'), (c) => reversed(c, 5)],
    [`a slice whose length is a signal's, shorter each turn${n}`, f, out('f(c(k downto 0))'), (c, k) => reversed(c, k + 1)],
  ]),
  ...TURN.flatMap(([n, f]) => [
    [`a result of one length, the number of turns a signal${n}`, f, out('f(c, k)'), (c, k) => ((c << k) | (c >> (5 - k))) & 31],
    [`a result of one length, their number constant${n}`, f, out('f(c, 3)'), (c) => ((c << 3) | (c >> 2)) & 31],
  ]),
  ...PARITY.flatMap(([n, f]) => [
    [`a bit, the number of turns a signal${n}`, f, `y <= "0000" & f(c, k);`, (c, k) => parity(low(c, k + 1))],
    [`a bit, the number of turns a loop's variable${n}`, f, EACH('f(c, i)'), parities],
    [`a bit, the number of turns two bits of an input${n}`, f, `y <= "0000" & f(c, to_integer(unsigned(c(1 downto 0))));`, (c) => parity(low(c, (c & 3) + 1))],
  ]),
  ['called by a function with its own argument', `${LOW[0][1]}\nfunction g(v : ${S}; n : natural) return ${S} is begin if f(v, n) = "011" then return "1"; end if; return "0"; end g;`,
    out('g(c, k)'), (c, k) => +(k === 2 && low(c, 3) === 3)],
];

for (const [name, functions, body, want] of FORMS) {
  test(`#10695 a function that calls itself: ${name}`, async () => {
    const files = vhdl(functions, body), d = designOf(files, 't'), e = await compiledOf(files, 't'), wrong = [];
    assert.deepEqual(d.diags, []);
    assert.deepEqual(e.warnings, []);
    const sim = new Simulator(d, {}), ports = new Map(d.top.ports.map((p) => [p.name, p.sig]));
    let turn = 0;
    for (let k = 0; k < 4; k++) {
      for (let c = 0; c < 32; c++) {
        sim.force(ports.get('c'), V.fromInt(BigInt(c), 5, false));
        sim.force(ports.get('k'), V.fromInt(BigInt(k), ports.get('k').t.w, !!ports.get('k').t.s));
        sim.run(++turn * 1000);
        e.set('c', c);
        e.set('k', k);
        e.cycle(1);
        const w = want(c, k), bits = w.toString(2).padStart(5, '0');
        if (V.toBin(ports.get('y').val) !== bits || Number(e.get('y')) !== w) wrong.push(`c = ${c}, k = ${k}: simulator ${V.toBin(ports.get('y').val)}, compiled ${e.get('y')}, not ${bits}`);
      }
    }
    assert.deepEqual(wrong.slice(0, 3), []);
  });
}

test('#10695 a number of turns that is not known: a warning where the lengths differ, and what the synthesis says', async () => {
  const known = "'f' calls itself a number of times that is not known: the length of what it returns, and its value, may be wrong (give its integer argument a range of 128 values at most)";
  const crash = "'f' (t.vhd:4) calls itself more times than the synthesis can tell: write it with a loop, or give its integer argument a range of 128 values at most";
  const files = vhdl(LOW[0][1], out('f(c, j)')), same = vhdl(TURN[0][1], out('f(c, j)'));
  assert.deepEqual(designOf(files, 't').diags.map((d) => [d.severity, d.file, d.line, d.message]), [['warning', 't.vhd', 6, known]]);
  // (of one length: right in the simulator, no warning)
  assert.deepEqual(designOf(same, 't').diags, []);
  for (const f of [files, same]) {
    await assert.rejects(compiledOf(f, 't'), { message: crash });
    await assert.rejects(synthesizeOpen(designOf(f, 't'), { run: yosysNode }), { message: crash });
  }
});

test('#10695 a branch no turn takes: its warning is kept, given once', () => {
  const f = `function f(v : ${S}; n : natural) return ${S} is begin if n = 9 then return v(9 downto 5); end if; if n = 0 then return v; end if; return f(v, n - 1); end f;`;
  assert.deepEqual(designOf(vhdl(f, out('f(c, k)')), 't').diags.map((d) => [d.severity, d.line, d.message]), [['warning', 4, "slice out of range for 'v'"]]);
});
