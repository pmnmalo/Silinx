// Unit tests (#5873): the sources each kind of device takes (core/source-types.js), New Source's and Import Source's in
// the interface and the MCP server's: the table, a node's kind of device, the refusals' words, where a System's new
// source goes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEVICE_SOURCES, DEVICE_IMPORTS, deviceKind, deviceOf, sourceTypesOf, importsOf, importAcceptOf, sourceTypeRefusal, importRefusal, noSourcesText, devicePlace, sourceExtOf } from '../core/source-types.js';
import { firmwareSources } from '../core/avr-compile.js';
import { findBoard } from '../core/devices.js';
import { SOURCE_KINDS, sourceText } from '../core/new-source-text.js';
import { MCU_BOARDS } from '../core/bench-doc.js';
import * as DEVICE_VIEWS_MODULE from '../core/source-types.js';

const WIZARDS = ['clock_manager', 'block_memory', 'xadc'];   // (their own tools in the MCP server: New Source's Wizard >)

test('the table: every kind of device, every type a source New Source makes (or a wizard of an FPGA), no constraints file', () => {
  assert.deepEqual(Object.keys(DEVICE_SOURCES), ['fpga', 'design', 'bench', 'library', 'avr', 'pic24', 'dspic33', 'pic32', 'pic16', 'rp2040', 'esp32', 'esp32c3', 'rp2350', 'nrf52', 'nrf52840', 'stm32', 'ra4m1', 'msp430']);   // (the bench's, #7427; the Library's, #7428)
  assert.deepEqual(Object.keys(DEVICE_IMPORTS), Object.keys(DEVICE_SOURCES));
  for (const [kind, types] of Object.entries(DEVICE_SOURCES)) {
    assert.equal(new Set(types).size, types.length, kind);
    for (const t of types) assert.ok(SOURCE_KINDS.includes(t) || (kind === 'fpga' && WIZARDS.includes(t)), `${kind}: ${t}`);
    assert.ok(!types.includes('constraints'), kind);
  }
  assert.deepEqual(DEVICE_SOURCES.design, DEVICE_SOURCES.bench);   // (a project with no device: the bench's, its HDL too, #7892)
  assert.deepEqual(DEVICE_SOURCES.avr, ['sketch', 'c_source', 'cpp_source', 'assembly', 'fsm', 'asm', 'petri', 'boolean']);
  // (a Pico's C too, #9231)
  assert.deepEqual(DEVICE_SOURCES.rp2040, ['python', 'c_source', 'c_header', 'assembly', 'fsm', 'asm', 'petri', 'boolean']);
  assert.deepEqual(DEVICE_SOURCES.esp32c3, DEVICE_SOURCES.rp2040);   // (its C too, #9232)
  assert.deepEqual(DEVICE_SOURCES.esp32, ['python', 'fsm', 'asm', 'petri', 'boolean']);
  assert.deepEqual(DEVICE_SOURCES.rp2350, DEVICE_SOURCES.esp32);   // (a Pico 2's, #6644)
  // (a micro:bit's, #6646: its program only, no drawing generates its microbit's MicroPython)
  assert.deepEqual(DEVICE_SOURCES.nrf52, ['python']);
  assert.deepEqual(DEVICE_SOURCES.nrf52840, ['python']);
  // (an STM32 board's, #6647, and an MSP430 LaunchPad's, #6648: C, headers, assembly, and their drawings, #7842)
  assert.deepEqual(DEVICE_SOURCES.stm32, ['c_source', 'c_header', 'assembly', 'fsm', 'asm', 'petri', 'boolean']);
  assert.deepEqual(DEVICE_SOURCES.msp430, DEVICE_SOURCES.stm32);
  assert.deepEqual(DEVICE_SOURCES.ra4m1, ['c_source', 'c_header', 'assembly']);   // (an Uno R4's, #10124: no drawing generates its C yet)
  // (#6093: a PIC24's C, assembly and headers, XC16's, and its drawings)
  assert.deepEqual(DEVICE_SOURCES.pic24, ['c_source', 'assembly', 'c_header', 'fsm', 'asm', 'petri', 'boolean']);
  assert.deepEqual(DEVICE_SOURCES.dspic33, ['c_source', 'c_header', 'fsm', 'asm', 'petri', 'boolean']);   // (its drawings, #11169)
  assert.deepEqual(DEVICE_SOURCES.pic32, DEVICE_SOURCES.dspic33);   // (#12185)
  // (an FPGA: no microcontroller's program; a microcontroller: no HDL, no schematic, no HLS)
  for (const t of ['sketch', 'c_source', 'cpp_source', 'assembly', 'python']) assert.ok(!DEVICE_SOURCES.fpga.includes(t), t);
  for (const k of ['avr', 'rp2040', 'esp32', 'esp32c3', 'rp2350', 'nrf52', 'nrf52840', 'pic24', 'dspic33', 'pic32', 'pic16', 'ra4m1', 'stm32', 'msp430']) for (const t of ['module', 'test_bench', 'schematic', 'circuit', 'c', 'cpp']) assert.ok(!DEVICE_SOURCES[k].includes(t), `${k}: ${t}`);
  assert.deepEqual(sourceTypesOf('nope'), []);
  assert.deepEqual(sourceTypesOf(null), []);
  assert.deepEqual(sourceTypesOf('__proto__'), []);
});

