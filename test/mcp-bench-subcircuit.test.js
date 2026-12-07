// The MCP server and a bench's sub-circuits' devices (#7716, core/bench-flatten.js): uart-fpga-esp32's bench holding a
// Library circuit of an Arduino Uno and a Terminal twice, and one of the project's own once; project_info says their
// devices among the project's nodes, a Library placement's named after it (U1_uno, U2_uno), the other's as they are.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { setBuildChannel } from '../core/build-channel.js';

let tmp;
before(async () => {
  tmp = await scratchEnv('silinx-mcp-subcircuit-');
  setBuildChannel('dev');
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { error: r.isError, text: r.content[0].text, data: r.structuredContent };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.error, false, r.text); return r; };
const circ = (name, parts, cables) => ({ format: 'silinx-circuit', version: 1, name, parts, wires: [], ...(cables ? { cables } : {}) });
const write = (project, f, m) => { const p = path.join(P.projectDir(project), f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(m, null, 2)); };

test('#7716 project_info: a bench\'s sub-circuits\' devices among the nodes, a Library one\'s per placement', async () => {
  await P.createProject({ name: 'sc', template: 'uart-fpga-esp32' });
  const before = (await ok('project_info', { project: 'sc' })).data.nodes.map((n) => n.id);
  write('sc', 'lib/station.circ.json', circ('station', [{ id: 'X1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }, { id: 'T1', type: 'terminal', x: 30, y: 0, label: 'term' }],
    [{ id: 'C1', a: 'uno.Serial', b: 'term.serial' }]));
  write('sc', 'probe.circ.json', circ('probe', [{ id: 'X1', type: 'pico', x: 0, y: 0, label: 'pi' }]));
  const bench = JSON.parse(fs.readFileSync(path.join(P.projectDir('sc'), 'bench.circ.json'), 'utf8'));
  bench.parts.push({ id: 'U1', type: 'module:station', x: 0, y: 60 }, { id: 'U2', type: 'module:station', x: 0, y: 90 }, { id: 'U3', type: 'module:probe', x: 0, y: 120 });
  write('sc', 'bench.circ.json', bench);
  const nodes = (await ok('project_info', { project: 'sc' })).data.nodes.map((n) => [n.id, n.kind]);
  const bench0 = before.filter((x) => x !== 'bench');
  assert.deepEqual(nodes.map(([n]) => n), [...bench0, 'U1_uno', 'U1_term', 'U2_uno', 'U2_term', 'pi', 'bench']);
  assert.deepEqual(nodes.filter(([n]) => !bench0.includes(n)).map(([, k]) => k), ['mcu', 'terminal', 'mcu', 'terminal', 'mcu', 'circuit']);
});
