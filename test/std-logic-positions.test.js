// VHDL's 'pos, 'val, 'succ, 'pred, 'leftof, 'rightof and the bounds of std_ulogic, std_logic and bit (#11438), by the positions of their
// values (IEEE 1164: U X 0 1 Z W L H - are 0 to 8). GHDL 6.1.0 gives the same, but of 'U', which is the 'X' here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { synthesisInput } from '../core/synth-front.js';
import { designOf, diffCycles } from './compiled-diff.js';
import { checkCModel } from './corpus/writers-c-model.mjs';
import { noCC } from './c-helpers.js';

const USE = 'library ieee; use ieee.std_logic_1164.all;\n';
/** What a process of the design says, with no warning at its elaboration. */
function said(decls, body) {
  const text = `${USE}entity t is end entity;\narchitecture a of t is\nbegin\n  process\n${decls}\n  begin\n${body}\n    wait;\n  end process;\nend architecture;\n`;
  const r = simulate([{ path: 't.vhd', text }], 't', { until: 1e6 });
  assert.deepEqual([...r.errors, ...r.lib.errors, ...r.design.diags].map(m => m.message), [], body);
  return r.sim.log.map(m => m.text);
}
const VALUES = 'X01ZWLH-', image = (type, x) => `    report ${type}'image(${x});`;   // (from position 1)

for (const type of ['std_logic', 'std_ulogic']) {
  test(`#11438 ${type}: each value's position, and each position's value, constant or not`, () => {
    const vars = `    variable v : ${type}; variable n : integer;`;
    assert.deepEqual(said(vars, [...VALUES].map((c, i) => `${image('integer', `${type}'pos('${c}')`)}\n    v := '${c}';\n${image('integer', `${type}'pos(v)`)}\n${image(type, `${type}'val(${i + 1})`)}\n    n := ${i + 1};\n${image(type, `${type}'val(n)`)}`).join('\n')),
      [...VALUES].flatMap((c, i) => [`${i + 1}`, `${i + 1}`, `'${c}'`, `'${c}'`]));
  });

  test(`#11438 ${type}: the next and the previous value, and the type's bounds`, () => {
    const vars = `    variable v : ${type};`, all = [...VALUES];
    const near = at => said(vars, all.slice(...(/^(succ|rightof)$/.test(at) ? [0, -1] : [1])).map(c => `${image(type, `${type}'${at}('${c}')`)}\n    v := '${c}';\n${image(type, `${type}'${at}(v)`)}`).join('\n'));
    for (const at of ['succ', 'rightof']) assert.deepEqual(near(at), all.slice(1).flatMap(c => [`'${c}'`, `'${c}'`]), at);
    for (const at of ['pred', 'leftof']) assert.deepEqual(near(at), all.slice(0, -1).flatMap(c => [`'${c}'`, `'${c}'`]), at);
    assert.deepEqual(said(vars, ['left', 'low', 'right', 'high'].map(at => image(type, `${type}'${at}`)).join('\n')), ["'X'", "'X'", "'-'", "'-'"]);
  });
}

test('#11438 bit: 0 and 1, a subtype of it too', () => {
  const body = type => ["'pos(v)", "'pos('1')"].map(x => image('integer', `${type}${x}`)).concat(["'val(1)", "'val(0)", "'succ(v)", "'rightof(v)", "'pred('1')", "'leftof('1')", "'low", "'high"].map(x => image('bit', `${type}${x}`))).join('\n');
  for (const type of ['bit', 'flag']) assert.deepEqual(said("    subtype flag is bit;\n    variable v : bit := '0';", body(type)), ['0', '1', "'1'", "'0'", "'1'", "'1'", "'0'", "'0'", "'0'", "'1'"], type);
});

