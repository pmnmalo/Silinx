// The lengths of a VHDL port map (#10048, core/lint-port-lengths.js): each case XST refuses, with its exact message, its
// place, its Portuguese and its help; what XST takes, what is not known and Verilog's connections, nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';
import { designChecks } from '../core/lint.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { hintFor } from '../core/hints.js';
import { hdlText } from '../web/js/i18n-hdl.js';

const IEEE = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;';
const IN = `${IEEE}
entity s is port (p : in std_logic_vector(3 downto 0); z : out std_logic); end s;
architecture a of s is begin z <= p(3) xor p(2) xor p(1) xor p(0); end a;
`;
const OUT = `${IEEE}
entity s is port (a : in std_logic; q : out std_logic_vector(3 downto 0)); end s;
architecture a of s is begin q <= a & (not a) & a & (not a); end a;
`;
const GENERIC = `${IEEE}
entity s is generic (n : positive := 4); port (p : in std_logic_vector(n-1 downto 0); z : out std_logic); end s;
architecture a of s is begin z <= p(n-1) xor p(0); end a;
`;
const INOUT = `${IEEE}
entity s is port (e : in std_logic; b : inout std_logic_vector(3 downto 0)); end s;
architecture a of s is begin b <= "0101" when e = '1' else "ZZZZ"; end a;
`;
// (the instance on line 9 of the file, its port map on line 10)
const top = (sub, map, { ports = 'v : in std_logic_vector(7 downto 0); y : out std_logic', decl = '', unit = 'entity work.s', before = '' } = {}) => `${sub}${IEEE}
entity t is port (${ports}); end t;
architecture a of t is ${decl}
begin ${before}
  u : ${unit}
    port map (${map});
end a;
`;
const component = w => ({ decl: `component s port (p : in std_logic_vector(${w - 1} downto 0); z : out std_logic); end component;`, unit: 's' });
const byGeneric = (n, w, unit) => ({ decl: `component s generic (n : positive := ${n}); port (p : in std_logic_vector(${w}-1 downto 0); z : out std_logic); end component;`, unit });
const checked = (text, more = [], standard) => {
  const srcs = [{ path: 't.vhd', lang: 'vhdl', text, ...(standard === '2008' ? { vhdl2008: true } : {}) }, ...more];
  const lib = compile([...primitiveSources(srcs), ...srcs]), design = elaborate(lib, 't');
  const elab = [...lib.errors, ...design.diags].map(d => `${d.severity} ${d.line} ${d.message}`);
  return { elab, srcs, diags: designChecks(lib, design, { lint: true, sources: srcs }) };
};
const errors = (text, more, standard) => { const r = checked(text, more, standard); assert.deepEqual(r.elab, []); return r.diags.filter(d => d.severity !== 'warning'); };

