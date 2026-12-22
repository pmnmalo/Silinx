// A multi-device project's rows as every view draws them (#6537, core/project-device-info.js benchTree, treeRows, treeText): the
// System on top, or a single device project's Bench (its shield, #5898, #6314) or board; each bench where its circuit node is,
// its devices under it; the other nodes under the top, in the System's order. The examples: every node once, no shield
// row in a single device project.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { projectDeviceInfo, benchTree, treeRows, treeText } from '../core/project-device-info.js';
import { projectAssemblies } from '../core/project-assembly.js';
import { processorBoardOf } from '../core/processor-board.js';
import { projectBenchModel } from '../core/project-bench-model.js';
import { SYSTEM_ORDER } from '../core/examples.js';
import { withBenchDevices } from '../core/bench-shape.js';

const label = r => (r.kind === 'system' ? `${r.name} (bench)` : r.kind === 'bench' ? `Bench (${r.circuit})` : r.node);
const text = t => treeText(t, label);
const N = (id, kind) => ({ id, kind });

test('#6537 a System: its nodes under it in its order; a bench where its circuit node is, its devices under it', () => {
  const nodes = [N('term', 'terminal'), N('uno', 'mcu'), N('bench', 'circuit'), N('fpga', 'fpga')];
  const t = benchTree({ name: 's', nodes, assemblies: [{ node: 'bench', circuit: 'b.circ.json', devices: ['fpga', 'uno'] }] });
  // (the devices in the System's order, not the bench's)
  assert.deepEqual(text(t), ['s (bench)', '  term', '  Bench (b.circ.json)', '    uno', '    fpga']);
  assert.equal(t.board, undefined);
  // (no bench: the nodes under the System; none: the System alone)
  assert.deepEqual(text(benchTree({ name: 's', nodes })), ['s (bench)', '  term', '  uno', '  bench', '  fpga']);
  assert.deepEqual(text(benchTree({ name: 's' })), ['s (bench)']);
  assert.deepEqual(text(benchTree()), [' (bench)']);
});

test('#6633 a multi-device project\'s bench its top: its devices and the other nodes under it, no System row; a bench elsewhere a row under the System still', () => {
  const nodes = [N('term', 'terminal'), N('uno', 'mcu'), N('bench', 'circuit'), N('fpga', 'fpga'), N('leds', 'circuit')];
  const t = benchTree({ name: 's', nodes, assemblies: [{ node: 'bench', circuit: 'bench.circ.json', devices: ['fpga', 'uno'] }, { node: 'leds', circuit: 'leds.circ.json', devices: [] }] });
  assert.deepEqual(text(t), ['Bench (bench.circ.json)', '  term', '  uno', '  fpga', '  Bench (leds.circ.json)']);
  assert.deepEqual([t.system, t.name, t.board], [true, 's', undefined]);
  // (its only bench elsewhere than bench.circ.json: the System's row still)
  assert.deepEqual(text(benchTree({ name: 's', nodes: [N('b', 'circuit'), N('uno', 'mcu')], assemblies: [{ node: 'b', circuit: 'b.circ.json', devices: ['uno'] }] })), ['s (bench)', '  Bench (b.circ.json)', '    uno']);
});

test('#6537 a single device project: its bench the top, its board under it; no bench, its board the top; no System row', () => {
  const nodes = [N('uno', 'mcu'), N('bench', 'circuit')];
  const t = benchTree({ name: 'b', nodes, assemblies: [{ node: 'bench', circuit: 'bench.circ.json', devices: ['uno'] }], board: 'arduino-uno' });
  assert.deepEqual(text(t), ['Bench (bench.circ.json)', '  uno']);
  assert.equal(t.board, 'uno');
  // (a shield not read yet, or holding no board: the board the top, the circuit under it)
  assert.deepEqual(text(benchTree({ name: 'b', nodes, board: 'arduino-uno' })), ['uno', '  bench']);
  assert.deepEqual(text(benchTree({ name: 'b', nodes: [N('pico', 'mcu')], board: 'pico' })), ['pico']);
  // (its bench holding its board alone, no assembly yet: no row, #6477; a shield or another circuit its row still)
  assert.deepEqual(text(benchTree({ name: 'b', nodes: [N('pico', 'mcu'), { ...N('bench', 'circuit'), files: ['bench.circ.json'] }], board: 'pico' })), ['pico']);
  // (two microcontrollers, or an FPGA beside it: a System's tree, as the Design pane's)
  assert.deepEqual(text(benchTree({ name: 'b', nodes: [N('uno', 'mcu'), N('fpga', 'fpga')], board: 'arduino-uno' })), ['b (bench)', '  uno', '  fpga']);
  assert.deepEqual(text(benchTree({ name: 'b', nodes: [N('a', 'mcu'), N('b', 'mcu')], board: 'arduino-uno' })), ['b (bench)', '  a', '  b']);
});

