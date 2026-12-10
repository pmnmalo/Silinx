// The FPGA devices of a bench as their build reads them (#7984, core/bench-fpga-build.js), the local server's and the
// browser edition's one rule: a System example's FPGA node with its pins its constraints file's and its language
// resolved; a bench holding one Basys2 alone whose project says it is a System (its settings on its part, none in
// silinx.json: the project of #7984) its FPGA node; a single FPGA project refused (its own flow), a bench that does not
// read refused with its error; the constraints files read only when they are there.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv, writeConfig } from './server-helpers.js';
import { benchConstraintsPaths, benchFpgaModel, benchFpgaNodes } from '../core/bench-fpga-build.js';
import { setBuildChannel } from '../core/build-channel.js';
import { loneBasys2System } from './bench-lone-system.mjs';

let tmp, P;
before(async () => { tmp = await scratchEnv('silinx-bench-fpga-build-'); await writeConfig({ mode: 'silinx' }); setBuildChannel('dev'); P = await import('../server/projects.js'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// the project `name` as a build reads it: { pj, files (its paths), texts (its bench's), constraints ({ path: text }) }
async function read(name) {
  const pj = await P.readProject(name), files = await P.fileTree(name);
  const texts = { 'bench.circ.json': await P.readFile(name, 'bench.circ.json') };
  return { pj, files, texts };
}
test('#7984 a System example: its FPGA node, its pins its constraints file\'s, its language resolved', async () => {
  await P.createProject({ name: 'ua', template: 'uart-avr' });
  const { pj, files, texts } = await read('ua');
  const m = benchFpgaModel(pj, 'ua', { files, texts });
  assert.equal(m.error, undefined);
  assert.deepEqual(m.model.nodes.map((n) => [n.id, n.kind]), [['uno', 'mcu'], ['fpga', 'fpga'], ['bench', 'circuit']]);
  assert.deepEqual(benchConstraintsPaths(m.model, files), ['fpga/uart.ucf']);
  assert.deepEqual(benchConstraintsPaths(m.model, files.filter((f) => f !== 'fpga/uart.ucf')), [], 'only those there');
  const constraints = { 'fpga/uart.ucf': await P.readFile('ua', 'fpga/uart.ucf') };
  const nodes = benchFpgaNodes(pj, m.model, { files, texts, constraints });
  assert.deepEqual(nodes.map((n) => [n.id, n.module, n.board, n.lang]), [['fpga', 'uart', 'basys2', 'vhdl']]);
  // (its pins those of its constraints file, the uart example's)
  assert.deepEqual(Object.entries(nodes[0].pins).slice(0, 2), [['clk', 'B8'], ['rx', 'J3']]);
  // (no constraints file read: no pins)
  assert.deepEqual(benchFpgaNodes(pj, m.model, { files, texts }).map((n) => Object.keys(n.pins || {}).length), [0]);
});

test('#7984 a Basys2 alone on the bench of a project that says it is a System: its FPGA node', async () => {
  await loneBasys2System(P, 'lone');
  const { pj, files, texts } = await read('lone');
  assert.deepEqual(pj.onBench.map((d) => d.kind), ['fpga', 'instrument']);   // (several devices: its bench's, #7925 A3)
  const m = benchFpgaModel(pj, 'lone', { files, texts });
  assert.equal(m.error, undefined);
  const nodes = benchFpgaNodes(pj, m.model, { files, texts, constraints: { 'basys2/constraints/top.ucf': await P.readFile('lone', 'basys2/constraints/top.ucf') } });
  assert.deepEqual(nodes.map((n) => [n.id, n.module, n.board, n.constraints, n.lang]), [['basys2', 'top', 'basys2', 'basys2/constraints/top.ucf', 'vhdl']]);
  assert.equal(nodes[0].pins.clk, 'B8');
});

test('#7984 refused: a single FPGA project (its own flow), a bench that does not read', async () => {
  await P.createProject({ name: 'solo', template: 'blinky-fpga', board: 'basys2' });
  const { pj, files, texts } = await read('solo');
  assert.deepEqual(benchFpgaModel(pj, 'solo', { files, texts }), { error: 'the project \'solo\' has no System as its top: implement it as an FPGA project' });
  const sys = { ...pj, onBench: [...pj.onBench, { id: 'T1', kind: 'instrument', board: null, type: 'terminal' }], top: '' };   // (several devices, #7925 A3)
  assert.match(benchFpgaModel(sys, 'solo', { files, texts: { 'bench.circ.json': '{ not json' } }).error, /^bench\.circ\.json: /);
});
