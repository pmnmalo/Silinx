// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A module's instance's parameters (#7194, the project model #7189's phase 6: `c1 : counter (N=4)`, `c2 : counter (N=8)`):
// a module part's `generics` give it a definition of its own (core/circuit-live-model.js instanceDefs through
// core/circuit-parts.js partDefOf: its module elaborated with them, its pins its ports' bits then), kept by the circuit's
// normal form, set by setPartProps (edit_circuit's set) and refused when not integers, run live with them (its own
// width), written as a generic map in the circuit's HDL (VHDL and Verilog, compiled and elaborated).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { instanceDefs, modelRunners } from '../core/circuit-live-model.js';
import { setInstanceDefs, setModuleParts, partDefOf } from '../core/circuit-parts.js';
import { modulePart } from '../core/circuit-modules.js';
import { normalizeCircuit } from '../core/circuit.js';
import { setPartProps } from '../core/circuit-edit.js';
import { generateCircuit } from '../core/circuit-hdl.js';
import { createCircuitSim } from '../core/circuit-sim.js';

const CNT = `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity cnt is
  generic (N : integer := 4);
  port (clk : in std_logic; q : out std_logic_vector(N-1 downto 0));
end cnt;
architecture r of cnt is
  signal c : unsigned(N-1 downto 0) := (others => '1');
begin
  process (clk) begin if rising_edge(clk) then c <= c + 1; end if; end process;
  q <= std_logic_vector(c);
end r;
`;
const lib = compile([{ path: 'src/cnt.vhd', text: CNT }]);
const outs = (d) => d.pins.filter((q) => q.dir === 'out').map((q) => q.name).sort().reverse();   // (q[7] … q[0])

function setup() {
  const d = elaborate(lib, 'cnt');
  setModuleParts([modulePart({ name: 'cnt', ports: d.top.ports.map((x) => ({ name: x.name, dir: x.dir, width: (x.t ?? x.sig.t).w })) }, 'src/cnt.vhd').def]);
  setInstanceDefs(instanceDefs(lib));
}

test('#7194 an instance\'s definition by its parameters: N=8 its eight bits, its default four; another value its own', () => {
  setup();
  assert.deepEqual(outs(partDefOf({ type: 'module:cnt' })), ['q[3]', 'q[2]', 'q[1]', 'q[0]']);
  assert.deepEqual(outs(partDefOf({ type: 'module:cnt', generics: { N: 8 } })), ['q[7]', 'q[6]', 'q[5]', 'q[4]', 'q[3]', 'q[2]', 'q[1]', 'q[0]']);
  assert.equal(partDefOf({ type: 'module:cnt', generics: { N: 2 } }).pins.filter((q) => q.dir === 'out').length, 2);
  assert.deepEqual(partDefOf({ type: 'module:cnt', generics: { N: 8 } }).instance, { N: 8 });
  setInstanceDefs(null);
  assert.equal(outs(partDefOf({ type: 'module:cnt', generics: { N: 8 } })).length, 4, 'no resolver: its type\'s');
});

test('#7194 the normal form keeps a module part\'s integer generics; setPartProps sets, clears and refuses them', () => {
  setup();
  const m = normalizeCircuit({ parts: [{ id: 'U1', type: 'module:cnt', x: 0, y: 0, generics: { N: '8', bad: 'x', '1z': 3 } }, { id: 'R1', type: 'resistor', x: 9, y: 9, generics: { N: 1 } }], wires: [] });
  assert.deepEqual(m.parts[0].generics, { N: 8 });
  assert.equal(m.parts[1].generics, undefined, 'not a module\'s');
  const a = setPartProps(m, 'U1', { generics: { N: 6 } });
  assert.deepEqual(a.model.parts[0].generics, { N: 6 });
  assert.equal(setPartProps(a.model, 'U1', { generics: { N: '' } }).model.parts[0].generics, undefined, 'empty: its default');
  assert.equal(setPartProps(m, 'U1', { generics: { N: 'eight' } }).error, "generics: N: an integer, not 'eight'");
  assert.match(setPartProps(m, 'R1', { generics: { N: 1 } }).error, /has no property 'generics'/);
});

