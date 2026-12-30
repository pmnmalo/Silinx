// MicroPython's own firmware for the Raspberry Pi Pico 2 on the emulated RP2350 (#7038, phase 3;
// packages/silinx-cortexm/src/rp2350.js, rp2350-usb.js, rp2350-usb-host.js, rp2350-dcp.js): RPI_PICO2 v1.29.0's .uf2 (MIT,
// pinned by its SHA-256: core/rp2040-firmware.js RP2350_FILES), downloaded once into a folder the tests share
// (server/rp2040-firmware.js, SILINX_RP2040_CACHE), booted by the emulated boot ROM through its IMAGE_DEF; its USB
// enumerated by the computer's side (its configuration descriptor's CDC interfaces, SET_CONFIGURATION, DTR) and its
// REPL on that serial port: the banner, an expression, the raw REPL running a program (single-precision floats, the
// clock at 150 MHz, GP25 toggled every 50 ms of time.sleep_ms), a traceback; machine.PWM's frequency and duty on its pin
// and machine.ADC's readings of a pin high, one at 1.1 V, one floating and the temperature sensor (#9138, #9139); rp2.DMA
// paced by the DMA's TIMER0 toggling a pin at 10 kHz (#9144); nothing
// said by the part (no warnings).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RP2350_FILES } from '../core/rp2040-firmware.js';
import { createRp2350 } from '../packages/silinx-cortexm/src/rp2350.js';
import { cdcEndpoints } from '../packages/silinx-cortexm/src/rp2350-usb-host.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
let uf2;
before(async () => {
  const { rp2040Path } = await import('../server/rp2040-firmware.js');
  uf2 = fs.readFileSync(await rp2040Path(RP2350_FILES[0].file));
});

/** The Pico 2 booted on its firmware, its serial port's text (out()), type(text, ms) to it. */
function pico2() {
  const soc = createRp2350();
  soc.loadUf2(uf2);
  let text = '';
  soc.usbHost.onData((b) => { text += new TextDecoder().decode(b); });
  const run = (ms) => soc.runTo(soc.time + ms * 1e9);
  return {
    soc, run,
    out: () => { const t = text; text = ''; return t; },
    type: (s, ms = 100) => { soc.usbHost.write(new TextEncoder().encode(s)); run(ms); },
  };
}

const BANNER = 'MicroPython v1.29.0 on 2026-08-24; Raspberry Pi Pico2 with RP2350\r\nType "help()" for more information.\r\n>>> ';

test('#7038 the firmware booted: its USB enumerated as a CDC serial port, the REPL\'s banner, an expression, a traceback; no warnings', () => {
  const p = pico2();
  let connected = null;
  p.soc.usbHost.onConnect((t) => { connected = t; });
  p.run(100);
  assert.ok(connected > 20e9 && connected < 40e9, `the port opened at ${connected / 1e9} ms (the bus reset 1 ms after the pull-up, 20 ms of reset and recovery)`);
  assert.equal(p.soc.usbHost.ready, true);
  p.type('6 * 7\r');
  assert.equal(p.out(), `${BANNER}6 * 7\r\n42\r\n>>> `);
  p.type('1 / 0\r');
  assert.equal(p.out(), '1 / 0\r\nTraceback (most recent call last):\r\n  File "<stdin>", line 1, in <module>\r\nZeroDivisionError: divide by zero\r\n>>> ');
  assert.deepEqual(p.soc.cpu.log, []);
});

test('#7038 the raw REPL runs a program: floats, time, machine.freq(), GP25 toggled every 50 ms', () => {
  const p = pico2();
  p.run(100);
  p.type('\x01');
  const led = [];
  p.soc.onChange((pin, value, t) => { if (pin === 'GP25') led.push({ value, t }); });
  p.type(['import time, machine, math',
    "print(1 / 3, math.sqrt(2), '%.3f' % math.pi, round(2.5), 10 ** 20)",
    'led = machine.Pin(25, machine.Pin.OUT)',
    't = time.ticks_ms()',
    'for i in range(4):',
    '    led.toggle()',
    '    time.sleep_ms(50)',
    "print('dt', time.ticks_diff(time.ticks_ms(), t), machine.freq())", ''].join('\n') + '\x04', 400);
  assert.equal(p.out(), `${BANNER}\r\nraw REPL; CTRL-B to exit\r\n>OK0.33333334 1.4142135 3.142 2 100000000000000000000\r\ndt 200 150000000\r\n\x04\x04>`);
  assert.deepEqual(led.map((e) => e.value), [0, 1, 0, 1, 0]);
  for (let i = 2; i < led.length; i++) assert.ok(Math.abs((led[i].t - led[i - 1].t) / 1e9 - 50) < 0.1, `50 ms: ${(led[i].t - led[i - 1].t) / 1e9}`);
  assert.deepEqual(p.soc.cpu.log, []);
});

