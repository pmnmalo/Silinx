// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a project's circuits may hold (core/mode-parts.js, #6590; since #6906 no mode refuses a part, the bench deciding
// what the project is: a second device refused in a release alone). Going down refused while the project holds what the lower mode hides, each thing said. The MCP's
// edit_circuit refuses an add with the same words, nothing written.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { setBuildChannel } from '../core/build-channel.js';
import { partModeRefusal, downRefusal, benchOnlyWarnings } from '../core/mode-parts.js';
import { checkCircuit } from '../core/circuit-check.js';
import { normalizeCircuit } from '../core/circuit.js';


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
test('#6906 no mode refuses a part on the bench: a board on a circuit\'s, a second device, an instrument; a release refuses a second device', () => {
  for (const mode of ['circuit', 'board', 'system']) {
    for (const t of ['arduino-uno', 'fpga-basys2', 'mfs', 'terminal', 'mqtt-broker', 'led', 'breadboard-half', '7400', 'logic-switch']) assert.equal(partModeRefusal(mode, t, { parts: [UNO] }), null, `${mode} ${t}`);
  }
  try {
    setBuildChannel('release');
    const second = (title) => `${title}: a second device makes a multi-device project: Systems are not in this release yet: it is in the development build (the site's dev/) until it is stable.`;
    assert.equal(partModeRefusal('board', 'fpga-basys2', { parts: [UNO] }), second('Digilent Basys2'));
    assert.equal(partModeRefusal('circuit', 'terminal', { parts: [] }), second('Terminal'));
    assert.equal(partModeRefusal('circuit', 'fpga-basys2', { parts: [{ id: 'L1', type: 'led' }] }), null, 'a first device');
    assert.equal(partModeRefusal('board', 'mfs', { parts: [UNO] }), null, 'a shield on its board');
  } finally { setBuildChannel('dev'); }
});

test('#6590 going down: refused while the project holds what the lower mode hides, each said; allowed otherwise', () => {
  const n = (nid, kind, board = null) => ({ id: nid, kind, board, interfaces: [] });
  const sys = { nodes: [n('uno', 'mcu', 'arduino-uno'), n('fpga', 'fpga', 'basys2'), n('term', 'terminal'), n('bench', 'circuit')], links: [] };
  assert.equal(downRefusal('ua', 'board', sys, [{ id: 'serial', a: 'uno.Serial', b: 'fpga.uart' }]),
    "the project 'ua' cannot go down to a single device: it holds 2 boards (uno, fpga): a single device project holds one, 1 instrument (term), 1 link (serial), which a single device project has not; take them off its bench first (nothing is changed)");
  assert.equal(downRefusal('ua', 'circuit', sys), "the project 'ua' cannot go down to a circuit: it holds 2 boards (uno, fpga), which a Circuit project has not; take them off its bench first (nothing is changed)");
  // (one board, nothing else: down to Board allowed; a design node alone: down to Circuit allowed; an MQTT link said)
  assert.equal(downRefusal('b', 'board', { nodes: [n('fpga', 'fpga', 'basys2'), n('bench', 'circuit')], links: [] }), null);
  assert.equal(downRefusal('d', 'circuit', { nodes: [n('design', 'design')], links: [] }), null);
  assert.equal(downRefusal('m', 'board', { nodes: [n('pico', 'mcu', 'pico-w')], links: [{ id: 'm1', kind: 'mqtt', a: 'pico.mqtt', b: 'broker.mqtt' }] }),
    "the project 'm' cannot go down to a single device: it holds 1 link (m1), which a single device project has not; take it off its bench first (nothing is changed)");
});

test('#6590 #6906 #7716 the MCP\'s edit_circuit in a Circuit project: a board in a device\'s circuit refused with the Parts panel\'s words, nothing written; in a circuit of the bench (src/) placed; a LED added', async () => {
  const mk = await call('new_project', { name: 'cm', start: 'circuit' });
  assert.equal(mk.error, false, mk.text);
  const c = JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'c', parts: [], wires: [] });
  assert.equal((await call('write_file', { project: 'cm', path: 'dev/src/c.circ.json', text: c })).error, false);
  const no = await call('edit_circuit', { project: 'cm', path: 'dev/src/c.circ.json', operations: [{ op: 'add', type: 'arduino-uno', at: [0, 0] }] });
  assert.deepEqual([no.error, no.text], [true, "edit_circuit: operation 0 (add): Arduino Uno: only the project's bench (bench.circ.json) and its circuits hold boards, shields and instruments, not a device's circuit (c.circ.json) (nothing written)"]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(P.projectDir('cm'), 'dev/src/c.circ.json'), 'utf8')).parts, []);
  const yes = await call('edit_circuit', { project: 'cm', path: 'dev/src/c.circ.json', operations: [{ op: 'add', type: 'led', at: [0, 0] }] });
  assert.equal(yes.error, false, yes.text);
  // (a circuit of the bench, its src/: a sub-circuit's, #7716)
  assert.equal((await call('write_file', { project: 'cm', path: 'src/s.circ.json', text: c.replace('"c"', '"s"') })).error, false);
  const sub = await call('edit_circuit', { project: 'cm', path: 'src/s.circ.json', operations: [{ op: 'add', type: 'arduino-uno', at: [0, 0] }] });
  assert.equal(sub.error, false, sub.text);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(P.projectDir('cm'), 'src/s.circ.json'), 'utf8')).parts.map((p) => p.type), ['arduino-uno']);
});

