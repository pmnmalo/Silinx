// The synthesis of what leaves a loop early (packages/silinx-hdl/src/synth-leave.js, #10732, #10742): a return, an exit, a next,
// a break and a continue, in functions, procedures, tasks and processes (test/leave-designs.mjs): for every input against the
// values worked out there, on the simulator, on the compiled engine (which reads Silinx's synthesis Verilog) and on Yosys's
// netlist; with no warnings and no latch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { toVerilog } from '../core/synth-verilog.js';
import { leaves } from '../packages/silinx-hdl/src/synth-leave.js';
import { compiledOf, designOf } from './compiled-diff.js';
import { diffSynth } from './diff-synth.js';
import { SV_CASES, SYSTEMVERILOG, VHDL, VHDL_CASES, wrongOf } from './leave-designs.mjs';

const LANGUAGES = [
  ['VHDL', [{ path: 'leave.vhd', lang: 'vhdl', text: VHDL }], VHDL_CASES],
  ['SystemVerilog', [{ path: 'leave.sv', lang: 'verilog', text: SYSTEMVERILOG }], SV_CASES],
];

for (const [language, sources, cases] of LANGUAGES) {
  test(`#10732 #10742 ${language}: the simulator; no warnings`, () => {
    const lib = compile(sources), d = elaborate(lib, 'leave');
    assert.deepEqual([...lib.errors, ...d.diags].map((x) => x.message), []);
    const sim = new Simulator(d, {}), ports = new Map(d.top.ports.map((p) => [p.name, p.sig]));
    const rows = Array.from({ length: 64 }, (_, c) => {
      sim.force(ports.get('c'), V.fromInt(BigInt(c), 6, false));
      sim.run((c + 1) * 1000);
      return cases.map((_, i) => parseInt(V.toBin(ports.get(`y${i}`).val), 2));
    });
    assert.deepEqual(wrongOf(cases, (c, i) => rows[c][i]), []);
  });

  test(`#10732 #10742 ${language}: the synthesis Verilog, on the compiled engine: the first match wins, nothing is done after it`, async () => {
    const e = await compiledOf(sources, 'leave');
    const rows = Array.from({ length: 64 }, (_, c) => { e.set('c', c); e.cycle(1); return cases.map((_, i) => Number(e.get(`y${i}`))); });
    assert.deepEqual(wrongOf(cases, (c, i) => rows[c][i]), []);
  });

  test(`#10732 #10742 ${language}: Yosys's netlist as the simulator; no warnings, no latch`, { timeout: 300000 }, async () => {
    const r = await diffSynth({ name: 'leave', sources, top: 'leave', sim: { cycles: 400 }, seed: 1 });
    assert.deepEqual([r.status, r.reason ?? null, r.warnings], ['pass', null, []]);
    assert.doesNotMatch(JSON.stringify(r.cells), /"LD(?:CE|PE|E|C|P|CPE|_1)?"/);
  });
}

test('#10732 a clocked process: its procedure returns from a loop, its flip-flops as the simulator\'s', { timeout: 300000 }, async () => {
  const text = `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity t is port (clk : in std_logic; c : in std_logic_vector(5 downto 0); q : out std_logic_vector(5 downto 0)); end t;
architecture r of t is
  signal s : unsigned(5 downto 0) := (others => '0');
begin
  process (clk)
    procedure step is
    begin
      for i in 0 to 5 loop
        if c(i) = '1' then s <= s + i; return; end if;
      end loop;
      s <= (others => '0');
    end step;
  begin
    if rising_edge(clk) then step; end if;
  end process;
  q <= std_logic_vector(s);
end r;
`;
  const r = await diffSynth({ name: 't', sources: [{ path: 't.vhd', lang: 'vhdl', text }], top: 't', sim: { cycles: 400 }, seed: 1 });
  assert.deepEqual([r.status, r.reason ?? null, r.warnings], ['pass', null, []]);
});