test('deviceKind: an FPGA, a design, each microcontroller board by its architecture, an ESP32-C3\'s by its chip (#9232); none for a terminal, a circuit, an unknown board', () => {
  assert.equal(deviceKind({ kind: 'fpga' }), 'fpga');
  assert.equal(deviceKind({ kind: 'design' }), 'design');
  const want = { 'arduino-uno': 'avr', 'arduino-nano': 'avr', 'arduino-pro-mini': 'avr', 'arduino-pro-mini-3v3': 'avr', 'arduino-mega': 'avr', 'arduino-leonardo': 'avr', 'pro-micro': 'avr', 'pro-micro-3v3': 'avr', 'uno-r4-minima': 'ra4m1', 'uno-r4-wifi': 'ra4m1', 'explorer-1632': 'pic24', 'explorer-1632-dspic33': 'dspic33', 'explorer-1632-pic32': 'pic32', picdem2plus: 'pic16', picdem4: 'pic16', pico: 'rp2040', 'pico-w': 'rp2040', pico2: 'rp2350', 'pico2-w': 'rp2350', 'esp32-devkitc': 'esp32', 'esp32-devkit-v1': 'esp32', 'esp32-c3-devkitm': 'esp32c3', 'esp32-s3-devkitc': 'esp32', 'xiao-esp32c3': 'esp32c3', 'xiao-esp32s3': 'esp32', 'esp32c3-supermini': 'esp32c3', 'nano-esp32': 'esp32', 'd1-mini': 'esp32', 'nodemcu-v1': 'esp32', 'microbit-v2': 'nrf52', 'nano-33-ble': 'nrf52840', 'nucleo-f401re': 'stm32', 'nucleo-f446re': 'stm32', bluepill: 'stm32', blackpill: 'stm32', 'msp-exp430g2et': 'msp430', 'msp-exp430fr2433': 'msp430' };
  assert.deepEqual(Object.fromEntries(MCU_BOARDS.map(b => [b.id, deviceKind({ kind: 'mcu', board: b.id })])), want);
  for (const n of [{ kind: 'terminal' }, { kind: 'circuit' }, { kind: 'broker' }, { kind: 'mcu', board: 'nope' }, { kind: 'mcu' }, null, undefined]) assert.equal(deviceKind(n), null);
});

