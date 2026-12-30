// A processor node's memory report (#6542, core/mcu-memory.js): each processor board's sizes, checked against
// independent references (the Arduino AVR core's upload maximums, silinx-pic24's device description, MicroPython's and
// CircuitPython's file systems); a firmware's and a Python program's report as the console's lines and as its text,
// exactly; a memory past its size and an AVR's RAM past three quarters warned, exactly; the sizes the builds' outputs say
// (arduino-cli's static data, XC16's linker map); the builds' reports (Silinx's AVR assembler, silinx-pic24's assembler).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MCU_BOARDS } from '../core/bench-doc.js';
import { arduinoRam, firmwareMemory, memoryLines, memoryReportPath, memoryReportText, memorySizes, pythonMemory, withMemory, xc16Ram } from '../core/mcu-memory.js';
import { BOARDS as AVR_GCC_BOARDS } from '../packages/silinx-avr-gcc/src/flags.js';
import { FLASH_WORDS, RAM_START, RAM_END } from '../packages/silinx-pic24/src/device.js';
import { assembleNode } from '../core/avr-compile.js';
import { assemblePic24Node } from '../core/pic24-asm-device.js';

const node = (id, board, more = {}) => ({ id, kind: 'mcu', board, ...more });

test('each processor board has its device\'s sizes', () => {
  // (the Arduino AVR core's upload.maximum_size and maximum_data_size, as @silinx/avr-gcc checks them)
  for (const b of ['arduino-uno', 'arduino-nano']) {
    assert.deepEqual(memorySizes(node('a', b)), { flash: { size: AVR_GCC_BOARDS[b].flash, unit: 'bytes' }, ram: { size: AVR_GCC_BOARDS[b].ram, unit: 'bytes' }, fs: null });
  }
  assert.equal(memorySizes(node('a', 'arduino-uno')).flash.size, 32256);
  assert.equal(memorySizes(node('a', 'arduino-nano')).flash.size, 30720);
  assert.deepEqual([memorySizes(node('a', 'arduino-mega')).flash.size, memorySizes(node('a', 'arduino-mega')).ram.size], [253952, 8192]);
  assert.deepEqual([memorySizes(node('a', 'arduino-pro-mini')).flash.size, memorySizes(node('a', 'arduino-pro-mini')).ram.size], [30720, 2048]);
  assert.deepEqual([memorySizes(node('a', 'arduino-leonardo')).flash.size, memorySizes(node('a', 'arduino-leonardo')).ram.size], [28672, 2560]);
  assert.deepEqual([memorySizes(node('a', 'pro-micro')).flash.size, memorySizes(node('a', 'pro-micro')).ram.size], [28672, 2560]);
  // (the PIC24FJ1024GB610: its user flash's words, its RAM's bytes)
  assert.deepEqual(memorySizes(node('pic', 'explorer-1632')), { flash: { size: FLASH_WORDS, unit: 'program words' }, ram: { size: RAM_END - RAM_START + 1, unit: 'bytes' }, fs: null });
  assert.equal(FLASH_WORDS, 352256);
  // (the Python boards: their firmware's file system)
  assert.deepEqual(memorySizes(node('pico', 'pico')), { flash: null, ram: { size: 270336, unit: 'bytes' }, fs: { size: 1441792, unit: 'bytes', firmware: 'MicroPython\'s file system' } });
  assert.deepEqual(memorySizes(node('picow', 'pico-w')).fs, { size: 868352, unit: 'bytes', firmware: 'MicroPython\'s file system' });
  // (a Pico 2's, #6644: its RP2350's 520 KiB; MicroPython's RPI_PICO2: 4 MiB of flash less 1 MiB of firmware)
  assert.deepEqual(memorySizes(node('pico2', 'pico2')), { flash: null, ram: { size: 532480, unit: 'bytes' }, fs: { size: 3145728, unit: 'bytes', firmware: 'MicroPython\'s file system' } });
  assert.deepEqual(memorySizes(node('esp32', 'esp32-devkitc')), { flash: null, ram: { size: 532480, unit: 'bytes' }, fs: { size: 2097152, unit: 'bytes', firmware: 'MicroPython\'s file system' } });
  assert.deepEqual(memorySizes(node('pico', 'pico', { runtime: 'circuitpython' })).fs, { size: 1048576, unit: 'bytes', firmware: 'CircuitPython\'s CIRCUITPY drive' });
  // (every processor board has its sizes; an FPGA's none)
  for (const b of MCU_BOARDS) assert.ok(memorySizes(node('x', b.id)).ram.size > 0, b.id);
  assert.equal(memorySizes({ id: 'f', kind: 'fpga', board: 'basys2' }), null);
});