test('#11438 past the type\'s ends: an error that stops the simulation', () => {
  const stops = (type, init, x, what) => assert.deepEqual(said(`    variable v : ${type} := ${init};`, image(x.startsWith('bit') ? 'bit' : 'std_logic', x)), [`${what} (in t/process_5)`, 'simulation finished ($error) at 0 ns'], x);
  for (const at of ['succ', 'rightof']) { stops('std_logic', "'-'", `std_logic'${at}(v)`, 'value 9 out of range 0 to 8'); stops('bit', "'1'", `bit'${at}(v)`, 'value 2 out of range 0 to 1'); }
  for (const at of ['pred', 'leftof']) stops('bit', "'0'", `bit'${at}(v)`, 'value -1 out of range 0 to 1');
  stops('integer', '9', "std_logic'val(v)", 'value 9 out of range 0 to 8');
  stops('integer', '2', "bit'val(v)", 'value 2 out of range 0 to 1');
});

test('#11438 bit\'left and bit\'right, and a bit with no start value (#10775): \'0\' in the simulation, none in the synthesis', async () => {
  const vars = "    variable none : bit;\n    variable l : bit := bit'left;\n    variable r : bit := bit'right;\n    variable s : bit := bit'succ(bit'left);\n    variable n : integer := bit'pos(bit'right);";
  assert.deepEqual(said(vars, [...'nlrs'].map(v => image('bit', v === 'n' ? 'none' : v)).concat(image('integer', 'n'), image('integer', "bit'pos(none)"), image('bit', "bit'succ(none)")).join('\n')),
    ["'0'", "'0'", "'1'", "'1'", '1', '0', "'1'"]);
  // a register's start value as the synthesis takes it: none for one the source gives none
  const start = async init => {
    const d = designOf([{ path: 't.vhd', lang: 'vhdl', text: `entity t is port (c, i : in bit; q : out bit); end entity;
architecture r of t is signal f : bit${init};
begin
  process (c) begin if c'event and c = '1' then f <= i; end if; end process;
  q <= f;
end architecture;
` }], 't');
    assert.deepEqual([...d.lib.errors, ...d.diags].map(m => m.message), [], init);
    const { text, warnings } = await synthesisInput(d), decl = /^\s*logic \[0:0\] f(?: = ([^;]*))?;$/m.exec(text);
    assert.deepEqual(warnings, [], init);
    assert.ok(decl, text);
    return decl[1] ?? null;
  };
  assert.deepEqual([await start(''), await start(" := bit'left"), await start(" := bit'right"), await start(" := bit'val(1)")], [null, "1'h0", "1'h1", "1'h1"]);
});

const PORTS = `${USE}entity t is port (a : in std_logic; c : in bit; n : in integer range 0 to 8; p, q : out integer range 0 to 8; y, z, w : out std_logic; b, d : out bit); end entity;
architecture r of t is
begin
  p <= std_logic'pos(a); q <= bit'pos(c);
  y <= std_logic'val(n) when n < 4 else std_logic'val(n - 2);
  z <= std_logic'succ(a) when a = '0' else '0';
  w <= std_logic'pred(a) when a = '1' else '1';
  b <= bit'val(bit'pos(c)); d <= bit'succ(c) when c = '0' else '0';
end architecture;
`;

test('#11438 synthesized and in the compiled simulator: as in the simulation, no warnings', async () => {
  const src = [{ path: 't.vhd', lang: 'vhdl', text: PORTS }], d = designOf(src, 't');
  assert.deepEqual([...d.lib.errors, ...d.diags].map(m => m.message), []);
  assert.deepEqual((await synthesisInput(d)).warnings, []);
  assert.deepEqual((await diffCycles(src, 't', { cycles: 36, inputs: k => ({ a: k & 1, c: (k >> 1) & 1, n: k % 9 }) })).mismatches, []);
});

test('#11438 the C model: as the simulator', { skip: noCC }, () => {
  assert.deepEqual(checkCModel({ path: 't.vhd', lang: 'vhdl', top: 't', text: PORTS.replace('n : in integer range 0 to 8', 'm : in std_logic_vector(1 downto 0)').replace('architecture r of t is\n', 'architecture r of t is signal n : integer range 0 to 8;\n').replace('begin\n', "begin\n  n <= 3 when m = \"01\" else 7 when m = \"10\" else 2;\n") }), { status: 'pass' });
});
