// An out port read in VHDL-2008 (#9742; IEEE 1076-2008 6.5.2): Check Syntax accepts it and says no warning, in a project,
// a device or a file in VHDL-2008, and refuses it as before in VHDL-93; the simulation and the netlist of such a design
// have the right values. In the core (designChecks, the live check, the grading, the labs) and the MCP server.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { hdlCheck } from '../core/hdl-check.js';
import { withStandards } from '../core/preferred-language.js';
import { prepareDesign } from '../core/grade-design.js';
import { CHECKS } from '../core/labs-check.js';
import { Simulator } from '../core/simulator.js';
import { toBin } from '../core/values.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { compareNetlist } from './diff-synth.js';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-out-port-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// q and c read in the process that writes them, and in a concurrent assignment and an instance's port map
const TEXT = `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity inv is port (a : in std_logic; y : out std_logic); end inv;
architecture rtl of inv is begin y <= not a; end rtl;

library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity t is
  port (clk : in std_logic; q : out std_logic := '0'; c : out unsigned(2 downto 0) := "000"; z, n : out std_logic);
end t;
architecture rtl of t is
begin
  process (clk) begin
    if rising_edge(clk) then
      q <= not q;
      c <= c + 1;
    end if;
  end process;
  z <= q and c(1);
  u : entity work.inv port map (a => q, y => n);
end rtl;
`;
const src = (path = 't.vhd') => ({ path, lang: 'vhdl', text: TEXT });
const REFUSED = [[17, 'q'], [18, 'c'], [21, 'q'], [21, 'c'], [22, 'q']].map(([line, p]) => `error ${line} Object <${p}> of mode OUT can not be read.`).sort();
const said = l => l.map(d => `${d.severity} ${d.line} ${d.message}`).sort();
const checks = sources => { const lib = compile(sources), d = elaborate(lib, 't'); return [...lib.errors, ...d.diags, ...designChecks(lib, d, { sources })]; };

test('#9742 the design checks: an out port read is accepted in VHDL-2008, with no warning, and refused in VHDL-93', () => {
  assert.deepEqual(said(checks([{ ...src(), vhdl2008: true }])), []);
  assert.deepEqual(said(checks([src()])), REFUSED);
  // (no sources given: VHDL-93's rules, as before)
  const lib = compile([src()]);
  assert.deepEqual(said(designChecks(lib, elaborate(lib, 't'))), REFUSED);
  // (an in port written: refused in both)
  const w = { path: 'w.vhd', lang: 'vhdl', text: 'library ieee; use ieee.std_logic_1164.all;\nentity t is port (a : in std_logic; y : out std_logic); end t;\narchitecture r of t is begin\n  y <= a;\n  a <= y;\nend r;\n' };
  assert.deepEqual(said(checks([{ ...w, vhdl2008: true }])).filter(m => /^error/.test(m)), ['error 5 Object <a> of mode IN can not be updated.']);
});

test('#9742 a file\'s standard: the project\'s, its own, its device\'s, its drawing\'s', () => {
  const on = (pj, path, opts) => withStandards(pj, [src(path)], opts)[0].vhdl2008 === true;
  assert.equal(on({ vhdlStandard: '2008' }, 'a.vhd'), true);
  assert.equal(on({}, 'a.vhd'), false);
  const own = s => ({ files: [{ path: 'a.vhd', lang: 'vhdl', vhdlStandard: s }] });
  assert.equal(on({ ...own('93'), vhdlStandard: '2008' }, 'a.vhd'), false);
  assert.equal(on(own('2008'), 'a.vhd'), true);
  const devices = { nodes: [{ id: 'f1', kind: 'fpga', lang: 'vhdl', vhdlStandard: '2008' }, { id: 'f2', kind: 'fpga', lang: 'vhdl' }] };
  assert.deepEqual(['f1/a.vhd', 'f2/a.vhd'].map(p => on({}, p, { devices })), [true, false]);
  const pj = { vhdlStandard: '2008', sourceLanguage: { 'm.fsm.json': 'vhdl-93' } };
  assert.equal(on(pj, 'm.vhd', { drawingOf: { 'm.vhd': 'm.fsm.json' } }), false);
  // (a Verilog source: none)
  assert.deepEqual(withStandards({ vhdlStandard: '2008' }, [{ path: 'a.v', lang: 'verilog', text: '' }]), [{ path: 'a.v', lang: 'verilog', text: '' }]);
});