test('a sketch\'s report: its flash and its static data, no warnings', () => {
  const rep = firmwareMemory(node('uno', 'arduino-uno'), { flash: 924, ram: 9 });
  assert.deepEqual(memoryLines(rep), [
    'Memory of uno (ATmega328P, Arduino Uno):',
    '  Flash: 924 of 32256 bytes (3%)',
    '  RAM: 9 of 2048 bytes (0%), its static data (its global variables)',
  ]);
  assert.deepEqual(rep.warnings, []);
  assert.equal(memoryReportText(rep), [
    'Memory Report: uno', 'Device: ATmega328P (Arduino Uno)', '',
    'Flash: 924 of 32256 bytes (3%)', 'RAM: 9 of 2048 bytes (0%), its static data (its global variables)', '',
    'No warnings.', ''].join('\n'));
  assert.equal(memoryReportPath('uno'), 'build/nodes/uno/memory.txt');
});

test('an over-full program and an AVR\'s RAM past three quarters are warned, exactly', () => {
  const full = firmwareMemory(node('nano', 'arduino-nano'), { flash: 31000, ram: 2100 });
  assert.deepEqual(full.warnings, [
    'WARNING: nano: its program takes 31000 bytes of flash, more than the 30720 the ATmega328P has (Arduino Nano)',
    'WARNING: nano: its program takes 2100 bytes of RAM, more than the 2048 the ATmega328P has (Arduino Nano)',
  ]);
  assert.deepEqual(memoryLines(full).slice(1, 3), ['  Flash: 31000 of 30720 bytes (101%)', '  RAM: 2100 of 2048 bytes (103%), its static data (its global variables)']);
  // (the whole flash is not over: its size is the most it takes)
  assert.deepEqual(firmwareMemory(node('uno', 'arduino-uno'), { flash: 32256, ram: 1536 }).warnings, []);
  assert.deepEqual(firmwareMemory(node('uno', 'arduino-uno'), { flash: 1000, ram: 1600 }).warnings, [
    'WARNING: uno: its static data take 78% of the RAM (1600 of 2048 bytes): little is left for the stack and the local variables',
  ]);
  const pic = firmwareMemory(node('pic', 'explorer-1632'), { flash: 352257, ram: 40000 });
  assert.deepEqual(pic.warnings, [
    'WARNING: pic: its program takes 352257 program words of flash, more than the 352256 the PIC24FJ1024GB610 has (Explorer 16/32)',
    'WARNING: pic: its program takes 40000 bytes of RAM, more than the 32768 the PIC24FJ1024GB610 has (Explorer 16/32)',
  ]);
  // (a PIC24's RAM past three quarters is not an AVR's stack: no warning)
  assert.deepEqual(firmwareMemory(node('pic', 'explorer-1632'), { flash: 10, ram: 30000 }).warnings, []);
  const py = pythonMemory(node('esp32', 'esp32-devkitc'), [{ path: 'esp32/main.py', bytes: 2097153 }]);
  assert.deepEqual(py.warnings, ['WARNING: esp32: its files take 2097153 bytes, more than the 2097152 of MicroPython\'s file system on the ESP32 DevKitC']);
});

test('an assembly program\'s RAM and a build that does not say it are not known', () => {
  assert.deepEqual(memoryLines(firmwareMemory(node('pic', 'explorer-1632'), { flash: 100, assembly: true })), [
    'Memory of pic (PIC24FJ1024GB610, Explorer 16/32):',
    '  Flash: 100 of 352256 program words (0%)',
    '  RAM: not known (32768 bytes): an assembly program\'s is what it uses at run time',
  ]);
  assert.equal(memoryLines(firmwareMemory(node('pic', 'explorer-1632'), { flash: 3000 }))[2], '  RAM: not known (32768 bytes): not reported by its build');
});

