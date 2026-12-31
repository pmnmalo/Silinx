// A VHDL function or procedure declared first and given its body later in the same declarative part (IEEE 1076-1993, 2.1, 2.2; #12068):
// of an architecture, a process, a subprogram, a block, a generate, an entity, as in a package. The circuit against its RTL, the
// simulation against the same design with no declaration before its bodies, and what is never given a body.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffSynth } from './diff-synth.js';
import { designOf } from './compiled-diff.js';
import { Simulator } from '../core/simulator.js';
import { parse } from '../packages/silinx-hdl/src/vhdl/parser.js';

const LIB = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\n';
const PORTS = 'port (a, b, c : in std_logic; y : out std_logic)';
const design = (decls, stmts, ent = '') => `${LIB}entity t is ${PORTS}; ${ent} end;\narchitecture r of t is\n${decls}\nbegin\n${stmts}\nend;`;
const MAJ = 'function maj(x, y, z : std_logic) return std_logic', MAJB = `${MAJ} is begin return (x and y) or (x and z) or (y and z); end;`;
const inv = (x, y) => (x === y ? 1 : 0);
const maj = (a, b, c) => +(a + b + c > 1);

// name: [the text, y by a, b, c]
const FORMS = {
  'an architecture\'s function': [design(`${MAJ};\n${MAJB}`, 'y <= maj(a, b, c);'), maj],
  'an entity\'s': [design('', 'y <= maj(a, b, c);', `${MAJ}; ${MAJB}`), maj],
  'a process\'s': [design('', `process (a, b, c) ${MAJ}; ${MAJB} begin y <= maj(a, b, c); end process;`), maj],
  'a subprogram\'s own': [design(`function g(x, y, z : std_logic) return std_logic is ${MAJ}; ${MAJB} begin return not maj(x, y, z); end;`, 'y <= g(a, b, c);'), (a, b, c) => 1 - maj(a, b, c)],
  'a block\'s': [design('', `k : block ${MAJ}; ${MAJB} begin y <= maj(a, b, c); end block;`), maj],
  'a generate\'s': [design('signal v : std_logic_vector(0 to 1);', `g : for i in 0 to 1 generate ${MAJ}; ${MAJB} begin v(i) <= maj(a, b, c); end generate; y <= v(0) and v(1);`), maj],
  'a procedure\'s out parameter': [design('procedure p(x, z : in std_logic; q : out std_logic);\nprocedure p(x, z : in std_logic; q : out std_logic) is begin q := x xnor z; end;',
    'process (a, b) variable v : std_logic; begin p(a, b, v); y <= v; end process;'), inv],
  'a procedure that drives a signal': [design('procedure p(signal x, z : in std_logic; signal q : out std_logic);\nprocedure p(signal x, z : in std_logic; signal q : out std_logic) is begin q <= x xnor z; end;',
    'p(a, b, y);'), inv],
  'overloads, their parameters of the same names, their bodies in another order': [design(`function f(x : std_logic; n : integer) return std_logic; function f(x : std_logic; n : boolean) return std_logic; function f(x : std_logic; n : std_logic_vector) return std_logic;
function f(x : std_logic; n : std_logic_vector) return std_logic is begin return x xnor n(n'left); end;
function f(x : std_logic; n : boolean) return std_logic is begin if n then return not x; end if; return x; end;
function f(x : std_logic; n : integer) return std_logic is begin if n = 3 then return x; end if; return '0'; end;`, 'y <= f(a, 3) xor f(b, true) xor f(c, "10");'), (a, b, c) => 1 - (a ^ b ^ c)],
  'two that call each other': [design(`function odd(v : std_logic_vector; n : natural) return std_logic;
function even(v : std_logic_vector; n : natural) return std_logic is begin if n = 0 then return '1'; end if; if v(n - 1) = '1' then return odd(v, n - 1); end if; return even(v, n - 1); end;
function odd(v : std_logic_vector; n : natural) return std_logic is begin if n = 0 then return '0'; end if; if v(n - 1) = '1' then return even(v, n - 1); end if; return odd(v, n - 1); end;
signal s : std_logic_vector(2 downto 0);`, 's <= a & b & c; y <= odd(s, 3);'), (a, b, c) => a ^ b ^ c],
  'a default in the declaration alone': [design('function f(x : std_logic; n : boolean := true) return std_logic;\nfunction f(x : std_logic; n : boolean) return std_logic is begin if n then return not x; end if; return x; end;', 'y <= f(a) xor f(b, false);'), inv],
  'a constant declared between, which the body reads': [design(`function f(x : std_logic) return std_logic;\nconstant K : std_logic := '1';\nfunction f(x : std_logic) return std_logic is begin return x xor K; end;`, 'y <= f(a);'), a => 1 - a],
  'a vector\'s type, its bounds in another base, its package written': [design(`function f(v : ieee.std_logic_1164.std_logic_vector(16#2# downto 0)) return std_logic;\nfunction f(v : std_logic_vector(2 downto 0)) return std_logic is begin return v(2) and v(0); end;`, 'y <= f(a & b & c);'), (a, b, c) => a & c],
  'an impure one, by its declaration': [design('signal s : std_logic;\nimpure function f(x : std_logic) return std_logic;\nfunction f(x : std_logic) return std_logic is begin return x and s; end;', 's <= b; process (a, s) begin y <= f(a); end process;'), (a, b) => a & b],
  'a package\'s, a default in its declaration alone': [`${LIB}package pk is function f(x : std_logic; n : boolean := true) return std_logic; end;\npackage body pk is function f(x : std_logic; n : boolean) return std_logic is begin if n then return not x; end if; return x; end; end;\n${design('', 'y <= f(a);').replace(LIB, `${LIB}use work.pk.all;\n`)}`, a => 1 - a],
};

