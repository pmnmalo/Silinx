// core/xst-sensitivity.js (#6869): XST's copy of a VHDL source, each process(all) with its sensitivity list written out.
// The examples' drawings in VHDL-2008 (#6841): their lists the signals the VHDL-93 generator listed (the reference: the
// same drawing's HDL in VHDL-93, its lists as sets), no process(all) left in any example, their test benches passing
// on the rewritten sources with no errors and no warnings; an entity's own ports, never an instance's actuals; and the
// cases left as they are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { explicitSensitivity, hasProcessAll } from '../core/xst-sensitivity.js';
import { compile, elaborate } from '../core/compile.js';
import { viewHdl } from '../core/view-hdl.js';
import { example, ROOT } from './examples-lib.mjs';

// a text's process lists: [line, [names, sorted]] (lower case)
const lists = text => text.split('\n').flatMap((l, i) => {
  const m = /\bprocess\s*\(([^)]*)\)/i.exec(l.replace(/--.*$/, ''));
  return m ? [[i + 1, m[1].split(',').map(s => s.trim().toLowerCase()).filter(Boolean).sort()]] : [];
});

// the examples' drawings whose HDL has a process(all): [example, drawing, its HDL file]
const DRAWINGS = [
  ['traffic-fpga', 'src/traffic.fsm.json', 'src/traffic.vhd'],
  ['blinky-fpga', 'src/speed_ctrl.asm.json', 'src/speed_ctrl.vhd'],
  ['lock-fpga', 'src/lock.fsm.json', 'src/lock.vhd'],
  ['lock-fpga', 'src/timer.asm.json', 'src/timer.vhd'],
  ['lock-fpga', 'src/alarm.pn.json', 'src/alarm.vhd'],
];

for (const [ex, f, hdl] of DRAWINGS) {
  test(`${ex}: ${hdl}'s process(all) with the lists of the drawing's VHDL-93 HDL, line for line (#6869)`, () => {
    const E = example(ex);
    const src = E.design.find(s => s.path === hdl);
    assert.ok(hasProcessAll(src.text));
    const out = explicitSensitivity(E.design).get(hdl);
    assert.ok(out, 'rewritten');
    assert.ok(!hasProcessAll(out));
    // only the process lines changed, the others as they were (XST's line numbers the source's)
    const a = src.text.split('\n'), b = out.split('\n');
    assert.equal(b.length, a.length);
    assert.deepEqual(b.map((l, i) => l !== a[i] && i + 1).filter(Boolean), lists(out).filter(([l]) => /\(\s*all\s*\)/i.test(a[l - 1])).map(([l]) => l));
    // the reference: the drawing's HDL in VHDL-93 (its model without its standard), its lists as sets
    const model = JSON.parse(fs.readFileSync(path.join(E.dir, f), 'utf8'));
    delete model.vhdlStandard;
    delete model.generatedFile;   // (its HDL made here, as once linked elsewhere)
    const v93 = viewHdl(f, JSON.stringify(model)).text;
    const ref = lists(v93);
    if (f.endsWith('.pn.json')) {
      // (a Petri net's VHDL-93 list: every place, pl_none too, which the process does not read)
      assert.deepEqual(lists(out), ref.map(([l, n]) => [l, n.filter(x => x !== 'pl_none')]));
    } else assert.deepEqual(lists(out), ref);
  });
}

test('every VHDL example: no process(all) left for XST (#6869)', () => {
  const left = [];
  for (const d of fs.readdirSync(path.join(ROOT, 'examples'))) {
    let E;
    try { E = example(d); } catch { continue; }
    const out = explicitSensitivity(E.design);
    for (const s of E.design) if (s.lang === 'vhdl' && hasProcessAll(out.get(s.path) ?? s.text)) left.push(`${d}/${s.path}`);
  }
  assert.deepEqual(left, []);
});

