// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench-only multi-device project (#6433, the bench-only design #6431's phase 1): a multi-device project with no System document,
// its System its bench's (core/bench-doc.js readBenchModel of a bench, benchFileOf). The System examples made bench-only (their
// System documents moved onto their bench, #6477; the reference their System as a document again, migrated onto the bench when
// the project is read, #7925) check, simulate and show their nodes as they do from their System document (the reference):
// project_info's nodes, check_drawing's wires, errors and warnings,
// simulate's traffic, errors and warnings. Their System is not edited as a document: edit_system is gone (#6590).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { exampleSystemText } from './example-system.mjs';
import { setBuildChannel } from '../core/build-channel.js';
import { readBenchModel, BENCH_PATH, benchFileOf, isSystemSource, benchPartDef, NODE_PROPS } from '../core/bench-doc.js';
import { BOARD_PARTS } from '../core/circuit-boards.js';

let tmp;
before(async () => {
  tmp = await scratchEnv('silinx-mcp-bench-only-');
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

// the project `name` (made from `example`, bench-only since #6477) made a multi-device project of before: its System a
// document again, its bench's parts without their node settings (core/bench-doc.js NODE_PROPS), trusted so that its migration
// runs when it is next read (server/bench-migrate.js migrateOnOpen: only the migration reads a System document, #7925); the
// reference its bench-only runs are compared with. benchOnly() puts the example's own bench back.
const shipped = new Map();
async function withDocument(name, example) {
  const file = `${example.replace(/-/g, '_')}.sys.json`, at = path.join(P.projectDir(name), BENCH_PATH);
  const bench = JSON.parse(fs.readFileSync(at, 'utf8'));
  shipped.set(name, fs.readFileSync(at, 'utf8'));
  const keys = new Set(Object.values(NODE_PROPS).flat());
  bench.parts = bench.parts.map((p) => Object.fromEntries(Object.entries(p).filter(([k]) => !keys.has(k))));
  delete bench.system;
  fs.writeFileSync(at, JSON.stringify(bench));
  fs.writeFileSync(path.join(P.projectDir(name), file), exampleSystemText(example));
  await P.trustProject(name);
  return file;
}
const benchOnly = (name) => {
  for (const f of fs.readdirSync(P.projectDir(name)).filter((x) => x.endsWith('.sys.json'))) fs.rmSync(path.join(P.projectDir(name), f));
  if (shipped.has(name)) fs.writeFileSync(path.join(P.projectDir(name), BENCH_PATH), shipped.get(name));
};

// what a System's check and run say, the parts compared
const nodesOf = (d) => d.nodes.map((n) => `${n.id}:${n.kind}`).sort();
const wiresOf = (d) => d.wires.map((w) => `${w.link} ${w.from.node}.${w.from.pin} -> ${w.to.node}.${w.to.pin}`).sort();
const trafficOf = (d) => (d.traffic ?? []).map((t) => `${t.link} ${t.from} ${t.to} ${(t.bytes ?? []).map((b) => b.byte).join(',')}`);

test('#6433 a project\'s System file: its bench, never a System document of before (#7925); a bench part read without the parts\' library', () => {
  // (a System document of before read by its migration alone, #7925: never the project's System, there with its bench or not)
  assert.equal(benchFileOf(['a.sys.json', BENCH_PATH, 'x.vhd']), BENCH_PATH);
  assert.equal(benchFileOf(['a.sys.json', 'x.vhd']), null);
  assert.equal(benchFileOf([BENCH_PATH, 'x.vhd']), BENCH_PATH);
  assert.equal(benchFileOf(['shield/shield.circ.json', 'x.vhd']), 'shield/shield.circ.json');   // (a single device project's assembly, #6477)
  assert.equal(benchFileOf(['other/o.circ.json', 'x.vhd']), null);
  assert.deepEqual([isSystemSource('a.sys.json'), isSystemSource(BENCH_PATH), isSystemSource('shield/shield.circ.json'), isSystemSource('b/c.circ.json')], [false, true, true, false]);
  // (the light definition agrees with the library's on every node part)
  for (const d of Object.values(BOARD_PARTS)) assert.deepEqual(benchPartDef(d.type), { kind: 'board', board: d.board }, d.type);
  assert.deepEqual([benchPartDef('terminal'), benchPartDef('mqtt-broker'), benchPartDef('led'), benchPartDef('7400')],
    [{ kind: 'node', node: 'terminal', prefix: 'T' }, { kind: 'node', node: 'broker', prefix: 'MB' }, null, null]);
  // (a bench read as a System; a node id that is no identifier refused, as a System document's)
  const bench = (label) => JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label, firmware: 'uno/a.hex' }], wires: [] });
  assert.deepEqual(readBenchModel(bench('uno')).system.nodes.map((n) => [n.id, n.kind, n.firmware ?? null]), [['uno', 'mcu', 'uno/a.hex'], ['bench', 'circuit', null]]);
  assert.deepEqual(readBenchModel(bench('2uno')), { error: "'2uno' is not a node's id: a letter, then letters, digits and _" });
});