// an out parameter that a path of its procedure does not assign: its type's first value, as in the simulation, not the caller's
const PATHS = {
  never: ['null;', () => null],
  'assigned after a return': ["if v(0) = '1' then return; end if; r := ONE;", (c) => (c & 1 ? null : 1)],
  'assigned in an if': ["if v(0) = '1' then r := ONE; end if;", (c) => (c & 1 ? 1 : null)],
  'assigned after a loop left': ["for i in 0 to 1 loop if v(i) = '1' then return; end if; end loop; r := ONE;", (c) => (c ? null : 1)],
};
const called = (body, integer, set) => [{ path: 't.vhd', lang: 'vhdl', text: `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity t is port (c : in std_logic_vector(1 downto 0); q : out std_logic_vector(2 downto 0)); end t;
architecture a of t is
  procedure p(v : in std_logic_vector(1 downto 0); r : out ${integer ? 'integer' : 'std_logic_vector'}) is
  begin ${body.replaceAll('ONE', integer ? '1' : '"001"')} end p;
begin
  process (c) variable r : ${integer ? 'integer range 0 to 7' : 'std_logic_vector(2 downto 0)'}; begin
    ${set ? `r := ${integer ? '5' : '"101"'};` : ''}
    p(c, r);
    q <= ${integer ? 'std_logic_vector(to_unsigned(r, 3))' : 'r'};
  end process;
end a;
` }];
const NOT_ASSIGNED = "procedure p: its out parameter 'r' is not assigned on every path: it is then its type's first value, not the one it had before the call (line 11)";

for (const [path, [body, value]] of Object.entries(PATHS)) {
  test(`#10732 an out parameter ${path}: the synthesis as the simulator, not the variable's value before the call; a warning at the call`, async () => {
    for (const integer of [true, false]) for (const set of [true, false]) {
      const files = called(body, integer, set), at = `${integer ? 'integer' : 'vector'}${set ? ', set before' : ''}`, d = designOf(files, 't');
      assert.deepEqual(toVerilog(d).warnings, [NOT_ASSIGNED], at);
      const sim = new Simulator(d, {}), ports = new Map(d.top.ports.map((p) => [p.name, p.sig])), e = await compiledOf(files, 't');
      for (let c = 0; c < 4; c++) {
        sim.force(ports.get('c'), V.fromInt(BigInt(c), 2, false));
        sim.run((c + 1) * 1000);
        e.set('c', c);
        e.cycle(1);
        const want = value(c), bits = want == null ? (integer ? '000' : 'xxx') : '001';
        assert.equal(V.toBin(ports.get('q').val), bits, `${at}, c = ${c}: the simulator`);
        if (bits !== 'xxx') assert.equal(Number(e.get('q')), Number(`0b${bits}`), `${at}, c = ${c}: the synthesis`);   // (unknown: any value)
      }
    }
  });
}

test('an out parameter assigned on every path, whole or by its elements: no warning, nothing before the call', () => {
  for (const body of ["r := ONE; if v(0) = '1' then return; end if;", "if v(0) = '1' then r := ONE; return; else r := ONE; end if;",
    "case v is when \"00\" => r := ONE; when others => r := ONE; end case;", 'for i in r\'range loop r(i) := v(0); end loop;']) {
    const { text, warnings } = toVerilog(designOf(called(body, false, true), 't'));
    assert.deepEqual(warnings, [], body);
    assert.doesNotMatch(text, /'bx/, body);
  }
});

test('what the synthesis still refuses, with its line: a while loop, a disable, as before', () => {
  const said = (path, lang, text) => compiledOf([{ path, lang, text }], 't').then(() => null, (e) => e.message);
  const f = (body) => `module t(input [5:0] c, output [2:0] q);\nfunction automatic [2:0] f(input [5:0] v); integer r; begin : b\n${body}\nend endfunction\nassign q = f(c);\nendmodule\n`;
  return Promise.all([
    said('t.sv', 'verilog', f('r = 0; while (r < 6) begin if (v[r]) return r; r = r + 1; end return 7;')),
    said('t.v', 'verilog', f('f = 7; for (r = 0; r < 6; r = r + 1) if (v[r]) begin f = r; disable b; end')),
  ]).then((all) => assert.deepEqual(all, [
    "'while' cannot be synthesized here (only one clock edge or sensitivity list per process) (line 3)",
    "statement 'disable' not supported by synthesis (line 3)",
  ]));
});

test('leaves: what of a statement leaves it; of a loop, neither its own exit nor one with its label', () => {
  const ret = { k: 'ret' }, exit = { k: 'exit' }, outer = { k: 'next', label: 'o' }, blk = (...stmts) => ({ k: 'blk', stmts });
  const loop = (body, label) => ({ k: 'forrange', body, label });
  assert.deepEqual([null, ret, exit, outer, { k: 'asg' }, blk(exit, { k: 'if', then: blk(), else: { k: 'if', then: outer, else: ret } }),
    { k: 'case', items: [{ body: exit }], def: ret }, loop(exit), loop(blk(exit, ret)), loop(outer, 'i'), loop(outer, 'o'), { k: 'for', body: loop(blk(outer, exit)), label: 'o' }]
    .map((s) => [...leaves(s)]), [[], ['return'], [''], ['o'], [], ['', 'o', 'return'], ['', 'return'], [], ['return'], ['o'], [], []]);
});
