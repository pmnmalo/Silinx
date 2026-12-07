// The MCP server and the project's bench, never a module (#7780): edit_circuit refuses a chip of it in a device's circuit
// and on the bench itself, place_instance an instance of it in a schematic, each with its words, nothing written;
// circuit_parts lists it not; check_drawing of a circuit holding one already says so (not a part missing).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { setBuildChannel } from '../core/build-channel.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-bench-module-'); setBuildChannel('dev'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { error: r.isError, text: r.content[0].text.replace(/\n\[End of untrusted[\s\S]*$/, ''), data: r.structuredContent };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.error, false, r.text); return r; };
const NOT = "the project's bench is its root, not a module: no circuit nor schematic holds it";
const circ = (name, parts = []) => JSON.stringify({ format: 'silinx-circuit', version: 1, name, parts, wires: [] }, null, 2);

test('#7780 the bench placed nowhere: edit_circuit, place_instance refused with its words, nothing written; a circuit holding one checked', async () => {
  await P.createProject({ name: 'bm', template: 'uart-fpga-esp32' });
  const dir = P.projectDir('bm');
  fs.writeFileSync(path.join(dir, 'fpga/xpto.circ.json'), circ('xpto'));
  const before = fs.readFileSync(path.join(dir, 'fpga/xpto.circ.json'), 'utf8'), bench = fs.readFileSync(path.join(dir, 'bench.circ.json'), 'utf8');
  for (const [file, was] of [['fpga/xpto.circ.json', before], ['bench.circ.json', bench]]) {
    const r = await call('edit_circuit', { project: 'bm', path: file, operations: [{ op: 'add', type: 'module:bench', at: [0, 0] }] });
    assert.deepEqual([r.error, r.text], [true, `edit_circuit: operation 0 (add): bench: ${NOT} (nothing written)`], file);
    assert.equal(fs.readFileSync(path.join(dir, file), 'utf8'), was, file);
  }
  assert.equal((await ok('circuit_parts', { project: 'bm', query: 'bench' })).text, "No part matches 'bench'.");
  // (a schematic's instance of it)
  await ok('tool_sets', { enable: ['schematic'] });
  await ok('new_source', { project: 'bm', type: 'schematic', name: 'sch1', location: 'fpga' });
  const sch = (await P.fileTree('bm')).find((f) => /sch1\.sch\.json$/.test(f));
  const pi = await call('place_instance', { project: 'bm', path: sch, module: 'bench', x: 100, y: 100 });
  assert.deepEqual([pi.error, pi.text], [true, `place_instance: bench: ${NOT}`]);
  // (a circuit holding one already, written by hand: its Check's error)
  fs.writeFileSync(path.join(dir, 'fpga/xpto.circ.json'), circ('xpto', [{ id: 'U1', type: 'module:bench', x: 0, y: 0 }]));
  const c = await ok('check_drawing', { project: 'bm', file: 'fpga/xpto.circ.json' });
  assert.ok(c.text.includes(`U1 (bench): ${NOT}`), c.text);
  assert.ok(!/no part 'module:bench'/.test(c.text), c.text);
});
