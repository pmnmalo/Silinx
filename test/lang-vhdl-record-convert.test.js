// VHDL's conversion of a record to its own type, rec(x) (#11852; IEEE 1076-1993, 7.3.5), which stopped the simulation with an internal error:
// of a whole record, of one in a record or in an array, of an array to its own type, through a package and a port. The values are the
// input's own; to another record type it is an error, as GHDL 6.1 has it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { translateSource } from '../core/translate.js';
import { hdlText } from '../web/js/i18n-hdl.js';
import { diffSynth } from './diff-synth.js';
import { outW } from './lang-util.js';

const LIB = 'library ieee; use ieee.std_logic_1164.all;\n', V = 'std_logic_vector(3 downto 0)';
const PACKAGE = `${LIB}package pk is
type rec is record f : ${V}; g : std_logic; end record; type oth is record f : ${V}; g : std_logic; end record; subtype srec is rec;
type nest is record r : rec; h : std_logic; end record; type recs is array (0 to 1) of rec; type urecs is array (natural range <>) of rec;
type words is array (0 to 1) of ${V}; type bits is array (0 to 3) of std_logic; function id(v : rec) return rec; end package;
package body pk is function id(v : rec) return rec is begin return rec(v); end; end package body;
`;
const PASS = `${PACKAGE}${LIB}use work.pk.all;\nentity pass is generic (n : integer := 1); port (i : in rec; o : out rec); end; architecture a of pass is begin o <= rec(i); end;\n`;
const design = (type, set, value, read) => `${PASS}${LIB}use work.pk.all;
entity t is port (d : in ${V}; y : out ${V}); end;
architecture a of t is signal x, z : ${type}; begin
${set}
${value.includes(';') ? value : `z <= ${value};`}
y <= ${read}; end;
`;
const REC = 'x.f <= d; x.g <= d(0);', NEST = 'x.r.f <= d; x.r.g <= d(1); x.h <= d(0);', RECS = 'x(0).f <= d; x(0).g <= d(0); x(1).f <= not d; x(1).g <= d(1);';
const TAKEN = {
  'a record': ['rec', REC, 'rec(x)', 'z.f'],
  'its bit': ['rec', REC, 'rec(x)', 'z.f(3 downto 1) & z.g'],
  'a subtype of it': ['rec', REC, 'srec(x)', 'z.f'],
  'in a function': ['rec', REC, 'id(x)', 'z.f'],
  "of a function's result": ['rec', REC, 'rec(id(x))', 'z.f'],
  'in a process, by a variable': ['rec', REC, 'process (x) variable w : rec; begin w := rec(x); z <= rec(w); end process;', 'z.f'],
  'through a port, in two instances': ['rec', REC, 'z.g <= m.g; z.f <= m.f; u : entity work.pass port map (x, k); v : entity work.pass generic map (2) port map (rec(k), m);', 'z.f'],
  'a record with a record in it': ['nest', NEST, 'nest(x)', 'z.r.f'],
  'the record in it': ['nest', NEST, 'z.r <= rec(x.r); z.h <= x.h;', 'z.r.f(3 downto 2) & z.r.g & z.h'],
  'an array of records': ['recs', RECS, 'recs(x)', 'z(0).f'],
  'an array of records with no bounds': ['recs', RECS, 'recs(urecs(x))', 'z(0).f(3 downto 2) & z(1).g & z(0).g'],
  'an element of one': ['recs', RECS, 'z(1) <= rec(x(0)); z(0) <= rec(x(1));', 'z(1).f'],
  'an array of vectors': ['words', 'x(0) <= d; x(1) <= not d;', 'words(x)', 'z(0)'],
  'an array of bits': ['bits', 'x(0) <= d(3); x(1) <= d(2); x(2) <= d(1); x(3) <= d(0);', 'bits(x)', 'z(0) & z(1) & z(2) & z(3)'],
};
const textOf = ([type, set, value, read]) => design(type, set, value, read).replace('signal x, z : rec;', 'signal x, z, k, m : rec;');
const bench = (text) => `${text}${LIB}entity tb is end; architecture a of tb is function s(v : ${V}) return string is begin
return std_logic'image(v(3)) & std_logic'image(v(2)) & std_logic'image(v(1)) & std_logic'image(v(0)); end; signal d, y : ${V} := "1010"; begin
u : entity work.t port map (d, y); process begin wait for 1 ns; report s(y); d <= "0111"; wait for 1 ns; report s(y); wait; end process; end;`;

test('#11852 simulated: the value of what is converted, no warning', () => {
  for (const [name, form] of Object.entries(TAKEN)) assert.deepEqual([name, ...outW(bench(textOf(form)))], [name, "'1''0''1''0'", "'0''1''1''1'"]);
});
test('#11852 synthesized: the netlist does as the simulation', { timeout: 300000 }, async () => {
  const got = [], registers = (name) => (/^an (array|element)/.test(name) ? ['x', 'z'].map((m) => `Warning: Replacing memory \\${m} with list of registers.`) : []);
  for (const [name, form] of Object.entries(TAKEN)) {
    const r = await diffSynth({ name, sources: [{ path: 't.vhd', lang: 'vhdl', text: textOf(form) }], top: 't', sim: { cycles: 40 } });
    got.push([name, r.status, r.mismatch ?? null, r.warnings.map((w) => w.replace(/ See .*/, '')).sort(), !!r.idle, r.reason ?? null]);
  }
  // (the warnings: Yosys's, of any small array)
  assert.deepEqual(got, Object.keys(TAKEN).map((name) => [name, 'pass', null, registers(name), false, null]));
});
test('#11852 to another record type, though its fields are the same, or of no record: an error', () => {
  const said = (value, type = 'rec', set = REC) => elaborate(compile([{ path: 't.vhd', lang: 'vhdl', text: textOf([type, set, value, type === 'rec' ? 'z.f' : 'z(0)']) }]), 't').diags.map((m) => `${m.severity}: ${m.message}`);
  const no = (type) => [`error: a conversion to '${type}' of a value that is no record of that type`];
  assert.deepEqual(said('z.f <= d; z.g <= d(0); process (x) variable w : oth; begin w := oth(x); end process;'), no('oth'));
  assert.deepEqual(said('rec(d)'), no('rec'));
  assert.deepEqual(said('rec(x)', 'words', 'x(0) <= d; x(1) <= d;'), no('rec'));
  assert.equal(hdlText("a conversion to 'oth' of a value that is no record of that type"), "uma conversão para 'oth' de um valor que não é um registo desse tipo");
});
test('#11852 translated to Verilog: records and whole arrays are refused, as with no conversion', () => {
  const said = (form) => translateSource(textOf(form), { path: 't.vhd', to: 'verilog' }).errors.map((e) => e.message);
  for (const name of ['a record', 'an array of vectors']) {
    const [type, set, value, read] = TAKEN[name], errors = said([type, set, value, read]);
    assert.ok(errors.length && errors.every((m) => m.endsWith('cannot be translated to Verilog')), `${name}: ${errors.join('; ')}`);
  }
});
