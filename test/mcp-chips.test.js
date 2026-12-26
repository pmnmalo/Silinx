// The bare chips on a bench by the MCP (#7658, core/chip-parts.js, core/circuit-cables.js placeBoard): edit_circuit adds a
// chip (chip:<part>-<package>) to a multi-device project's bench, a device of its own named after its part (xc3s250e), a
// second of the same part named apart (xc3s250e2), project_info listing them as FPGA nodes; an unknown chip refused;
// the chips the Parts panel lists, every device of list_devices in each package drawn.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { CHIP_TYPES } from '../core/chip-parts.js';
import { PARTS } from '../core/devices.js';
import { partDef } from '../core/circuit-parts.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-chips-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const P = await import('../server/projects.js');
const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text.replace(/\n\[End of untrusted[\s\S]*$/, ''), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const add = (type, at) => call('edit_circuit', { project: 'ch', path: 'bench.circ.json', operations: [{ op: 'add', type, at }] });

test('#7658 the chips: every device of list_devices, each package a chip part is drawn for, each a part', () => {
  assert.equal(CHIP_TYPES.length, new Set(CHIP_TYPES).size);
  assert.ok(CHIP_TYPES.includes('chip:xc3s250e-cp132') && CHIP_TYPES.includes('chip:xc3s500e-fg320'));
  assert.deepEqual(PARTS.filter((p) => !CHIP_TYPES.some((t) => t.startsWith(`chip:${p.part}-`))).map((p) => p.part), [], 'every device');
  assert.deepEqual(CHIP_TYPES.filter((t) => partDef(t)?.kind !== 'chip'), []);
});

test('#7658 edit_circuit places a chip on a multi-device bench: a device named after its part; a second apart; an unknown refused', async () => {
  await P.createProject({ name: 'ch', template: 'uart-avr' });
  await ok('project_info', { project: 'ch' });
  const a = await add('chip:xc3s250e-cp132', [80, 0]);
  assert.equal(a.isError, false, a.text);
  assert.ok(a.text.split('\n').includes('xc3s250e: on the bench, its XC3S250E CP132 (X1, labelled xc3s250e)'), a.text);
  const b = await add('chip:xc3s250e-vq100', [120, 0]);
  assert.ok(b.text.split('\n').includes('xc3s250e2: on the bench, its XC3S250E VQ100 (X2, labelled xc3s250e2)'), b.text);
  const parts = JSON.parse(await P.readFile('ch', 'bench.circ.json')).parts.filter((p) => /^chip:/.test(p.type));
  assert.deepEqual(parts.map((p) => [p.id, p.type, p.label]), [['X1', 'chip:xc3s250e-cp132', 'xc3s250e'], ['X2', 'chip:xc3s250e-vq100', 'xc3s250e2']]);
  const info = await ok('project_info', { project: 'ch' });
  assert.match(info.text, /devices: .*xc3s250e \(fpga/);
  const bad = await add('chip:nothing-zz9', [160, 0]);
  assert.equal(bad.isError, true, bad.text);
});

test('#7662 edit_circuit places a microcontroller\'s chip: its board\'s node (an ATmega328P an Uno\'s), named after its part', async () => {
  await P.createProject({ name: 'mc', template: 'uart-avr' });
  await ok('project_info', { project: 'mc' });
  const r = await call('edit_circuit', { project: 'mc', path: 'bench.circ.json', operations: [{ op: 'add', type: 'chip:atmega328p-pdip28', at: [80, 30] }] });
  assert.equal(r.isError, false, r.text);
  assert.ok(r.text.split('\n').includes('atmega328p: on the bench, its ATMEGA328P PDIP28 (X1, labelled atmega328p)'), r.text);
  const info = await ok('project_info', { project: 'mc' });
  assert.match(info.text, /atmega328p \(mcu, arduino-uno/);
});

test('#7675 change_device on a microcontroller chip: its board (its name following, uno taken: uno_2), then its chip again (board none, part, package)', async () => {
  await P.createProject({ name: 'cc', template: 'uart-avr' });
  await ok('project_info', { project: 'cc' });
  await ok('edit_circuit', { project: 'cc', path: 'bench.circ.json', operations: [{ op: 'add', type: 'chip:atmega328p-pdip28', at: [80, 30] }] });
  const a = await ok('change_device', { project: 'cc', device: 'atmega328p', board: 'arduino-uno' });
  assert.ok(a.text.split('\n').includes('atmega328p: its ATMEGA328P PDIP28 the Arduino Uno now, where it was'), a.text);
  const p = () => JSON.parse(fs.readFileSync(`${P.projectDir('cc')}/bench.circ.json`, 'utf8')).parts.find((x) => x.id === 'X1');
  assert.deepEqual([(await p()).type, (await p()).label], ['arduino-uno', 'uno_2']);
  const b = await ok('change_device', { project: 'cc', device: 'uno_2', board: 'none', part: 'atmega328p', package: 'pdip28' });
  assert.ok(b.text.split('\n').includes('uno_2: its Arduino Uno the ATMEGA328P PDIP28 now, where it was'), b.text);
  assert.equal((await p()).type, 'chip:atmega328p-pdip28');
  const bad = await call('change_device', { project: 'cc', device: 'uno_2', board: 'arduino-uno', speed: '-4' });
  assert.equal(bad.isError, true, bad.text);
});
