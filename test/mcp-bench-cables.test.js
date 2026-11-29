// The MCP server and a bench's communication cables (#6328, core/circuit-cables.js): uart-fpga-esp32 with its UART a
// cable of a bench (its stored link removed, a bench node with the ESP32 DevKitC and the Basys2 as parts): edit_circuit's
// cable added (its line), refused (an interface on it already, a project with no System: nothing written); check_system
// says its wires as the System's, TX crossed with RX on their pins, no error; deleted, its wires gone.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { setBuildChannel } from '../core/build-channel.js';

let tmp;
before(async () => {
  tmp = await scratchEnv('silinx-mcp-cables-');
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
const SYS = 'uart_fpga_esp32.sys.json', BENCH = 'bench/bench.circ.json';

test('#6328 edit_circuit\'s cable on a System\'s bench; check_system says its wires; refused; deleted', async () => {
  await P.createProject({ name: 'cb', template: 'uart-fpga-esp32' });
  await ok('edit_system', { project: 'cb', file: SYS, edits: [{ action: 'remove_link', link: 'serial' }] });
  fs.mkdirSync(path.join(P.projectDir('cb'), 'bench'), { recursive: true });
  fs.writeFileSync(path.join(P.projectDir('cb'), BENCH), JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl',
    parts: [{ id: 'E1', type: 'esp32-devkitc', x: 0, y: 0, label: 'esp' }, { id: 'B1', type: 'fpga-basys2', x: 40, y: 0, label: 'fpga' }], wires: [] }, null, 2));
  await ok('edit_system', { project: 'cb', file: SYS, edits: [{ action: 'add_node', fields: { kind: 'circuit', id: 'bench', circuit: BENCH } }] });
  const r = await ok('edit_circuit', { project: 'cb', path: BENCH, operations: [{ op: 'cable', a: 'esp.UART2', b: 'fpga.uart' }] });
  assert.equal(r.text.split('\n')[0], 'c1: a cable from esp.UART2 to fpga.uart');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(P.projectDir('cb'), BENCH), 'utf8')).cables, [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart' }]);
  assert.equal(r.data.cables, 1);
  const c = await ok('check_system', { project: 'cb', file: SYS });
  assert.deepEqual(c.data.errors, []);
  const mine = c.data.wires.filter((w) => w.link === 'c1').map((w) => `${w.from.node}.${w.from.pin} -> ${w.to.node}.${w.to.pin}`);
  assert.deepEqual(mine, ['esp.GPIO17 -> fpga.rx', 'fpga.tx -> esp.GPIO16']);
  // (refused, nothing written: an interface on it already)
  const again = await call('edit_circuit', { project: 'cb', path: BENCH, operations: [{ op: 'cable', a: 'fpga.uart', b: 'esp.UART2' }] });
  assert.deepEqual([again.error, again.text], [true, 'edit_circuit: operation 0 (cable): fpga.uart is on c1 already: an interface joins one cable or link (nothing written)']);
  // (deleted: no wires of it)
  await ok('edit_circuit', { project: 'cb', path: BENCH, operations: [{ op: 'delete', id: 'c1' }] });
  assert.deepEqual((await ok('check_system', { project: 'cb', file: SYS })).data.wires.filter((w) => w.link === 'c1'), []);
  // (a project with no System)
  await P.createProject({ name: 'nosys', template: 'gates' });
  fs.writeFileSync(path.join(P.projectDir('nosys'), 'c.circ.json'), JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'c', parts: [], wires: [] }));
  const no = await call('edit_circuit', { project: 'nosys', path: 'c.circ.json', operations: [{ op: 'cable', a: 'a.b', b: 'c.d' }] });
  assert.deepEqual([no.error, no.text], [true, 'edit_circuit: operation 0 (cable): a cable joins two boards of a System project\'s bench: this project has no System (nothing written)']);
});
