// The dsPIC33EP512MU810 as a node (#5506, packages/silinx-pic24/src/dspic/node.js) and on the Explorer 16/32 with its PIM (dspic/explorer1632.js):
// a program's HEX file run through run(t1, inputEvents); the board's LEDs, buttons, LCD, EEPROM, USB-UART, potentiometer and thermometer,
// each through this PIM's pins; no warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeHex, PIM_PINS, EXPLORER_1632, Explorer1632 } from '../packages/silinx-pic24/src/index.js';
import { DspicNode, DspicExplorer1632, MU810, MU810_PIM_PINS, EXPLORER_1632_MU810, dspAssemble } from '../packages/silinx-pic24/src/dspic/index.js';

const END = ':00000001FF\n';
// a program's HEX, its lines from 0x200: the watchdog and the JTAG port off, the rest of the configuration words erased (Fcy 3.685 MHz)
function hexOf(lines) {
  const { words } = dspAssemble(['goto main', '.org 0x200', 'main: mov #0x1000, w15', ...lines]);
  return [writeHex(words), writeHex([0x7f], 0xf8000a), writeHex([0xdf], 0xf8000e)].map((h) => h.replace(END, '')).join('') + END;
}
const board = (lines) => { const node = new DspicNode({ hex: hexOf(lines) }); return { node, b: new DspicExplorer1632(node.device), texts: () => node.messages().map((m) => m.text) }; };
const MS = 1e9;
const reg = (a, v) => [`mov #0x${v.toString(16)}, w0`, `mov w0, 0x${a.toString(16)}`];

test('#5506 the PIM\'s pins: 84 of them, the package\'s; every pin the board names is on it, where the PIC24\'s PIM has the same net', () => {
  assert.equal(Object.keys(MU810_PIM_PINS).length, 84);
  const all = new Set(Object.values(MU810_PIM_PINS)), at = (pins, p) => Object.keys(pins).filter((k) => pins[k] === p);
  const nets = (b) => [...Object.values(b.leds), ...Object.values(b.buttons), b.uart.rx, b.uart.tx, ...b.lcd.data, b.lcd.rs, b.lcd.e, b.lcd.rw, ...Object.values(b.eeprom)];
  const mine = nets(EXPLORER_1632_MU810), theirs = nets(EXPLORER_1632);
  mine.forEach((p, i) => { assert.ok(all.has(p), p); assert.deepEqual(at(MU810_PIM_PINS, p), at(PIM_PINS, theirs[i]), p); });
  // (each one a pin the chip's ports have)
  const { ports } = new DspicNode({ program: [] }).device;
  for (const p of all) assert.doesNotThrow(() => ports.setInput(p, null), p);
});

test('#5506 a HEX file run as a node: D3 lit while S3 is pressed, the change at its time, its state saved and restored', () => {
  const { node, b, texts } = board(['clr 0x0e0e', 'clr 0x0e3e', 'clr 0x0e00', 'loop: btsc 0x0e32, #6', 'bra up', 'bset 0x0e04, #0', 'bra loop', 'up: bclr 0x0e04, #0', 'bra loop']);
  assert.equal(Math.round(node.fcy), 3685000);
  node.run(1 * MS); assert.equal(b.leds().D3, false);
  const { outputs, t } = node.run(3 * MS, [{ t: 2 * MS, pin: 'RD6', value: 0 }]);
  assert.deepEqual(outputs.map((o) => [o.pin, o.value]), [['RA0', 1]]);
  assert.ok(outputs[0].t > 2 * MS && outputs[0].t < 2 * MS + 20e6 && t >= 3 * MS);
  assert.equal(b.leds().D3, true);
  const s = node.save();
  b.release('S3'); node.run(4 * MS); assert.equal(b.leds().D3, false);
  node.restore(s); b.press('S3'); node.run(node.time + MS); assert.equal(b.leds().D3, true);
  assert.deepEqual(texts(), []);
});

test('#5506 the buttons and LEDs of the board, each on its pin', () => {
  const { node, b, texts } = board(['clr 0x0e0e', 'clr 0x0e3e', 'clr 0x0e00', 'setm 0x0e04', 'l: bra l']);
  node.run(MS);
  assert.deepEqual(Object.values(b.leds()), new Array(8).fill(true));
  for (const [name, pin] of Object.entries(EXPLORER_1632_MU810.buttons)) if (pin !== 'RA7') {
    b.press(name); assert.equal(node.device.ports.level(pin), 0, name); b.release(name); assert.equal(node.device.ports.level(pin), 1, name);
  }
  assert.throws(() => b.press('S9'), /has no button 'S9'/);
  assert.deepEqual(texts(), []);
});

// the LCD's two lines written, waiting for its busy flag, with the port so set
const lcdProgram = (pmmode, pmcon) => {
  const send = (v, rs) => [`mov #${rs}, w1`, `mov #${v}, w0`, 'call put'];
  const text = (s) => [...s].flatMap((c) => send(c.charCodeAt(0), 1));
  return [
    'clr 0x0e4e', 'clr 0x0e1e', ...reg(0x60c, 1), ...reg(0x602, pmmode), ...reg(0x600, pmcon),
    ...send(0x38, 0), ...send(0x0c, 0), ...send(6, 0), ...send(1, 0), ...text('dsPIC33EP512'), ...send(0xc0, 0), ...text('MU810'), 'l: bra l',
    // (a read gives the cycle before's byte: two, the second the flag)
    'put: clr 0x0604', 'busy: call wait', 'mov 0x0608, w2', 'call wait', 'mov 0x0608, w2', 'btsc w2, #7', 'bra busy', 'call wait',
    'mov w1, 0x0604', 'mov w0, 0x0608', 'return', 'wait: btsc 0x0603, #7', 'bra wait', 'return',
  ];
};
const BLANK = ' '.repeat(16);