test('#9138 #9139 machine.PWM on GP15 at 1 kHz, a quarter high; machine.ADC: GP26 high, GP27 at 1.1 V, GP28 floating, the temperature sensor', () => {
  const p = pico2();
  p.run(100);
  const ch = [];
  p.soc.onLevel((pin, v, t) => { if (pin === 'GP15' && v != null) ch.push({ t, v }); });
  p.soc.setInput('GP26', 1);
  p.soc.setAnalog('GP27', 1.1);
  p.type('\x01');
  p.type(['from machine import Pin, PWM, ADC', 'p = PWM(Pin(15), freq=1000, duty_u16=16384)', 'print(p)',
    'print(ADC(26).read_u16(), ADC(27).read_u16(), ADC(28).read_u16(), ADC(4).read_u16())', 'import time', 'time.sleep_ms(5)', ''].join('\n') + '\x04', 300);
  // (read_u16: the 12 bits widened, (v << 4) | (v >> 8); the sensor's 0.706 V, 876)
  assert.equal(p.out(), `${BANNER}\r\nraw REPL; CTRL-B to exit\r\n>OK<PWM slice=7 channel=1 invert=0>\r\n65535 21845 0 14019\r\n\x04\x04>`);
  const rises = ch.filter((c) => c.v === 1).slice(1, 6);
  for (let i = 1; i < rises.length; i++) assert.ok(Math.abs((rises[i].t - rises[i - 1].t) / 1e6 - 1000) < 0.01, `1 ms: ${(rises[i].t - rises[i - 1].t) / 1e6} µs`);
  const k = ch.indexOf(rises[0]);
  assert.ok(Math.abs((ch[k + 1].t - ch[k].t) / 1e6 - 250) < 0.01, `250 µs high: ${(ch[k + 1].t - ch[k].t) / 1e6}`);
  assert.deepEqual(p.soc.cpu.log, []);
});

test('#9144 rp2.DMA paced by the DMA\'s TIMER0 (X 1, Y 15000: 10 kHz): GP2 toggled ten times, 100 µs apart', () => {
  const p = pico2();
  p.run(100);
  const ch = [];
  p.soc.onLevel((pin, v, t) => { if (pin === 'GP2' && v != null) ch.push(t); });
  p.type('\x01');
  p.type(['import rp2, machine, array', 'from machine import Pin', 'Pin(2, Pin.OUT, value=0)', 'machine.mem32[0x50000440] = (1 << 16) | 15000',
    'src = array.array("I", [1 << 2])', 'd = rp2.DMA()', 'c = d.pack_ctrl(size=2, inc_read=False, inc_write=False, treq_sel=0x3b)',
    'd.config(read=src, write=0xd0000028, count=10, ctrl=c, trigger=True)', 'while d.active(): pass', 'print("done", d.count)', ''].join('\n') + '\x04', 300);
  assert.equal(p.out(), `${BANNER}\r\nraw REPL; CTRL-B to exit\r\n>OKdone 0\r\n\x04\x04>`);
  assert.equal(ch.length, 10);
  for (let i = 1; i < 10; i++) assert.ok(Math.abs((ch[i] - ch[i - 1]) / 1e6 - 100) < 0.001, `100 µs: ${(ch[i] - ch[i - 1]) / 1e6}`);
  assert.deepEqual(p.soc.cpu.log, []);
});

test('#7038 the CDC interfaces of a configuration descriptor (TinyUSB\'s, MicroPython\'s): the communication interface, the data interface\'s bulk endpoints', () => {
  const d = [9, 2, 75, 0, 2, 1, 0, 0x80, 0x7d, 8, 11, 0, 2, 2, 2, 0, 0, 9, 4, 0, 0, 1, 2, 2, 0, 4, 5, 0x24, 0, 0x20, 1,
    7, 5, 0x81, 3, 8, 0, 16, 9, 4, 1, 0, 2, 10, 0, 0, 0, 7, 5, 2, 2, 64, 0, 0, 7, 5, 0x82, 2, 64, 0, 0];
  assert.deepEqual(cdcEndpoints(d), { comm: 0, in: 2, out: 2 });
  assert.deepEqual(cdcEndpoints([9, 2, 18, 0, 1, 1, 0, 0x80, 50, 9, 4, 0, 0, 1, 3, 0, 0, 0]), { comm: -1, in: -1, out: -1 }, 'a HID device');
});