test('Import Source: the files of each kind of device, its accept; a constraints file still an FPGA\'s', () => {
  assert.equal(importAcceptOf('fpga'), '.v,.sv,.vh,.vhd,.vhdl,.ucf,.pcf,.lpf,.cst,.ccf,.xdc,.qsf,.pdc,.mem,.hex,.c,.cpp,.h,.hpp,.json');
  assert.equal(importAcceptOf('design'), '.v,.sv,.vh,.vhd,.vhdl,.mem,.hex,.c,.cpp,.h,.hpp,.json');   // (its HDL the bench's, #7892; HLS's C and memory files, #8132)
  assert.equal(importAcceptOf('avr'), '.ino,.c,.cc,.cpp,.cxx,.h,.hh,.hpp,.S,.asm,.hex,.json');
  assert.equal(importAcceptOf('rp2040'), '.py,.toml,.txt,.csv,.c,.h,.s,.S,.hex,.json');   // (its C too, #9231)
  assert.equal(importAcceptOf('esp32'), '.py,.toml,.txt,.csv,.json');   // (#6112)
  assert.equal(importAcceptOf('esp32c3'), '.py,.toml,.txt,.csv,.c,.h,.s,.S,.hex,.json');   // (#9232)
  assert.equal(importAcceptOf('rp2350'), '.py,.toml,.txt,.csv,.json');   // (#6644)
  assert.equal(importAcceptOf('nrf52'), '.py,.txt,.csv');   // (#6646)
  assert.equal(importAcceptOf('nrf52840'), '.py,.txt,.csv');   // (#10124)
  assert.equal(importAcceptOf('stm32'), '.c,.h,.s,.S,.hex,.json');   // (#6647; its drawings, #7842)
  assert.equal(importAcceptOf('msp430'), '.c,.h,.s,.S,.hex,.json');
  assert.equal(importAcceptOf('pic24'), '.c,.h,.s,.asm,.hex,.json');
  assert.equal(importAcceptOf('dspic33'), '.c,.h,.hex,.json');   // (#11169)
  assert.equal(importAcceptOf('pic32'), '.c,.h,.hex,.json');   // (#12185)
  assert.deepEqual(importsOf('terminal'), []);
  for (const f of ['a.v', 'A.VHD', 'a.vhdl', 'pins.ucf', 'pins.XDC', 'rom.mem', 'a.fsm.json']) assert.equal(importRefusal('fpga', f), null, f);
  for (const f of ['blink.ino', 'x.c', 'x.H', 'b.asm', 'fw.hex', 'a.fsm.json']) assert.equal(importRefusal('avr', f), null, f);
  assert.equal(importRefusal('fpga', 'main.py'), 'main.py: not a file of an FPGA (.v, .sv, .vh, .vhd, .vhdl, .ucf, .pcf, .lpf, .cst, .ccf, .xdc, .qsf, .pdc, .mem, .hex, .c, .cpp, .h, .hpp, .json)');
  assert.equal(importRefusal('rp2040', 'top.vhd'), 'top.vhd: not a file of an RP2040 (Pico) (.py, .toml, .txt, .csv, .c, .h, .s, .S, .hex, .json)');
  assert.equal(importRefusal('esp32c3', 'top.vhd'), 'top.vhd: not a file of an ESP32-C3 (.py, .toml, .txt, .csv, .c, .h, .s, .S, .hex, .json)');
  assert.equal(importRefusal('design', 'top.vhd'), null);   // (#7892)
  assert.equal(importRefusal('design', 'top.ucf'), 'top.ucf: not a file of the bench (.v, .sv, .vh, .vhd, .vhdl, .mem, .hex, .c, .cpp, .h, .hpp, .json)');
  for (const f of ['f.c', 'f.cpp', 'f.h', 'rom.mem']) for (const k of ['design', 'bench']) assert.equal(importRefusal(k, f), null, `${k} ${f}`);   // (#8132 regression: refused before)
  for (const f of ['main.c', 'io.h', 'lcd.s', 'lcd_uart.asm', 'fw.hex', 'a.fsm.json']) assert.equal(importRefusal('pic24', f), null, f);
  assert.equal(importRefusal('pic24', 'blink.ino'), 'blink.ino: not a file of a PIC24 (.c, .h, .s, .asm, .hex, .json)');
  assert.equal(importRefusal('terminal', 'x.c'), 'x.c: this device takes no source');
});