// [what, the design, the association at fault (the error is at its actual; a component's own, at the association), its message, in Portuguese]
const CASES = [
  ['a part shorter than the port', top(IN, 'p => v(2 downto 0), z => y'), 'p =>',
    'Port p of s has 4 bits, and v(2 downto 0) has 3: connect 4 bits.', 'O porto p de s tem 4 bits, e v(2 downto 0) tem 3: ligue 4 bits.'],
  ['a longer vector', top(IN, 'p => v, z => y'), 'p =>', 'Port p of s has 4 bits, and v has 8: connect 4 bits.', 'O porto p de s tem 4 bits, e v tem 8: ligue 4 bits.'],
  ['by position', top(IN, 'v, y'), 'v, y', 'Port p of s has 4 bits, and v has 8: connect 4 bits.', 'O porto p de s tem 4 bits, e v tem 8: ligue 4 bits.'],
  ['an output, shorter', top(OUT, 'a => a, q => y', { ports: 'a : in std_logic; y : out std_logic_vector(2 downto 0)' }), 'q =>',
    'Port q of s has 4 bits, and y has 3: connect 4 bits.', 'O porto q de s tem 4 bits, e y tem 3: ligue 4 bits.'],
  ['an output, longer', top(OUT, 'a => a, q => y', { ports: 'a : in std_logic; y : out std_logic_vector(7 downto 0)' }), 'q =>',
    'Port q of s has 4 bits, and y has 8: connect 4 bits.', 'O porto q de s tem 4 bits, e y tem 8: ligue 4 bits.'],
  ['a literal', top(IN, 'p => "101", z => y', { ports: 'y : out std_logic' }), 'p =>',
    'Port p of s has 4 bits, and "101" has 3: connect 4 bits.', 'O porto p de s tem 4 bits, e "101" tem 3: ligue 4 bits.'],
  ['a constant', top(IN, 'p => c, z => y', { ports: 'y : out std_logic', decl: 'constant c : std_logic_vector(7 downto 0) := "00000101";' }), 'p =>',
    'Port p of s has 4 bits, and c has 8: connect 4 bits.', 'O porto p de s tem 4 bits, e c tem 8: ligue 4 bits.'],
  ['the port in parts', top(IN, 'p(3 downto 2) => v(0 downto 0), p(1 downto 0) => v(2 downto 1), z => y'), 'p(3 downto 2) =>',
    'p(3 downto 2) of s has 2 bits, and v(0 downto 0) has 1: connect 2 bits.', 'p(3 downto 2) de s tem 2 bits, e v(0 downto 0) tem 1: ligue 2 bits.'],
  ['an output in parts', top(OUT, 'a => a, q(3 downto 1) => y(7 downto 5), q(0 downto 0) => y(1 downto 0)', { ports: 'a : in std_logic; y : out std_logic_vector(7 downto 0)' }), 'q(0 downto 0) =>',
    'q(0 downto 0) of s has 1 bit, and y(1 downto 0) has 2: connect 1 bit.', 'q(0 downto 0) de s tem 1 bit, e y(1 downto 0) tem 2: ligue 1 bit.'],
  ["a generic's length", top(GENERIC, 'p => v(3 downto 0), z => y', { unit: 'entity work.s generic map (n => 6)' }), 'p =>',
    'Port p of s has 6 bits, and v(3 downto 0) has 4: connect 6 bits.', 'O porto p de s tem 6 bits, e v(3 downto 0) tem 4: ligue 6 bits.'],
  ['a component', top(IN, 'p => v(2 downto 0), z => y', component(4)), 'p =>',
    'Port p of s has 4 bits, and v(2 downto 0) has 3: connect 4 bits.', 'O porto p de s tem 4 bits, e v(2 downto 0) tem 3: ligue 4 bits.'],
  ['a component shorter than its entity', top(IN, 'p => v(2 downto 0), z => y', component(3)), 'p =>',
    'Port p of s has 4 bits in its entity, and 3 in its component: declare the component as the entity is.', 'O porto p de s tem 4 bits na sua entidade, e 3 no seu componente: declare o componente como está a entidade.'],
  ['a component longer than its entity', top(IN, 'p => v, z => y', component(8)), 'p =>',
    'Port p of s has 4 bits in its entity, and 8 in its component: declare the component as the entity is.', 'O porto p de s tem 4 bits na sua entidade, e 8 no seu componente: declare o componente como está a entidade.'],
  // (what is connected is measured against the component, as in XST: HDLParsers:837)
  ["a component longer than its entity, the vector as the entity's", top(IN, 'p => v(3 downto 0), z => y', component(8)), 'p =>',
    'Port p of s has 8 bits in its component, and v(3 downto 0) has 4: connect 8 bits, or declare the component as the entity is, with 4.',
    'O porto p de s tem 8 bits no seu componente, e v(3 downto 0) tem 4: ligue 8 bits, ou declare o componente como está a entidade, com 4.'],
  ["a component shorter than its entity, the vector as the entity's", top(IN, 'p => v(3 downto 0), z => y', component(3)), 'p =>',
    'Port p of s has 3 bits in its component, and v(3 downto 0) has 4: connect 3 bits, or declare the component as the entity is, with 4.',
    'O porto p de s tem 3 bits no seu componente, e v(3 downto 0) tem 4: ligue 3 bits, ou declare o componente como está a entidade, com 4.'],
  ["an output of a component shorter than its entity, the vector as the entity's", top(OUT, 'a => a, q => y', { ports: 'a : in std_logic; y : out std_logic_vector(3 downto 0)',
    decl: 'component s port (a : in std_logic; q : out std_logic_vector(2 downto 0)); end component;', unit: 's' }), 'q =>',
    'Port q of s has 3 bits in its component, and y has 4: connect 3 bits, or declare the component as the entity is, with 4.',
    'O porto q de s tem 3 bits no seu componente, e y tem 4: ligue 3 bits, ou declare o componente como está a entidade, com 4.'],
  ["a component's length by its generic", top(GENERIC, 'p => v(4 downto 0), z => y', byGeneric(4, 'n', 's generic map (n => 6)')), 'p =>',
    'Port p of s has 6 bits, and v(4 downto 0) has 5: connect 6 bits.', 'O porto p de s tem 6 bits, e v(4 downto 0) tem 5: ligue 6 bits.'],
  ["a component whose length by its generic is not its entity's", top(GENERIC, 'p => v(6 downto 0), z => y', byGeneric(4, 'n+1', 's generic map (n => 6)')), 'p =>',
    'Port p of s has 6 bits in its entity, and 7 in its component: declare the component as the entity is.', 'O porto p de s tem 6 bits na sua entidade, e 7 no seu componente: declare o componente como está a entidade.'],
  ['a component wrong for a port left open', top(OUT, 'a => a, q => open', { ports: 'a : in std_logic; y : out std_logic', decl: 'component s port (a : in std_logic; q : out std_logic_vector(2 downto 0)); end component;', unit: 's' }), 'q =>',
    'Port q of s has 4 bits in its entity, and 3 in its component: declare the component as the entity is.', 'O porto q de s tem 4 bits na sua entidade, e 3 no seu componente: declare o componente como está a entidade.'],
  ['an inout', top(INOUT, 'e => e, b => b', { ports: 'e : in std_logic; b : inout std_logic_vector(2 downto 0)' }), 'b =>',
    'Port b of s has 4 bits, and b has 3: connect 4 bits.', 'O porto b de s tem 4 bits, e b tem 3: ligue 4 bits.'],
  ['an array of vectors', top(`package k is type arr is array (natural range <>) of bit_vector(3 downto 0); end k;
entity s is port (m : in work.k.arr(0 to 3); z : out bit); end s; architecture a of s is begin z <= m(0)(0); end a;
`, 'm => m, z => y', { ports: 'y : out bit', decl: 'signal m : work.k.arr(0 to 2);' }), 'm =>',
    'Port m of s has 4 elements, and m has 3: connect 4 elements.', 'O porto m de s tem 4 elementos, e m tem 3: ligue 4 elementos.'],
  ['a primitive', top('', "DO => o, ADDR => v, CLK => c, DI => o, DIP => \"0\", EN => '1', SSR => '0', WE => '0'", {
    ports: 'v : in std_logic_vector(7 downto 0); c : in std_logic; o : inout std_logic_vector(7 downto 0)', unit: 'RAMB16_S9' }).replace('entity t', 'library unisim; use unisim.vcomponents.all;\nentity t'), 'ADDR =>',
    'Port addr of ramb16_s9 has 11 bits, and v has 8: connect 11 bits.', 'O porto addr de ramb16_s9 tem 11 bits, e v tem 8: ligue 11 bits.'],
];