test('#9742 the check as one types, the grading and the labs read the standard too', async () => {
  const live = s => said(hdlCheck({ path: 't.vhd', sources: [s] }).diags);
  assert.deepEqual(live({ ...src(), vhdl2008: true }), []);
  assert.deepEqual([...new Set(live(src()))], REFUSED);
  const ex = { top: 't', ports: [{ name: 'clk', dir: 'in', width: 1 }, { name: 'q', dir: 'out', width: 1 }, { name: 'c', dir: 'out', width: 3 }, { name: 'z', dir: 'out', width: 1 }, { name: 'n', dir: 'out', width: 1 }] };
  const graded = (project, path = 't.vhd', more = []) => prepareDesign(ex, { project: { files: [{ path, lang: 'vhdl' }], ...project }, files: new Map([[path, TEXT], ...more]) });
  const good = graded({ vhdlStandard: '2008' });
  assert.deepEqual([good.verdict, good.messages, good.warnings], [null, [], []]);
  const bad = graded({});
  assert.equal(bad.verdict, 'CE');
  assert.deepEqual(bad.messages.sort(), [[17, 'q'], [18, 'c'], [21, 'q'], [21, 'c'], [22, 'q']].map(([l, p]) => `"t.vhd" Line ${l}: Object <${p}> of mode OUT can not be read.`).sort());
  const lab = pj => CHECKS.syntax.run({ check: 'syntax', top: 't' }, { project: async () => pj, sources: async () => withStandards(pj, [src()]) });
  assert.deepEqual(await lab({ top: 't', vhdlStandard: '2008' }), []);
  assert.match((await lab({ top: 't' })).join('\n'), /Object <q> of mode OUT can not be read\./);
});

test('#9742 its simulation: the values of a counter and a toggle read back from their ports', () => {
  const tb = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity tb is end tb;
architecture sim of tb is signal clk, q, z, n : std_logic := '0'; signal c : unsigned(2 downto 0);
begin
  u : entity work.t port map (clk => clk, q => q, c => c, z => z, n => n);
  process begin wait for 5 ns; clk <= '1'; wait for 5 ns; clk <= '0'; end process;
end sim;
`;
  const lib = compile([src(), { path: 'tb.vhd', lang: 'vhdl', text: tb }]), d = elaborate(lib, 'tb');
  assert.deepEqual([...lib.errors, ...d.diags], []);
  const sim = new Simulator(d);
  const val = name => toBin(d.signals.find(s => s.name === name).val);
  for (let k = 0; k < 10; k++) {
    sim.run((k * 10 + 1) * 1000);   // (ps: after k rising edges)
    const q = k % 2, c = k % 8;
    assert.deepEqual(['q', 'c', 'z', 'n'].map(val), [String(q), c.toString(2).padStart(3, '0'), String(q & (c >> 1) & 1), String(1 - q)], `after ${k} edges`);
  }
});

test('#9742 its synthesis: the netlist is the design, no warnings', { timeout: 300000 }, async () => {
  const d = elaborate(compile([src()]), 't');
  const r = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode, effort: 'normal' });
  assert.deepEqual(r.warnings, []);
  assert.equal(r.util.flipFlops, 4);
  const cmp = compareNetlist(d, r, { name: 'out-port', seed: 'out-port', sim: { cycles: 100 } });
  assert.equal(cmp.status, 'pass', cmp.report || cmp.reason);
});

test('#9742 check_syntax: accepted in a VHDL-2008 project, refused in a VHDL-93 one, a file\'s own standard first', async () => {
  const { handle } = await import('../server/mcp.js');
  let id = 0;
  const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, isError: r.isError }; };
  const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r.text; };
  const check = async project => (await call('check_syntax', { project, top: 't' })).text;
  const bad = /ERROR:HDLCompiler - "basys2\/src\/t\.vhd" Line 17: Object <q> of mode OUT can not be read\./;
  for (const [project, language] of [['p08', 'vhdl-2008'], ['p93', 'vhdl-93']]) {
    await ok('new_project', { name: project, board: 'basys2', language });
    await ok('new_source', { project, type: 'module', name: 't' });
    await ok('write_file', { project, path: 'basys2/src/t.vhd', text: TEXT });
  }
  const good = await check('p08');
  assert.equal(good, 'Process "Check Syntax" of <t> completed successfully (5 signals, 3 processes).');
  assert.match(await check('p93'), bad);
  await ok('set_source_properties', { project: 'p93', path: 'basys2/src/t.vhd', language: 'vhdl-2008' });
  assert.doesNotMatch(await check('p93'), /ERROR|WARNING/);
  await ok('set_source_properties', { project: 'p08', path: 'basys2/src/t.vhd', language: 'vhdl-93' });
  assert.match(await check('p08'), bad);
});