test('New Source\'s refusals; a PIC24\'s sources (#6093)', () => {
  assert.equal(sourceTypeRefusal('fpga', 'module', 'Module (HDL)'), null);
  assert.equal(sourceTypeRefusal('avr', 'module', 'Module (HDL)'), 'Module (HDL): not a source of an AVR (Arduino)');
  assert.equal(sourceTypeRefusal('esp32', 'sketch', 'Arduino Sketch'), 'Arduino Sketch: not a source of an ESP32');
  // (Silinx HLS's C and C++, register maps and memory files the bench's, #8132: refused before; IP a device's)
  for (const t of ['c', 'cpp', 'regmap', 'mem']) for (const k of ['design', 'bench']) assert.equal(sourceTypeRefusal(k, t), null, `${k} ${t}`);
  assert.equal(sourceTypeRefusal('design', 'clock_manager'), 'clock_manager: not a source of the bench');
  assert.equal(noSourcesText('terminal'), 'This device takes no source.');
  assert.equal(sourceTypeRefusal('pic24', 'sketch', 'Arduino Sketch'), 'Arduino Sketch: not a source of a PIC24');
  assert.equal(sourceTypeRefusal('pic24', 'c_source', 'C Source'), null);
});

test('devicePlace: the node asked, else the first FPGA node, else the first with sources; a terminal never; its kind of device', () => {
  const sys = { nodes: [{ id: 'term', kind: 'terminal' }, { id: 'uno', kind: 'mcu', board: 'arduino-uno', lang: 'cpp' }, { id: 'f1', kind: 'fpga', lang: 'verilog' }, { id: 'pic', kind: 'mcu', board: 'explorer-1632' }] };
  assert.deepEqual(devicePlace(sys), { node: 'f1', location: 'f1/src', lang: 'verilog', kind: 'fpga', device: null });
  assert.deepEqual(devicePlace(sys, { id: 'uno' }), { node: 'uno', location: 'uno', lang: 'cpp', kind: 'avr', device: null });
  assert.deepEqual(devicePlace(sys, { id: 'f1', dir: 'sim' }), { node: 'f1', location: 'f1/sim', lang: 'verilog', kind: 'fpga', device: null });
  assert.equal(devicePlace(sys, { id: 'pic' }).kind, 'pic24');
  assert.equal(devicePlace(sys, { id: 'term' }).node, 'f1');
  // (a processor board's single device project: its one node)
  assert.deepEqual(devicePlace({ nodes: [{ id: 'pico', kind: 'mcu', board: 'pico', lang: 'micropython' }] }), { node: 'pico', location: 'pico', lang: 'micropython', kind: 'rp2040', device: null });
  // (an FPGA on a board: its board's device, #6096)
  assert.deepEqual(devicePlace({ nodes: [{ id: 'z', kind: 'fpga', board: 'zybo-z7', lang: 'vhdl' }] }).device, findBoard('zybo-z7').device);
  assert.equal(devicePlace({ nodes: [{ id: 't', kind: 'terminal' }] }), null);
  assert.equal(devicePlace(null), null);
});

