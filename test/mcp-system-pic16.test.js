// The MCP server with a PICDEM 2 Plus on the bench (#5506, #2674): new_project makes one, its C no .hex yet, said; its .hex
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

test('#5506 a project of a PICDEM 2 Plus by the MCP: its C with no .hex, said; its .hex given, checked and tried with its controls', async () => {
  await ok('new_project', { name: 'p', start: 'single', board: 'picdem2plus' });
  assert.match((await ok('read_file', { project: 'p', path: 'pic16/main.c' })).text, /#include <xc\.h>/);
  const none = await call('simulate', { project: 'p', top: BENCH, time_ns: 1e6 });
  assert.deepEqual([none.isError, none.text], [true, `simulate: ${BENCH}: pic16: no firmware: a .hex of the project (made outside Silinx: XC8's)`]);
  await ok('write_file', { project: 'p', path: 'pic16/a.hex', text: picdemHex() });
  await ok('edit_circuit', { project: 'p', path: BENCH, operations: [{ op: 'set', id: 'PD1', firmware: 'pic16/a.hex' }] });
  const c = await ok('check_drawing', { project: 'p', file: BENCH });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  assert.ok(c.text.split('\n').includes('node pic16: PICDEM 2 Plus, firmware pic16/a.hex, in C'), c.text);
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
