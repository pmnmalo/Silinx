// The type of a VHDL expression kept for the tools that ask (#9759: core/vhdl-types-of.js, its converter
// core/vhdl-types-ir.js, its lengths core/vhdl-types-width.js): the overload an operator or a call is, numeric_std's and
// Synopsys's; each length against the one the same expression has when it is simulated ('length of a function's
// parameter, the simulator's own work); the names each place sees; a generic's lengths; what is not known; every
// expression of the examples.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '../core/vhdl/parser.js';
import { sim } from './lang-util.js';
import { bootSize } from '../scripts/boot-size.mjs';
import { vhdlTypes } from '../core/vhdl-types-of.js';
import { passExpr } from '../core/vhdl-types-ir.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const uses = (...pkgs) => `library ieee; use ieee.std_logic_1164.all;${pkgs.map(p => ` use ieee.${p}.all;`).join('')}\n`;
const written = e => JSON.stringify(e, (k, v) => (['line', 'col', 's'].includes(k) ? undefined : v));
// the statements of a source, every one with its place: [{ s, place }]
function statements(text, file = 'e.vhd') {
  const { units, errors } = parse(text, file), out = [];
  assert.deepEqual(errors, []);
  const walk = (x) => {
    if (!x || typeof x !== 'object') return;
    if (x.kind && x.loc) out.push({ s: x, place: { file, ...x.loc } });
    for (const [k, v] of Object.entries(x)) if (k !== 'loc') walk(v);
  };
  walk(units);
  return out;
}
const said = t => t && `${t.name}${t.overload ? ` = ${t.overload.predefined ? 'predefined' : t.overload.pkg ?? 'the unit'} ${t.overload.name}(${t.overload.params.map(p => p.name).join(', ')})` : ''}`;