test('#7194 run live with its parameters: an N=8 counter\'s eighth bit counts', () => {
  setup();
  const live = modelRunners(lib)('cnt').make({ N: 8 });
  assert.equal(live.reason, undefined, live.reason);
  let o = live.run({ clk: '0' });
  assert.equal(o['q[7]'], '1', 'its start: all ones');
  o = live.run({ clk: '1' });
  assert.deepEqual(['q[7]', 'q[0]'].map((k) => o[k]), ['0', '0'], 'one edge: 11111111 + 1 = 00000000');
  // (the circuit's simulation: its part's generics passed)
  const m = normalizeCircuit({ parts: [{ id: 'U1', type: 'module:cnt', x: 0, y: 0, generics: { N: 8 } }], wires: [] });
  let asked = null;
  createCircuitSim(m, { runner: (n) => ({ make: (g) => { asked = g; return modelRunners(lib)(n).make(g); } }) });
  assert.deepEqual(asked, { N: 8 });
});

test('#7194 the circuit\'s HDL: a generic map for an instance with parameters, VHDL and Verilog, compiled and elaborated', () => {
  setup();
  const m = normalizeCircuit({ name: 'top2', parts: [{ id: 'U1', type: 'module:cnt', x: 0, y: 0, generics: { N: 8 } }, { id: 'U2', type: 'module:cnt', x: 20, y: 0 }], wires: [] });
  for (const lang of ['vhdl', 'verilog']) {
    const r = generateCircuit(m, lang);
    assert.match(r.code, lang === 'vhdl' ? /entity work\.cnt generic map \(N => 8\) port map/ : /cnt #\(\.N\(8\)\) /, lang);
    assert.doesNotMatch(r.code, lang === 'vhdl' ? /U2.*generic map/ : /cnt #\(\.N\(\d+\)\) u2/i);
    if (lang === 'vhdl') {
      const l2 = compile([{ path: 'src/cnt.vhd', text: CNT }, { path: 'top2.vhd', text: r.code }]);
      assert.deepEqual(l2.errors, []);
      assert.ok(elaborate(l2, 'top2').top, 'elaborates');
    }
  }
});

test('#7194 the MCP: a module\'s chip placed on the bench, its parameter set by edit_circuit, kept; one not an integer refused', async () => {
  const fs = await import('node:fs/promises');
  const { scratchEnv } = await import('./server-helpers.js');
  const tmp = await scratchEnv('silinx-instance-params-');
  try {
    const P = await import('../server/projects.js');
    const { handle } = await import('../server/mcp.js');
    let rpc = 0;
    const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++rpc, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, isError: r.isError }; };
    await P.createProject({ name: 'Bl', template: 'blinky-fpga' });
    await P.trustProject('Bl');
    const B = 'bench/bench.circ.json';
    const add = await call('edit_circuit', { project: 'Bl', path: B, operations: [{ op: 'add', type: 'module:speed_ctrl', at: [60, 60], id: 'U9' }, { op: 'set', id: 'U9', generics: { DEBOUNCE: 2 } }] });
    assert.equal(add.isError, false, add.text);
    assert.deepEqual(JSON.parse(await P.readFile('Bl', B)).parts.find((p) => p.id === 'U9').generics, { DEBOUNCE: 2 });
    const bad = await call('edit_circuit', { project: 'Bl', path: B, operations: [{ op: 'set', id: 'U9', generics: { DEBOUNCE: 'x' } }] });
    assert.equal(bad.isError, true);
    assert.match(bad.text, /generics: DEBOUNCE: an integer, not 'x'/);
  } finally { await fs.rm(tmp, { recursive: true, force: true }); }
});