test('#6537 treeRows: each row, its depth and its parent, in drawing order', () => {
  const t = benchTree({ name: 's', nodes: [N('bench', 'circuit'), N('uno', 'mcu')], assemblies: [{ node: 'bench', circuit: 'b', devices: ['uno'] }] });
  assert.deepEqual(treeRows(t).map(({ row, depth, parent }) => [label(row), depth, parent && label(parent)]),
    [['s (bench)', 0, null], ['Bench (b)', 1, 's (bench)'], ['uno', 2, 'Bench (b)']]);
});

// an example's tree, as the interface reads it (its System document, its circuits)
function exampleTree(name) {
  const dir = new URL(`../examples/${name}/`, import.meta.url);
  const raw = JSON.parse(fs.readFileSync(new URL('silinx.json', dir), 'utf8'));
  let files = fs.readdirSync(dir, { recursive: true }).map(f => String(f).replaceAll('\\', '/')).filter(f => fs.statSync(new URL(f, dir)).isFile());
  // (as its copy has them: its bench at the root, #7426, the example's in bench/)
  const at = f => (f === 'bench/bench.circ.json' ? 'bench.circ.json' : f);
  const texts = Object.fromEntries(files.filter(f => /\.(sys|circ)\.json$/.test(f)).map(f => [at(f), fs.readFileSync(new URL(f, dir), 'utf8')]));
  files = files.map(at);
  const pj = withBenchDevices(raw, texts['bench.circ.json'] ?? null);   // (read with its bench's devices, as the stores read it, #7925)
  const { nodes } = projectDeviceInfo(pj, { files, texts });
  return { nodes, tree: benchTree({ name: projectBenchModel(pj, { files, texts }).model?.name, nodes, assemblies: projectAssemblies(nodes, texts), board: processorBoardOf(pj) }), pj };
}

test('#6537 the System examples and the processor boards\' single device projects: every node once; a single device project\'s shield its Bench, never a row of its own', () => {
  const boards = fs.readdirSync(new URL('../examples/', import.meta.url)).filter(n => /-(arduino|pico|esp32|pic24)$/.test(n));
  for (const name of [...SYSTEM_ORDER, ...boards]) {
    const { nodes, tree, pj } = exampleTree(name);
    const rows = treeRows(tree).map(x => x.row);
    // (each node a row of its own, or the bench row of its circuit, once)
    const ids = rows.flatMap(r => (r.kind === 'system' ? [] : [r.node]));
    assert.deepEqual([...ids].sort(), nodes.map(n => n.id).sort(), name);
    if (processorBoardOf(pj)) {
      assert.notEqual(tree.kind, 'system', name);
      assert.ok(!rows.some(r => r.kind === 'node' && r.node === 'bench'), `${name}: a shield row`);
    }
  }
  // (a multi-device project's bench its top, #6633: no System row)
  assert.deepEqual(text(exampleTree('uart-avr').tree), ['Bench (bench.circ.json)', '  uno', '  fpga']);
  assert.deepEqual(text(exampleTree('uart-fpga-pico').tree), ['Bench (bench.circ.json)', '  pico', '  fpga']);
  assert.equal(exampleTree('uart-avr').tree.system, true);
  // (but adc-pmod and adc-xadc, whose benches hold one FPGA and parts of their circuit, and gpio-zynq, a Zybo Z7 alone: a single
  // device's, #7925, #9273, #9245)
  const one = ['adc-pmod', 'adc-xadc', 'gpio-zynq'];
  for (const name of SYSTEM_ORDER.filter((n) => !one.includes(n))) assert.equal(exampleTree(name).tree.kind, 'bench', `${name}: its bench its top`);
  for (const name of one) assert.deepEqual([exampleTree(name).tree.kind, exampleTree(name).nodes.map((n) => [n.id, n.kind])], ['system', [['fpga', 'fpga']]], name);
  assert.deepEqual(text(exampleTree('blinky-arduino').tree), ['Bench (bench.circ.json)', '  uno']);
});
