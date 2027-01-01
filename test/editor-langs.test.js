// The text editor's languages (#6407, core/editor-langs.js): a file's language by its name, a processor's assembly by its
// node's processor; their names, comments and indentation; every text source a device takes has one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EDITOR_LANGS, editorLangOf, editorLangName } from '../core/editor-langs.js';
import { DEVICE_IMPORTS } from '../core/source-types.js';
import { CONSTRAINTS_EXTS } from '../packages/silinx-fpga/src/constraints-formats.js';

test('editorLangOf: the HDL, C and C++, sketches, Python, constraints, data files and Makefiles by their names', () => {
  const cases = {
    'src/top.vhd': 'vhdl', 'src/top.VHDL': 'vhdl', 'src/top.v': 'verilog', 'inc/defs.vh': 'verilog', 'src/top.sv': 'systemverilog',
    'top.ucf': 'ucf', 'hls/fir.c': 'c', 'uno/pins.h': 'c', 'hls/fir.cpp': 'cpp', 'a.cc': 'cpp', 'a.cxx': 'cpp', 'a.hpp': 'cpp', 'a.hh': 'cpp',
    'uno/blink.ino': 'arduino', 'pico/main.py': 'python', 'top.xdc': 'xdc', 'top.sdc': 'sdc', 'top.qsf': 'qsf', 'top.pcf': 'pcf',
    'top.lpf': 'lpf', 'top.cst': 'cst', 'top.ccf': 'ccf', 'pico/settings.toml': 'toml', 'data.json': 'json', 'pico/log.csv': 'csv',
    Makefile: 'makefile', 'fw/makefile': 'makefile', 'fw/GNUmakefile': 'makefile', 'fw/rules.mk': 'makefile',
    'README.txt': 'text', 'fw/blink.hex': 'text', 'mem/rom.mem': 'text', 'notes': 'text', '': 'text',
  };
  for (const [p, lang] of Object.entries(cases)) assert.equal(editorLangOf(p), lang, p);
  assert.equal(editorLangOf(undefined), 'text');
  assert.equal(editorLangOf(null), 'text');
});

test('editorLangOf: an assembly by its processor (an AVR\'s .asm and .S, a PIC24\'s, a Zynq PS\'s ARM\'s); none given, by its name', () => {
  assert.equal(editorLangOf('uno/blink.asm', { cpu: 'avr' }), 'asm-avr');
  assert.equal(editorLangOf('uno/isr.S', { cpu: 'avr' }), 'asm-avr-gnu');
  assert.equal(editorLangOf('uno/old.s', { cpu: 'avr' }), 'text');   // (a sketch's .s is not compiled, #6094)
  assert.equal(editorLangOf('pic/blink.s', { cpu: 'pic24' }), 'asm-pic24');
  assert.equal(editorLangOf('pic/blink.S', { cpu: 'pic24' }), 'asm-pic24');
  assert.equal(editorLangOf('pic/blink.asm', { cpu: 'pic24' }), 'asm-pic24');
  assert.equal(editorLangOf('ps/start.S', { cpu: 'ps' }), 'asm-arm');
  assert.equal(editorLangOf('ps/start.s', { cpu: 'ps' }), 'asm-arm');
  assert.equal(editorLangOf('ps/x.asm', { cpu: 'ps' }), 'text');
  assert.equal(editorLangOf('a.asm'), 'asm-avr');
  assert.equal(editorLangOf('a.S'), 'asm-avr-gnu');
  assert.equal(editorLangOf('a.s'), 'asm-pic24');
  // (a processor's C, sketch and Python as they are: their names say it)
  assert.equal(editorLangOf('uno/blink.ino', { cpu: 'avr' }), 'arduino');
  assert.equal(editorLangOf('pic/main.c', { cpu: 'pic24' }), 'c');
});

test('EDITOR_LANGS: each language its name, its comments, its indentation; editorLangName', () => {
  for (const [id, l] of Object.entries(EDITOR_LANGS)) {
    assert.equal(typeof l.name, 'string', id);
    assert.ok(l.name.length > 0, id);
    assert.ok(l.line === null || (typeof l.line === 'string' && l.line.length > 0), id);
    assert.ok(l.block === null || (Array.isArray(l.block) && l.block.length === 2), id);
    assert.ok(Number.isInteger(l.indent) && l.indent > 0, id);
  }
  assert.deepEqual(Object.fromEntries(['vhdl', 'verilog', 'asm-avr', 'asm-arm', 'asm-mips', 'python', 'cst', 'json'].map((k) => [k, EDITOR_LANGS[k].line])),
    { vhdl: '--', verilog: '//', 'asm-avr': ';', 'asm-arm': '@', 'asm-mips': '#', python: '#', cst: '//', json: null });
  assert.equal(EDITOR_LANGS.python.indent, 4);
  assert.equal(EDITOR_LANGS.c.indent, 2);
  assert.equal(editorLangName('arduino'), 'Arduino');
  assert.equal(editorLangName('asm-pic24'), 'PIC24 Assembly');
  assert.equal(editorLangName('systemverilog'), 'SystemVerilog');
  assert.equal(editorLangName('nope'), 'Text');
  assert.equal(editorLangName('constructor'), 'Text');   // (not an object's own property)
  assert.equal(editorLangName(undefined), 'Text');
});

test('every text source a device takes (Import Source\'s ends) and every family\'s constraints file has a language', () => {
  // (not text: a firmware's .hex and a memory image's .mem; CircuitPython's .txt is plain text)
  const PLAIN = new Set(['.hex', '.mem', '.txt']);
  const ends = new Set([...Object.values(DEVICE_IMPORTS).flat(), ...CONSTRAINTS_EXTS.map((e) => (e.startsWith('.') ? e : `.${e}`))]);
  assert.ok(ends.size >= 25, [...ends].join(' '));
  for (const end of ends) {
    if (PLAIN.has(end)) { assert.equal(editorLangOf(`f${end}`), 'text', end); continue; }
    assert.notEqual(editorLangOf(`f${end}`), 'text', end);
  }
});
