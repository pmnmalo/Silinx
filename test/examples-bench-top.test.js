// Every example's project has its bench as its top (#8555): the Design pane's top row is the project's, its bench's
// (docs/PROJECT.md, #7642: its [Circuit] badge), whatever its bench holds: a circuit, an FPGA's board, a processor board with
// parts around it, a processor board alone (the Explorer 16/32's examples: before, its device's row was the top), several
// devices. Read as project_info's tree, the rows every view of the interface draws (#6537, core/project-device-info.js
// benchTree, from core/project-assembly.js's assemblies).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { setBuildChannel } from '../core/build-channel.js';
import { projectAssemblies } from '../core/project-assembly.js';
import { benchTree } from '../core/project-device-info.js';

let tmp;
before(async () => {
  tmp = await scratchEnv('silinx-examples-bench-top-');
  setBuildChannel('dev');
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  return { text: r.content[0].text, data: r.structuredContent };
}

const examples = fs.readdirSync(new URL('../examples/', import.meta.url)).filter(n => fs.existsSync(new URL(`../examples/${n}/silinx.json`, import.meta.url)));

test('#8555 every example\'s project: its bench its top (the project\'s row, its tree\'s first line), its devices under it', async () => {
  assert.ok(examples.length >= 90, examples.length);
  const wrong = [];
  for (const ex of examples) {
    const name = `p-${ex}`;
    await P.createProject({ name, template: ex });
    const { data, text } = await call('project_info', { project: name });
    const t = data.tree;
    if (t?.kind !== 'bench' || t.circuit !== 'bench.circ.json') { wrong.push(`${ex}: ${JSON.stringify(t)}`); continue; }
    // (its tree said so: the project's row named after it, its bench's file beside it; a circuit's, no device on its bench,
    // says no tree)
    const lines = text.split('\n'), at = lines.indexOf('  tree (the rows of the Design pane and of Simulate and Implement):');
    if (at < 0 ? !/: no device on its bench, /.test(lines[0]) : lines[at + 1] !== `    ${name} (bench.circ.json)`) wrong.push(`${ex}: its tree's first row ${lines[at + 1]}`);
  }
  assert.deepEqual(wrong, []);
});

test('#8555 the Explorer 16/32\'s examples: the project its bench, its board pic under it (before: pic the top, no bench row)', async () => {
  for (const ex of examples.filter(n => /-pic24$/.test(n) && !/^uart-fpga/.test(n))) {
    const name = `q-${ex}`;
    await P.createProject({ name, template: ex });
    const { data } = await call('project_info', { project: name });
    assert.deepEqual(data.tree, { kind: 'bench', node: 'bench', circuit: 'bench.circ.json', board: 'pic', children: [{ kind: 'node', node: 'pic', children: [] }] }, ex);
  }
});

test('#8555 a processor board alone on its single device project\'s bench: its assembly, the bench the top (Add Bench completes it, #6539)', () => {
  const nodes = [{ id: 'pic', kind: 'mcu', board: 'explorer-1632', files: ['pic/build/blinky.hex'] }, { id: 'bench', kind: 'circuit', board: null, files: ['bench.circ.json'] }];
  const texts = { 'bench.circ.json': JSON.stringify({ format: 'silinx-circuit', parts: [{ id: 'X1', type: 'explorer-1632', label: 'pic' }], wires: [] }) };
  const assemblies = projectAssemblies(nodes, texts, { board: 'explorer-1632' });
  assert.deepEqual(assemblies, [{ node: 'bench', circuit: 'bench.circ.json', devices: ['pic'] }]);
  assert.deepEqual(benchTree({ nodes, assemblies, board: 'explorer-1632' }), { kind: 'bench', node: 'bench', circuit: 'bench.circ.json', board: 'pic', children: [{ kind: 'node', node: 'pic', children: [] }] });
  // (with no bench read: its board the top, as before)
  assert.deepEqual(benchTree({ nodes, assemblies: projectAssemblies(nodes, {}, { board: 'explorer-1632' }), board: 'explorer-1632' }), { kind: 'node', node: 'pic', board: 'pic', children: [] });
});
