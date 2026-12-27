// VHDL to Verilog: a vector of std_logic_arith, std_logic_unsigned or std_logic_signed compared with an integer that may not
// fit it (#11274). The Verilog compares as the VHDL's simulation and synthesis do, which is as ISE 14.7's XST builds it
// (#11156, #11152, test/lang-vhdl-arith-integer.test.js): the integer cut to the vector's width, one bit more beside an
// unsigned. The values wanted are worked out here, and both the design and its translation give them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { designOf } from './compiled-diff.js';
import { compile } from '../core/compile.js';
import { translateSource } from '../core/translate.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';

const OPS = { '=': (a, b) => a === b, '/=': (a, b) => a !== b, '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b };
const FORMS = {   // the vector's expression, whether it is signed
  'std_logic_arith unsigned': ['unsigned(v)', false], 'std_logic_arith signed': ['signed(v)', true],
  std_logic_unsigned: ['v', false], std_logic_signed: ['v', true],
};
const cut = (n, w, signed) => { const m = ((n % 2 ** w) + 2 ** w) % 2 ** w; return signed && m >= 2 ** (w - 1) ? m - 2 ** w : m; };
const CONSTANTS = [0, 1, 5, 7, 8, 9, 15, 16, 17, 19, 23, 31, 32, 33, 47, 48, 64, 100, -1, -2, -8, -9, -10, -16, -17, -24, -31, -32, -33];
// integers that are not literals: their text, their value of the inputs and of the loop's variable, whether they may be negative
const OTHERS = [
  ['i', x => x.i, false], ['j', x => x.j, true], ['k', x => x.i & 15, false], ['nat', x => x.i, false], ['any', x => x.j, true],
  ['nat + 1', x => x.i + 1, true], ['i - 3', x => x.i - 3, true], ['conv_integer(unsigned(e))', x => x.i, true], ['conv_integer(signed(e))', x => cut(x.i, 6, true), true],
  ['LIMIT', () => 38, false], ['BELOW', () => -17, true], ['LIMIT - 40', () => -2, true], ['GEN', () => 21, false], ['GNEG', () => -23, true], ['GEN + 5', () => 26, false], ['GNEG + 60', () => 37, false],
];

/** The six comparisons of each integer, a letter each; W: the vector's width, 4 or a generic's name. */
function source(form, W) {
  const x = FORMS[form][0], ints = [...CONSTANTS.map(n => `(${n})`), ...OTHERS.map(([t]) => t)];
  const all = (l, r) => `(${Object.keys(OPS).map(o => `is_true(${l} ${o} ${r})`).join(' & ')})`;
  const own = /^std_logic_(un)?signed$/.test(form) ? ` use ieee.${form}.all;` : '';
  return { ints, text: `library ieee; use ieee.std_logic_1164.all; use ieee.std_logic_arith.all;${own}
entity t is generic (${W === 4 ? '' : `${W} : integer := 4; `}GEN : integer := 21; GNEG : integer := -23);
port (v : in std_logic_vector(${W}-1 downto 0); e : in std_logic_vector(5 downto 0); i : in integer range 0 to 63; j : in integer range -32 to 31; k : in integer range 0 to 15; nat : in natural; any : in integer;
${ints.map((_, n) => `  y${n} : out std_logic_vector(5 downto 0);`).join('\n')}
  l : out std_logic_vector(5 downto 0); u : out std_logic_vector(${ints.length - 1} downto 0)); end t;
architecture a of t is
  constant LIMIT : integer := 38; constant BELOW : integer := -17;
  function is_true(b : boolean) return std_logic is begin if b then return '1'; else return '0'; end if; end;
begin
${ints.map((n, k) => `  y${k} <= ${all(x, n)};\n  u(${k}) <= is_true(${n} < ${x});`).join('\n')}
  process (v) constant INNER : integer := 40; variable t : std_logic_vector(5 downto 0); begin
    t := "000000";
    for n in 0 to 3 loop t := t xor ${all(x, 'n')}; end loop;
    for n in -20 to 40 loop t := t xor ${all(x, 'n')}; end loop;
    l <= t xor ${all(x, 'INNER')};
  end process;
end a;
` };
}
const INPUTS = Array.from({ length: 1024 }, (_, n) => ({ v: n & 15, i: n >> 4, j: (n >> 4) - 32 }));
const six = (a, b) => Object.values(OPS).map(f => +f(a, b)).join('');
function wanted(form, x) {
  const signed = FORMS[form][1], a = signed ? cut(x.v, 4, true) : x.v;
  const taken = (n, negative) => (signed ? cut(n, 4, true) : cut(n, 5, negative));
  const ints = [...CONSTANTS.map(n => taken(n, n < 0)), ...OTHERS.map(([, f, negative]) => taken(f(x), negative))];
  let loop = 0;
  for (const n of [0, 1, 2, 3]) loop ^= parseInt(six(a, taken(n, false)), 2);
  for (let n = -20; n <= 40; n++) loop ^= parseInt(six(a, taken(n, n < 0)), 2);
  loop ^= parseInt(six(a, taken(40, false)), 2);
  return { ys: ints.map(n => six(a, n)), l: loop.toString(2).padStart(6, '0'), u: ints.map(n => +(n < a)).reverse().join('') };
}

function values(design, inputs) {
  const sim = new Simulator(design, {}), ports = new Map(design.top.ports.map(p => [p.name, p.sig]));
  return inputs.map((x, n) => {
    const given = { v: x.v, e: x.i, i: x.i, j: x.j, k: x.i & 15, nat: x.i, any: x.j };
    for (const [name, value] of Object.entries(given)) { const { t } = ports.get(name); sim.force(ports.get(name), V.fromInt(BigInt(value), t.w, !!t.s)); }
    sim.run((n + 1) * 1000);
    const get = name => V.toBin(ports.get(name).val);
    return { ys: [...ports.keys()].filter(p => /^y\d/.test(p)).map(get), l: get('l'), u: get('u') };
  });
}
function translated(text) {
  const r = translateSource(text, { path: 't.vhd', to: 'verilog' });
  assert.deepEqual(r.errors, []);
  const { errors, warnings = [] } = compile([{ path: 't.v', lang: 'verilog', text: r.text }]);
  assert.deepEqual([errors, warnings], [[], []]);
  return r.text;
}

for (const form of Object.keys(FORMS)) for (const W of [4, 'WIDTH']) {
  test(`#11274 ${form}, ${W === 4 ? 'of 4 bits' : 'of a generic\'s width'}: compared with integers in the Verilog as in the VHDL, every value`, () => {
    const { text, ints } = source(form, W), v = translated(text), want = INPUTS.map(x => wanted(form, x));
    for (const [lang, code] of [['vhdl', text], ['verilog', v]]) {
      const got = values(designOf([{ path: lang === 'vhdl' ? 't.vhd' : 't.v', lang, text: code }], 't'), INPUTS);
      got.forEach((g, n) => {
        g.ys.forEach((y, k) => assert.equal(y, want[n].ys[k], `${lang}: ${ints[k]}, ${JSON.stringify(INPUTS[n])}`));
        assert.deepEqual([g.l, g.u], [want[n].l, want[n].u], `${lang}: ${JSON.stringify(INPUTS[n])}`);
      });
    }
  });
}

const ranged = range => `library ieee; use ieee.std_logic_1164.all; use ieee.std_logic_unsigned.all;
entity t is generic (L : integer := -3; N : integer := 40; P : natural := 2);
port (v : in std_logic_vector(3 downto 0); i : in integer range ${range}; y : out std_logic); end t;
architecture a of t is begin
  y <= '1' when v < i else '0';
end a;
`;
test('#11274 an integer whose subtype\'s range has generics: its least value says how it is compared; refused when a generic is that value', () => {
  const run = (code, lang) => { const d = designOf([{ path: lang === 'vhdl' ? 't.vhd' : 't.v', lang, text: code }], 't'), sim = new Simulator(d, {}), ports = new Map(d.top.ports.map(p => [p.name, p.sig])), out = [];
    for (let n = 0; n < 640; n++) {
      for (const [name, value] of [['v', n & 15], ['i', n >> 4]]) { const { t } = ports.get(name); sim.force(ports.get(name), V.fromInt(BigInt(value), t.w, !!t.s)); }
      sim.run((n + 1) * 1000); out.push(V.toBin(ports.get('y').val));
    }
    return out; };
  const want = signed => Array.from({ length: 640 }, (_, n) => String(+((n & 15) < cut(n >> 4, 5, signed))));
  for (const [range, signed] of [['0 to N - 1', false], ['N - 1 downto 0', false], ['0 to 2 * N', false], ['P to N', false], ['-3 to N', true]]) {
    const text = ranged(range);
    assert.deepEqual([run(text, 'vhdl'), run(translated(text), 'verilog')], [want(signed), want(signed)], range);
  }
  const refused = text => translateSource(text, { path: 't.vhd', to: 'verilog' }).errors;
  const message = [{ line: 5, message: 'an integer whose least value is not known (a generic), compared with a vector, cannot be translated to Verilog' }];
  for (const range of ['L to 9', '9 downto L', 'L + 1 to N']) assert.deepEqual(refused(ranged(range)), message, range);
});
