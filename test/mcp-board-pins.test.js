// list_devices of one board (#5496, server/mcp-board-pins.js): its clocks, its connectors and its pins, as its one description has
// them (core/board-description.js, core/board-functions.js); every board of Silinx; what is not known said; a wrong argument.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { MCU_BOARDS } from '../core/boards-mcu.js';
import { BOARDS } from '../core/devices.js';
import { boardDescription } from '../core/board-description.js';
import { boardPins } from '../server/mcp-board-pins.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-board-pins-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
async function list(args) {
  const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_devices', arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: !!r.isError };
}
const lineOf = (text, pin) => text.split('\n').find((l) => new RegExp(`^  ${pin}( \\(|:)`).test(l));

test('#5496 list_devices board: an Arduino Uno\'s pins, their level and what each can do', async () => {
  const r = await list({ board: 'arduino-uno' });
  assert.equal(r.isError, false, r.text);
  assert.deepEqual(r.text.split('\n').slice(0, 3), ['Arduino Uno (arduino-uno)', 'Clock: ATmega328P, 16 MHz', 'Pins:']);
  assert.deepEqual(['D0', 'D9', 'A4'].map((p) => lineOf(r.text, p)), ['  D0: 5 V; GPIO, UART Serial RX', '  D9: 5 V; GPIO, PWM OC1A', '  A4: 5 V; GPIO, ADC, I2C Wire SDA']);
  assert.deepEqual([r.data.id, r.data.class, r.data.kind, r.data.pins.length], ['arduino-uno', 'mcu', 'avr', 20]);
  assert.equal(r.data.families, undefined);
});

test('#10124 list_devices board: an Arduino Uno R4\'s PWM and ADC run on the bench, its SPI and I²C said not to', async () => {
  const minima = await list({ board: 'uno-r4-minima' }), wifi = await list({ board: 'uno-r4-wifi' });
  assert.deepEqual([minima.isError, wifi.isError], [false, false]);
  assert.deepEqual(['D9', 'A0', 'D4', 'A4'].map((p) => lineOf(minima.text, p)), ['  D9: 5 V; GPIO, PWM GTIOC7B', '  A0: 5 V; GPIO, ADC AN009', '  D4: 5 V; GPIO, ADC AN019, PWM GTIOC2A, SPI0 SS (not run on the bench)',
    '  A4: 5 V; GPIO, ADC AN021, PWM GTIOC5A, UART SCI0 TX, SPI0 MOSI (not run on the bench), I2C IIC1 SDA (not run on the bench)']);
  assert.match(lineOf(wifi.text, 'D13'), /ADC AN020, PWM GTIOC2B/);
});

test('#5496 list_devices board: whether a pin takes 5 V, on what condition and by which data sheet; not known, said', async () => {
  const pico2 = await list({ board: 'pico2' }), pico = await list({ board: 'pico' }), esp = await list({ board: 'esp32-devkitc' });
  assert.equal(lineOf(pico2.text, 'GP0'), '  GP0: 3.3 V; takes 5 V; GPIO, PWM0A, UART0 TX, SPI0 MISO, I2C0 SDA');
  assert.match(lineOf(pico2.text, 'GP26'), /^ {2}GP26: 3\.3 V; takes no 5 V; GPIO, ADC, /);
  assert.match(pico2.text, /^Takes 5 V: while its board is powered \(RP2350 datasheet, /m);
  const unknown = /^A pin below 5 V that says nothing of 5 V: not known, take it as one that does not\.$/m;
  assert.deepEqual([pico, pico2, esp].map((r) => unknown.test(r.text)), [true, false, false]);
  assert.deepEqual([pico.data.pins[0].takes5V, pico2.data.pins[0].takes5V, esp.data.pins[0].takes5V], [null, true, false]);
});

test('#5496 list_devices board: an FPGA board\'s clocks, connectors and I/O standards; the chip in a socket', async () => {
  const b = await list({ board: 'basys2', variant: '100' });
  assert.deepEqual(b.text.split('\n').slice(1, 4), ['Clock: mclk on B8, 50 MHz', 'Clock: uclk on M6, frequency not known', 'Connectors: JA (Pmod), JB (Pmod), JC (Pmod), JD (Pmod)']);
  assert.match(lineOf(b.text, 'D12'), /: 3\.3 V LVCMOS33; on JD 4$/);
  assert.equal(b.data.pins.every((p) => p.functions === null), true);
  const p = await list({ board: 'picdem4', mcu: 'PIC16F88' });
  assert.equal(p.data.clocks[0].name, 'PIC16F88');
  assert.equal(lineOf(p.text, 'RA5'), '  RA5: 5 V; on J15 14; GPIO (input only)');
});

test('#5496 every board is described: each of its pins once, as its description has it, no word missing', () => {
  for (const { id } of [...MCU_BOARDS, ...BOARDS]) {
    const { text, data } = boardPins(id), d = boardDescription(id);
    assert.deepEqual(data.pins.map((p) => [p.id, p.volts, p.takes5V]), [...d.pins.values()].map((p) => [p.id, p.volts, p.tolerant]), id);
    assert.doesNotMatch(text, /undefined|null|NaN|\[object/, id);
    // (each connector's pins found from the pins too)
    for (const c of d.connectors) for (const p of c.pins) if (p.pin && d.pins.has(p.pin)) assert.ok(data.pins.find((x) => x.id === p.pin).connectors.some((x) => x.startsWith(c.name)), `${id} ${c.name} ${p.pin}`);
  }
  assert.equal(boardPins('nope'), null);
});

test('#5496 list_devices: a board that is none, a variant or a chip it does not have, family with it, refused', async () => {
  for (const [args, why] of [
    [{ board: 'nope' }, /unknown board 'nope'/], [{ board: 'basys2', variant: '9' }, /the Digilent Basys2 has no variant '9' \(100, 250\)/],
    [{ board: 'arduino-uno', variant: '1' }, /the Arduino Uno has no variants/], [{ board: 'arduino-uno', mcu: 'x' }, /the Arduino Uno has no socket for another chip/],
    [{ board: 'picdem4', mcu: 'x' }, /the PICDEM 4 takes no chip 'x' \(/], [{ board: 'basys2', family: 'spartan3e' }, /board and family: give one/],
    [{ variant: '100' }, /variant: only with board/], [{ mcu: 'x' }, /mcu: only with board/],
  ]) { const r = await list(args); assert.equal(r.isError, true, JSON.stringify(args)); assert.match(r.text, why); }
});