test('#6093 a PIC24\'s new sources: its assembly a .s (xc16-as\'s), its main.c XC16\'s starter (JTAGEN off), another C a unit, a header; an AVR\'s as before', async () => {
  assert.deepEqual([sourceExtOf('pic24', 'assembly', '.asm'), sourceExtOf('avr', 'assembly', '.asm'), sourceExtOf('pic24', 'c_source', '.c'), sourceExtOf('fpga', 'module', null)], ['.s', '.asm', '.c', null]);
  const main = await sourceText('c_source', { file: 'main', device: 'pic24' });
  assert.match(main, /^\/\/ main\.c: the PIC24's program \(XC16\)\.\n#include <xc\.h>\n\n#pragma config JTAGEN = OFF /);
  assert.match(main, /int main\(void\) \{[\s\S]*TRISA = 0xff00;/);
  assert.match(main, /\n#pragma config FWDTEN = OFF   \/\/ the watchdog off\n/);
  assert.equal(await sourceText('c_source', { file: 'util', device: 'pic24' }), '// util.c: a C source of the PIC24\'s program (XC16).\n#include <xc.h>\n');
  assert.equal(await sourceText('c_source', { file: 'main', device: 'avr' }), '// main.c: a C source of the program.\n');
  const s = await sourceText('assembly', { file: 'blink', device: 'pic24' });
  assert.match(s, /^; blink\.s: a PIC24 assembly program \(xc16-as\)\.\n    \.include "p24FJ1024GB610\.inc"\n    config __FWDT, FWDTEN_OFF   ; the watchdog off\n    \.global __reset\n    \.text\n__reset:\n/);
  assert.match(await sourceText('assembly', { file: 'blink' }), /avra/);
  assert.equal(await sourceText('c_header', { file: 'lcd-io', device: 'pic24' }), '// lcd-io.h: a C header of the program.\n#ifndef LCD_IO_H\n#define LCD_IO_H\n\n#endif\n');
});

test('#6096 an FPGA\'s constraints file: its device\'s family\'s format only, each family\'s; another one refused, the accept the same', () => {
  const want = { basys2: '.ucf', nexys3: '.ucf', icebreaker: '.pcf', ulx3s: '.lpf', tangnano9k: '.cst', 'gatemate-evb': '.ccf', basys3: '.xdc', 'zybo-z7': '.xdc', 'de10-lite': '.qsf', 'de0-cv': '.qsf' };
  const all = ['.ucf', '.pcf', '.lpf', '.cst', '.ccf', '.xdc', '.qsf'];
  for (const [board, ext] of Object.entries(want)) {
    const { device } = findBoard(board);
    assert.deepEqual(importsOf('fpga', device).filter(e => all.includes(e)), [ext], board);
    assert.equal(importAcceptOf('fpga', device), `.v,.sv,.vh,.vhd,.vhdl,${ext},.mem,.hex,.c,.cpp,.h,.hpp,.json`, board);
    assert.equal(importRefusal('fpga', `pins${ext}`, device), null, board);
    for (const other of all.filter(e => e !== ext)) assert.equal(importRefusal('fpga', `pins${other}`, device), `pins${other}: not a file of an FPGA (.v, .sv, .vh, .vhd, .vhdl, ${ext}, .mem, .hex, .c, .cpp, .h, .hpp, .json)`, `${board}: ${other}`);
  }
  // (a design project's, a microcontroller's: no constraints, the device not asked)
  assert.deepEqual(importsOf('avr', findBoard('basys2').device), importsOf('avr'));
  // a node's device: a single device project's node's own (silinx.json's), a System's FPGA node's board's (its variant's), none for the others
  assert.equal(deviceOf({ id: 'basys2', kind: 'fpga', board: 'basys2', device: findBoard('basys2').device }), findBoard('basys2').device);
  assert.deepEqual(deviceOf({ kind: 'fpga', board: 'icebreaker' }), findBoard('icebreaker').device);
  for (const n of [{ kind: 'fpga' }, { kind: 'fpga', board: 'nope' }, { kind: 'mcu', board: 'arduino-uno' }, null]) assert.equal(deviceOf(n), null);
});

test('#6094 #6095 #6097 Import Source takes what the device builds: a sketch\'s every source, CircuitPython\'s drive\'s files, HLS\'s C, SystemVerilog', () => {
  // an Arduino: every file arduino-cli compiles of a sketch's folder (firmwareSources), the .S in its case
  const sketch = ['a.ino', 'b.c', 'c.cc', 'd.cpp', 'e.cxx', 'f.h', 'g.hh', 'h.hpp', 'i.S'].map(f => `uno/${f}`);
  assert.deepEqual(firmwareSources(sketch, 'uno'), [...sketch].sort());
  for (const f of sketch) assert.equal(importRefusal('avr', f.split('/')[1]), null, f);
  assert.deepEqual(firmwareSources(['uno/x.s'], 'uno'), []);   // (gcc's .s not compiled: not imported)
  assert.equal(importRefusal('avr', 'x.s'), 'x.s: not a file of an AVR (Arduino) (.ino, .c, .cc, .cpp, .cxx, .h, .hh, .hpp, .S, .asm, .hex, .json)');
  // a Pico: CircuitPython's settings.toml and data files (MicroPython's too); an ESP32 its MicroPython's (#6112)
  for (const k of ['rp2040', 'esp32', 'esp32c3']) for (const f of ['settings.toml', 'notes.txt', 'table.csv', 'conf.json', 'lib.py']) assert.equal(importRefusal(k, f), null, `${k}: ${f}`);
  assert.equal(importRefusal('esp32', 'top.vhd'), 'top.vhd: not a file of an ESP32 (.py, .toml, .txt, .csv, .json)');
  // an FPGA: Silinx HLS's C and C++ and their headers, SystemVerilog and a Verilog header
  for (const f of ['f.c', 'f.cpp', 'f.h', 'f.hpp', 'top.sv', 'defs.vh']) assert.equal(importRefusal('fpga', f, findBoard('basys2').device), null, f);
  assert.equal(importRefusal('design', 'f.c'), null);   // (the bench's too, #8132)
});

test('#6157 deviceViews: an FPGA a drawing\'s gate-level schematic and its HDL, a design project its schematic and its HDL (#7892), a microcontroller and a node that is no device none', () => {
  const { deviceViews } = DEVICE_VIEWS_MODULE;
  assert.deepEqual(deviceViews('fpga'), { gates: true, hdl: true });
  assert.deepEqual(deviceViews('design'), { gates: true, hdl: true });
  for (const k of ['avr', 'rp2040', 'esp32', 'esp32c3', 'nrf52', 'pic24', 'stm32', null, undefined, 'nope', '__proto__']) assert.deepEqual(deviceViews(k), { gates: false, hdl: false }, String(k));
});

// #7427 (the two scopes' phase B): the bench's own modules, its node (bench: true) a kind of its own: HDL modules, their
// test benches and packages, drawings; no constraints, IP nor C (a device's); placed at the project's root, src/ and sim/
test('#7427 the bench\'s sources: its kind, its types and imports, its place at the root', () => {
  const bench = { id: 'bench', kind: 'circuit', circuit: 'bench.circ.json', bench: true };
  assert.equal(deviceKind(bench), 'bench');
  assert.deepEqual(sourceTypesOf('bench'), ['boolean', 'circuit', 'module', 'schematic', 'fsm', 'asm', 'petri', 'regmap', 'test_bench', 'mem', 'package', 'lab', 'c', 'cpp']);   // (HLS, register maps, memory files: #8132)
  assert.deepEqual(importsOf('bench'), ['.v', '.sv', '.vh', '.vhd', '.vhdl', '.mem', '.hex', '.c', '.cpp', '.h', '.hpp', '.json']);   // (no constraints file)
  assert.match(sourceTypeRefusal('bench', 'clock_manager', 'Clock Manager (DCM / PLL)'), /Clock Manager/);
  const sys = { nodes: [{ id: 'basys2', kind: 'fpga', board: 'basys2' }, bench] };
  assert.deepEqual(['src', 'sim'].map((dir) => devicePlace(sys, { id: 'bench', dir, preferred: 'verilog' })), [
    { node: 'bench', location: 'src', lang: 'verilog', kind: 'bench', device: null },
    { node: 'bench', location: 'sim', lang: 'verilog', kind: 'bench', device: null }]);
  // (another circuit node, a sub-circuit's: no sources of its own, as before)
  assert.equal(deviceKind({ id: 'c1', kind: 'circuit', circuit: 'c1/c1.circ.json' }), null);
  // (no node given: the device's, as before)
  assert.equal(devicePlace(sys, {}).node, 'basys2');
});
