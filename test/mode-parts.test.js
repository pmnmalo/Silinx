// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a project's mode lets its circuits hold (core/mode-parts.js, #6590, the bench-only design's phase 3, step 2): a
// Circuit project's circuits no board, shield nor instrument; a Board project's one board, no instrument; a System
// project's all. Going down refused while the project holds what the lower mode hides, each thing said. The MCP's
// edit_circuit refuses an add with the same words, nothing written.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { setBuildChannel } from '../core/build-channel.js';
import { partModeRefusal, downRefusal } from '../core/mode-parts.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mode-parts-'); setBuildChannel('dev'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { error: r.isError, text: r.content[0].text };
}

const UNO = { id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' };
test('#6590 a part a mode allows: Circuit no board, shield nor instrument; Board one board, no instrument; System all', () => {
  for (const t of ['arduino-uno', 'fpga-basys2', 'mfs', 'terminal', 'mqtt-broker']) assert.match(partModeRefusal('circuit', t), /: a Circuit project's circuits hold no board, shield nor instrument \(a Board or a System project's do: Design Properties' Project Mode\)$/, t);
  for (const t of ['led', 'breadboard-half', '7400', 'logic-switch']) assert.equal(partModeRefusal('circuit', t), null, t);
  assert.equal(partModeRefusal('board', 'terminal'), 'Terminal: a Board project has no instrument (a System project\'s bench has: Design Properties\' Project Mode)');
  assert.equal(partModeRefusal('board', 'arduino-uno', { parts: [] }), null);
  assert.equal(partModeRefusal('board', 'mfs', { parts: [UNO] }), null, 'a shield on its board');
  assert.equal(partModeRefusal('board', 'fpga-basys2', { parts: [UNO] }), 'Digilent Basys2: a Board project holds one board (a System project\'s bench holds several: Design Properties\' Project Mode)');
  for (const t of ['arduino-uno', 'terminal', 'mqtt-broker', 'mfs']) assert.equal(partModeRefusal('system', t, { parts: [UNO] }), null, t);
});

test('#6590 going down: refused while the project holds what the lower mode hides, each said; allowed otherwise', () => {
  const n = (nid, kind, board = null) => ({ id: nid, kind, board, interfaces: [] });
  const sys = { nodes: [n('uno', 'mcu', 'arduino-uno'), n('fpga', 'fpga', 'basys2'), n('term', 'terminal'), n('bench', 'circuit')], links: [] };
  assert.equal(downRefusal('ua', 'board', sys, [{ id: 'serial', a: 'uno.Serial', b: 'fpga.uart' }]),
    "the project 'ua' cannot go down to Board: it holds 2 boards (uno, fpga): a Board project holds one, 1 instrument (term), 1 link (serial), which a Board project has not; take them off its bench first (nothing is changed)");
  assert.equal(downRefusal('ua', 'circuit', sys), "the project 'ua' cannot go down to Circuit: it holds 2 boards (uno, fpga), which a Circuit project has not; take them off its bench first (nothing is changed)");
  // (one board, nothing else: down to Board allowed; a design node alone: down to Circuit allowed; an MQTT link said)
  assert.equal(downRefusal('b', 'board', { nodes: [n('fpga', 'fpga', 'basys2'), n('bench', 'circuit')], links: [] }), null);
  assert.equal(downRefusal('d', 'circuit', { nodes: [n('design', 'design')], links: [] }), null);
  assert.equal(downRefusal('m', 'board', { nodes: [n('pico', 'mcu', 'pico-w')], links: [{ id: 'm1', kind: 'mqtt', a: 'pico.mqtt', b: 'broker.mqtt' }] }),
    "the project 'm' cannot go down to Board: it holds 1 link (m1), which a Board project has not; take it off its bench first (nothing is changed)");
});

test('#6590 the MCP\'s edit_circuit in a Circuit project: a board refused with the Parts panel\'s words, nothing written; a LED added', async () => {
  const mk = await call('new_project', { name: 'cm', mode: 'circuit' });
  assert.equal(mk.error, false, mk.text);
  const c = JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'c', parts: [], wires: [] });
  assert.equal((await call('write_file', { project: 'cm', path: 'src/c.circ.json', text: c })).error, false);
  const no = await call('edit_circuit', { project: 'cm', path: 'src/c.circ.json', operations: [{ op: 'add', type: 'arduino-uno', at: [0, 0] }] });
  assert.deepEqual([no.error, no.text], [true, "edit_circuit: operation 0 (add): Arduino Uno: a Circuit project's circuits hold no board, shield nor instrument (a Board or a System project's do: Design Properties' Project Mode) (nothing written)"]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(P.projectDir('cm'), 'src/c.circ.json'), 'utf8')).parts, []);
  const yes = await call('edit_circuit', { project: 'cm', path: 'src/c.circ.json', operations: [{ op: 'add', type: 'led', at: [0, 0] }] });
  assert.equal(yes.error, false, yes.text);
});