for (const [example, ns] of [['uart-avr', 30e6], ['spi-avr', 30e6], ['uart-fpga-esp32', 20e6]]) {
  test(`#6433 ${example} bench-only: its nodes, its check and its run as from its System document`, { timeout: 300000 }, async () => {
    const name = example.replace(/-/g, '_');
    await ok('new_project_from_example', { name, example });
    const sysFile = await withDocument(name, example);
    // (its System document migrated onto its bench when the project is read; its name, the bench's then)
    const info0 = await ok('project_info', { project: name }), check0 = await ok('check_drawing', { project: name, file: sysFile });
    assert.deepEqual([fs.existsSync(path.join(P.projectDir(name), sysFile)), check0.data.file], [false, BENCH_PATH]);
    const run0 = await ok('simulate', { project: name, time_ns: ns });
    benchOnly(name);
    const info = await ok('project_info', { project: name });
    assert.deepEqual(nodesOf(info.data), nodesOf(info0.data));
    const check = await ok('check_drawing', { project: name, file: BENCH_PATH });
    assert.deepEqual([wiresOf(check.data), check.data.errors, check.data.warnings], [wiresOf(check0.data), check0.data.errors, check0.data.warnings]);
    const run = await ok('simulate', { project: name, time_ns: ns });
    assert.deepEqual([trafficOf(run.data), run.data.errors, run.data.warnings], [trafficOf(run0.data), run0.data.errors, run0.data.warnings]);
    assert.ok(trafficOf(run.data).length, 'its links carried something');
  });
}

test('#6433 a bench-only project\'s node settings set by edit_circuit on its part: the System, its check and project_info have them', { timeout: 120000 }, async () => {
  await ok('new_project_from_example', { name: 'set_node', example: 'uart-avr' });
  benchOnly('set_node');
  const r = await ok('edit_circuit', { project: 'set_node', path: BENCH_PATH, operations: [{ op: 'set', id: 'M1', firmware: 'uno/other.hex' }] });
  assert.match(r.text, /^M1 \(node uno\): firmware "uno\/other\.hex"$/m);
  const bench = JSON.parse(fs.readFileSync(path.join(P.projectDir('set_node'), BENCH_PATH), 'utf8'));
  assert.equal(bench.parts.find((p) => p.label === 'uno').firmware, 'uno/other.hex');
  assert.equal((await ok('project_info', { project: 'set_node' })).data.nodes.find((n) => n.id === 'uno').files.includes('uno/other.hex'), true);   // (its firmware among its files, as a document's node's)
  const c = await ok('check_drawing', { project: 'set_node', file: BENCH_PATH });
  assert.ok(c.data.errors.some((e) => /other\.hex/.test(e.message)), JSON.stringify(c.data.errors));
  // (refused as the System's check says it, nothing written)
  const no = await call('edit_circuit', { project: 'set_node', path: BENCH_PATH, operations: [{ op: 'set', id: 'M1', firmware: 'fpga/x.hex' }] });
  assert.deepEqual([no.error, no.text], [true, "edit_circuit: operation 0 (set): uno: its firmware 'fpga/x.hex' is not in its folder uno/ (nothing written)"]);
  // (an FPGA's pins: its constraints file's, not its part's, #6700)
  const before = fs.readFileSync(path.join(P.projectDir('set_node'), BENCH_PATH), 'utf8');
  const pins = await call('edit_circuit', { project: 'set_node', path: BENCH_PATH, operations: [{ op: 'set', id: 'F1', pins: { tx: 'A3' } }] });
  assert.deepEqual([pins.error, pins.text], [true, 'edit_circuit: operation 0 (set): F1 (fpga): its pins are in its constraints file, fpga/uart.ucf: write them there (write_file, Edit Constraints), not on its part (nothing written)']);
  assert.equal(fs.readFileSync(path.join(P.projectDir('set_node'), BENCH_PATH), 'utf8'), before);
  // (a board placed on its bench: its node the part, no System document written)
  await ok('edit_circuit', { project: 'set_node', path: BENCH_PATH, operations: [{ op: 'add', type: 'terminal', at: [80, 0] }] });
  assert.deepEqual(fs.readdirSync(P.projectDir('set_node')).filter((f) => f.endsWith('.sys.json')), []);
  assert.ok((await ok('project_info', { project: 'set_node' })).data.nodes.some((n) => n.kind === 'terminal'));
});

