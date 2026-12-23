// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The bench, a design module of the simulation (#9135, the maintainer's decision of 2026-12-20): core/circuit.js
// holdsCircuit (an input, an output or an IC) and simBench (the project's own bench that holds one; a bench of several
// devices' a module already), core/sim-hierarchy.js simChoices (the bench after the top, before the other modules) and
// simChoiceLabel (the bench by the project's name); the examples' benches, and the gates-circuit bench's HDL made in memory
// elaborated with its switches and LED as ports.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { holdsCircuit, simBench, newCircuit } from '../core/circuit.js';
import { simChoices, simChoiceLabel } from '../core/sim-hierarchy.js';
import { viewHdl } from '../core/view-hdl.js';
import { compile, elaborate } from '../core/compile.js';
import { loadCircuitHdl } from '../core/circuit-hdl-lazy.js';

await loadCircuitHdl();   // (the circuits' HDL, #9987)

const EX = path.join(import.meta.dirname, '..', 'examples');
const benchOf = (ex) => fs.readFileSync(path.join(EX, ex, 'bench', 'bench.circ.json'), 'utf8');
const CIRCUIT = { name: 'gc', onBench: [] };   // (a Circuit project: no device on its bench)

test('#9135 holdsCircuit: an input, an output or an IC; not an empty circuit, a bench of boards alone, nor what cannot be read', () => {
  assert.equal(holdsCircuit(benchOf('gates-circuit')), true);
  assert.equal(holdsCircuit(JSON.parse(benchOf('stopwatch-circuit'))), true);
  assert.equal(holdsCircuit(benchOf('uart-two-fpga')), false);   // (two FPGA boards and their cables)
  assert.equal(holdsCircuit(newCircuit('empty')), false);
  // (one switch alone, one LED alone: an input, an output)
  assert.equal(holdsCircuit({ ...newCircuit('sw'), parts: [{ id: 'S1', type: 'logic-switch', x: 0, y: 0 }] }), true);
  assert.equal(holdsCircuit({ ...newCircuit('led'), parts: [{ id: 'D1', type: 'led', x: 0, y: 0 }] }), true);
  for (const bad of ['', '{', 'null', null, undefined, 42]) assert.equal(holdsCircuit(bad), false, String(bad));
});

test('#9135 simBench: the project\'s own bench that holds a circuit; not another drawing, nor a bench of several devices\'', () => {
  const t = benchOf('gates-circuit');
  assert.equal(simBench(CIRCUIT, 'bench.circ.json', t), true);
  assert.equal(simBench(CIRCUIT, 'src/other.circ.json', t), false);
  assert.equal(simBench(CIRCUIT, 'bench.circ.json', JSON.stringify(newCircuit('bench'))), false);
  assert.equal(simBench(null, 'bench.circ.json', t), false);
  // (a bench of several devices' is a module as its drawings are, not this one)
  assert.equal(simBench({ name: 'm', onBench: [{ id: 'a', kind: 'fpga' }, { id: 'b', kind: 'fpga' }] }, 'bench.circ.json', t), false);
});

test('#9135 simChoices and simChoiceLabel: the bench after the top, before the others, by the project\'s name', () => {
  const mods = [{ name: 'top' }, { name: 'a_mod' }, { name: 'bench', file: 'bench.circ.json' }, { name: 'tb_top', role: 'sim' }, { name: 'tb_bench', role: 'sim' }];
  assert.deepEqual(simChoices({ name: 'p', top: 'top' }, mods), { benches: ['tb_bench', 'tb_top'], design: ['top', 'bench', 'a_mod'] });
  assert.deepEqual(simChoices({ name: 'p', top: '' }, mods).design, ['bench', 'a_mod', 'top']);
  assert.equal(simChoiceLabel({ name: 'p' }, mods, 'bench'), 'p');
  assert.equal(simChoiceLabel({ name: 'p' }, mods, 'top'), 'top');
  assert.equal(simChoiceLabel(null, mods, 'bench'), 'bench');
  // (a module named bench of an HDL file is no bench)
  assert.equal(simChoiceLabel({ name: 'p' }, [{ name: 'bench', file: 'src/bench.v' }], 'bench'), 'bench');
  assert.deepEqual(simChoices(null, []), { benches: [], design: [] });
  // (a bench with no circuit, a bench of several devices' boards and cables alone: left out; an HDL module named bench kept)
  assert.deepEqual(simChoices({ name: 'p', top: 'top' }, mods, { benchCircuit: false }).design, ['top', 'a_mod']);
  assert.deepEqual(simChoices({ name: 'p' }, [{ name: 'bench', file: 'src/bench.v' }], { benchCircuit: false }).design, ['bench']);
});

test('#9135 the gates-circuit bench\'s HDL made in memory: elaborated, its switches and LED its ports, in VHDL and in Verilog', () => {
  for (const lang of ['vhdl', 'verilog']) {
    const r = viewHdl('bench.circ.json', benchOf('gates-circuit'), { lang });
    assert.deepEqual([r.module, r.errors], ['bench', []], lang);
    const lib = compile([{ path: 'bench.circ.json', lang: r.lang, text: r.text }]);
    const d = elaborate(lib, 'bench');
    assert.ok(d.top, `${lang}: ${d.diags.map((x) => x.message).join('; ')}`);
    assert.deepEqual(d.top.ports.map((p) => [p.name, p.dir]), [['sw', 'in'], ['prime', 'out']], lang);
    assert.deepEqual([...lib.errors, ...d.diags].filter((x) => x.severity === 'error' || x.severity === 'warning').map((x) => x.message), [], lang);
  }
});