test('#5506 the LCD on the parallel port: a program writes its two lines, waiting for its busy flag', () => {
  const { node, b, texts } = board(lcdProgram(0x033c, 0x8303));
  node.run(20 * MS);
  assert.deepEqual(b.lcd.lines(), ['dsPIC33EP512    ', 'MU810           ']);
  assert.deepEqual(texts(), []);
});

test('#11227 the LCD takes nothing where its R/W and its E are not driven as its own: Master Mode 2, a strobe off or active low; said once', () => {
  for (const [what, pmmode, pmcon] of [
    ['Master Mode 2, active low (the examples\' before)', 0x023c, 0x8300], ['Master Mode 2, active high', 0x023c, 0x8303],
    ['Master Mode 1, both active low', 0x033c, 0x8300], ['its E active low', 0x033c, 0x8301], ['its R/W the other way', 0x033c, 0x8302],
    ['no R/W', 0x033c, 0x8203], ['no E', 0x033c, 0x8103],
  ]) {
    const { node, b, texts } = board(lcdProgram(pmmode, pmcon));
    node.run(20 * MS);
    assert.deepEqual(b.lcd.lines(), [BLANK, BLANK], what);
    assert.deepEqual(texts(), ['the LCD takes nothing from the parallel port: its R/W is on PMRD and its E on PMWR, Master Mode 1 with both enabled and active high (PMMODE\'s MODE 11; PMCON\'s PTWREN, PTRDEN, WRSP and RDSP)'], what);
  }
});

test('#5506 the EEPROM: written and read back on SPI2\'s own pins, its CS on RD12', () => {
  const xfer = (v) => [`mov #${v}, w0`, 'call xfer'], cs = (v) => [`${v ? 'bset' : 'bclr'} 0x0e34, #12`];
  const { node, b, texts } = board([
    'clr 0x0e6e', ...cs(1), 'bclr 0x0e30, #12', ...reg(0x262, 0x0120 | (6 << 2) | 2), ...reg(0x260, 0x8000),
    ...cs(0), ...xfer(6), ...cs(1), ...cs(0), ...xfer(2), ...xfer(0x12), ...xfer(0x34), ...xfer(0xa7), ...cs(1),
    'poll: nop', ...cs(0), ...xfer(5), ...xfer(0), ...cs(1), 'btsc w0, #0', 'bra poll',
    ...cs(0), ...xfer(3), ...xfer(0x12), ...xfer(0x34), ...xfer(0), ...cs(1), 'mov w0, 0x1800', 'l: bra l',
    'xfer: mov w0, 0x0268', 'x1: btss 0x0260, #0', 'bra x1', 'mov 0x0268, w0', 'return',
  ]);
  node.run(12 * MS);
  assert.equal(node.cpu.rd(0x1800, 0), 0xa7);
  assert.deepEqual(texts(), []);
  assert.equal(b.pins.eeprom.cs, 'RD12');
});

test('#5506 the USB-UART: a program echoes on UART2, RF4 and RF5 through the pin select', () => {
  const { node, b, texts } = board([...reg(0x692, 0x0300), ...reg(0x6c6, 100), ...reg(0x238, 23), ...reg(0x230, 0x8000), ...reg(0x232, 0x0400),
    'l: btss 0x0232, #0', 'bra l', 'mov 0x0236, w0', 'mov w0, 0x0234', 'bra l']);
  const term = b.usbUart(9600);
  node.run(2 * MS);
  term.type('Ok');
  node.run(12 * MS);
  assert.equal(term.text, 'Ok');
  assert.deepEqual(texts(), []);
});

test('#5506 the potentiometer on AN5 and the thermometer on AN4', () => {
  const { node, b, texts } = board(['l: bra l']);
  const read = (an) => {
    const w = (a, v) => node.cpu.wr(a, v, 0);
    w(0x320, 0); w(0x322, 0); w(0x324, 0x1f03); w(0x328, an); w(0x320, 0x80e0); w(0x320, 0x80e2);
    node.run(node.time + MS);
    return node.cpu.rd(0x300, 0);
  };
  for (const [s, want] of [[0, 0], [0.5, 512], [1, 1023]]) { b.setPotentiometer(s); assert.ok(Math.abs(read(5) - want) <= 1, `${s}`); }
  b.setTemperature(25); assert.ok(Math.abs(read(4) - 0.75 / 3.3 * 1024) <= 1);
  assert.deepEqual(texts(), []);
});

test('#5506 the PIC24\'s board keeps its own pins, and its HEX reader refuses nothing of this chip silently', () => {
  assert.equal(EXPLORER_1632.eeprom.cs, 'RG0');
  assert.ok(new DspicExplorer1632(new DspicNode({ program: [] }).device) instanceof Explorer1632);
  const node = new DspicNode({ hex: writeHex([0x123456], MU810.flashEnd + 2) });
  assert.equal(node.messages().length, 1);
});