test('#6433 an FPGA board\'s interfaces on its pins: uart-avr\'s UART on JA2 and JA3, its ports found by its constraints; the same check and run', { timeout: 300000 }, async () => {
  await ok('new_project_from_example', { name: 'ua_pins', example: 'uart-avr' });
  const sysFile = await withDocument('ua_pins', 'uart-avr');
  const check0 = await ok('check_drawing', { project: 'ua_pins', file: sysFile }), run0 = await ok('simulate', { project: 'ua_pins', time_ns: 30e6 });
  benchOnly('ua_pins');
  const r = await ok('edit_circuit', { project: 'ua_pins', path: BENCH_PATH, operations: [{ op: 'set', id: 'F1', interfaces: [{ name: 'uart', kind: 'uart', tx: 'JA2', rx: 'JA3', baud: 9600, frame: '8N1' }] }] });
  assert.match(r.text, /^F1 \(node fpga\): interfaces /m);
  const check = await ok('check_drawing', { project: 'ua_pins', file: BENCH_PATH });
  assert.deepEqual([wiresOf(check.data), check.data.errors, check.data.warnings], [wiresOf(check0.data), check0.data.errors, check0.data.warnings]);
  const run = await ok('simulate', { project: 'ua_pins', time_ns: 30e6 });
  assert.deepEqual([trafficOf(run.data), run.data.errors, run.data.warnings], [trafficOf(run0.data), run0.data.errors, run0.data.warnings]);
  // (a signal on a pin no port is on: said, as a warning)
  await ok('edit_circuit', { project: 'ua_pins', path: BENCH_PATH, operations: [{ op: 'set', id: 'F1', interfaces: [{ name: 'uart', kind: 'uart', tx: 'JB1', rx: 'JA3' }] }] });
  const c2 = await ok('check_drawing', { project: 'ua_pins', file: BENCH_PATH });
  assert.ok(c2.data.warnings.some((w) => w.message === 'fpga: its uart\'s tx on JB1 (C6): no port of its module is there (its constraints file)'), JSON.stringify(c2.data.warnings));
});

test('#6656 a board\'s interfaces edited one at a time, as its Properties do: added, changed (its cable\'s end renamed), removed; refused with the System\'s words', async () => {
  await ok('new_project_from_example', { name: 'ua_ifaces', example: 'uart-avr' });
  benchOnly('ua_ifaces');
  const edit = (operations) => call('edit_circuit', { project: 'ua_ifaces', path: BENCH_PATH, operations });
  const r = await edit([{ op: 'interface', id: 'M1', add: { kind: 'gpio' } }, { op: 'interface', id: 'M1', change: 'gpio1', fields: { pins: ['D2'], dir: 'out' } },
    { op: 'interface', id: 'F1', change: 'uart', fields: { name: 'serial' } }, { op: 'interface', id: 'F1', add: { kind: 'spi' } }, { op: 'interface', id: 'F1', remove: 'spi1' }]);
  assert.equal(r.error, false, r.text);
  assert.deepEqual(r.text.split('\n').slice(0, 5), ['M1 (node uno): uno.gpio1 added', 'M1 (node uno): uno.gpio1 changed: pins ["D2"], dir "out"', 'F1 (node fpga): fpga.serial changed: name "serial"',
    'F1 (node fpga): fpga.spi1 added', 'F1 (node fpga): fpga.spi1 removed']);
  const bench = JSON.parse(fs.readFileSync(path.join(P.projectDir('ua_ifaces'), BENCH_PATH), 'utf8'));
  assert.deepEqual(bench.parts.find((p) => p.id === 'M1').interfaces.at(-1), { name: 'gpio1', kind: 'gpio', pins: ['D2'], dir: 'out' });
  assert.deepEqual(bench.parts.find((p) => p.id === 'F1').interfaces.map((f) => f.name), ['serial']);
  assert.ok(bench.cables.some((c) => [c.a, c.b].includes('fpga.serial')), JSON.stringify(bench.cables));
  // (refused: nothing written)
  const no = await edit([{ op: 'interface', id: 'M1', remove: 'gpio1' }, { op: 'interface', id: 'M1', remove: 'Serial' }]);
  assert.deepEqual([no.error, no.text], [true, "edit_circuit: operation 1 (interface): uno.Serial: the board's UART stays (remove the node instead) (nothing written)"]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(P.projectDir('ua_ifaces'), BENCH_PATH), 'utf8')).parts, bench.parts);
});
