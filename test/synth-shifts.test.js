// VHDL's shifts and rotations by a variable amount in the synthesis (#9560, #9561): sll, srl, sla, sra, rol, ror and
// numeric_std's functions, on unsigned, signed and bit_vector, the amount never negative or either way, a variable or a
// constant. Each is computed three ways: a reference written here with BigInt, bit by bit (IEEE 1076 9.2.4), the
// event-driven simulator, and the synthesis's netlist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compiledOf, designOf, diffCycles, rng } from './compiled-diff.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { compareNetlist } from './diff-synth.js';

// v (w bits) moved k places by op, one place at a time (k below 0: the other way), as the standard defines it
const OTHER = { sll: 'srl', srl: 'sll', sla: 'sra', sra: 'sla', rol: 'ror', ror: 'rol' };
function moved(op, v, w, k, bv) {
  if (k < 0) return moved(OTHER[op], v, w, -k, bv);
  const b = [...v.toString(2).padStart(w, '0')];   // the leftmost bit first
  for (let i = 0; i < k; i++) {
    const l = b[0], r = b[w - 1];
    if (op === 'sll' || op === 'rol' || op === 'sla') { b.shift(); b.push(op === 'rol' ? l : op === 'sla' && bv ? r : '0'); }
    else { b.pop(); b.unshift(op === 'ror' ? r : op === 'sra' ? l : '0'); }
  }
  return BigInt(`0b${b.join('')}`);
}

const up = v => Number(v), either = v => Number(BigInt.asIntN(5, v));
// [the amount in VHDL, its value from n (5 bits)]
const AMOUNTS = [
  ['to_integer(unsigned(n))', up], ['to_integer(signed(n))', either], ['kn', up], ['ks', either], ['kl', v => Number(v & 3n)],
  ['to_integer(unsigned(n)) + 1', v => up(v) + 1], ['to_integer(signed(n)) - 2', v => either(v) - 2],
  ['3', () => 3], ['0', () => 0], ['20', () => 20], ['(-3)', () => -3], ['(-20)', () => -20],
];
const FORMS = [];
for (const [amount, of] of AMOUNTS) {
  for (const op of ['sll', 'srl', 'rol', 'ror']) FORMS.push([`std_logic_vector(unsigned(a) ${op} ${amount})`, op, of]);
  for (const op of ['srl', 'rol']) FORMS.push([`std_logic_vector(signed(a) ${op} ${amount})`, op, of]);
  for (const op of Object.keys(OTHER)) FORMS.push([`to_stdlogicvector(to_bitvector(a) ${op} ${amount})`, op, of, true]);
  if (of !== either && of(0n) >= 0 && of(31n) >= 0) {
    FORMS.push([`std_logic_vector(rotate_left(unsigned(a), ${amount}))`, 'rol', of], [`std_logic_vector(rotate_right(signed(a), ${amount}))`, 'ror', of],
      [`std_logic_vector(shift_left(signed(a), ${amount}))`, 'sll', of], [`std_logic_vector(shift_right(signed(a), ${amount}))`, 'sra', of]);
  }
}

const sourcesOf = (w, forms) => [{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is port (a : in std_logic_vector(${w - 1} downto 0); n : in std_logic_vector(4 downto 0);
${forms.map((_, j) => `  y${j} : out std_logic_vector(${w - 1} downto 0)`).join(';\n')}); end t;
architecture r of t is
  signal kn : natural; signal ks : integer range -16 to 15; signal kl : integer range 0 to 3;
begin
  kn <= to_integer(unsigned(n)); ks <= to_integer(signed(n)); kl <= to_integer(unsigned(n(1 downto 0)));
${forms.map((f, j) => `  y${j} <= ${f[0]};`).join('\n')}
end r;
` }];
// every amount, each with random values and the ones with one bit set at an end
const vectorsOf = w => {
  const r = rng(9560), out = [];
  for (let n = 0n; n < 32n; n++) for (const a of [1n, 1n << BigInt(w - 1), BigInt(Math.floor(r() * 2 ** w)), BigInt(Math.floor(r() * 2 ** w))]) out.push({ a, n });
  return out;
};

for (const w of [1, 5, 8, 12]) {
  test(`shifts and rotations of ${w} bit${w > 1 ? 's' : ''}: the simulator and the synthesized Verilog against the reference, no warnings`, { timeout: 300000 }, async () => {
    const sources = sourcesOf(w, FORMS), vectors = vectorsOf(w), d = designOf(sources, 't');
    assert.deepEqual([...d.lib.errors, ...d.diags].map(x => x.message), []);
    const net = await compiledOf(sources, 't'), wrong = new Map();
    for (const v of vectors) {
      net.set('a', v.a); net.set('n', v.n); net.cycle(1);
      FORMS.forEach(([text, op, of, bv], j) => {
        const got = net.get(`y${j}`), want = moved(op, v.a, w, of(v.n), bv);
        if (got !== want && !wrong.has(text)) wrong.set(text, `${text}, a ${v.a.toString(2)}, n ${v.n}: ${got.toString(2)}, not ${want.toString(2)}`);
      });
    }
    assert.deepEqual([...wrong.values()], []);
    const o = await diffCycles(sources, 't', { cycles: vectors.length, inputs: k => vectors[k] });
    assert.deepEqual(o.mismatches, []);
    assert.equal(o.bits, vectors.length * FORMS.length * w, 'every bit compared');
  });
}

test('shifts and rotations through the Spartan-3E\'s synthesis, no warnings', { timeout: 300000 }, async () => {
  const forms = FORMS.filter(f => /to_integer\((un)?signed\(n\)\)\)*$/.test(f[0]));
  assert.ok(forms.length >= 24);
  const d = designOf(sourcesOf(12, forms), 't'), s = await synthesizeOpen(d, { run: yosysNode });
  assert.deepEqual(s.warnings, []);
  const c = compareNetlist(d, s, { name: 'shifts', sim: { cycles: 300 } });
  assert.equal(c.status, 'pass', c.report || c.reason);
});

test('a rotation by a loop\'s index, by a generic and in a clocked process', { timeout: 300000 }, async () => {
  const sources = [{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is generic (G : integer := -2); port (clk : in std_logic; a : in std_logic_vector(7 downto 0); n : in std_logic_vector(2 downto 0); x, y, z : out std_logic_vector(7 downto 0)); end t;
architecture r of t is signal q : unsigned(7 downto 0) := x"01"; begin
  process (a) variable v : unsigned(7 downto 0); begin
    v := (others => '0');
    for i in 0 to 3 loop v := v xor rotate_left(unsigned(a), i); end loop;
    x <= std_logic_vector(v);
  end process;
  process (clk) begin if rising_edge(clk) then q <= rotate_right(q, to_integer(unsigned(n))); end if; end process;
  y <= std_logic_vector(q); z <= std_logic_vector(unsigned(a) rol G);
end r;` }];
  const r = rng(1), vec = Array.from({ length: 100 }, () => ({ a: BigInt(Math.floor(r() * 256)), n: BigInt(Math.floor(r() * 8)) }));
  const net = await compiledOf(sources, 't', { clock: 'clk' });
  for (const { a, n } of vec) {
    net.set('a', a); net.set('n', n); net.cycle(1);
    assert.equal(net.get('x'), [0, 1, 2, 3].reduce((v, i) => v ^ moved('rol', a, 8, i), 0n));
    assert.equal(net.get('z'), moved('ror', a, 8, 2));
  }
  const o = await diffCycles(sources, 't', { clock: 'clk', cycles: 100, inputs: k => vec[k] });
  assert.deepEqual(o.mismatches, []);
});
