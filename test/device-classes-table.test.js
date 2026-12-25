// The specification's table of the families and architectures (#7899): the one scripts/device-classes-table.mjs makes from the
// registry, a row for each of them, every board in it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DOC, classesTable, withTable } from '../scripts/device-classes-table.mjs';
import { DEVICE_CLASSES, MCU_KINDS } from '../core/device-classes.js';
import { BOARDS } from '../core/devices.js';
import { MCU_BOARDS } from '../core/bench-doc.js';
import { usbOf } from '../core/usb-program.js';

const cells = (line) => line.slice(2, -2).split(' | ');

test('#7899 docs/SPECIFICATION.md has the registry\'s table of today (else: node scripts/device-classes-table.mjs --write)', () => {
  const doc = fs.readFileSync(DOC, 'utf8');
  assert.equal(doc, withTable(doc));
  assert.throws(() => withTable('no marks'), /marks are missing/);
});

test('#7899 the table: a row for each family, architecture and chip of its own, each board in one row, no cell empty', () => {
  const rows = classesTable().split('\n').slice(2).map(cells);
  assert.equal(rows.length, Object.entries(DEVICE_CLASSES).flatMap(([id, c]) => Object.keys(id === 'mcu' ? MCU_KINDS : c.subs)).length);
  for (const r of rows) assert.ok(r.length === 6 && r.every((x) => x.trim() && !/undefined|null/.test(x)), r.join(' | '));
  const listed = rows.flatMap((r) => (r[2] === '—' ? [] : r[2].split('; '))).sort();
  assert.deepEqual(listed, [...BOARDS.filter((b) => !/ \+ /.test(b.name)), ...MCU_BOARDS].map((b) => b.name).sort());
  const row = (name) => rows.find((r) => r[1] === name);
  assert.deepEqual(row('Zynq-7000'), ['Co-design device', 'Zynq-7000', 'Digilent Zybo Z7; Digilent Arty Z7; Digilent PYNQ-Z1; TUL PYNQ-Z2; Digilent Cora Z7', 'VHDL; Verilog', 'the Silinx toolchain (3 of its 7 parts); AMD Vivado', 'over JTAG']);
  assert.deepEqual(row('MAX 10').slice(4), ['Intel Quartus Prime', 'over JTAG']);
  assert.deepEqual(row('iCE40')[4], 'the Silinx toolchain');
  assert.deepEqual(row('AVR (Arduino)').slice(3), ['C; C++', 'compiled by Silinx\'s avr-gcc; compiled by arduino-cli; assembled by Silinx\'s AVR assembler', 'by avrdude (arduino-cli upload)']);
  assert.equal(row('ESP32')[4], '—');
  // (#9232: a chip with a row of its own, right after its architecture's, its boards in it and not in the architecture's)
  assert.deepEqual(row('ESP32').slice(2, 4), ['ESP32 DevKitC; ESP32 DevKit V1; ESP32-S3-DevKitC-1; XIAO ESP32S3; Arduino Nano ESP32; LOLIN D1 mini; NodeMCU DevKit v1.0', 'MicroPython']);
  assert.deepEqual(row('ESP32-C3').slice(2, 5), ['ESP32-C3-DevKitM-1; XIAO ESP32C3; ESP32-C3 SuperMini', 'MicroPython; C', 'compiled by Silinx\'s clang']);
  assert.equal(rows.indexOf(row('ESP32-C3')), rows.indexOf(row('ESP32')) + 1);
});

test('#7899 the table: a board written into its SPI flash or by its DFU bootloader is never said to be over JTAG; every other FPGA board is', () => {
  const rows = classesTable().split('\n').slice(2).map(cells), own = [];
  for (const b of BOARDS.filter((x) => !/ \+ /.test(x.name))) {
    const cell = rows.find((r) => r[2].split('; ').includes(b.name))[5];
    // (what the row says of the board: its own words, else the row's first)
    const said = cell.includes(`${b.name}: `) ? cell.split(`${b.name}: `)[1].split('; ')[0] : cell.split('; ')[0];
    const other = ['spi', 'dfu'].includes(usbOf(b));
    assert.equal(/JTAG/.test(said), !other, `${b.id}: ${said}`);
    // (as its programmer's note says it, in the board's own file)
    assert.equal(/the \.bin written into the SPI flash|DFU bootloader/.test(b.programmer.tools.openFPGALoader?.note ?? ''), other, `${b.id}: its note`);
    if (other) own.push(b.id);
  }
  assert.deepEqual(own, ['icebreaker', 'icestick', 'upduino', 'orangecrab']);
  const programmed = (name) => rows.find((r) => r[1] === name)[5];
  assert.equal(programmed('iCE40'), 'into its SPI flash, over its USB');
  assert.equal(programmed('ECP5'), 'over JTAG; GsD OrangeCrab: by its DFU bootloader, over its USB');
});
