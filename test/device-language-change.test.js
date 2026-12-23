// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A device's language changed with content (#7192): a microcontroller's change refused when its sources written by hand
// cannot run in the new language, the console's (the MCP's) message naming them (core/bench-layout.js
// langChangeRefusal, core/bench-node.js setNodeProps' sources, nodeSources); an FPGA's always taken, its HDL written by hand
// staying (VHDL and Verilog mix); the MCP's edit_circuit set: a single device's drawings' HDL made again in its new
// language (traffic's state diagram: its .v, no .vhd; its hand-written top.vhd as it was), compiled and simulated.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { langChangeRefusal } from '../core/bench-layout.js';
import { setNodeProps, nodeSources } from '../core/bench-node.js';
import { normalizeCircuit } from '../core/circuit.js';
import { BENCH_PATH } from '../core/bench-doc.js';
import { scratchEnv } from './server-helpers.js';


test('#7192 langChangeRefusal: a microcontroller\'s sources in a language the new one does not join, named; an FPGA\'s HDL mixes', () => {
  assert.equal(langChangeRefusal('uno', 'micropython', ['uno/blinky.ino', 'uno/a.c', 'uno/notes.txt']), 'uno: its sources uno/blinky.ino, uno/a.c cannot run in MicroPython: not changed (rewrite them, or remove them, first)');
  assert.equal(langChangeRefusal('uno', 'cpp', ['uno/blinky.ino', 'uno/a.c', 'uno/b.S']), null, 'C, C++ and assembly join');
  assert.equal(langChangeRefusal('pico', 'c', ['pico/main.py']), 'pico: its sources pico/main.py cannot run in C: not changed (rewrite them, or remove them, first)');
  assert.equal(langChangeRefusal('fpga', 'verilog', ['fpga/top.vhd']), null, 'VHDL and Verilog mix');
  // (its C: Silinx HLS's, made in either, or its PS's program, no HDL, #9670)
  for (const lang of ['vhdl', 'verilog']) assert.equal(langChangeRefusal('zybo', lang, ['zybo/ps/main.c', 'zybo/ps/start.S', 'zybo/gcd.c', 'zybo/fir.cpp', 'zybo/top.vhd']), null);
});

test('#7192 nodeSources and setNodeProps: the node\'s folder\'s sources but those Silinx makes; a change they cannot run in refused', () => {
  const m = normalizeCircuit({ parts: [{ id: 'M1', type: 'arduino-uno', x: 0, y: 0, label: 'uno', lang: 'c' }], wires: [] });
  const files = ['uno/blinky.ino', 'uno/traffic.vhd', 'uno/traffic.fsm.json', 'other/x.c', 'bench.circ.json'];
  assert.deepEqual(nodeSources(m, 'M1', files, new Set(['uno/traffic.vhd'])), ['uno/blinky.ino']);
  const sources = nodeSources(m, 'M1', files, new Set(['uno/traffic.vhd']));
  assert.equal(setNodeProps(m, 'M1', { lang: 'micropython' }, { sources }).error, 'uno: the Arduino Uno runs C or C++, not MicroPython');   // (its board first, #9619)
  const pico = normalizeCircuit({ parts: [{ id: 'M1', type: 'pico', x: 0, y: 0, label: 'pico', lang: 'c' }], wires: [] });
  assert.equal(setNodeProps(pico, 'M1', { lang: 'micropython' }, { sources: ['pico/main.c'] }).error, 'pico: its sources pico/main.c cannot run in MicroPython: not changed (rewrite them, or remove them, first)');
  assert.equal(setNodeProps(m, 'M1', { lang: 'cpp' }, { sources }).model.parts[0].lang, 'cpp');
  assert.equal(setNodeProps(pico, 'M1', { lang: 'micropython' }).model.parts[0].lang, 'micropython', 'no sources given: not checked');
});

let tmp, P, handle;
before(async () => { tmp = await scratchEnv('silinx-device-language-change-'); P = await import('../server/projects.js'); ({ handle } = await import('../server/mcp.js')); });
after(() => tmp && fs.rm(tmp, { recursive: true, force: true }));
let rpc = 0;
const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++rpc, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, isError: r.isError, data: r.structuredContent }; };

