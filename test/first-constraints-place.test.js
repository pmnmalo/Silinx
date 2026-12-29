// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The first constraints file of an FPGA of a bench of several devices is made in its constraints/ (#11660, #8302's place); one
// that is there, in the device's folder as a bench of before has it, is the one read and written, and no second is made. The
// rule, the MCP's pin_planning and the build. Before, the first was made in the device's folder.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';
import { constraintsNodeOf, constraintsPaths, nodeConstraintsIn, nodeConstraintsPath, pinsToConstraints, withNodePins } from '../core/bench-constraints.js';

const tmp = await scratchEnv('silinx-first-constraints-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const { ok } = mcpTools(handle);
const P = await import('../server/projects.js');
const BENCH = 'bench.circ.json', OLD = 'fpga/top.ucf', NEW = 'fpga/constraints/top.ucf', HDL = 'module top(input sw, output led);\n  assign led = sw;\nendmodule\n';
const PINS = 'NET "sw" LOC = "P11";\nNET "led" LOC = "M5";\n';

test('#11660 the place: made in constraints/, by its top\'s name and its family\'s format; the one there kept, the folder\'s first; a named one alone', () => {
  const n = { id: 'fpga', kind: 'fpga', board: 'basys2', module: 'top' }, sys = { nodes: [n] };
  assert.equal(nodeConstraintsPath(n), NEW);
  assert.equal(nodeConstraintsPath({ ...n, board: 'icebreaker' }), 'fpga/constraints/top.pcf');
  assert.equal(nodeConstraintsPath({ ...n, constraints: 'fpga/x.ucf' }, [OLD, NEW]), 'fpga/x.ucf');
  for (const [files, want] of [[[], NEW], [[NEW], NEW], [[OLD], OLD], [[OLD, NEW], OLD], [['fpga/constraints/a.ucf', NEW], NEW]]) {
    assert.deepEqual([nodeConstraintsPath(n, files), nodeConstraintsIn(n, files)], [want, want], files.join());
  }
  assert.equal(nodeConstraintsIn({ ...n, module: 'counter' }, [NEW]), NEW);   // (New Project's top.ucf, #8301)
  assert.deepEqual(constraintsPaths(sys), [OLD, NEW]);
  assert.deepEqual([OLD, NEW].map(f => constraintsNodeOf(sys, f)?.id), ['fpga', 'fpga']);
  for (const f of [OLD, NEW]) {
    const r = withNodePins(sys, { [f]: PINS });
    assert.deepEqual([r.problems, r.system.nodes[0].pins], [[], { sw: 'P11', led: 'M5' }], f);
  }
  // (a text given as null: a file that is not there)
  for (const [none, there] of [[OLD, NEW], [NEW, OLD]]) {
    const r = withNodePins(sys, { [none]: null, [there]: PINS });
    assert.deepEqual([r.problems, r.system.nodes[0].pins], [[], { sw: 'P11', led: 'M5' }], there);
    assert.deepEqual(pinsToConstraints({ nodes: [{ ...n, pins: { sw: 'P11' } }] }, { texts: { [none]: null, [there]: PINS } }).writes.map(w => w.path), [there]);
  }
  assert.deepEqual(withNodePins(sys, {}).problems.map(p => p.message), [`fpga: no constraints file ${NEW} yet: its module's ports are on no pin of its board (its I/O Pin Planning)`]);
  // (a document of before, its pins in it: written to the file there, else to a new one)
  const before = { nodes: [{ ...n, pins: { sw: 'P11' } }] };
  for (const [texts, want] of [[{}, NEW], [{ [OLD]: PINS }, OLD], [{ [NEW]: PINS }, NEW]]) {
    const r = pinsToConstraints(before, { texts });
    assert.deepEqual([r.writes.map(w => w.path), r.system.nodes[0].constraints], [[want], want]);
  }
});

test('#11660 the MCP\'s pin_planning and the build: a first file in constraints/, recorded; the folder\'s used where it is, no second one', { timeout: 300000 }, async () => {
  for (const [project, there, want] of [['none', null, NEW], ['before', OLD, OLD], ['unnamed', NEW, NEW]]) {
    await ok('new_project', { name: project, start: 'multi' });
    await ok('edit_circuit', { project, path: BENCH, operations: [{ op: 'add', type: 'fpga-basys2', at: [0, 0], label: 'fpga' }, { op: 'add', type: 'arduino-uno', at: [900, 0], label: 'uno' }] });
    await ok('write_file', { project, path: 'fpga/src/top.v', text: HDL });
    await ok('set_top', { project, node: 'fpga', top: 'top' });
    const m = JSON.parse(await P.readFile(project, BENCH));
    delete m.parts.find(p => p.label === 'fpga').constraints;
    await P.writeFile(project, BENCH, JSON.stringify(m, null, 2));
    if (there) {
      await P.writeFile(project, there, PINS);
      // (naming none, its file is read by its build)
      const r = await ok('run_process', { project, process: 'bitstream', node: 'fpga', log_lines: 1000 });
      assert.match(r.text, new RegExp(`its constraints ${there.replaceAll('.', '\\.')}, built in`));
      assert.deepEqual(r.text.match(/^(WARNING|ERROR).*$/gm) ?? [], []);
    }
    const r = await ok('pin_planning', { project, node: 'fpga', pins: { sw: 'P11', led: 'M5' } });
    assert.equal(r.data.path, want, project);
    assert.deepEqual((await P.fileTree(project)).filter(f => /\.ucf$/.test(f)), [want], project);
    assert.equal(JSON.parse(await P.readFile(project, BENCH)).parts.find(p => p.label === 'fpga').constraints, want, project);
  }
});
