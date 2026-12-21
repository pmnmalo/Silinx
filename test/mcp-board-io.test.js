// The MCP's simulate of a processor board alone in its single device project (#5885): its USB serial port a terminal, `<id>.usb`
// (an Arduino's Serial, the Explorer 16/32's USB-UART), typed into by `type` and said in `terminals`; its header pins as
// `controls` ({ node, control: 'D2', value: 0 | 1 | 'z', at_ns }), the board's line saying them held; the refusals said.
// An Arduino with its shield (#6172) keeps its terminal.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { systemFileText } from '../core/bench-doc.js';
import { partDef } from '../core/circuit-parts.js';
import { intelHex, echoProgram, avrAssemble } from './avr-asm.mjs';
import { echoHex, buttonLedHex } from './pic24-node-lib.mjs';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-board-io-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };
// the Explorer's single device project's System, its firmware `fw`
const P = await import('../server/projects.js');
// the Explorer's firmware `fw` set on its bench's board (#7925: its System its bench's, a System document of before its migration's alone)
const setFirmware = (fw) => {
  const at = path.join(P.projectDir('pio'), 'bench.circ.json');
  fs.writeFileSync(at, systemFileText('bench.circ.json', { format: 'silinx-system', version: 2, name: 'pio', nodes: [{ id: 'pic', kind: 'mcu', board: 'explorer-1632', firmware: fw, interfaces: [] }], links: [] },
    fs.readFileSync(at, 'utf8'), { defOf: partDef }));
};
const lines = t => t.split('\n').filter(l => !/^\[End of untrusted/.test(l) && l);

test('#5885 an Arduino Uno alone: its Serial the terminal uno.usb, a line typed echoed; D2 held at 0 by a control, copied on D7', async () => {
  await ok('new_project', { name: 'uio', board: 'arduino-uno' });
  await ok('write_file', { project: 'uio', path: 'uno/build/blink.hex', text: intelHex(echoProgram()) });
  const s = await ok('simulate', { project: 'uio', top: 'bench.circ.json', time_ns: 20e6, type: { 'uno.usb': 'ab' } });
  assert.deepEqual([s.data.terminals, s.data.warnings, s.data.errors], [{ 'uno.usb': 'Hibc' }, [], []]);
  assert.deepEqual(s.data.traffic.map(t => [t.wire, t.link, t.from, t.to, t.bytes.length]), [['uno_usb_rx', 'uno.usb', 'uno.D1', 'uno_usb.rx', 4], ['uno_usb_tx', 'uno.usb', 'uno_usb.tx', 'uno.D0', 2]]);
  assert.ok(lines(s.text).includes('terminal uno.usb: "Hibc"'), s.text);
  // (D2 held at 0 from 1 ms: the firmware's D7 low; let float again at 5 ms: its pull-up's 1, D7 high)
  const c = await ok('try_it', { project: 'uio', bench: true, time_ns: 20e6, controls: [{ node: 'uno', control: 'D2', value: 0, at_ns: 1e6 }] });
  assert.deepEqual([c.data.boards.uno.pinsIn, c.data.boards.uno.pins.D7, c.data.warnings, c.data.errors], [{ D2: 0 }, 0, [], []]);
  assert.ok(lines(c.text).includes('uno\'s board: LED L off; pins high D1; D2 held at 0.'), c.text);
  const f = await ok('try_it', { project: 'uio', bench: true, time_ns: 20e6, controls: [{ node: 'uno', control: 'd2', on: false, at_ns: 1e6 }, { node: 'uno', control: 'D2', value: 'z', at_ns: 5e6 }] });
  assert.deepEqual([f.data.boards.uno.pinsIn, f.data.boards.uno.pins.D7], [undefined, 1]);
  // (the refusals: D0 its USB serial port's, a level not 0, 1 nor z, a pin it has not)
  const free = 'D2, D3, D4, D5, D6, D7, D8, D9, D10, D11, D12, D13, A0, A1, A2, A3, A4, A5';
  await fails('try_it', { project: 'uio', bench: true, time_ns: 1e6, controls: [{ node: 'uno', control: 'D0', on: true }] },
    `controls[0]: no header pin 'D0' of uno's Arduino Uno free to drive (${free}: a link's, a shield's or its USB serial port's are not)`);
  await fails('try_it', { project: 'uio', bench: true, time_ns: 1e6, controls: [{ node: 'uno', control: 'D2', value: 2 }] }, 'controls[0]: D2\'s value: 0, 1 or \'z\' (floating)');
  await fails('try_it', { project: 'uio', bench: true, time_ns: 1e6, controls: [{ node: 'uno', control: 'GP3', on: true }] },
    `controls[0]: no header pin 'GP3' of uno's Arduino Uno free to drive (${free}: a link's, a shield's or its USB serial port's are not)`);
  await fails('simulate', { project: 'uio', top: 'bench.circ.json', time_ns: 1e6, type: { 'uno.repl': 'x' } }, 'type: no terminal \'uno.repl\' on the bench');
});

test('#6172 an Arduino Uno with its shield: its Serial the terminal uno.usb still, a line typed echoed; no warning', async () => {
  await ok('new_project', { name: 'usio', board: 'arduino-uno' });
  await ok('run_process', { project: 'usio', process: 'add_bench' });
  await ok('write_file', { project: 'usio', path: 'uno/build/blink.hex', text: intelHex(echoProgram()) });
  const s = await ok('simulate', { project: 'usio', top: 'bench.circ.json', time_ns: 20e6, type: { 'uno.usb': 'ab' } });
  assert.deepEqual([s.data.terminals, s.data.warnings, s.data.errors], [{ 'uno.usb': 'Hibc' }, [], []]);
  assert.deepEqual(s.data.traffic.map(t => [t.wire, t.from, t.to, t.bytes.length]), [['uno_usb_rx', 'uno.D1', 'uno_usb.rx', 4], ['uno_usb_tx', 'uno_usb.tx', 'uno.D0', 2]]);
  assert.ok(lines(s.text).includes('terminal uno.usb: "Hibc"'), s.text);
});

test('#5885 the Explorer 16/32 alone: its USB-UART the terminal pic.usb (UART2 through PPS), each character echoed; a port pin as a control', async () => {
  await ok('new_project', { name: 'pio', board: 'explorer-1632' });
  await ok('write_file', { project: 'pio', path: 'pic/echo.hex', text: echoHex() });
  setFirmware('pic/echo.hex');
  const s = await ok('simulate', { project: 'pio', top: 'bench.circ.json', time_ns: 20e6, type: { 'pic.usb': 'ok' } });
  assert.deepEqual([s.data.terminals, s.data.warnings, s.data.errors], [{ 'pic.usb': '>ok' }, [], []]);
  // (RD8 held at 1: RA2, its inverse, off; floating, read 0: D5 lit)
  await ok('write_file', { project: 'pio', path: 'pic/leds.hex', text: buttonLedHex() });
  setFirmware('pic/leds.hex');
  const on = await ok('try_it', { project: 'pio', bench: 'bench.circ.json', time_ns: 30e6, controls: [] });
  const held = await ok('try_it', { project: 'pio', bench: 'bench.circ.json', time_ns: 30e6, controls: [{ node: 'pic', control: 'RD8', value: 1, at_ns: 0 }] });
  assert.deepEqual([on.data.boards.pic.leds.D5 > 0.9, held.data.boards.pic.leds.D5 < 0.1, held.data.boards.pic.pinsIn], [true, true, { RD8: 1 }]);
  assert.ok(lines(held.text).some(l => /^pic's Explorer 16\/32: .*; RD8 held at 1\.$/.test(l)), held.text);
  // (RD6 is S3's: the button, not a pin; RF4 the USB-UART's)
  await fails('try_it', { project: 'pio', bench: 'bench.circ.json', time_ns: 1e6, controls: [{ node: 'pic', control: 'RF4', on: true }] },
    'controls[0]: no button, potentiometer nor temperature sensor \'RF4\' nor a free port pin on pic\'s Explorer 16/32 (S3, S4, S5, S6, R6, TC1047A, RA0…)');
});

test('#9268 an Arduino Uno and a potentiometer on its A0: analogRead() its wiper\'s voltage (its LED L lit at 512 and over), turned by try_it', async () => {
  await ok('new_project', { name: 'aio', board: 'arduino-uno' });
  // (analogRead(A0) for ever, as the Arduino core does; D13 high while its code is 512 or more: its high byte 2 or 3)
  const prog = ` sbi 0x04, 5
loop: ldi r16, 0x40
 sts 0x7C, r16
 ldi r16, 0xC7
 sts 0x7A, r16
wait: lds r17, 0x7A
 sbrc r17, 6
 rjmp wait
 lds r24, 0x78
 lds r25, 0x79
 cpi r25, 2
 brsh high
 cbi 0x05, 5
 rjmp loop
high: sbi 0x05, 5
 rjmp loop
`;
  await ok('write_file', { project: 'aio', path: 'uno/build/blink.hex', text: intelHex(avrAssemble(prog)) });
  const bench = JSON.parse(fs.readFileSync(path.join(P.projectDir('aio'), 'bench.circ.json'), 'utf8'));
  const uno = bench.parts.find(p => p.type === 'arduino-uno').id;
  const e = await ok('edit_circuit', { project: 'aio', path: 'bench.circ.json', operations: [{ op: 'add', type: 'potentiometer', at: [40, 40], id: 'RV1' },
    { op: 'wire', from: 'RV1.1', to: `${uno}.5V` }, { op: 'wire', from: 'RV1.2', to: `${uno}.A0` }, { op: 'wire', from: 'RV1.3', to: `${uno}.GND` }, { op: 'set', id: 'RV1', pos: 30 }] });
  assert.deepEqual([e.data.errors, e.data.warnings], [[], []]);
  const lit = r => r.data.boards.uno.leds?.L ?? r.data.boards.uno.pins?.D13;
  const a = await ok('try_it', { project: 'aio', bench: true, time_ns: 5e6, controls: [] });
  assert.deepEqual([lit(a), a.data.warnings, a.data.errors], [1, [], []], '30 %: 3.5 V, 716');
  const b = await ok('try_it', { project: 'aio', bench: true, time_ns: 5e6, controls: [{ node: 'bench', control: 'RV1', value: 80, at_ns: 1e6 }] });
  assert.deepEqual([lit(b), b.data.warnings, b.data.errors], [0, [], []], '80 %: 1 V, 204');
});