for (const [name, [text, want]] of Object.entries(FORMS)) {
  test(`#12068 declared, then given its body: ${name}: in the simulation`, () => {
    const tb = `${text}\n${LIB}entity tb is end;\narchitecture s of tb is signal v : unsigned(2 downto 0) := "000"; signal y : std_logic; begin u : entity work.t port map (v(2), v(1), v(0), y);
process begin for i in 0 to 7 loop v <= to_unsigned(i, 3); wait for 10 ns; report "y " & integer'image(i) & " " & std_logic'image(y); end loop; wait; end process; end;`;
    const d = designOf([{ path: 't.vhd', lang: 'vhdl', text: tb }], 'tb');
    const sim = new Simulator(d, { files: new Map([['t.vhd', tb]]) });
    sim.run(1e6);
    const said = [...sim.log.map(l => l.text).join('\n').matchAll(/y (\d) '(.)'/g)].map(m => m[2]).join('');
    assert.equal(said, Array.from({ length: 8 }, (_, i) => want(i >> 2, i >> 1 & 1, i & 1)).join(''));
  });
  test(`#12068 declared, then given its body: ${name}: in the circuit`, async () => {
    const r = await diffSynth({ name: 't', sources: [{ path: 't.vhd', lang: 'vhdl', text }], top: 't', sim: { cycles: 24 } });
    assert.equal(r.status, 'pass', r.reason);
    assert.deepEqual(r.warnings, []);
    assert.ok(Object.keys(r.cells).some(k => /^(LUT|INV|MUX)/.test(k)), 'some logic');
  });
}

test('#12068 a declaration never given its body is an error at its line; a package\'s own is not', () => {
  const errors = text => parse(text, 't.vhd').errors.map(e => `${e.severity} ${e.line}: ${e.message}`);
  const never = (what, line) => `error ${line}: ${what} is declared here and never given a body with these parameters`;
  const F = 'function f(x : std_logic) return std_logic', B = 'is begin return x; end;';
  assert.deepEqual(errors(design(`${F};`, 'y <= a;')), [never("function 'f'", 4)]);
  assert.deepEqual(errors(design('procedure p(x : std_logic);', 'y <= a;')), [never("procedure 'p'", 4)]);
  assert.deepEqual(errors(design(`${F};\nfunction f(x : bit) return std_logic is begin return '1'; end;`, 'y <= a;')), [never("function 'f'", 4)], 'another type');
  assert.deepEqual(errors(design(`${F};\nfunction f(z : std_logic) return std_logic is begin return z; end;`, 'y <= a;')), [never("function 'f'", 4)], 'another name');
  assert.deepEqual(errors(design(`${F};`, `process (a) ${F} ${B} begin y <= f(a); end process;`)), [never("function 'f'", 4)], 'a body in another part');
  assert.deepEqual(errors(design(`${F} ${B}\n${F};`, 'y <= a;')), [never("function 'f'", 5)], 'after its body');
  assert.deepEqual(errors(design(`${F};\n${F};\n${F} ${B}`, 'y <= a;')), [never("function 'f'", 5)], 'declared twice');
  assert.deepEqual(errors(design('', `process (a)\n${F}; begin y <= a; end process;`)), [never("function 'f'", 7)], "a process's");
  assert.deepEqual(errors(`${LIB}package pk is ${F}; end;`), [], "a package's: its body may be in another file");
  assert.deepEqual(errors(design(`${F};\n${F} ${B}`, 'y <= f(a);')), []);
  // (a body with an error has its own alone)
  const bad = errors(design(`${F};\n${F} is begin return x +; end;`, 'y <= f(a);'));
  assert.ok(bad.length && !bad.some(m => /never given/.test(m)), bad.join('\n'));
});

test('#12068 a function that is not pure is told of once, at its body, declared first or not', () => {
  const of = first => parse(design(`signal s : std_logic;\n${first}\nfunction f(x : std_logic) return std_logic is begin return x and s; end;`, 'y <= f(a);'), 't.vhd').errors.map(e => `${e.severity} ${e.line} ${e.message}`);
  assert.equal(of('').length, 1);
  assert.deepEqual(of('function f(x : std_logic) return std_logic;'), of(''));
});