// the example's test bench, its sources rewritten: { passed, errors, warnings }
async function testbench(name, rewrite) {
  const { Simulator } = await import('../core/simulator.js');
  const { primitiveSources } = await import('../core/unisim.js');
  const E = example(name);
  const out = rewrite ? explicitSensitivity(E.design) : new Map();
  const all = E.sources.map(s => (out.has(s.path) ? { ...s, text: out.get(s.path), vhdlStandard: undefined } : s));
  const lib = compile([...primitiveSources(all), ...all]);
  const des = elaborate(lib, E.project.simTop);
  const sim = new Simulator(des, { files: new Map(all.map(s => [s.path, s.text])) });
  for (const s of des.signals) s.wave = null;
  for (let t = 5e7; t <= 5e9; t += 5e7) { if (sim.run(t).finished || sim.log.some(e => /Simulation finished OK|ERROR/.test(e.text))) break; }
  const log = sim.log.map(e => e.text);
  const diags = [...lib.errors, ...des.diags];
  return {
    passed: log.some(l => /Simulation finished OK/.test(l)) && !log.some(l => /ERROR/.test(l)),
    errors: diags.filter(e => e.severity === 'error').map(e => `${e.file}:${e.line} ${e.message}`),
    warnings: [...diags.filter(e => e.severity === 'warning').map(e => e.message), ...sim.log.filter(e => e.kind === 'warning').map(e => e.text)],
  };
}

for (const ex of ['traffic-fpga', 'blinky-fpga', 'lock-fpga']) {
  test(`${ex}: its test bench on XST's sources passes as on the example's, no errors and no warnings (#6869)`, async () => {
    assert.deepEqual(await testbench(ex, true), { passed: true, errors: [], warnings: [] });
    assert.deepEqual(await testbench(ex, false), { passed: true, errors: [], warnings: [] });
  });
}

const SUB = `library ieee; use ieee.std_logic_1164.all;
entity sub is port (a, b : in std_logic; v : in std_logic_vector(1 downto 0); y : out std_logic); end entity;
architecture rtl of sub is
  signal s : std_logic;
  function f(x : std_logic) return std_logic is begin return not x; end function;
begin
  process (all) variable t : std_logic; begin t := f(a) and v(1); s <= t; end process;
  named : process ( ALL )   -- its comment kept: process(all)
  begin y <= s or b; end process;
  process (all) begin s2 <= '1'; end process;
end architecture;`.replace('signal s :', 'signal s, s2 :');
const TOP = `library ieee; use ieee.std_logic_1164.all;
entity top is port (p, q : in std_logic; o, o2 : out std_logic); end entity;
architecture rtl of top is signal w : std_logic_vector(1 downto 0); begin
  w <= p & q;
  u1 : entity work.sub port map (a => p, b => '1', v => w, y => o);
  u2 : entity work.sub port map (a => q, b => p, v => "01", y => o2);
end architecture;`;

test('an entity\'s own ports and signals, not its instances\' actuals; a label, spaces and a comment; a process that reads nothing left (#6869)', () => {
  const out = explicitSensitivity([{ path: 'sub.vhd', lang: 'vhdl', text: SUB }, { path: 'top.vhd', lang: 'vhdl', text: TOP }]);
  assert.deepEqual([...out.keys()], ['sub.vhd']);
  const lines = out.get('sub.vhd').split('\n');
  assert.equal(lines[6], '  process (a, v) variable t : std_logic; begin t := f(a) and v(1); s <= t; end process;');
  assert.equal(lines[7], '  named : process (s, b)   -- its comment kept: process(all)');
  // (no signal read: no list to write, the process as it was; XST says so)
  assert.equal(lines[9], "  process (all) begin s2 <= '1'; end process;");
  assert.equal(lines.length, SUB.split('\n').length);
});

test('nothing to do: no process(all), one in a comment, Verilog, a source that does not compile (#6869)', () => {
  assert.deepEqual(explicitSensitivity([{ path: 'top.vhd', lang: 'vhdl', text: TOP }]), new Map());
  const commented = `${TOP}\n-- process(all) in a comment\n`;
  assert.equal(hasProcessAll(commented), false);
  assert.deepEqual(explicitSensitivity([{ path: 'top.vhd', lang: 'vhdl', text: commented }]), new Map());
  assert.deepEqual(explicitSensitivity([{ path: 'a.v', lang: 'verilog', text: 'module a; // process(all)\nendmodule\n' }]), new Map());
  // (an entity that does not elaborate: left to XST, which says what it says)
  const bad = SUB.replace('s <= t;', 's <= nope;');
  assert.deepEqual(explicitSensitivity([{ path: 'sub.vhd', lang: 'vhdl', text: bad }]), new Map());
  assert.deepEqual(explicitSensitivity([]), new Map());
});
