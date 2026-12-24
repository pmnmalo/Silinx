// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Nexys2's bench saved before its Pmods' pins moved to the row the board has them in (#10497), of each kind of project
// (a single device, traffic-fpga on it; two devices, uart-two-fpga), with a wire on JA1 and one on JC7: read, its wires on
// the same pins; edited and the edit taken back, the bench as it was but for its mark and those two ends; the board changed
// for a Basys2 and back, JA1's wire on JA1 each time (JC7's removed: the Basys2 has no such pin).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv, writeConfig } from './server-helpers.js';
import { normalizeCircuit } from '../core/circuit.js';
import { circuitNets } from '../core/circuit-net.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-nexys2-saved-'); await writeConfig({ mode: 'silinx' }); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
const ok = async (name, args) => {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  return r.content[0].text;
};
const PATH = 'bench.circ.json';
const onWire = (m, w) => circuitNets(m).nets.find((n) => n.wires.includes(w)).pins.map((p) => p.name);

for (const [kind, project, args] of [['single device', 'One', { example: 'traffic-fpga', board: 'nexys2' }], ['two devices', 'Two', { example: 'uart-two-fpga' }]]) {
  test(`#10497 a ${kind} project with a Nexys2 saved before: its wires on JA1 and JC7 still, its bench edited and back, its board changed and back`, async () => {
    await ok('new_project_from_example', { ...args, name: project });
    const at = async () => JSON.parse(await P.readFile(project, PATH));
    const fresh = await at(), f = fresh.parts.find((p) => p.type === 'fpga-nexys2'), label = f.label;
    assert.equal(f.pinout, 2, 'made now: its mark');
    // (as it was saved: no mark, JA1 at the part's own point, JC7 18 right and 1 down of it)
    const { pinout, ...was } = f, end = [[f.x, f.y + 30], [f.x + 18, f.y + 30]];
    const wires = (a, b) => [{ id: 'w1', points: [a, end[0]], color: 'blue' }, { id: 'w2', points: [b, end[1]], color: 'blue' }];
    const old = { ...fresh, parts: fresh.parts.map((p) => (p === f ? was : p)), wires: wires([f.x, f.y], [f.x + 18, f.y + 1]) };
    const now = { ...fresh, wires: wires([f.x, f.y + 1], [f.x + 18, f.y]) };
    const read = normalizeCircuit(old);
    assert.deepEqual([onWire(read, 'w1'), onWire(read, 'w2')], [['JA1'], ['JC7']]);
    await P.writeFile(project, PATH, JSON.stringify(old, null, 2));
    // an LED placed and taken away: written twice by now
    await ok('edit_circuit', { project, path: PATH, operations: [{ op: 'add', type: 'led', id: 'L9', at: [f.x, f.y + 40] }] });
    await ok('edit_circuit', { project, path: PATH, operations: [{ op: 'delete', id: 'L9' }] });
    assert.deepEqual(await at(), now);
    // the board changed for a Basys2, whose pins did not move, and back: a wire on the pin of its name, or none (no JC7)
    const ja1 = (y) => [{ ...now.wires[0], points: [[f.x, y], end[0]] }];
    await ok('change_device', { project, device: label, board: 'basys2' });
    const other = await at(), b = other.parts.find((p) => p.id === f.id);
    assert.deepEqual([b.type, 'pinout' in b, other.wires], ['fpga-basys2', false, ja1(f.y)]);
    await ok('change_device', { project, device: b.label, board: 'nexys2' });
    const back = await at(), n = back.parts.find((p) => p.id === f.id);
    assert.deepEqual([n.type, n.pinout, n.x, n.y, back.wires], ['fpga-nexys2', 2, f.x, f.y, ja1(f.y + 1)]);
    assert.deepEqual(onWire(normalizeCircuit(back), 'w1'), ['JA1']);
  });
}