// the lengths of a list of [type, expression] in a design: what typeOf says of each, and what a simulation has, the
// length of a function's parameter given the expression: the reference
function lengths(pkgs, decls, list, standard = '93') {
  const kinds = [...new Set(list.map(([kind]) => kind))];
  const text = `${uses(...pkgs)}entity e is end;\narchitecture a of e is\n${decls}
${kinds.map(k => `  function len_${k} (x : ${k}) return integer is begin return x'length; end function;`).join('\n')}
${list.map((_, k) => `  signal r${k} : integer := -1;`).join('\n')}\nbegin
${list.map(([kind, e], k) => `  r${k} <= len_${kind}(${e});`).join('\n')}
  process begin wait for 1 ns;${list.map((_, k) => ` report integer'image(r${k});`).join('')} wait; end process;\nend architecture;\n`;
  const src = [{ path: 'e.vhd', text }];
  const simulated = sim({ 'e.vhd': text }, 'e').out.map(Number);
  const types = vhdlTypes(src, { standard });
  const at = statements(text).filter(({ s }) => s.kind === 'assign' && /^r\d+$/.test(s.target.name));
  assert.deepEqual([at.length, simulated.length], [list.length, list.length]);
  return at.map(({ s, place }, k) => {
    const call = types.typeOf(s.value, place);
    return { e: list[k][1], t: types.typeOf(s.value.args[0], place, { base: call.overload.params[0] }), simulated: simulated[k] };
  });
}
function sameLengths(...args) {
  const r = lengths(...args);
  assert.deepEqual(r.map(x => `${x.e}: ${x.t?.width?.n}`), r.map(x => `${x.e}: ${x.simulated}`));
}
// the declaration each expression is, in a design: `y <= expression` of the type of y
function overloads(pkgs, decls, list, standard = '93') {
  const text = `${uses(...pkgs)}entity e is end;\narchitecture a of e is\n${decls}\nbegin\n${list.map(([y, e]) => `  ${y} <= ${e};`).join('\n')}\nend architecture;\n`;
  const types = vhdlTypes([{ path: 'e.vhd', text }], { standard });
  return statements(text).filter(({ s }) => s.kind === 'assign').map(({ s, place }) => said(types.typeOf(s.value, place, types.typeOf(s.target, place))));
}

const VECTORS = `  signal u8 : unsigned(7 downto 0) := (others => '0'); signal u5 : unsigned(4 downto 0) := (others => '0');
  signal s6 : signed(5 downto 0) := (others => '0'); signal s3 : signed(0 to 2) := (others => '0');
  signal v4 : std_logic_vector(3 downto 0) := (others => '0'); signal v7 : std_logic_vector(6 downto 0) := (others => '0');
  signal b, y : std_logic := '0'; signal i, n : integer := 2; signal c : boolean;
  constant K : natural := 3; constant C6 : std_logic_vector := "101010"; constant D : std_logic_vector(K*2 - 1 downto K - 3) := (others => '0');
  type mem is array (0 to 3) of std_logic_vector(K downto 0); signal m : mem := (others => (others => '0'));
  type rec is record a : unsigned(8 downto 0); f : std_logic; end record; signal r : rec := ((others => '0'), '0');
  subtype word is std_logic_vector(15 downto 0); signal w : word := (others => '0');`;

test('lengths: numeric_std\'s operators and functions, names, slices, conversions, literals, &: as simulated', () => {
  const U = e => ['unsigned', e], S = e => ['signed', e], V = e => ['std_logic_vector', e];
  sameLengths(['numeric_std'], VECTORS, [
    U('u8 + u5'), U('u5 + u8'), U('u8 - 1'), U('1 + u5'), U('u8 * u5'), U('u5 * 3'), U('3 * u5'), U('u8 / (u5 + 1)'), U('u5 / (u8 + 1)'), U('u8 mod (u5 + 1)'), U('u5 rem (u8 + 1)'), U('u8 mod 5'),
    U('u8 and u8'), U('not u5'), U('u8 sll 2'), U('shift_left(u5, 2)'), U('shift_right(u8, K)'), U('rotate_left(u5, 1)'), U('resize(u5, 12)'), U('resize(u5, K + 1)'), U('resize(u8 + u5, u8\'length + 1)'),
    U('to_unsigned(5, 9)'), U('to_unsigned(i, u5\'length)'), U('u8(6 downto 2)'), U('u8(K downto 1)'), U('r.a'), U('r.a + u5'), U('"0101"'), U('u5 & u8'), U('\'0\' & u8'), U('u8 & b'), U('b & b'),
    S('s6 + s3'), S('-s3'), S('abs s6'), S('s6 * s3'), S('resize(s3, 7)'), S('to_signed(-1, 6)'), S('signed(\'0\' & u5) - s3'), S('signed(u8)'), S('s3(1 to 2)'),
    V('v4'), V('C6'), V('D'), V('w'), V('m(2)'), V('m(i)(2 downto 1)'), V('std_logic_vector(u8 + 1)'), V('word\'(others => \'0\')'), V('v4 & v7 & "01"'), V('v4 & b & v7'), V('x"3F"'),
    V('v4 xor m(0)'), V('w(w\'high downto w\'low + 8)'), V('w(w\'left downto 12)'), V('std_logic_vector\'("0011")'),
  ]);
});

test('lengths: Synopsys\'s packages, an unsigned beside a signed one bit more; conv_, ext, sxt: as simulated', () => {
  const U = e => ['unsigned', e], S = e => ['signed', e], V = e => ['std_logic_vector', e];
  sameLengths(['std_logic_arith'], VECTORS, [
    U('u8 + u5'), U('u5 + 1'), U('u5 + b'), U('u8 * u5'), S('s6 + s3'), S('u5 + s3'), S('s6 + u8'), S('s6 + u5'), S('u8 * s3'), S('s3 * s6'), S('s6 - 1'), V('u8 + u5'), V('u5 * u8'), V('u5 + s6'), V('u5 + b'),
    U('conv_unsigned(5, 9)'), U('conv_unsigned(u5, 9)'), S('conv_signed(s3, K + 2)'), V('conv_std_logic_vector(5, 9)'), V('ext(v4, 9)'), V('sxt(v4, 7)'), S('-s3'), S('abs(s6)'),
  ]);
  for (const p of ['std_logic_unsigned', 'std_logic_signed']) sameLengths([p], VECTORS.split('\n').slice(2, 5).join('\n'), [V('v4 + v7'), V('v7 - 1'), V('v4 + b'), V('v4 * v7')]);
  sameLengths(['std_logic_unsigned'], VECTORS.split('\n').slice(2, 5).join('\n'), [V('v4 + "00001"'), V('"01" + v4'), V('v4 * "001"')]);
  // (shl and shr, which the front end has not: as long as their first argument, the package's text says)
  const text = `${uses('std_logic_arith')}entity e is end; architecture a of e is\n${VECTORS}\nbegin\n  u8 <= shl(u8, u5);\n  s6 <= shr(s6, u5);\nend;\n`;
  const types = vhdlTypes([{ path: 'e.vhd', text }]);
  assert.deepEqual(statements(text).filter(({ s }) => s.kind === 'assign').map(({ s, place }) => types.typeOf(s.value, place)).map(t => [t.name, t.width.n]), [['unsigned', 8], ['signed', 6]]);
});

test('the overload an operator or a call is: the package\'s declaration, by its operands and by the type wanted', () => {
  assert.deepEqual(overloads(['numeric_std'], VECTORS, [['u8', 'u8 + u5'], ['u8', 'u8 + 1'], ['c', 'u8 < u5'], ['c', 's6 < 3'], ['c', 'i < 3'], ['c', 'v4 = "0000"'], ['v4', 'v4 and "0011"'], ['y', 'b and b'], ['i', 'to_integer(s6)'], ['i', 'to_integer(u8)'], ['u8', 'resize(u5, 8)'], ['v4', 'v4']]), [
    'unsigned = ieee.numeric_std +(unsigned, unsigned)', 'unsigned = ieee.numeric_std +(unsigned, integer)', 'boolean = ieee.numeric_std <(unsigned, unsigned)', 'boolean = ieee.numeric_std <(signed, integer)',
    'boolean = predefined <(integer, integer)', 'boolean = predefined =(std_logic_vector, std_logic_vector)', 'std_logic_vector = ieee.std_logic_1164 and(std_logic_vector, std_logic_vector)', 'std_logic = ieee.std_logic_1164 and(std_logic, std_logic)',
    'integer = ieee.numeric_std to_integer(signed)', 'integer = ieee.numeric_std to_integer(unsigned)', 'unsigned = ieee.numeric_std resize(unsigned, integer)', 'std_logic_vector',
  ]);
  // (the case #9992 is of: one type, another meaning)
  const D = VECTORS.split('\n').slice(2, 5).join('\n');
  assert.deepEqual(['std_logic_signed', 'std_logic_unsigned'].flatMap(p => overloads([p], D, [['c', 'v4 < v7'], ['c', 'v4 = 3'], ['i', 'conv_integer(v4)']])), ['signed', 'unsigned'].flatMap(p => [
    `boolean = ieee.std_logic_${p} <(std_logic_vector, std_logic_vector)`, `boolean = ieee.std_logic_${p} =(std_logic_vector, integer)`, `integer = ieee.std_logic_${p} conv_integer(std_logic_vector)`]));
  assert.deepEqual(overloads(['std_logic_arith'], VECTORS, [['v7', 'u5 + s3'], ['s6', 'u5 + s3']]), ['std_logic_vector', 'signed'].map(t => `${t} = ieee.std_logic_arith +(unsigned, signed)`));
});

test('the design\'s own functions and operators: each of its name, by its arguments and its result; its result\'s length', () => {
  const decls = `${VECTORS}
  function f (x : integer) return integer is begin return x; end function;
  function f (x : unsigned) return integer is begin return 1; end function;
  function f (x : unsigned) return word is begin return (others => '0'); end function;
  function "+" (l, r : std_logic_vector) return std_logic_vector is begin return l; end function;`;
  const list = [['i', 'f(to_integer(u8))'], ['i', 'f(u8)'], ['w', 'f(u8)'], ['v4', 'v4 + v4']];
  assert.deepEqual(overloads(['numeric_std'], decls, list), ['integer = the unit f(integer)', 'integer = the unit f(unsigned)', 'std_logic_vector = the unit f(unsigned)', 'std_logic_vector = the unit +(std_logic_vector, std_logic_vector)']);
  const text = `${uses('numeric_std')}entity e is end; architecture a of e is\n${decls}\nbegin\n  w <= f(u8);\n  v4 <= v4 + v4;\nend;`;
  const types = vhdlTypes([{ path: 'e.vhd', text }]), [a, b] = statements(text).filter(({ s }) => s.kind === 'assign');
  const f = types.typeOf(a.s.value, a.place, types.typeOf(a.s.target, a.place));
  assert.deepEqual([f.width.n, f.overload.node.line], [16, text.split('\n').findIndex(l => /return word/.test(l)) + 1]);
  // (two functions that differ in their result only: not known with no type wanted)
  assert.equal(types.typeOf(a.s.value, a.place), null);
  assert.equal(types.typeOf(b.s.value, b.place).width, null);   // (its result has no constraint)
});

test('the names of each place: a loop\'s, a process\'s, a function\'s, a branch\'s after a loop, a label on its own line', () => {
  const text = `${uses('numeric_std')}entity e is port (x : in unsigned(7 downto 0); q : out std_logic); end;
architecture a of e is
  signal i : signed(3 downto 0); signal s : std_logic_vector(1 downto 0);
  function g (x : std_logic_vector(4 downto 0)) return std_logic is
    variable i : boolean; variable v : std_logic_vector(4 downto 0);
  begin
    v := x; return x(0);
  end function;
begin
  q <= x;
  lab :   -- a label, then a comment
    -- another
    process (x)
      variable s : unsigned(2 downto 0);
    begin
      if i = 0 then
        for i in 0 to 3 loop
          q <= i;
        end loop;
      elsif i = 1 then
        q <= i;
      end if;
      q <= s;
    end process;
  gen :
  for x in 0 to 1 generate
    q <= x;
  end generate;
  q <= s; q <= x;
end architecture;
`;
  const types = vhdlTypes([{ path: 'e.vhd', text }]);
  const all = statements(text), of = (k, pick) => all.filter(({ s }) => s.kind === k).map(({ s, place }) => { const t = types.typeOf(pick(s), place); return `${place.line} ${t?.name}${t?.width ? ` ${t.width.n}` : ''}`; });
  assert.deepEqual(of('assign', s => s.value), ['8 std_logic_vector 5', '11 unsigned 8', '19 integer', '22 signed 4', '24 unsigned 3', '28 integer', '30 std_logic_vector 2', '30 unsigned 8']);
  assert.deepEqual(of('if', s => s.cond.a), ['17 signed 4', '21 signed 4']);
  // a place by its line alone; a file or a place with nothing: not known
  assert.equal(types.typeOf({ op: 'ref', name: 's' }, { file: 'e.vhd', line: 24 }).name, 'unsigned');
  assert.equal(types.typeOf({ op: 'ref', name: 's' }, { file: 'x.vhd', line: 24 }), null);
  assert.equal(types.typeOf({ op: 'ref', name: 's' }, { file: 'e.vhd', line: 1, col: 1 }), null);
  assert.equal(types.typeOf(null, { file: 'e.vhd', line: 24 }), null);
});

test('a component\'s ports are of the file that declares it, not of the one that instances it', () => {
  const pad = '\n'.repeat(3);
  const pkg = `${uses()}package p is${pad}  component c is port (\n    s : in integer);\n  end component;\nend package;\n`;
  const top = `${uses()}use work.p.all;\nentity e is end;\narchitecture a of e is\n  signal s : std_logic;\nbegin\n  u : c port map (s => 1);\n  s <= s;\n\n  s <= '1';\nend;\n`;
  const types = vhdlTypes([{ path: 'p.vhd', text: pkg }, { path: 'e.vhd', text: top }]);
  assert.deepEqual([7, 8, 9, 10].map(line => types.typeOf({ op: 'ref', name: 's' }, { file: 'e.vhd', line }).name), Array(4).fill('std_logic'));
});

test('a generic\'s lengths and bounds as expressions; a constant\'s value; a generic\'s default not taken for one', () => {
  const text = `${uses('numeric_std')}entity e is generic (N : natural := 4; W : natural := 2);
  port (g : in unsigned(N-1 downto 0); h : in unsigned(N-1 downto 0); k : in unsigned(W-1 downto 0); y : out unsigned(63 downto 0)); end;
architecture a of e is
  function p (x : unsigned) return std_logic is variable v : unsigned(3 downto 0); begin v := x; return x(0); end function;
begin
  y <= g;
  y <= g + h;
  y <= g + k;
  y <= g * k;
  y <= '0' & g;
  y <= resize(g, 2*N);
  y <= y(N+2 downto 3);   -- N long
end;
`;
  const types = vhdlTypes([{ path: 'e.vhd', text }]);
  const w = statements(text).filter(({ s }) => s.kind === 'assign').map(({ s, place }) => types.typeOf(s.value, place).width);
  const show = x => (x === null ? null : x.n ?? written(x.e));
  const id = n => ({ k: 'id', n }), chain = (first, o, e) => ({ k: 'chain', first, ops: [{ o, e }] }), int = v => ({ k: 'int', v });
  assert.deepEqual(w.map(show), [{ k: 'attr', p: id('x'), a: 'length', args: [] }, id('n'), id('n'), null, chain(id('n'), '+', id('w')), chain(id('n'), '+', int(1)), chain(int('2'), '*', id('n')), id('n')].map(e => e && written(e)));
});

test('what is not known is null: a name not declared, a package not there, a literal with no place, an expression with an error', () => {
  const text = `${uses('numeric_std')}use work.nothere.all;\nentity e is end; architecture a of e is signal u : unsigned(3 downto 0); signal b : std_logic; begin\n  u <= foo(u);\n  u <= u;\nend;\n`;
  const types = vhdlTypes([{ path: 'e.vhd', text }, { path: 'bad.vhd', text: 'entity is is' }]), place = { file: 'e.vhd', line: 5 };
  const lit = { op: 'lit', bits: '0101', sized: true }, u = { op: 'ref', name: 'u' };
  const T = (e, w) => types.typeOf(e, place, w);
  assert.equal(T(u).width.n, 4);
  assert.deepEqual([T({ op: 'ref', name: 'zz' }), T({ op: 'apply', name: 'foo', args: [u] }), T(lit), T({ op: 'cond', cond: u, then: u, else: u }), types.typeOf(u, { file: 'bad.vhd', line: 1 })], Array(5).fill(null));
  assert.deepEqual([T(lit, T(u)).name, T(lit, T(u)).width.n], ['unsigned', 4]);
  // (others => …): as long as its place
  const others = T({ op: 'aggregate', items: [{ choices: ['others'], value: { op: 'lit', bits: '0', scalar: true } }] }, T(u));
  assert.deepEqual([others.name, others.width.n, others.range.left.n], ['unsigned', 4, 3]);
});

test('VHDL-2008: its operators and its own numeric_std', () => {
  const D = `  signal u8 : unsigned(7 downto 0); signal v4 : std_logic_vector(3 downto 0); signal b, y : std_logic;`;
  const list = [['y', 'xor v4'], ['v4', 'v4 and b'], ['u8', 'u8 + b'], ['y', 'u8 ?= 3']];
  assert.deepEqual(overloads(['numeric_std'], D, list, '2008'), ['std_logic = ieee.std_logic_1164 xor(std_logic_vector)', 'std_logic_vector = ieee.std_logic_1164 and(std_logic_vector, std_logic)',
    'unsigned = ieee.numeric_std +(unsigned, std_logic)', 'std_logic = ieee.numeric_std ?=(unsigned, integer)']);
  assert.deepEqual(overloads(['numeric_std'], D, list.slice(0, 3)), [null, null, null]);   // (VHDL-93 has none of them)
});

test('one type object each: the same for two expressions of a type; sign; range', () => {
  const text = `${uses('numeric_std')}entity e is end; architecture a of e is\n${VECTORS}\nbegin\n  b <= y;\nend;\n`;
  const types = vhdlTypes([{ path: 'e.vhd', text }]), place = { file: 'e.vhd', line: text.split('\n').length - 2 };
  const T = name => types.typeOf({ op: 'ref', name }, place);
  assert.equal(T('u8').base, T('u5').base);
  assert.notEqual(T('u8').base, T('s6').base);
  assert.deepEqual(['u8', 's6', 'v4', 'i', 'b', 'c'].map(n => T(n).signed), [false, true, null, true, null, null]);
  assert.deepEqual(['s3', 'd', 'w'].map((n) => { const r = T(n).range; return [r.left.n, r.dir, r.right.n]; }), [[0, 'to', 2], [5, 'downto', 0], [15, 'downto', 0]]);
  assert.equal(T('i').range, null);
});

test('the front end\'s expression read as the pass\'s, one object each', () => {
  const e = { op: 'binary', o: '==', a: { op: 'ref', name: 'x', pkg: 'p' }, b: { op: 'lit', bits: '01' } };
  assert.equal(passExpr(e), passExpr(e));
  assert.equal(written(passExpr(e)), written({ k: 'chain', first: { k: 'sel', p: { k: 'id', n: 'p' }, n: 'x' }, ops: [{ o: '=', e: { k: 'str', v: '01' } }] }));
  assert.equal(passExpr({ op: 'new thing' }).k, 'any');
});

test('the examples: every value assigned has its target\'s type, every operator its overload', () => {
  let asked = 0, operators = 0;
  const bad = [];
  for (const ex of fs.readdirSync(path.join(ROOT, 'examples'))) {
    const dir = path.join(ROOT, 'examples', ex);
    if (!fs.statSync(dir).isDirectory()) continue;
    const sources = fs.readdirSync(dir, { recursive: true }).filter(f => /\.vhdl?$/.test(f)).map(f => ({ path: f, text: fs.readFileSync(path.join(dir, f), 'utf8') }));
    if (!sources.length) continue;
    const types = vhdlTypes(sources);
    for (const { path: file, text } of sources) for (const { s, place } of statements(text, file)) {
      if (s.kind !== 'assign') continue;
      const wanted = types.typeOf(s.target, place);
      // (a when … else is no expression: each of its values is one)
      const values = e => (e.op === 'cond' ? [...values(e.then), ...values(e.else)] : [e]);
      for (const e of values(s.value)) {
        const t = types.typeOf(e, place, wanted);
        asked++;
        if (!t || t.base !== wanted?.base) bad.push(`${ex} ${file}:${place.line}`);
        if (['binary', 'unary', 'concat'].includes(e.op)) { operators++; if (!t?.overload) bad.push(`${ex} ${file}:${place.line}: no overload`); }
      }
    }
  }
  assert.deepEqual(bad, []);
  assert.ok(asked > 1000 && operators > 200, `${asked} ${operators}`);
});

test('not at the page\'s start', async () => {
  assert.deepEqual([...(await bootSize()).graph.keys()].filter(f => /^core\/vhdl-types/.test(f)), []);
});
