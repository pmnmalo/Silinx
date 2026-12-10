// A processor board's shield (#5898, core/processor-shield.js): a circuit around an Arduino's, a Pico's or an ESP32's
// board in its single device project, a circuit node of its System whose board part is the project's board, labelled with its
// node's id; the Explorer 16/32 none; the refusals. The Pico and Pico W as a circuit's parts (core/circuit-boards.js):
// their 40 pins, their supply pins. A Pico and an ESP32 on a shield, run with the MCP server as Emulate Node runs them: a
// switch read by the program, an LED lit by it (the System's check of a circuit took an Arduino's part only before);
// run_process add_bench (#6590: edit_system's add_bench of before, #6466; edit_system gone), its refusals; the mode changes
// keep the shield. A bench-only single device project's bench holding its board alone (#6539): completed by Add Bench, not refused. No
// warning.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { addShield, bareBench, shieldOf, shieldRefusal, shieldable, shieldText, withShield, SHIELD_PATH } from '../core/processor-shield.js';
import { processorProject } from '../core/processor-board.js';
import { newProjectJson } from '../core/project-defaults.js';
import { readSystem, BENCH_PATH, newSystem, writeSystem } from '../core/system-doc.js';
import { addNode } from '../core/system-edit.js';
import { checkSystem } from '../core/system-check.js';
import { partDef } from '../core/circuit-parts.js';
import { circuitNodePins } from '../core/system-circuit.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
let tmp;
before(async () => { tmp = await scratchEnv('silinx-processor-shield-'); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  // (no mode argument since #6906, the bench deciding what a project is: Change Mode's plans, the bench's, tested through
  // server/mcp-mode.js setMode, the same text and refusals)
  if (args.mode !== undefined && name === 'set_design_properties') {
    try { const r = await (await import('../server/mcp-mode.js')).setMode(args); return { text: r.text, data: r.data, isError: false }; } catch (e) { return { text: `${name}: ${e.message}`, data: null, isError: true }; }
  }
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const lines = t => t.split('\n').filter(l => l && !/^\[End of untrusted/.test(l));
// a single device project of `board` of before (its silinx.json and its System document, as New Project made it till #7735)
const fresh = board => {
  const r = processorProject(newProjectJson('t', { kind: 'embedded' }), board), n = readSystem(r.writes[0].text, { path: BENCH_PATH }).system.nodes[0];
  const a = addNode(newSystem('t'), { kind: 'mcu', id: n.id, board, runtime: n.runtime ?? null });
  return { pj: r.project, sys: { path: 't.sys.json', text: writeSystem({ ...a.system, nodes: a.system.nodes.map(x => ({ ...x, firmware: r.firmware })) }) } };
};

test('#5898 a shield for each processor board with a part: its circuit (a half breadboard, its supply, the board labelled with its node), its System\'s circuit node; checked, no problem', () => {
  for (const [board, node, part] of [['arduino-uno', 'uno', 'A1'], ['arduino-nano', 'nano', 'A1'], ['pico', 'pico', 'RP1'], ['pico-w', 'picow', 'RP1'], ['pico2', 'pico2', 'RP1'], ['esp32-devkitc', 'esp32', 'E1']]) {
    const { pj, sys } = fresh(board);
    assert.equal(shieldRefusal(pj, readSystem(sys.text).system), null, board);
    const r = addShield(pj, sys);
    assert.deepEqual([r.node, r.circuit, r.writes.map(w => w.path)], [node, SHIELD_PATH, [SHIELD_PATH, sys.path]], board);
    const c = JSON.parse(r.writes[0].text), s = readSystem(r.writes[1].text).system;
    assert.deepEqual(c.parts.map(p => [p.id, p.type, p.label ?? null]), [['BB1', 'breadboard-half', null], ['P1', 'supply', null], [part, board, node]], board);
    assert.ok(c.parts[2].y + partDef(board).size.y0 >= 16, `${board}: below the breadboard's rails`);
    assert.deepEqual([s.nodes.map(n => [n.id, n.kind]), shieldOf(s).circuit, s.links], [[[node, 'mcu'], ['bench', 'circuit']], SHIELD_PATH, []], board);
    assert.deepEqual(checkSystem(s, { circuits: { [SHIELD_PATH]: c } }), [], board);
    assert.deepEqual([withShield(s, node), withShield(s, 'bench')], [[node, 'bench'], ['bench']]);
  }
});

test('#5898 the refusals: the Explorer 16/32 (its own buttons and display), an FPGA project, a second shield; whether a board has one', () => {
  const x = fresh('explorer-1632');
  assert.deepEqual(addShield(x.pj, x.sys), { error: 't: the Explorer 16/32 has its own buttons and display, and no bench' });
  const f = newProjectJson('f', { board: 'basys2' });
  assert.equal(shieldRefusal(f, { nodes: [] }), 'f: a bench is a processor board\'s single device project\'s (an Arduino, a Raspberry Pi Pico or an ESP32 alone)');
  const { pj, sys } = fresh('pico'), once = addShield(pj, sys);
  assert.deepEqual(addShield(pj, once.writes[1]), { error: 't has a bench already: bench.circ.json' });
  assert.deepEqual(['arduino-uno', 'arduino-nano', 'pico', 'pico-w', 'pico2', 'esp32-devkitc', 'explorer-1632', 'basys2'].map(shieldable), [true, true, true, true, true, true, false, false]);
  assert.equal(shieldText('t', 'pico', SHIELD_PATH), 't: a bench for its Raspberry Pi Pico, bench.circ.json: place parts and shields on it and wire them to the board\'s pins; Emulate Node runs the board with it.');
});

test('#5898 the Pico as a circuit\'s part: its 40 pins as the board\'s (1–20 along its bottom, 21–40 back along its top, 0.7 inch above), its supplies, its GPIOs the node\'s; the Pico 2\'s the same pinout (#6644)', () => {
  for (const id of ['pico', 'pico-w', 'pico2', 'pico2-w']) {   // (the Pico 2 W too, #7038)
    const d = partDef(id);
    assert.deepEqual([d.kind, d.board, d.prefix, d.dip, d.pins.length], ['board', id, 'RP', 40, 40]);
    const at = n => { const q = d.pins.find(p => p.n === n); return [q.name, q.dx, q.dy, q.dir]; };
    assert.deepEqual([1, 3, 20, 21, 30, 36, 38, 40].map(at), [['GP0', 0, 0, 'board'], ['GND', 2, 0, 'gnd'], ['GP15', 19, 0, 'board'], ['GP16', 19, -7, 'board'], ['RUN', 10, -7, 'nc'],
      ['3V3', 4, -7, 'vcc'], ['GND', 2, -7, 'gnd'], ['VBUS', 0, -7, 'vcc']]);
    assert.deepEqual(d.pins.filter(p => p.dir === 'board').map(p => p.name), [...[...Array(23).keys()].map(n => `GP${n}`), 'GP26', 'GP27', 'GP28']);
    assert.deepEqual([d.pins.find(p => p.name === 'VBUS').volts, d.pins.find(p => p.name === '3V3').volts, d.pins.find(p => p.name === 'GP5').volts], [5, 3.3, 3.3]);
  }
});

test('#5898 a circuit\'s ESP32 and Pico are their nodes\' boards (an Arduino\'s only before): their pins both ways', () => {
  for (const [board, node, p] of [['esp32-devkitc', 'esp32', 'GPIO4'], ['pico', 'pico', 'GP6']]) {
    const sys = { nodes: [{ id: node, kind: 'mcu', board }, { id: 'c', kind: 'circuit', circuit: 'c.circ.json' }], links: [] };
    const part = partDef(board), q = part.pins.find(x => x.name === p);
    const m = { parts: [{ id: 'X1', type: board, x: 0, y: 0, label: node }, { id: 'S1', type: 'logic-switch', x: q.dx, y: q.dy + 4 }], wires: [{ id: 'w1', points: [[q.dx, q.dy], [q.dx, q.dy + 4]] }] };
    const r = circuitNodePins(sys, sys.nodes[1], m);
    assert.deepEqual([r.problems, r.boards, r.pins.map(x => [x.pin, x.node, x.nodePin, x.to])], [[], [{ part: 'X1', title: part.title, node }], [[p, node, p, 'both']]], board);
  }
});

// a project of `board` with a shield: a switch on `inPin`, an LED on `outPin` to GND, the program `py` (the LED its pin's
// level); simulate run as Emulate Node runs it (controls), the switch on at 100 ms or not
async function wired(name, board, inPin, outPin, py) {
  await ok('new_project', { name, board });
  const s = await ok('run_process', { project: name, process: 'add_bench' });   // (edit_system's add_bench of before, #6466, #6590)
  const c = JSON.parse(await P.readFile(name, SHIELD_PATH)), B = c.parts.find(p => p.type === board), d = partDef(board);
  const at = n => { const q = d.pins.find(x => x.name === n); return [B.x + q.dx, B.y + q.dy]; };
  const [ix, iy] = at(inPin), [ox, oy] = at(outPin), [gx, gy] = at('GND');
  c.parts.push({ id: 'S1', type: 'logic-switch', x: ix, y: iy + 4 }, { id: 'D1', type: 'led', x: 40, y: B.y + 6 });
  c.wires.push({ id: 'w10', points: [[ix, iy], [ix, iy + 4]] }, { id: 'w11', points: [[ox, oy], [ox, B.y + 6], [40, B.y + 6]] }, { id: 'w12', points: [[41, B.y + 6], [41, B.y + 9], [gx, B.y + 9], [gx, gy]] });
  await P.writeFile(name, SHIELD_PATH, JSON.stringify(c, null, 2));
  const node = (await ok('project_info', { project: name })).data.nodes.find(n => n.kind === 'mcu');
  await P.writeFile(name, node.files[0], py);
  return s;
}
const run = async (name, on) => {
  const r = await ok('try_it', { project: name, bench: BENCH_PATH, time_ns: 600e6, controls: on ? [{ node: 'bench', control: 'S1', on: true, at_ns: 100e6 }] : [] });
  assert.deepEqual([r.data.warnings, r.data.errors], [[], []], r.text);
  return [r.data.boards.bench.inputs, r.data.boards.bench.leds];
};

// a new single device project of `board` moved onto its bench (#6494: a bench-only project, its System its bench's), its board alone
// on it: { pj, sys ({ path, text }: the bench) }
// (a new one, bench only, #7735: its board alone on its bench, as New Project makes it)
const onBench = board => { const r = processorProject(newProjectJson('t', { kind: 'embedded' }), board); return { pj: r.project, sys: r.writes[0] }; };

test('#6539 a bench-only single device project\'s bench holding its board alone: Add Bench completes it (its breadboard and supply, the board below, its node\'s settings kept); then refused', () => {
  for (const board of ['arduino-uno', 'pico', 'esp32-devkitc']) {
    const { pj, sys } = onBench(board), before = readSystem(sys.text, { path: BENCH_PATH }).system;
    assert.ok(bareBench(before, sys), board);
    assert.equal(shieldRefusal(pj, before, bareBench(before, sys)), null, board);
    const r = addShield(pj, sys);
    assert.equal(r.error, undefined, `${board}: ${r.error}`);
    // (one file, the bench: no System document written over it)
    assert.deepEqual(r.writes.map(w => w.path), [BENCH_PATH], board);
    assert.deepEqual([r.node, r.circuit], [before.nodes.find(n => n.kind === 'mcu').id, BENCH_PATH], board);
    const m = JSON.parse(r.writes[0].text), was = JSON.parse(sys.text);
    assert.deepEqual(m.parts.map(p => p.type), ['breadboard-half', 'supply', board], board);
    assert.equal(m.wires.length, 4, board);
    // (the board's part as it was, below the breadboard; the bench's own fields kept)
    const { x, y, ...rest } = m.parts[2], { x: x0, y: y0, ...rest0 } = was.parts[0];
    assert.deepEqual([rest, x, y], [rest0, 0, Math.ceil(17 - partDef(board).size.y0)], board);
    assert.deepEqual(Object.keys(m), Object.keys(was), board);
    // (its System the same nodes, the board's settings kept; their places the parts', moved)
    const after = readSystem(r.writes[0].text, { path: BENCH_PATH }).system, place = ns => ns.map(({ x, y, ...n }) => n);
    assert.deepEqual(place(after.nodes), place(before.nodes), board);
    assert.equal(bareBench(after, r.writes[0]), null, board);
    assert.deepEqual(addShield(pj, r.writes[0]), { error: `t has a bench already: ${BENCH_PATH}` }, board);
  }
  // (a bench with something else on it, or a System document: not bare)
  const { pj, sys } = onBench('pico'), m = JSON.parse(sys.text);
  const more = { path: BENCH_PATH, text: JSON.stringify({ ...m, parts: [...m.parts, { id: 'D1', type: 'led', x: 2, y: 2 }] }) };
  assert.equal(bareBench(readSystem(more.text, { path: BENCH_PATH }).system, more), null);
  assert.deepEqual(addShield(pj, more), { error: `t has a bench already: ${BENCH_PATH}` });
  const doc = fresh('pico').sys;
  assert.equal(bareBench(readSystem(doc.text).system, doc), null);
  assert.equal(bareBench({ nodes: [] }, { path: BENCH_PATH, text: '{' }), null);
});

test('#6539 run_process add_bench on a bench-only single device project (its board alone on its bench): its bench completed, the one file; a second refused', async () => {
  // (a new one: bench only, its board alone on its bench, #7735; one of before is moved onto it as it opens, #6494)
  await ok('new_project', { name: 'bo', board: 'arduino-uno' });
  const r = await ok('run_process', { project: 'bo', process: 'add_bench' });
  assert.ok(lines(r.text).includes('bo: a bench for its Arduino Uno, bench.circ.json: place parts and shields on it and wire them to the board\'s pins; Emulate Node runs the board with it.'), r.text);
  assert.deepEqual(JSON.parse(await P.readFile('bo', BENCH_PATH)).parts.map(p => p.type), ['breadboard-half', 'supply', 'arduino-uno']);
  assert.deepEqual((await P.fileTree('bo')).filter(f => /\.(sys|circ)\.json$/.test(f)), [BENCH_PATH]);
  const again = await call('run_process', { project: 'bo', process: 'add_bench' });
  assert.deepEqual([again.isError, lines(again.text)], [true, [`run_process: add_bench: bo has a bench already: ${BENCH_PATH} (nothing written)`]]);
});

test('#5898 a Pico on its shield (MicroPython on its own firmware): the switch on GP6 read, GP7 lighting the LED; checked, no warning', async () => {
  const s = await wired('pk', 'pico', 'GP6', 'GP7', 'from machine import Pin\nimport time\nb = Pin(6, Pin.IN)\nled = Pin(7, Pin.OUT)\nwhile True:\n    led.value(b.value())\n    time.sleep_ms(1)\n');
  assert.deepEqual(lines(s.text).slice(0, 1), ['pk: a bench for its Raspberry Pi Pico, bench.circ.json: place parts and shields on it and wire them to the board\'s pins; Emulate Node runs the board with it.']);
  assert.deepEqual([s.data.process, s.data.ok, s.data.errors, s.data.warnings], ['add_bench', true, [], []]);
  assert.equal((await ok('project_info', { project: 'pk' })).data.mode, 'board');
  assert.deepEqual(await run('pk', false), [{ S1: false }, { D1: 'off' }]);
  assert.deepEqual(await run('pk', true), [{ S1: true }, { D1: 'on' }]);
});

test('#5898 an ESP32 on its shield: the switch on GPIO4 read, GPIO2 lighting the LED; a second add_bench refused', async () => {
  await wired('ek', 'esp32-devkitc', 'GPIO4', 'GPIO2', 'from machine import Pin\nimport time\nb = Pin(4, Pin.IN)\nled = Pin(2, Pin.OUT)\nwhile True:\n    led.value(b.value())\n    time.sleep_ms(1)\n');
  assert.deepEqual(await run('ek', false), [{ S1: false }, { D1: 'off' }]);
  assert.deepEqual(await run('ek', true), [{ S1: true }, { D1: 'on' }]);
  const again = await call('run_process', { project: 'ek', process: 'add_bench' });
  assert.deepEqual([again.isError, lines(again.text)], [true, ['run_process: add_bench: ek has a bench already: bench.circ.json (nothing written)']]);
});

test('#6590 run_process add_bench: the bench made, its text the bench\'s line then the System\'s check; refused with a toolchain or a node, on a project not a processor board\'s, on the Explorer 16/32; edit_system gone', async () => {
  await ok('new_project', { name: 'ak', board: 'arduino-uno' });
  const before = (await P.fileTree('ak')).slice();
  for (const [arg, v] of [['toolchain', 'silinx'], ['node', 'uno']]) {
    const r = await call('run_process', { project: 'ak', process: 'add_bench', [arg]: v });
    assert.deepEqual([r.isError, r.text], [true, `run_process: ${arg}: add_bench makes a processor board's bench (no toolchain, no node)`]);
  }
  assert.deepEqual(await P.fileTree('ak'), before, 'nothing written');
  const r = await ok('run_process', { project: 'ak', process: 'add_bench' });
  assert.deepEqual(lines(r.text), ['ak: a bench for its Arduino Uno, bench.circ.json: place parts and shields on it and wire them to the board\'s pins; Emulate Node runs the board with it.',
    'Process "Check Bench" of bench.circ.json completed successfully.']);
  const { untrusted, ...data } = r.data;
  assert.deepEqual([data, untrusted.content], [{ project: 'ak', process: 'add_bench', ok: true, errors: [], warnings: [] }, 'the System\'s names and its problems, which quote them']);
  assert.equal(shieldOf(readSystem(await P.readFile('ak', BENCH_PATH), { path: BENCH_PATH }).system)?.circuit, SHIELD_PATH);
  const again = await call('run_process', { project: 'ak', process: 'add_bench' });
  assert.deepEqual([again.isError, lines(again.text)], [true, ['run_process: add_bench: ak has a bench already: bench.circ.json (nothing written)']]);
  // (a project not a processor board's: an FPGA's, with no System; a multi-device project's, its bench of its own)
  await ok('new_project_from_example', { name: 'bl', example: 'blinky-fpga' });
  const fpga = await call('run_process', { project: 'bl', process: 'add_bench' });
  assert.deepEqual([fpga.isError, lines(fpga.text)], [true, ['run_process: add_bench: the project \'bl\' is not a processor board\'s single device project']]);
  await ok('new_project_from_example', { name: 'ua', example: 'uart-avr' });
  const sys = await call('run_process', { project: 'ua', process: 'add_bench' });
  assert.deepEqual([sys.isError, lines(sys.text)], [true, ['run_process: add_bench: ua: a bench is a processor board\'s single device project\'s (an Arduino, a Raspberry Pi Pico or an ESP32 alone) (nothing written)']]);
  await ok('new_project', { name: 'xk', board: 'explorer-1632' });
  const x = await call('run_process', { project: 'xk', process: 'add_bench' });
  assert.deepEqual([x.isError, lines(x.text)], [true, ['run_process: add_bench: xk: the Explorer 16/32 has its own buttons and display, and no bench (nothing written)']]);
  // (the tool's description names it)
  const { PROCESS_TOOLS } = await import('../server/mcp-processes.js');
  assert.match(PROCESS_TOOLS.find(t => t.name === 'run_process').description, /; add_bench: a processor board's bench\. The Silinx toolchain/);
});

// (up to a System with one device, or down from one: format 6 reads a lone device as a single device, #7925)
const MODE_GONE = { skip: '#7925 format 6: a lone device is a single device, whatever its description said; set_design_properties mode, reached by no tool since #6906, goes in A2c' };
test('#5898 the mode changes keep the shield: up to System, its circuit node; down to Board keeping the board, its shield with it', MODE_GONE, async () => {
  await ok('new_project', { name: 'mk', board: 'arduino-uno' });
  const made = await ok('run_process', { project: 'mk', process: 'add_bench' });
  assert.deepEqual([made.data.ok, made.data.errors, made.data.warnings], [true, [], []]);
  const nodes = async () => (await ok('project_info', { project: 'mk' })).data.nodes.map(n => [n.id, n.kind]);
  assert.deepEqual(lines((await ok('set_design_properties', { project: 'mk', mode: 'system' })).text), ['mk: a multi-device project now (nothing lost).', '  its board the System\'s first node, uno (arduino-uno), its files in its folder already']);
  assert.deepEqual([(await ok('project_info', { project: 'mk' })).data.mode, await nodes()], ['system', [['uno', 'mcu'], ['bench', 'circuit']]]);
  const down = await ok('set_design_properties', { project: 'mk', mode: 'board', keep: 'uno', confirm: true });
  // (bench only, #7735: its bench is its System's, rewritten with the board's node alone, its breadboard and supply kept)
  assert.deepEqual(lines(down.text), ['mk: a single device now (nothing deleted: what left the project stays on the disk).', '  the node uno the project\'s (arduino-uno)', 'WARNING: lost: its bench bench.circ.json rewritten with the node alone']);
  assert.deepEqual(JSON.parse(await P.readFile('mk', BENCH_PATH)).parts.map(p => p.type), ['breadboard-half', 'supply', 'arduino-uno']);
  assert.deepEqual([(await ok('project_info', { project: 'mk' })).data.mode, await nodes()], ['board', [['uno', 'mcu'], ['bench', 'circuit']]]);
});
