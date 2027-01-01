// VHDL to Verilog: an operator on another's result, a `not` of a `not` or a reduction of one, with that one in brackets, as IEEE 1364-2005
// (A.8.3) has it: a unary operator's operand is a primary. It was written !!(a == b), which Icarus Verilog refuses (#11977).
import test from 'node:test';
import assert from 'node:assert/strict';
import { elaborate, compile } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { translateSource } from '../core/translate.js';

const EXPRS = [
  ["'1' when not (not (b = \"0000\")) else '0'", '!(!(b == 4\'b0000))', (a, b) => b === 0],
  ["'1' when not (not (not (a < b))) else '0'", '!(!(!(a < b)))', (a, b) => a >= b],
  ["'1' when not (not (c = '1')) else '0'", '!(!c)', (a, b, c) => c === 1],
  ["'1' when not (not (c = '0')) else '0'", '!(!(!c))', (a, b, c) => c === 0],
  ['not (not c)', '~(~c)', (a, b, c) => c === 1],
  ['and (not a)', '&(~a)', a => a === 0],
  ['not (or (not a))', '~(|(~a))', a => a === 15],
];
const source = `library ieee; use ieee.std_logic_1164.all;
entity n is port (a, b : in std_logic_vector(3 downto 0); c : in std_logic; z : out std_logic_vector(${EXPRS.length - 1} downto 0)); end;
architecture r of n is begin
${EXPRS.map(([x], i) => `z(${i}) <= ${x};`).join('\n')}
end;`;

test('#11977 the operand of a unary operator is a primary, and its value the same', () => {
  const r = translateSource(source, { path: 'n.vhd', to: 'verilog' });
  assert.deepEqual(r.errors, []);
  const lines = r.text.split('\n').filter(l => /assign z\[/.test(l));
  assert.equal(lines.length, EXPRS.length, r.text);
  EXPRS.forEach(([x, want], i) => assert.ok(lines[i].includes(want), `${x}: ${lines[i]}`));
  assert.doesNotMatch(r.text, /[!~&|^][!~]/);
  const d = elaborate(compile([{ path: 'n.v', lang: 'verilog', text: r.text }]), 'n');
  assert.deepEqual([...d.lib.errors, ...d.diags].map(m => m.message), []);
  const sim = new Simulator(d, {}), port = new Map(d.top.ports.map(p => [p.name.toLowerCase(), p.sig]));
  for (const [a, b, c] of [[0, 0, 0], [15, 0, 1], [3, 9, 0], [9, 3, 1]]) {
    for (const [n, v, w] of [['a', a, 4], ['b', b, 4], ['c', c, 1]]) sim.force(port.get(n), V.fromInt(v, w, false));
    sim.run(sim.now + 1000);
    assert.equal(Number(port.get('z').val.v), EXPRS.reduce((s, [, , f], i) => s + (f(a, b, c) ? 2 ** i : 0), 0), `${a} ${b} ${c}`);
  }
});
