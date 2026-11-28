// Unit tests (#6126, #6145): a file's icon and tip by its kind (web/js/file-kind-icons.js), imported in Node as the
// interface's modules that unit tests read (its core/ import relative, not the page's /core/ path: #6145).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileKind } from '../web/js/file-kind-icons.js';

test('#6145 fileKind: each kind\'s icon and tip; an HDL file its language\'s, a constraints file UCF, another the plain file\'s', () => {
  const want = {
    'src/top.vhd': ['vhdl', 'VHDL'], 'src/top.v': ['verilog', 'Verilog'], 'src/top.sv': ['verilog', 'Verilog'], 'pins.xdc': ['ucf', 'Implementation Constraints File'],
    'uno/blink.ino': ['srcIno', 'Arduino Sketch'], 'pic/main.c': ['srcC', 'C Source'], 'uno/m.cpp': ['srcCpp', 'C++ Source'], 'uno/m.cc': ['srcCpp', 'C++ Source'],
    'pic/io.h': ['srcH', 'C Header'], 'pic/lcd.s': ['srcAsm', 'Assembly'], 'uno/fast.S': ['srcAsm', 'Assembly'], 'uno/blink.asm': ['srcAsm', 'Assembly'],
    'ps/ocm.ld': ['srcLd', 'Linker Script'], 'pico/main.py': ['srcPy', 'Python Program'], 'pic/fw.hex': ['srcHex', 'Firmware (Intel HEX)'],
    'src/rom.mem': ['srcMem', 'Memory Initialization File (.mem)'], 'pico/settings.toml': ['srcData', 'Settings File'], 'pico/t.csv': ['srcData', 'Data File'],
    'notes.md': ['file', 'File'], '': ['file', 'File'],
  };
  for (const [p, [icon, tip]] of Object.entries(want)) assert.deepEqual(fileKind(p), { icon, tip }, p);
  assert.deepEqual(fileKind('src/rom.hex', { memory: true }), { icon: 'srcHex', tip: 'Memory Image' });   // (an FPGA's memory image)
  assert.deepEqual(fileKind(null), { icon: 'file', tip: 'File' });
});
