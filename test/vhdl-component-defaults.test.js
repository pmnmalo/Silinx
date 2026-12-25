// A generic that a VHDL instance does not map takes its component's default, not the entity's (#10893), as in XST (both of its
// designs, a component larger than its entity, 8 and 4, elaborated with n = 8): the elaborated values, the simulation, the synthesis's
// Verilog, the checks, the translation to Verilog and the
// conversion to a schematic.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { hintFor } from '../core/hints.js';
import { hdlText } from '../web/js/i18n-hdl.js';
import { designChecks } from '../core/lint.js';
import { toVerilog } from '../core/synth-verilog.js';
import { convertModuleToSchematic } from '../core/hdl-to-sch.js';
import { translateSource } from '../core/translate.js';

const IEEE = 'library ieee; use ieee.std_logic_1164.all;';
const src = (path, text) => ({ path, text, lang: /\.v$/.test(path) ? 'verilog' : 'vhdl' });
const sub = def => src('s.vhd', `${IEEE}
entity s is generic (n : positive${def ? ` := ${def}` : ''}); port (p : in std_logic_vector(n-1 downto 0); z : out std_logic); end s;
architecture a of s is begin z <= p(n-1) xor p(0); end a;
`);
const component = def => `component s generic (n : positive${def ? ` := ${def}` : ''}); port (p : in std_logic_vector(n-1 downto 0); z : out std_logic); end component;`;
/** A top whose instance's vector is `w` bits long; `y` is s's z. */
const top = (w, { decl = '', inst = 's', use = '' } = {}) => src('t.vhd', `${IEEE}${use}
entity t is port (v : in std_logic_vector(${w - 1} downto 0); y : out std_logic); end t;
architecture a of t is
  ${decl}
begin
  u : ${inst} port map (p => v, z => y);
end a;
`);
const said = list => list.map(e => `${e.file}:${e.line}: ${e.severity}: ${e.message}`);

