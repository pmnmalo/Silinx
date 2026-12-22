// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The language a device takes when it is added (#7192, core/device-languages.js): each kind's default (an FPGA's VHDL-93,
// VHDL-2008 or Verilog; a MicroPython board's MicroPython or CircuitPython; a C board's C or C++), kept in config.json
// (`languages`: the API's saveConfig checks it), set by the MCP's set_device_languages; a device placed by edit_circuit
// takes it on its part (an FPGA board's and a device's own chip's language and standard, a Pico's firmware, a Nucleo's
// C++), a part that is no device nothing; new_project's language and a Pico's firmware by default the kinds'.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { DEVICE_LANGUAGE_KINDS, deviceLanguagesOf, deviceLanguagesError, partLanguage } from '../core/device-languages.js';
import { partDef } from '../core/circuit-parts.js';
import { BENCH_PATH } from '../core/bench-doc.js';
import { scratchEnv } from './server-helpers.js';

const at = (type) => [{ type }, partDef(type)];

test('#7192 the kinds, their defaults, a change checked', () => {
  assert.deepEqual(DEVICE_LANGUAGE_KINDS.map((k) => [k.id, k.choices.map(([id]) => id)]), [['fpga', ['vhdl-93', 'vhdl-2008', 'verilog', 'systemverilog']], ['python', ['micropython', 'circuitpython', 'c']], ['c', ['c', 'cpp']]]);   // (a Pico's C, #9231)
  assert.deepEqual(deviceLanguagesOf(null), { fpga: 'vhdl-93', python: 'micropython', c: 'c' });
  assert.deepEqual(deviceLanguagesOf({ fpga: 'verilog', python: 'nope', other: 1 }), { fpga: 'verilog', python: 'micropython', c: 'c' });
  assert.equal(deviceLanguagesError({ fpga: 'vhdl-2008', c: 'cpp' }), null);
  assert.equal(deviceLanguagesError({ fpga: 'c' }), "languages.fpga: vhdl-93, vhdl-2008, verilog, systemverilog, not 'c'");
  assert.equal(deviceLanguagesError({ cpu: 'c' }), "languages: no kind of device 'cpu' (fpga, python, c)");
  assert.equal(deviceLanguagesError([]), 'languages: { fpga, python, c }');
});

test('#7192 the fields a device\'s part takes: an FPGA board\'s and chip\'s, a Pico\'s, an ESP32\'s, a Nucleo\'s; no device none', () => {
  const all = { fpga: 'vhdl-2008', python: 'circuitpython', c: 'cpp' };
  assert.deepEqual(partLanguage(all, ...at('fpga-basys2')), { lang: 'vhdl', vhdlStandard: '2008' });
  assert.deepEqual(partLanguage({ fpga: 'verilog' }, ...at('chip:xc3s250e-cp132')), { lang: 'verilog' });
  assert.deepEqual(partLanguage({ fpga: 'systemverilog' }, ...at('fpga-basys2')), { lang: 'verilog', verilogStandard: 'sv' });   // (#8034)
  assert.deepEqual(partLanguage(null, ...at('fpga-basys2')), { lang: 'vhdl' });
  assert.deepEqual(partLanguage(all, ...at('pico')), { runtime: 'circuitpython' });
  assert.deepEqual(partLanguage(all, ...at('esp32-devkitc')), {}, 'no CircuitPython firmware of its own: MicroPython');
  assert.deepEqual(partLanguage(all, ...at('nucleo-f401re')), { lang: 'cpp' });
  assert.deepEqual(partLanguage({ c: 'c' }, ...at('nucleo-f401re')), {});
  assert.deepEqual(partLanguage(all, ...at('led')), {});
});

let tmp, P, T, handle;
before(async () => {
  tmp = await scratchEnv('silinx-device-languages-');
  P = await import('../server/projects.js');
  T = await import('../server/toolchain.js');
  ({ handle } = await import('../server/mcp.js'));
});
after(() => tmp && fs.rm(tmp, { recursive: true, force: true }));
let rpc = 0;
const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++rpc, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };

test('#7192 config.json: its defaults; the API\'s change checked, a wrong one refused, nothing kept', async () => {
  assert.deepEqual((await T.loadConfig()).languages, { fpga: 'vhdl-93', python: 'micropython', c: 'c' });
  await T.saveConfig({ languages: { fpga: 'verilog', python: 'micropython', c: 'c' } }, { fromApi: true });
  assert.equal((await T.loadConfig()).languages.fpga, 'verilog');
  await assert.rejects(T.saveConfig({ languages: { fpga: 'python' } }, { fromApi: true }), (e) => e.status === 400 && e.message === "languages.fpga: vhdl-93, vhdl-2008, verilog, systemverilog, not 'python'");
  assert.equal((await T.loadConfig()).languages.fpga, 'verilog');
  await T.saveConfig({ languages: { fpga: 'vhdl-93', python: 'micropython', c: 'c' } });
});

test('#7192 the MCP: set_device_languages reads and sets them; a device placed by edit_circuit takes its kind\'s; new_project\'s language and a Pico\'s firmware', async () => {
  const r0 = await call('set_device_languages', {});
  assert.equal(r0.text, 'Device languages: FPGA VHDL-93, MicroPython boards MicroPython, C boards C');
  const r = await call('set_device_languages', { languages: { fpga: 'vhdl-2008', python: 'circuitpython' } });
  assert.equal(r.isError, false, r.text);
  assert.equal(r.text, 'Device languages: FPGA VHDL-2008, MicroPython boards CircuitPython, C boards C');
  assert.deepEqual((await T.loadConfig()).languages, { fpga: 'vhdl-2008', python: 'circuitpython', c: 'c' });
  const bad = await call('set_device_languages', { languages: { c: 'rust' } });
  assert.equal(bad.isError, true);
  // (a device placed on a bench: its part's language)
  await call('new_project', { name: 'Ckt', start: 'circuit' });
  const add = await call('edit_circuit', { project: 'Ckt', path: BENCH_PATH, operations: [{ op: 'add', type: 'fpga-basys2', at: [0, 40] }, { op: 'add', type: 'led', at: [60, 0] }] });
  assert.equal(add.isError, false, add.text);
  const parts = JSON.parse(await P.readFile('Ckt', BENCH_PATH)).parts;
  const fpga = parts.find((p) => p.type === 'fpga-basys2'), led = parts.find((p) => p.type === 'led');
  assert.deepEqual([fpga.lang, fpga.vhdlStandard], ['vhdl', '2008']);
  assert.deepEqual([led.lang, led.vhdlStandard], [undefined, undefined]);
  // (new_project: its language the FPGA's default; a Pico's firmware CircuitPython)
  const n = await call('new_project', { name: 'Std', board: 'basys2' });
  assert.equal(n.isError, false, n.text);
  assert.equal((await P.readProject('Std')).vhdlStandard, '2008');
  const pico = await call('new_project', { name: 'Py', board: 'pico' });
  assert.equal(pico.isError, false, pico.text);
  assert.match(pico.text, /its firmware pico\/code\.py/, 'CircuitPython\'s code.py (MicroPython\'s main.py)');
  await call('set_device_languages', { languages: { fpga: 'vhdl-93', python: 'micropython' } });
});