test('each case XST refuses: an error at its place in the port map, its Portuguese and its help', () => {
  for (const [what, text, place, en, pt] of CASES) {
    const lines = text.split('\n'), line = lines.findIndex(l => l.includes('port map')) + 1, col = lines[line - 1].indexOf(place) + 1 + (/=>$/.test(place) && !en.includes(' in its entity') ? place.length + 1 : 0);
    for (const std of ['93', '2008']) {
      const found = errors(text, [], std);
      assert.deepEqual(found.map(d => [d.severity, d.file, d.line, d.col, d.check, d.message]), [['error', 't.vhd', line, col, 'port-length', en]], `${what}, VHDL-${std}`);
    }
    assert.equal(hdlText(en), pt, what);
    for (const d of [{ check: 'port-length', message: en }, { message: en }]) assert.equal(hintFor(d)?.id, 'port-length', what);
    // (the flows' front end, which does not know the files' standards: refused too, once)
    assert.deepEqual(flowFrontEnd([{ path: 't.vhd', lang: 'vhdl', text }], 't').errors, [`t.vhd:${line} ${en}`], what);
  }
  assert.equal(hdlText('Port p of s has 4 bits, and what is connected to it has 3: connect 4 bits.'), 'O porto p de s tem 4 bits, e o que lhe está ligado tem 3: ligue 4 bits.');
});