/** { n, given: the elaborated generic; y: the simulated y for each value of v; checks: the errors } */
function results(sources, values) {
  const lib = compile(sources), d = elaborate(lib, 't');
  assert.deepEqual(said([...lib.errors, ...d.diags]), []);
  const [p] = d.top.children[0].params;
  const checks = said(designChecks(lib, d, { lint: false, sources }));
  const w = values[0].length;
  const bench = src('tb.vhd', `${IEEE}
entity tb is end tb;
architecture sim of tb is signal v : std_logic_vector(${w - 1} downto 0); signal y : std_logic;
begin
  u : entity work.t port map (v => v, y => y);
  process begin
${values.map(x => `    v <= "${x}"; wait for 1 ns; report std_logic'image(y);`).join('\n')}
    wait;
  end process;
end sim;
`);
  const r = simulate([...sources, bench], 'tb', { until: 100000 });
  assert.deepEqual(said(r.errors), []);
  return { n: Number(p.value.v), given: p.given, y: r.sim.log.map(l => /'([01UX])'/.exec(l.text ?? l.message ?? String(l))?.[1]).filter(Boolean).join(''), checks };
}
const EIGHT = ['00000000', '10000000', '00001000', '00000001', '10000001'], FOUR = ['0000', '1000', '0010', '0001', '1001'];

test("a generic not mapped is the component's default, larger or smaller than the entity's", () => {
  // (v(7) xor v(0) of eight bits, v(3) xor v(0) of four)
  assert.deepEqual(results([sub(4), top(8, { decl: component(8) })], EIGHT), { n: 8, given: true, y: '01010', checks: [] });
  assert.deepEqual(results([sub(8), top(4, { decl: component(4) })], FOUR), { n: 4, given: true, y: '01010', checks: [] });
  // (an entity with no default of its own)
  assert.deepEqual(results([sub(null), top(8, { decl: component(8) })], EIGHT), { n: 8, given: true, y: '01010', checks: [] });
});

test('a generic that the component gives no default is mapped by the instance, whatever the entity gives', () => {
  const errors = (...sources) => { const lib = compile(sources), d = elaborate(lib, 't'); return said([...lib.errors, ...d.diags]); };
  const text = "generic 'n' of component 's' has no value: the component gives it no default, so the instance maps it", REFUSED = [`t.vhd:6: error: ${text}`];
  assert.deepEqual(errors(sub(4), top(4, { decl: component(null) })), REFUSED);
  assert.deepEqual(errors(sub(null), top(4, { decl: component(null) })), REFUSED, 'once, where the entity gives none either');
  assert.deepEqual(errors(sub(4), top(4, { decl: component(null), inst: 's generic map (n => open)' })), REFUSED);
  assert.deepEqual(results([sub(8), top(4, { decl: component(null), inst: 's generic map (4)' })], FOUR), { n: 4, given: true, y: '01010', checks: [] });
  assert.equal(hintFor({ message: text }).id, 'generic-value');
  assert.equal(hdlText(text), "o genérico 'n' do componente 's' não tem valor: o componente não lhe dá um valor por omissão, por isso a instância atribui-lhe um");
});

test("the entity's value where the component does not name the generic, or gives the same", () => {
  assert.deepEqual(results([sub(4), top(4, { decl: component(null).replace('generic (n : positive); ', '').replace('n-1', '3') })], FOUR), { n: 4, given: false, y: '01010', checks: [] });
  // (one that is the entity's too is not said to be the instance's: its module's name and its report stay as they were)
  assert.deepEqual(results([sub(4), top(4, { decl: component(4) })], FOUR), { n: 4, given: false, y: '01010', checks: [] });
  assert.deepEqual(results([sub(4), top(4, { decl: component(8), inst: 'entity work.s' })], FOUR), { n: 4, given: false, y: '01010', checks: [] });
});

test('a generic map counts before the defaults, by name and by position; open takes the default', () => {
  for (const [map, n] of [['n => 4', 4], ['4', 4], ['n => open', 8]]) {
    const r = results([sub(2), top(n, { decl: component(8), inst: `s generic map (${map})` })], n === 8 ? EIGHT : FOUR);
    assert.deepEqual([r.n, r.y, r.checks], [n, '01010', []], map);
  }
});

test("a component of a package: its default, of the package's own constants; the architecture's own component first", () => {
  const pack = src('k.vhd', `${IEEE}
package k is
  constant width : positive := 8;
  ${component('width')}
end k;
`);
  assert.deepEqual(results([pack, sub(4), top(8, { use: ' use work.k.all;' })], EIGHT), { n: 8, given: true, y: '01010', checks: [] });
  assert.deepEqual(results([pack, sub(2), top(4, { use: ' use work.k.all;', decl: component(4) })], FOUR), { n: 4, given: true, y: '01010', checks: [] });
});

test('a component of another name, bound by a configuration specification, and one of a Verilog module', () => {
  const decl = `${component(8).replace('component s', 'component other')}\n  for all : other use entity work.s(a);`;
  assert.deepEqual(results([sub(4), top(8, { decl, inst: 'other' })], EIGHT), { n: 8, given: true, y: '01010', checks: [] });
  const verilog = src('s.v', 'module s #(parameter n = 4) (input [n-1:0] p, output z); assign z = p[n-1] ^ p[0]; endmodule\n');
  assert.deepEqual(results([verilog, top(8, { decl: component(8) })], EIGHT), { n: 8, given: true, y: '01010', checks: [] });
});

test("the synthesis's Verilog and the translation have the component's default", () => {
  const sources = [sub(4), top(8, { decl: component(8) })], lib = compile(sources), d = elaborate(lib, 't');
  const bench = src('tb.v', `module tb; reg [7:0] v; wire y; t u (.v(v), .y(y));
  initial begin ${EIGHT.map(x => `v = 8'b${x}; #1 $display("%b", y);`).join(' ')} end
endmodule
`);
  const run = (what, files) => {
    const r = simulate([...files, bench], 'tb', { until: 100000 });
    assert.deepEqual(said(r.errors), [], what);
    assert.equal(r.sim.log.map(l => (l.text ?? l.message ?? String(l)).trim()).join(''), '01010', what);
  };
  const v = toVerilog(d);
  run('synthesis', [src('synth.v', v.verilog ?? v.text ?? v)]);
  const translated = path => { const r = translateSource(sources.find(s => s.path === path).text, { path, to: 'verilog', sources }); assert.deepEqual(r.errors, []); return r.text; };
  assert.match(translated('t.vhd'), /^\s*s #\(\.n\(8\)\) u \($/m);
  run('translation', [src('s.v', translated('s.vhd')), src('t.v', translated('t.vhd'))]);
  // (the same default: nothing written)
  const same = [sub(8), top(8, { decl: component(8) })];
  assert.match(translateSource(same[1].text, { path: 't.vhd', to: 'verilog', sources: same }).text, /^\s*s u \($/m);
});

test('a module converted to a schematic keeps it: its symbol, of the entity, has the generic', async () => {
  const s = src('s.vhd', `${IEEE}
entity s is generic (n : natural := 0); port (p : in std_logic; z : out std_logic); end s;
architecture a of s is begin z <= p when n = 0 else not p; end a;
`);
  for (const [def, generics] of [[1, { n: '1' }], [0, {}]]) {
    const t = src('t.vhd', `${IEEE}
entity t is port (v : in std_logic; y : out std_logic); end t;
architecture a of t is
  component s generic (n : natural := ${def}); port (p : in std_logic; z : out std_logic); end component;
begin
  u : s port map (p => v, z => y);
end a;
`);
    const r = await convertModuleToSchematic({ sources: [s, t], module: 't' });
    assert.deepEqual(r.doc.symbols.map(x => x.params.generics), [generics]);
    const made = [s, src('t.vhd', r.writes['t.vhd'])];
    assert.equal(Number(elaborate(compile(made), 't').top.children[0].params[0].value.v), def);
  }
});