test('#7192 the MCP: an Arduino\'s language changed to MicroPython refused, its board\'s languages said (#9619); to C++ taken', async () => {
  await P.createProject({ name: 'Ard', template: 'blinky-arduino' });
  await P.trustProject('Ard');
  const id = JSON.parse(await P.readFile('Ard', BENCH_PATH)).parts.find((p) => p.type === 'arduino-uno').id;
  const no = await call('edit_circuit', { project: 'Ard', path: BENCH_PATH, operations: [{ op: 'set', id, lang: 'micropython' }] });
  assert.equal(no.isError, true);
  assert.equal(no.text, 'edit_circuit: operation 0 (set): uno: the Arduino Uno runs C or C++, not MicroPython (nothing written)');
  assert.equal(JSON.parse(await P.readFile('Ard', BENCH_PATH)).parts.find((p) => p.id === id).lang, 'c');
  const yes = await call('edit_circuit', { project: 'Ard', path: BENCH_PATH, operations: [{ op: 'set', id, lang: 'cpp' }] });
  assert.equal(yes.isError, false, yes.text);
  assert.equal(JSON.parse(await P.readFile('Ard', BENCH_PATH)).parts.find((p) => p.id === id).lang, 'cpp');
});

test('#7192 the MCP: a single device\'s language changed to Verilog: its drawings\' HDL made again in it, its HDL by hand kept; compiled and simulated', async () => {
  await P.createProject({ name: 'Tr', template: 'traffic-fpga' });
  await P.trustProject('Tr');
  await P.updateProject('Tr', (pj) => ({ ...pj }));   // (its settings on its board's part, #7191)
  const top0 = await P.readFile('Tr', 'basys2/src/top.vhd');
  const id = JSON.parse(await P.readFile('Tr', BENCH_PATH)).parts.find((p) => p.type === 'fpga-basys2').id;
  const r = await call('edit_circuit', { project: 'Tr', path: BENCH_PATH, operations: [{ op: 'set', id, lang: 'verilog' }] });
  assert.equal(r.isError, false, r.text);
  assert.match(r.text, /its drawings' HDL made again in verilog: .*src\/traffic\.fsm\.json/);
  const files = await P.fileTree('Tr');
  assert.ok(files.includes('basys2/src/traffic.v') && !files.includes('basys2/src/traffic.vhd'), files.join(', '));
  assert.equal(await P.readFile('Tr', 'basys2/src/top.vhd'), top0, 'its top written by hand: VHDL as it was');
  assert.equal((await P.readProject('Tr')).preferredLanguage, 'verilog');
  const c = await call('check_syntax', { project: 'Tr' });
  assert.doesNotMatch(c.text, /ERROR/, c.text);
  const s = await call('simulate', { project: 'Tr' });
  assert.equal(s.isError, false, s.text);
});

test('#9670 the MCP: a Zynq device with a PS program changed to Verilog and back, its program as it was; synthesized in each with no error and no warning', { timeout: 600000 }, async () => {
  await P.createProject({ name: 'Zy', template: 'uart-zynq' });
  await P.trustProject('Zy');
  const zybo = async () => JSON.parse(await P.readFile('Zy', BENCH_PATH)).parts.find((p) => p.label === 'zybo');
  const { id, ps } = await zybo(), program = await P.readFile('Zy', ps);
  assert.equal(ps, 'zybo/ps/main.c');
  for (const lang of ['verilog', 'vhdl']) {
    const r = await call('edit_circuit', { project: 'Zy', path: BENCH_PATH, operations: [{ op: 'set', id, lang }] });
    assert.equal(r.isError, false, r.text);
    const p = await zybo();
    assert.deepEqual([p.lang, p.ps], [lang, ps]);
    assert.equal(await P.readFile('Zy', ps), program);
    const s = await call('run_process', { project: 'Zy', process: 'synthesize', node: 'zybo' });
    assert.equal(s.isError, false, s.text);
    assert.deepEqual([s.data.errors, s.data.warnings], [[], []], s.text);
  }
});