// #6809: in any mode, a board, a shield or an instrument on the project's bench alone, never in another circuit (an FPGA
// design's module: breadboard-fpga's src/breadboard.circ.json)
const ONLY = (title, base) => `${title}: only the project's bench (bench.circ.json) and its circuits hold boards, shields and instruments, not a device's circuit (${base})`;
test('#6809 a board, a shield or an instrument on the bench alone: refused in another circuit in every mode; the Check\'s warning of one there', () => {
  for (const mode of ['board', 'system']) {
    assert.equal(partModeRefusal(mode, 'arduino-uno', { parts: [] }, 'basys2/src/breadboard.circ.json'), ONLY('Arduino Uno', 'breadboard.circ.json'), mode);
    assert.equal(partModeRefusal(mode, 'mfs', { parts: [UNO] }, 'basys2/src/breadboard.circ.json'), ONLY('Multi-function Shield', 'breadboard.circ.json'), mode);
    assert.equal(partModeRefusal(mode, 'arduino-uno', { parts: [] }, 'bench.circ.json'), null, `${mode}: its bench`);
    for (const t of ['led', '7400', 'breadboard-half']) assert.equal(partModeRefusal(mode, t, { parts: [] }, 'basys2/src/breadboard.circ.json'), null, t);
  }
  assert.equal(partModeRefusal('system', 'terminal', { parts: [] }, 'uno/src/a.circ.json'), ONLY('Terminal', 'a.circ.json'));
  assert.equal(partModeRefusal('system', 'terminal', { parts: [] }), null, 'its path not known: no rule');
  // (one there already: kept, the Check's warning; none on the bench, none with its path not known)
  const m = normalizeCircuit({ format: 'silinx-circuit', version: 1, name: 'leds', parts: [UNO, { id: 'L1', type: 'led', x: 9, y: 0 }], wires: [] });
  const warn = ONLY('A1 (Arduino Uno)', 'leds.circ.json');
  assert.deepEqual(benchOnlyWarnings(m, 'uno/src/leds.circ.json'), [{ severity: 'warning', message: warn, ref: { kind: 'part', id: 'A1' } }]);
  assert.deepEqual([benchOnlyWarnings(m, 'bench.circ.json'), benchOnlyWarnings(m, null)], [[], []]);
  assert.ok(checkCircuit(m, undefined, { path: 'uno/src/leds.circ.json' }).some((d) => d.message === warn));
  assert.ok(!checkCircuit(m, undefined, { path: 'bench.circ.json' }).some((d) => /only the project's bench/.test(d.message)));
});

test('#6809 the MCP: edit_circuit refuses a board added or copied in an FPGA design\'s circuit, nothing written; check_drawing warns of one there; circuit_parts says it', async () => {
  await P.createProject({ name: 'bbo', template: 'breadboard-fpga' });
  const file = path.join(P.projectDir('bbo'), 'basys2/src', 'breadboard.circ.json'), before = fs.readFileSync(file, 'utf8');
  const add = await call('edit_circuit', { project: 'bbo', path: 'basys2/src/breadboard.circ.json', operations: [{ op: 'add', type: 'led', at: [60, 60] }, { op: 'add', type: 'arduino-uno', at: [80, 80] }] });
  assert.equal(add.error, true);
  assert.equal(add.text.split('\n')[0], `edit_circuit: operation 1 (add): ${ONLY('Arduino Uno', 'breadboard.circ.json')} (nothing written)`);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  // (a board there anyway, a file written as it is: its Check's warning; a copy of it refused)
  const m = JSON.parse(before);
  m.parts.push({ id: 'A9', type: 'arduino-uno', x: 200, y: 200 });
  fs.writeFileSync(file, JSON.stringify(m, null, 2));
  const c = await call('check_drawing', { project: 'bbo', file: 'basys2/src/breadboard.circ.json' });
  assert.ok(c.text.split('\n').includes(`WARNING: ${ONLY('A9 (Arduino Uno)', 'breadboard.circ.json')}`), c.text);
  const copy = await call('edit_circuit', { project: 'bbo', path: 'basys2/src/breadboard.circ.json', operations: [{ op: 'copy', id: 'A9' }] });
  assert.equal(copy.text.split('\n')[0], `edit_circuit: operation 0 (copy): ${ONLY('Arduino Uno', 'breadboard.circ.json')} (nothing written)`);
  const parts = await call('circuit_parts', { type: 'arduino-uno' });
  assert.ok(parts.text.split('\n').includes('Placed on a project\'s bench (bench.circ.json) alone, never in a circuit inside a device'), parts.text);
  assert.ok(!(await call('circuit_parts', { type: 'led' })).text.includes('Placed on a project\'s bench'));
});

test('#7716 the bench\'s circuits hold devices: the bench, the root\'s, its src/, the Library; a device\'s folder none; a project of before at its root the bench alone', async () => {
  const { benchPlace } = await import('../core/mode-parts.js');
  for (const p of ['bench.circ.json', 'c.circ.json', 'src/c.circ.json', 'src/sub/c.circ.json', 'lib/c.circ.json']) assert.equal(benchPlace(p), true, p);
  for (const p of ['basys2/src/c.circ.json', 'uno/c.circ.json']) assert.equal(benchPlace(p), false, p);
  // (a project's description: device folders, a Circuit project's, a System's; an FPGA project of before at its root)
  assert.equal(benchPlace('src/c.circ.json', { board: 'basys2', top: 'x', files: [] }), false);
  assert.equal(benchPlace('bench.circ.json', { board: 'basys2', top: 'x', files: [] }), true);
  assert.equal(benchPlace('src/c.circ.json', { board: null }), true);
  assert.equal(partModeRefusal('system', 'arduino-uno', { parts: [] }, 'src/c.circ.json'), null);
  assert.equal(partModeRefusal('system', 'arduino-uno', { parts: [] }, 'src/c.circ.json', { inBench: false }), ONLY('Arduino Uno', 'c.circ.json'));
});
