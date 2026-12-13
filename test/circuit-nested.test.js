// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A circuit holds sub-circuits, to any depth, run by the circuit simulation itself (#7195, the project model #7189's
// phase 7: core/circuit-chip.js circuitChipModel, core/circuit-live-model.js withDrawingModels' circuits): a circuit's
// chip of another circuit's module runs that circuit (its switches its inputs, its LEDs its outputs), not its generated
// HDL; three levels give what the innermost circuit gives on its own; a circuit holding itself through others never
// runs forever.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../core/compile.js';
import { modelRunners, withDrawingModels } from '../core/circuit-live-model.js';
import { circuitChipModel } from '../core/circuit-chip.js';
import { moduleBenchModel } from '../core/circuit-module-bench.js';
import { modulePart } from '../core/circuit-modules.js';
import { setModuleParts } from '../core/circuit-parts.js';
import { normalizeCircuit, circuitPorts } from '../core/circuit.js';
import { createCircuitSim } from '../core/circuit-sim.js';

const port = (name, dir) => ({ name, dir, width: 1 });
const PORTS = [port('a', 'in'), port('b', 'in'), port('y', 'out'), port('z', 'out')];
// (the innermost: the module g, y = not a, z = a and b, in VHDL)
const G = { path: 'src/g.vhd', text: 'library ieee;\nuse ieee.std_logic_1164.all;\nentity g is port (a, b : in std_logic; y, z : out std_logic); end g;\narchitecture r of g is begin y <= not a; z <= a and b; end r;\n' };
// a circuit named `name` holding the module `inner` as a chip, a switch on each input, an LED on each output
const holder = (name, inner) => normalizeCircuit({ ...moduleBenchModel({ name: inner, ports: PORTS }).model, name });

const leaf = holder('leaf', 'g'), mid = holder('mid', 'leaf'), top = holder('top', 'mid');
setModuleParts(['g', 'leaf', 'mid', 'top'].map((n) => modulePart({ name: n, ports: PORTS }, `src/${n}.vhd`).def));
const drawings = { 'leaf.circ.json': JSON.stringify(leaf), 'mid.circ.json': JSON.stringify(mid) };
const runner = withDrawingModels(modelRunners(compile([G])), drawings);

// a circuit's LEDs y and z for each of its switches' a, b
function table(m, run) {
  const sim = createCircuitSim(m, { runner: run }), { inputs } = circuitPorts(m), sw = (n) => inputs.find((x) => x.name === n);
  const out = [];
  for (const [a, b] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
    sim.set(sw('a').part, !!a); sim.set(sw('b').part, !!b); sim.run();
    out.push(`${a}${b}:${sim.outputs().y}${sim.outputs().z}`);
  }
  return out;
}

test('#7195 three levels: top holds mid, mid holds leaf, leaf holds g: what leaf gives alone, by the circuit simulation', () => {
  assert.equal(runner('leaf').engine, 'circuit');
  assert.equal(runner('mid').engine, 'circuit');
  assert.equal(runner('g').engine, undefined, 'an HDL module: its HDL');
  const flat = table(leaf, runner);
  assert.deepEqual(flat, ['00:10', '01:10', '10:00', '11:01']);
  assert.deepEqual(table(mid, runner), flat);
  assert.deepEqual(table(top, runner), flat);
});

test('#7195 a deep chain: ten circuits, each holding the next', () => {
  const chain = {};
  for (let k = 0; k < 10; k++) chain[`c${k}.circ.json`] = JSON.stringify(holder(`c${k}`, k === 9 ? 'g' : `c${k + 1}`));
  setModuleParts(['g', ...Array.from({ length: 10 }, (_, k) => `c${k}`)].map((n) => modulePart({ name: n, ports: PORTS }, `src/${n}.vhd`).def));
  const run = withDrawingModels(modelRunners(compile([G])), chain);
  assert.deepEqual(table(holder('outer', 'c0'), run), ['00:10', '01:10', '10:00', '11:01']);
});

test('#7195 a circuit holding itself through another: never run forever; its chip refused', () => {
  setModuleParts(['p', 'q'].map((n) => modulePart({ name: n, ports: PORTS }, `src/${n}.vhd`).def));
  const p = holder('p', 'q'), q = holder('q', 'p');
  const run = withDrawingModels(() => ({ reason: 'no HDL' }), { 'p.circ.json': JSON.stringify(p), 'q.circ.json': JSON.stringify(q) });
  assert.equal(circuitChipModel(p, null, ['p']).reason, 'p holds itself');
  // (p's chip of q runs q, whose chip of p is refused: its LEDs off)
  assert.deepEqual(table(holder('outer', 'p'), run), ['00:00', '01:00', '10:00', '11:00']);
});

test('#7195 a circuit with errors: its HDL runs it, as before', () => {
  const bad = { ...leaf, parts: [...leaf.parts, { id: 'S1', type: 'logic-switch', x: 0, y: 0 }] };
  assert.ok(circuitChipModel(bad).reason);
});

test('#7195 the MCP: try_it of a circuit holding a circuit holding an HDL module, the sub-circuit run by the circuit simulation; check_drawing with no errors nor warnings', async () => {
  const fs = await import('node:fs/promises');
  const { scratchEnv } = await import('./server-helpers.js');
  const tmp = await scratchEnv('silinx-nested-');
  try {
    const { handle } = await import('../server/mcp.js');
    let id = 0;
    const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return { text: r.content[0].text, data: r.structuredContent }; };
    await call('new_project', { name: 'n', start: 'circuit' });
    await call('write_file', { project: 'n', path: G.path, text: G.text });
    await call('add_to_project', { project: 'n', path: G.path });
    for (const m of [holder('leaf', 'g'), holder('mid', 'leaf')]) {
      // (first empty, then its parts, its switch a named a0, renamed by edit_circuit: checked, no HDL file made, a
      // module of the bench having none, #8219)
      const sw = m.parts.find((x) => x.label === 'a'), path = `src/${m.name}.circ.json`;
      await call('write_file', { project: 'n', path, text: JSON.stringify({ ...m, parts: [], wires: [] }) });
      await call('write_file', { project: 'n', path, text: JSON.stringify({ ...m, parts: m.parts.map((x) => (x === sw ? { ...x, label: 'a0' } : x)) }) });
      const e = await call('edit_circuit', { project: 'n', path, operations: [{ op: 'set', id: sw.id, label: 'a' }] });
      assert.equal(e.text.split('\n').at(-1), `Process "Check Circuit" of ${m.name}.circ.json completed successfully.`);
    }
    assert.deepEqual((await call('project_info', { project: 'n' })).data.files.filter((f) => /^src\/(leaf|mid)\.vhd$/.test(f)), []);
    const chk = await call('check_drawing', { project: 'n', file: 'src/mid.circ.json' });
    assert.deepEqual([chk.data.errors, chk.data.warnings], [[], []]);
    const r = await call('try_it', { project: 'n', file: 'src/mid.circ.json', cycles: [{ a: 1 }, { b: 1 }, { a: 0 }] });
    assert.deepEqual(r.data.steps.map((x) => x.leds), [{ y: 0, z: 0 }, { y: 0, z: 1 }, { y: 1, z: 0 }]);
    // (leaf's chip run by the circuit simulation, not by its generated HDL: the server's runners)
    const P = await import('../server/projects.js');
    const { runner } = await (await import('../core/drawing-sync.js')).projectHdl(P, 'n');
    assert.equal(runner('leaf').engine, 'circuit');
  } finally { await fs.rm(tmp, { recursive: true, force: true }); }
});
