// The PIC32's Intel HEX (#5506, packages/silinx-pic24/src/pic32/hex.js) in the PIC32MX360F512L's memories, by physical
// address or by the program's own (kseg0, kseg1), its configuration words, the exact warnings; a program run from the
// boot flash into the program flash (mcu.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHex, writeHex, Pic32Mcu } from '../packages/silinx-pic24/src/pic32/index.js';
import { m32, bytes32, texts } from './pic24-pic32-lib.mjs';

const CONFIG = { 0x1fc02ff0: bytes32([0xffffffff, 0xfff8f9d9, 0xff60ce5b, 0x7ffffffe]) };
const NO_CONFIG = 'no DEVCFG0, DEVCFG1, DEVCFG2, DEVCFG3 in the .hex: the erased configuration is used there';

test('#5506 a .hex by hand: a word at 0x1FC00000, by its physical address', () => {
  const h = parseHex(':020000041FC01B\n:04000000001A003CA6\n:00000001FF\n');
  assert.deepEqual([[...h.boot.slice(0, 5)], h.bytes, h.config.DEVCFG0, h.warnings], [[0x00, 0x1a, 0x00, 0x3c, 0xff], 4, 0xffffffff, [NO_CONFIG]]);
});

test('#5506 a round trip across a 64 KB page; the configuration words; what is missing or outside, said', () => {
  const data = Array.from({ length: 40 }, (_, i) => i * 3), h = parseHex(writeHex({ 0x1d00fff0: data, 0x1fc00000: [1, 2, 3, 4], ...CONFIG }));
  assert.deepEqual([...h.flash.slice(0xfff0, 0xfff0 + 40)], data);
  assert.deepEqual([h.config, h.warnings], [{ DEVCFG3: 0xffffffff, DEVCFG2: 0xfff8f9d9, DEVCFG1: 0xff60ce5b, DEVCFG0: 0x7ffffffe }, []]);
  const virtual = parseHex(writeHex({ 0x9d000010: [7], 0xbfc00000: [8], ...CONFIG }));
  assert.deepEqual([virtual.flash[16], virtual.boot[0], virtual.warnings], [7, 8, []]);
  assert.deepEqual(parseHex(writeHex({ 0x1d080000: [1, 2], 0x100: [3] })).warnings,
    ["3 byte(s) outside the PIC32MX360F512L's memories ignored", NO_CONFIG, 'no program at 0x1FC00000, where the PIC32MX360F512L starts']);
});

test('#5506 a malformed .hex is refused by its line', () => {
  assert.throws(() => parseHex(':020000041FC01C\n:00000001FF\n'), /line 1: a wrong checksum/);
  assert.throws(() => parseHex(':020000041FC01B\n'), /no end-of-file record/);
});

test('#5506 a program from the reset: out of the error level, to the program flash, a sum in RAM; a peripheral said, once', () => {
  const hex = writeHex({
    0x1fc00000: bytes32([m32('MTC0', { t: 0, d: 12 }), m32('LUI', { t: 8, i: 0x9d00 }), m32('JR', { s: 8 }), m32('ADDIU', { t: 4, i: 10 })]),
    0x1d000000: bytes32([m32('LUI', { t: 9, i: 0xa000 }), m32('ADDU', { d: 2, s: 2, t: 4 }), m32('ADDIU', { s: 4, t: 4, i: 0xffff }), m32('BGTZ', { s: 4, i: 0xfffd }), 0,
      m32('SW', { s: 9, t: 2, i: 0x100 }), m32('LUI', { t: 10, i: 0xbf80 }), m32('LW', { s: 10, t: 11, i: 0x200 }), m32('SW', { s: 10, t: 2, i: 0x208 }), m32('SDBBP')]),
    ...CONFIG,
  });
  const mcu = new Pic32Mcu(hex, { debug: true });
  mcu.run(1000);
  assert.deepEqual([mcu.bus.read(0x100, 4), mcu.cpu.r[11], mcu.cpu.halted.pc, texts(mcu.cpu)],
    [55, 0, 0x9d000024, ['warning: the peripheral register at 0xBF800200 is not emulated: it reads 0 and ignores writes']]);
  assert.deepEqual(texts(new Pic32Mcu(':00000001FF\n').cpu), [`warning: ${NO_CONFIG}`, 'warning: no program at 0x1FC00000, where the PIC32MX360F512L starts']);
});