test('a Python program\'s report: its files against its file system, its RAM MicroPython\'s heap', () => {
  const rep = pythonMemory(node('pico', 'pico'), [{ path: 'pico/main.py', bytes: 200 }, { path: 'pico/lib/x.py', bytes: 112 }]);
  assert.deepEqual(memoryLines(rep), [
    'Memory of pico (RP2040, Raspberry Pi Pico):',
    '  File system: 312 of 1441792 bytes (0%), 2 file(s) on MicroPython\'s file system',
    '  RAM: not known (270336 bytes): its objects live in MicroPython\'s heap at run time',
  ]);
  assert.deepEqual(rep.warnings, []);
  assert.equal(memoryLines(pythonMemory(node('pico', 'pico', { runtime: 'circuitpython' }), [{ path: 'pico/code.py', bytes: 10 }]))[2],
    '  RAM: not known (270336 bytes): its objects live in CircuitPython\'s heap at run time');
});

test('the sizes the builds\' outputs say', () => {
  assert.equal(arduinoRam('Sketch uses 924 bytes (2%) of program storage space. Maximum is 32256 bytes.\nGlobal variables use 9 bytes (0%) of dynamic memory, leaving 2039 bytes for local variables. Maximum is 2048 bytes.'), 9);
  assert.equal(arduinoRam('no sizes'), null);
  assert.equal(xc16Ram('Total program memory used (bytes):          0x15c (348) <1%\n\nTotal data memory used (bytes):           0x210 (528) 1%\n'), 528);
  // (#11729: XC16's own line, and @silinx/xc16's: the memory's name in quotes)
  assert.equal(xc16Ram('                 Total "program" memory used (bytes):          0x408  (1032) <1%\n                 Total "data" memory used (bytes):          0x20a  (522) <1%\n'), 522);
  assert.equal(xc16Ram(''), null);
});

test('the assemblers\' builds say their memory, as lines and as their report (withMemory: a warning counted)', async () => {
  const uno = node('uno', 'arduino-uno'), a = await assembleNode(uno, { main: 'uno/blink.asm', hex: 'uno/blink.hex' }, 'ldi r16, 0x20\nout 0x04, r16\nloop: rjmp loop\n');
  // (an AVR's assembly's report its callers': assembleNode is the page's start's)
  const avr = withMemory(a, firmwareMemory(uno, { flash: a.size, assembly: true }));
  assert.equal(avr.ok, true);
  assert.deepEqual(avr.lines.slice(-4), [
    'uno: its firmware uno/blink.hex, 6 bytes of the flash.',
    'Memory of uno (ATmega328P, Arduino Uno):',
    '  Flash: 6 of 32256 bytes (0%)',
    '  RAM: not known (2048 bytes): an assembly program\'s is what it uses at run time',
  ]);
  assert.equal(avr.warnings, 0);
  assert.deepEqual(avr.memory.rows.map(r => [r.name, r.used]), [['Flash', 6], ['RAM', null]]);
  const pic = assemblePic24Node(node('pic', 'explorer-1632'), { main: 'pic/main.s', hex: 'pic/main.hex' },
    '    .text\n    .global __reset\n__reset:\n    bra __reset\n    config __FWDT, FWDTEN_OFF\n');
  assert.equal(pic.ok, true, pic.lines.join('\n'));
  assert.deepEqual(pic.lines.slice(-3), [
    'Memory of pic (PIC24FJ1024GB610, Explorer 16/32):',
    `  Flash: ${pic.words} of 352256 program words (0%)`,
    '  RAM: not known (32768 bytes): an assembly program\'s is what it uses at run time',
  ]);
  assert.equal(pic.warnings, 0);
  const big = withMemory({ ok: true, lines: ['x'], warnings: 1 }, firmwareMemory(uno, { flash: 40000, assembly: true }));
  assert.deepEqual([big.lines.length, big.warnings, big.memory.warnings], [5, 2, ['WARNING: uno: its program takes 40000 bytes of flash, more than the 32256 the ATmega328P has (Arduino Uno)']]);
});