test('what XST takes has nothing said', () => {
  const none = (what, text, more) => assert.deepEqual(errors(text, more).map(d => d.message), [], what);
  none('a part as long as the port, of other indexes', top(IN, 'p => v(7 downto 4), z => y'));
  none('by position', top(IN, 'v(3 downto 0), y'));
  none('an output', top(OUT, 'a => a, q => y', { ports: 'a : in std_logic; y : out std_logic_vector(0 to 3)' }));
  none('a literal', top(IN, 'p => "0101", z => y'));
  none('the port in parts', top(IN, 'p(3 downto 2) => v(1 downto 0), p(1) => v(2), p(0) => v(3), z => y'));
  none("a generic's length", top(GENERIC, 'p => v(5 downto 0), z => y', { unit: 'entity work.s generic map (n => 6)' }));
  none("a generic's length, its default", top(GENERIC, 'p => v(3 downto 0), z => y'));
  none('a component', top(IN, 'p => v(3 downto 0), z => y', component(4)));
  none('a component, by its generic', top(GENERIC, 'p => v(5 downto 0), z => y', byGeneric(4, 'n', 's generic map (n => 6)')));
  none("a component's generic, its default, the entity's", top(GENERIC, 'p => v(3 downto 0), z => y', byGeneric(4, 'n', 's')));
  // (the component's default is the instance's value: the entity's own does not count)
  none("a component's generic, its default, another than the entity's", top(GENERIC, 'p => v, z => y', byGeneric(8, 'n', 's')));
  none('a component of a port with no length of its own', top(IN.replace('(3 downto 0)', '').replace(/z <= .*?;/, "z <= p(p'left) xor p(p'right);"), 'p => v(2 downto 0), z => y', component(3)));
  // (a length that is not known: a function's of the generic)
  none('a component of a length not known', top(GENERIC, 'p => v(3 downto 0), z => y', byGeneric(4, 'integer(real(n))', 's')));
  none('an inout', top(INOUT, 'e => e, b => b', { ports: 'e : in std_logic; b : inout std_logic_vector(3 downto 0)' }));
  none('an aggregate with others', top(IN, "p => (others => '0'), z => y"));
  none('open', top(OUT, 'a => a, q => open', { ports: 'a : in std_logic; y : out std_logic' }));
  // (a port with no length of its own takes its actual's)
  none('an unconstrained port', top(IN.replace('(3 downto 0)', '').replace(/z <= .*?;/, "z <= p(p'left) xor p(p'right);"), 'p => v(2 downto 0), z => y'));
  // (numbers have no length to compare: a subtype's range is not one)
  none('numbers', top(`entity s is port (n : in natural range 0 to 15; z : out bit); end s; architecture a of s is begin z <= '1' when n = 3 else '0'; end a;\n`, 'n => i, z => y', { ports: 'i : in integer range 0 to 7; y : out bit' }));
});

test('one mistake has one message: an instance made more than once, a type error on the same connection', () => {
  const twice = top(IN, 'p => v(2 downto 0), z => y(i)', { ports: 'v : in std_logic_vector(7 downto 0); y : out std_logic_vector(2 downto 0)', before: 'g : for i in 0 to 2 generate' }).replace('\nend a;\n`', '').replace(/\);\nend a;\n$/, '); end generate;\nend a;\n');
  assert.deepEqual(errors(twice).map(d => d.message), ['Port p of s has 4 bits, and v(2 downto 0) has 3: connect 4 bits.']);
  // (each at its own length, of a generate's parameter: the one that is wrong)
  const each = top(IN, 'p => v(i downto 0), z => y(i)', { ports: 'v : in std_logic_vector(7 downto 0); y : out std_logic_vector(3 downto 2)', before: 'g : for i in 2 to 3 generate' }).replace(/\);\nend a;\n$/, '); end generate;\nend a;\n');
  assert.deepEqual(errors(each).map(d => d.message), ['Port p of s has 4 bits, and v(i downto 0) has 3: connect 4 bits.']);
  const type = top(IN, 'p => n, z => y', { ports: 'y : out std_logic', decl: 'signal n : unsigned(2 downto 0);' });
  assert.deepEqual(errors(type).map(d => [d.check, d.message]), [['expression-type', 'Port p of s is a std_logic_vector, and n is an unsigned: write std_logic_vector(n).']]);
  assert.deepEqual(flowFrontEnd([{ path: 't.vhd', lang: 'vhdl', text: type }], 't').errors, ['t.vhd:9 Port p of s is a std_logic_vector, and n is an unsigned: write std_logic_vector(n).']);
});

