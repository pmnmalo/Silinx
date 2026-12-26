// The MCP server with a PICDEM 2 Plus on the bench (#5506, #2674): new_project makes one, its C built and run; its .hex made elsewhere
// given by edit_circuit; check_drawing describes it, its ports at 5 V; try_it runs it with S2 held, R16 and the temperature
// set, and says what its board shows; wrong controls refused; program_board says how it is programmed. No warnings.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { picdemHex, picdem4Hex } from './pic24-pic16-lib.mjs';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-system-pic16-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const BENCH = 'bench.circ.json';

test('#5506 a project of a PICDEM 2 Plus by the MCP: its C built first and run; its .hex given, checked and tried with its controls', async () => {
  await ok('new_project', { name: 'p', start: 'single', board: 'picdem2plus' });
  assert.match((await ok('read_file', { project: 'p', path: 'pic16/main.c' })).text, /#include <xc\.h>/);
  const own = await ok('simulate', { project: 'p', top: BENCH, time_ns: 1e6 });
  assert.deepEqual(own.text.split('\n').slice(0, 7), ['Building pic16\'s firmware first (no pic16/build/pic16.hex yet)',
    'pic16: its program (1 C file(s) of pic16/) for the PIC16F877A (PICDEM 2 Plus), by Silinx\'s PIC16 C compiler.', 'pic16: its firmware pic16/build/pic16.hex, 22 program word(s).',
    'Memory of pic16 (PIC16F877A, PICDEM 2 Plus):', '  Flash: 22 of 8192 program words (0%)', '  RAM: 0 of 368 bytes (0%), its variables, its functions\' own among them', 'Simulate Bench: 1 ms simulated.']);
  assert.doesNotMatch(own.text, /WARNING|ERROR/);
  await ok('write_file', { project: 'p', path: 'pic16/a.hex', text: picdemHex() });
  await ok('edit_circuit', { project: 'p', path: BENCH, operations: [{ op: 'set', id: 'PD1', firmware: 'pic16/a.hex' }] });
  const c = await ok('check_drawing', { project: 'p', file: BENCH });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  assert.ok(c.text.split('\n').includes('device pic16: PICDEM 2 Plus, firmware pic16/a.hex, in C'), c.text);
  const s = await ok('try_it', { project: 'p', bench: BENCH, time_ns: 30e6, controls: [
    { node: 'pic16', control: 'S2', on: true, at_ns: 5e6 }, { node: 'pic16', control: 'R16', value: 0.75, at_ns: 5e6 }, { node: 'pic16', control: 'TC74', value: 30, at_ns: 6e6 }] });
  const b = s.data.boards.pic16;
  assert.deepEqual([Object.keys(b.leds).filter((d) => b.leds[d] > 0.5), b.held, b.analog, b.buzzer], [['D3', 'D5'], { S2: true }, { R16: 0.75, TC74: 30 }, { sounding: true, hz: 1000 }]);
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  assert.ok(s.text.split('\n').includes('pic16\'s PICDEM 2 Plus: LEDs D3 D5; held S2; R16 at 75 %, 30 °C; buzzer 1000 Hz; LCD "" / "".'), s.text);
  const bad = async (controls, message) => { const x = await call('try_it', { project: 'p', bench: BENCH, time_ns: 1e6, controls }); assert.deepEqual([x.isError, x.text], [true, `try_it: ${message}`]); };
  await bad([{ node: 'pic16', control: 'S9', on: true }], 'controls[0]: no button, potentiometer nor temperature sensor \'S9\' nor a free port pin on pic16\'s PICDEM 2 Plus (S1, S2, S3, R16, TC74, RA1…)');
  await bad([{ node: 'pic16', control: 'R16', value: 2 }], 'controls[0]: R16\'s value: its travel from 0 to 1');
  await bad([{ node: 'pic16', control: 'TC74', value: 200 }], 'controls[0]: TC74\'s value: a temperature (°C) from -40 to 125');
});

test('#10068 a project of a PICDEM 4 by the MCP: its .hex tried with S3 held and a potentiometer turned; no temperature, no LCD in its line', async () => {
  await ok('new_project', { name: 'q', start: 'single', board: 'picdem4' });
  assert.match((await ok('read_file', { project: 'q', path: 'picdem4/main.c' })).text, /#pragma config FOSC = INTOSCIO[\s\S]*PORTBbits\.RB5 \^= 1;/);
  await ok('write_file', { project: 'q', path: 'picdem4/a.hex', text: picdem4Hex() });
  await ok('edit_circuit', { project: 'q', path: BENCH, operations: [{ op: 'set', id: 'PD1', firmware: 'picdem4/a.hex' }] });
  const c = await ok('check_drawing', { project: 'q', file: BENCH });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  const s = await ok('try_it', { project: 'q', bench: BENCH, time_ns: 10e6, controls: [{ node: 'picdem4', control: 'S3', on: true, at_ns: 1e6 }, { node: 'picdem4', control: 'R12', value: 0.75, at_ns: 1e6 }] });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  assert.ok(s.text.split('\n').includes('picdem4\'s PICDEM 4: LEDs D10 D12; held S3; R33 at 50 %, R34 at 50 %, R15 at 50 %, R12 at 75 %.'), s.text);
  const x = await call('try_it', { project: 'q', bench: BENCH, time_ns: 1e6, controls: [{ node: 'picdem4', control: 'R16', value: 0.5 }] });
  assert.deepEqual([x.isError, x.text], [true, 'try_it: controls[0]: no button, potentiometer nor temperature sensor \'R16\' nor a free port pin on picdem4\'s PICDEM 4 (S1, S2, S3, R33, R34, R15, R12, RA6…)']);
});

test('#10068 the PICDEM 4\'s chip by the MCP: listed, set, its program built for it and run, one it does not take refused, in the file too', async () => {
  const SOCKET = ['PIC16F628A', 'PIC16F627A', 'PIC16F648A', 'PIC16F88', 'PIC16F819', 'PIC16F818', 'PIC12F675', 'PIC12F629', 'PIC16F676', 'PIC16F630', 'PIC16F684'];
  const l = await ok('list_devices', {}), of = (id) => l.data.processorBoards.find((b) => b.id === id);
  assert.deepEqual([of('picdem4').mcu, of('picdem4').mcus, 'mcus' in of('picdem2plus')], ['PIC16F628A', SOCKET, false]);
  assert.ok(l.text.split('\n').includes(`  picdem4: PICDEM 4 (${SOCKET.join(', ')})`), l.text.split('\n').filter((x) => x.includes('picdem4')).join('|'));
  await ok('new_project', { name: 'r', start: 'single', board: 'picdem4' });
  const set = (props) => call('edit_circuit', { project: 'r', path: BENCH, operations: [{ op: 'set', id: 'PD1', ...props }] });
  assert.equal((await set({ mcu: 'PIC16F88' })).isError, false);
  const file = async () => JSON.parse((await ok('read_file', { project: 'r', path: BENCH })).text);
  assert.equal((await file()).parts.find((p) => p.type === 'picdem4').mcu, 'PIC16F88');
  const s = await ok('simulate', { project: 'r', top: BENCH, time_ns: 1e6 });
  assert.ok(s.text.includes('for the PIC16F88 (PICDEM 4), by Silinx\'s PIC16 C compiler.') && s.text.includes('Memory of picdem4 (PIC16F88, PICDEM 4):'), s.text);
  assert.doesNotMatch(s.text, /WARNING|ERROR/);
  const c = await ok('check_drawing', { project: 'r', file: BENCH });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  assert.ok(c.text.split('\n').some((x) => /^device picdem4: PICDEM 4 \(PIC16F88\), /.test(x)), c.text);
  assert.ok((await ok('project_info', { project: 'r' })).text.startsWith('r: one device on its bench, the PICDEM 4 (PIC16F88)'));
  // (changed again: out of date, built first)
  assert.equal((await set({ mcu: 'PIC16F628A' })).isError, false);
  assert.equal('mcu' in (await file()).parts.find((p) => p.type === 'picdem4'), false);
  assert.match((await ok('simulate', { project: 'r', top: BENCH, time_ns: 1e6 })).text, /^Building picdem4's firmware first \(its chip changed since its last build\)/);
  const why = `the PICDEM 4's chip is ${SOCKET.join(', ')}, not PIC16F84A`, bad = await set({ mcu: 'PIC16F84A' });
  assert.equal(bad.isError, true);
  assert.ok(bad.text.includes(why), bad.text);
  const d = await file();
  d.parts.find((p) => p.type === 'picdem4').mcu = 'PIC16F84A';
  await call('write_file', { project: 'r', path: BENCH, text: JSON.stringify(d) });
  for (const [tool, args] of [['check_drawing', { file: BENCH }], ['simulate', { top: BENCH, time_ns: 1e6 }], ['try_it', { bench: BENCH, time_ns: 1e6 }]]) {
    const r = await call(tool, { project: 'r', ...args });
    assert.ok(r.text.includes(`device picdem4: ${why}`), `${tool}: ${r.text}`);
  }
});