test("a component of a package, or of an instance made many times, is measured as one of the architecture's", () => {
  const pack = `${IEEE} package k is component s port (p : in std_logic_vector(2 downto 0); z : out std_logic); end component; end k;\n`;
  const use = text => (pack + text).replace('entity t is', 'use work.k.all; entity t is');
  assert.deepEqual(errors(use(top(IN, 'p => v(3 downto 0), z => y', { unit: 's' }))).map(d => d.message),
    ['Port p of s has 3 bits in its component, and v(3 downto 0) has 4: connect 3 bits, or declare the component as the entity is, with 4.']);
  const many = map => top(IN, map, { ...component(3), ports: 'v : in std_logic_vector(7 downto 0); y : out std_logic_vector(2 downto 0)', before: 'g : for i in 0 to 2 generate' }).replace(/\);\nend a;\n$/, '); end generate;\nend a;\n');
  assert.equal(errors(many('p => v(3 downto 0), z => y(i)')).length, 1);
  assert.equal(errors(many('p => v(2 downto 0), z => y(i)')).length, 1);
});

test('a comment silences it; a component with no entity has its own error alone', () => {
  assert.deepEqual(errors(top(IN, 'p => v, z => y').replace('z => y);', 'z => y);   -- silinx: ignore port-length')), []);
  for (const w of ['2 downto 0', '3 downto 0']) {
    const r = checked(top('', `p => v(${w}), z => y`, component(4)));
    assert.deepEqual([r.elab, r.diags], [["error 5 module/entity 's' not found (instance 'u')"], []], w);
  }
});

test("Verilog's connections stay as they are", () => {
  const sub = { path: 's.v', lang: 'verilog', text: 'module s (input [3:0] p, output z); assign z = ^p; endmodule\n' };
  // (a Verilog module in a VHDL file)
  assert.deepEqual(errors(top('', 'p => v(2 downto 0), z => y', component(3)), [sub]), []);
  // (a Verilog file: of a Verilog module, of a VHDL entity)
  for (const more of [sub, { path: 's.vhd', lang: 'vhdl', text: IN }]) {
    const srcs = [{ path: 't.v', lang: 'verilog', text: 'module t (input [7:0] v, output y); s u (.p(v[2:0]), .z(y)); endmodule\n' }, more];
    const lib = compile(srcs), design = elaborate(lib, 't');
    assert.deepEqual(designChecks(lib, design, { lint: false, sources: srcs }), []);
  }
});

test("a primitive's port is of the type the library declares: a bit given to a vector of one is an error", () => {
  const memory = (dip, decl = '', use = 'use unisim.vcomponents.all;') => top('', `DO => o, ADDR => v, CLK => c, DI => o, DIP => ${dip}, EN => '1', SSR => '0', WE => '0'`, {
    ports: 'v : in std_logic_vector(10 downto 0); c : in std_logic; o : inout std_logic_vector(7 downto 0)', unit: 'RAMB16_S9', decl }).replace('entity t', `library unisim; ${use}\nentity t`);
  const en = 'Port DIP of ramb16_s9 is a std_logic_vector, and \'0\' is a character literal: a vector is written with double quotes, "0".';
  for (const std of ['93', '2008']) {
    const text = memory("'0'"), line = text.split('\n').findIndex(l => l.includes('port map'));
    assert.deepEqual(errors(text, [], std).map(d => [d.severity, d.line, d.col, d.check, d.message]), [['error', line + 1, text.split('\n')[line].indexOf("'0', EN") + 1, 'expression-type', en]]);
    assert.deepEqual(errors(memory('"0"'), [], std), []);
  }
  assert.deepEqual(errors(memory('c')).map(d => d.message), ['Port DIP of ramb16_s9 is a std_logic_vector, and c is a std_logic: convert it.']);
  assert.equal(hdlText(en), 'O porto DIP de ramb16_s9 é um std_logic_vector, e \'0\' é um literal de carácter: um vetor escreve-se com aspas, "0".');
  assert.deepEqual(flowFrontEnd([{ path: 't.vhd', lang: 'vhdl', text: memory("'0'") }], 't').errors.length, 1);
  // (a component the design declares, or an entity of its own of that name, is what counts)
  const own = memory("'0'", "component RAMB16_S9 port (DO : out std_logic_vector(7 downto 0); ADDR : in std_logic_vector(10 downto 0); CLK : in std_logic; DI : in std_logic_vector(7 downto 0); DIP : in std_logic; EN, SSR, WE : in std_logic); end component;", '');
  assert.deepEqual(errors(own).filter(d => d.check === 'expression-type'), []);
});
