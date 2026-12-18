// check_syntax of one C or C++ source (#6130, server/mcp-check-file.js), as the interface's Check Syntax of that file: a
// PIC24's XC16 program with <xc.h> (#6127), an Arduino's sketch (#6128) and a Zynq PS program (#6129) checked as their
// processor's C, with no error and no warning, never by Silinx HLS; a processor's C's error and warning said; an FPGA's C
// by Silinx HLS as before (its top function; <xc.h> refused); an HDL file or a missing one refused; an AVR's and a PIC24's
// assembly program by its assembler (#6465), an Arduino's .S refused; an FPGA's C's HDL errors, the simulation's C the
// DPI's (#8865).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-check-file-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const PIC = '#include <xc.h>\n#include <libpic30.h>\n#include "lcd.h"\n'
  + 'void __attribute__((interrupt, no_auto_psv)) _T1Interrupt(void) { IFS0bits.T1IF = 0; LATAbits.LATA0 ^= 1; }\n'
  + 'int main(void) { TRISA = 0; T1CON = 0x8030; IEC0bits.T1IE = 1; while (1) { } }\n';

test('#6127 check_syntax of a PIC24\'s C with <xc.h>: XC16\'s C, no error, no warning; its errors and warnings said', async () => {
  await ok('new_project_from_example', { name: 'pic', example: 'blinky-pic24' });
  await ok('write_file', { project: 'pic', path: 'pic/main.c', text: PIC });
  await ok('write_file', { project: 'pic', path: 'pic/lcd.h', text: '#ifndef LCD_H\n#define LCD_H\nvoid lcd_init(void);\n#endif\n' });
  const r = await ok('check_syntax', { project: 'pic', file: 'pic/main.c' });
  assert.deepEqual(r.text.split('\n'), ['Analyzing XC16 C file "pic/main.c"', 'Process "Check Syntax" of pic/main.c completed successfully']);
  assert.deepEqual([r.data.checker, r.data.ok, r.data.errors, r.data.warnings], ['XC16 C', true, [], []]);
  assert.deepEqual(r.data.messages.map(m => m.text), ['Process "Check Syntax" of pic/main.c completed successfully']);
  const h = await ok('check_syntax', { project: 'pic', file: 'pic/lcd.h' });
  assert.deepEqual(h.text.split('\n'), ['Analyzing XC16 C file "pic/lcd.h"', 'Process "Check Syntax" of pic/lcd.h completed successfully']);
  await ok('write_file', { project: 'pic', path: 'pic/bad.c', text: '#include <dsp.h>\nint main(void) { while (1) { }\n' });
  const b = await ok('check_syntax', { project: 'pic', file: 'pic/bad.c' });
  assert.deepEqual(b.text.split('\n'), ['Analyzing XC16 C file "pic/bad.c"',
    'WARNING:SilinxC - "pic/bad.c" Line 1: the header \'dsp.h\' is not one of XC16\'s that Silinx knows: Build says whether XC16 has it',
    'ERROR:SilinxC - "pic/bad.c" Line 2: the \'{\' is not closed',
    'Process "Check Syntax" of pic/bad.c failed (1 error(s), 1 warning(s))']);
  assert.deepEqual([b.data.ok, b.data.errors.map(d => [d.line, d.col]), b.data.warnings.map(d => [d.line, d.col])], [false, [[2, 16]], [[1, 1]]]);
});

test('#6128 an Arduino\'s sketch, #6129 a Zynq PS program: their processor\'s C, no error, no warning', async () => {
  await ok('new_project_from_example', { name: 'avr', example: 'uart-avr' });
  await ok('write_file', { project: 'avr', path: 'uno/blink.ino', text: '#include <Arduino.h>\n#include <avr/io.h>\nvoid setup() { pinMode(13, OUTPUT); }\nvoid loop() { digitalWrite(13, !digitalRead(13)); delay(500); }\n' });
  const a = await ok('check_syntax', { project: 'avr', file: 'uno/blink.ino' });
  assert.deepEqual(a.text.split('\n'), ['Analyzing Arduino C/C++ file "uno/blink.ino"', 'Process "Check Syntax" of uno/blink.ino completed successfully']);
  await ok('new_project_from_example', { name: 'zynq', example: 'uart-zynq' });
  const z = await ok('check_syntax', { project: 'zynq', file: 'zybo/ps/main.c' });
  assert.deepEqual(z.text.split('\n'), ['Analyzing Zynq PS C file "zybo/ps/main.c"', 'Process "Check Syntax" of zybo/ps/main.c completed successfully']);
  assert.deepEqual([z.data.errors, z.data.warnings], [[], []]);
});

test('#6130 an FPGA\'s C by Silinx HLS as before: its top function, <xc.h> refused; an HDL file and a missing one refused', async () => {
  await ok('new_project_from_example', { name: 'hls', example: 'isqrt-fpga' });
  const r = await ok('check_syntax', { project: 'hls', file: 'basys2/src/isqrt.c' });
  assert.deepEqual(r.text.split('\n'), ['Analyzing Silinx HLS file "basys2/src/isqrt.c"', 'Top function: isqrt', 'Process "Check Syntax" of basys2/src/isqrt.c completed successfully']);
  assert.equal(r.data.checker, 'Silinx HLS');
  await ok('write_file', { project: 'hls', path: 'basys2/src/pic.c', text: '#include <xc.h>\nint f(int a) { return a; }\n' });
  const x = await ok('check_syntax', { project: 'hls', file: 'basys2/src/pic.c' });
  assert.deepEqual([x.data.ok, x.data.errors.map(d => d.message), x.data.warnings], [false, ["the header 'xc.h' is not one of Silinx HLS's (ap_int.h, ap_fixed.h, stdint.h, stdbool.h, stdio.h, stdlib.h, string.h, math.h, stddef.h, limits.h, assert.h)"], []]);
  const v = await call('check_syntax', { project: 'hls', file: 'basys2/src/isqrt_top.vhd' });
  assert.equal(v.isError, true);
  assert.match(v.text, /file: a C or C\+\+ source .*not 'basys2\/src\/isqrt_top\.vhd'; the HDL is checked with its design/);
  const m = await call('check_syntax', { project: 'hls', file: 'basys2/src/none.c' });
  assert.deepEqual([m.isError, /no file 'basys2\/src\/none\.c' in the project 'hls'/.test(m.text)], [true, true]);
});

// (#8865) Check Syntax of an FPGA's C says what its HDL's making refuses, as the Design pane's and the flows' HLS; the
// simulation's C (a test bench's, the DPI's) is no HLS source: checked as the DPI's C, no HLS error
const CALLS_SV = 'int ref_of(int a);\nint expect_of(int a) { return ref_of(a) * 10; }\n';
test('#8865 check_syntax of an FPGA\'s C: its HDL\'s errors too (a function declared, never defined); the simulation\'s C the DPI\'s', async () => {
  await ok('new_project_from_example', { name: 'hlsdef', example: 'isqrt-fpga' });
  await ok('write_file', { project: 'hlsdef', path: 'basys2/src/model.c', text: CALLS_SV });
  const d = await ok('check_syntax', { project: 'hlsdef', file: 'basys2/src/model.c' });
  assert.deepEqual(d.text.split('\n'), ['Analyzing Silinx HLS file "basys2/src/model.c"', 'Top function: expect_of',
    'ERROR:SilinxC - "basys2/src/model.c" Line 2: \'ref_of\' is declared but not defined',
    'Process "Check Syntax" of basys2/src/model.c failed (1 error(s), 0 warning(s))']);
  assert.deepEqual([d.data.checker, d.data.ok, d.data.errors.map(e => [e.line, e.col, e.message]), d.data.warnings], ['Silinx HLS', false, [[2, 31, "'ref_of' is declared but not defined"]], []]);
  // (the same message as the HDL's: the hls tool's generated HDL refuses it)
  const g = await call('hls', { project: 'hlsdef', path: 'basys2/src/model.c', action: 'generated' });
  assert.deepEqual([g.isError, g.text], [true, "hls: basys2/src/model.c: line 2: 'ref_of' is declared but not defined"]);
  // (the simulation's C, a test bench's: the DPI's, its SystemVerilog function declared only; svdpi.h's types known)
  await ok('write_file', { project: 'hlsdef', path: 'basys2/sim/model.c', text: CALLS_SV });
  const s = await ok('check_syntax', { project: 'hlsdef', file: 'basys2/sim/model.c' });
  assert.deepEqual(s.text.split('\n'), ['Analyzing DPI C file "basys2/sim/model.c"', 'Process "Check Syntax" of basys2/sim/model.c completed successfully']);
  assert.deepEqual([s.data.checker, s.data.ok, s.data.errors, s.data.warnings], ['DPI C', true, [], []]);
  await ok('write_file', { project: 'hlsdef', path: 'basys2/sim/vec.c', text: '#include "svdpi.h"\nvoid swap(const svBitVecVal *x, svBitVecVal *y) { y[0] = x[1]; y[1] = x[0]; }\nint bad(int a) { return b; }\n' });
  const v = await ok('check_syntax', { project: 'hlsdef', file: 'basys2/sim/vec.c' });
  assert.deepEqual(v.text.split('\n'), ['Analyzing DPI C file "basys2/sim/vec.c"', 'ERROR:SilinxC - "basys2/sim/vec.c" Line 3: \'b\' is not declared',
    'Process "Check Syntax" of basys2/sim/vec.c failed (1 error(s), 0 warning(s))']);
});

test('#6465 check_syntax of an AVR\'s and a PIC24\'s assembly program: their assembler\'s, clean; its errors and warning said', async () => {
  await ok('new_project_from_example', { name: 'avrasm', example: 'uart-avr' });
  const a = await ok('check_syntax', { project: 'avrasm', file: 'uno/hello.asm' });
  assert.deepEqual([a.data.checker, a.data.ok, a.data.errors, a.data.warnings], ['AVR assembly', true, [], []]);
  assert.deepEqual(a.text.split('\n'), ['Analyzing AVR assembly file "uno/hello.asm"', 'Process "Check Syntax" of uno/hello.asm completed successfully']);
  await ok('write_file', { project: 'avrasm', path: 'uno/bad.asm', text: 'reset:\n  rjmp nowhere\n  .db 1, 2, 3\n' });
  const b = await ok('check_syntax', { project: 'avrasm', file: 'uno/bad.asm' });
  assert.deepEqual(b.text.split('\n'), ['Analyzing AVR assembly file "uno/bad.asm"',
    'ERROR:SilinxAsm - "uno/bad.asm" Line 2: unknown name: nowhere',
    'WARNING:SilinxAsm - "uno/bad.asm" Line 3: .db with an odd number of bytes (3): a 0 byte is added to fill its last word',
    'Process "Check Syntax" of uno/bad.asm failed (1 error(s), 1 warning(s))']);
  await ok('new_project_from_example', { name: 'picasm', example: 'blinky-pic24' });
  // (an assembly program: the blinky example's, as it was until #7898 made it C)
  await ok('write_file', { project: 'picasm', path: 'pic/blinky.asm', text: fs.readFileSync(new URL('fixtures/pic24-asm/blinky.asm', import.meta.url), 'utf8') });
  for (const f of ['blinky.c', 'explorer.c', 'explorer.h']) await ok('delete_file', { project: 'picasm', path: `pic/${f}` });
  const p = await ok('check_syntax', { project: 'picasm', file: 'pic/blinky.asm' });
  assert.deepEqual([p.data.checker, p.data.ok, p.data.errors, p.data.warnings], ['PIC24 assembly', true, [], []]);
  await ok('write_file', { project: 'picasm', path: 'pic/bad.s', text: '__reset:\n    frob W1\n' });
  const q = await ok('check_syntax', { project: 'picasm', file: 'pic/bad.s' });
  assert.deepEqual([q.data.ok, q.data.errors.length, q.data.warnings.map(d => d.message)], [false, 1, ['__reset is not .global: XC16\'s linker would not see the entry']]);
  assert.match(q.data.errors[0].message, /^no instruction FROB/);
  // (an Arduino's .S is avr-gcc's: not one Silinx checks)
  await ok('write_file', { project: 'avrasm', path: 'uno/isr.S', text: '.global x\n' });
  const s = await call('check_syntax', { project: 'avrasm', file: 'uno/isr.S' });
  assert.equal(s.isError, true);
  assert.match(s.text, /an AVR's or a PIC24's assembly program, a Python program, or a JSON or TOML file, not 'uno\/isr\.S'/);
});

test('#6475 check_syntax of a JSON and a TOML file: their errors and warnings said; a constraints file is check_constraints\'s', async () => {
  await ok('new_project_from_example', { name: 'data', example: 'blinky' });
  await ok('write_file', { project: 'data', path: 'cfg/data.json', text: '{\n  "a": 1,\n  "a": 2,\n}\n' });
  const j = await ok('check_syntax', { project: 'data', file: 'cfg/data.json' });
  assert.deepEqual(j.text.split('\n'), ['Analyzing JSON file "cfg/data.json"',
    'ERROR:SilinxData - "cfg/data.json" Line 4: a \',\' before \'}\': JSON has no trailing comma',
    'WARNING:SilinxData - "cfg/data.json" Line 3: the key \'a\' set twice (first at line 2): the last one is read',
    'Process "Check Syntax" of cfg/data.json failed (1 error(s), 1 warning(s))']);
  assert.equal(j.data.checker, 'JSON');
  await ok('write_file', { project: 'data', path: 'cfg/settings.toml', text: 'CIRCUITPY_WEB_API_PORT = 80\n' });
  const t = await ok('check_syntax', { project: 'data', file: 'cfg/settings.toml' });
  assert.deepEqual([t.data.checker, t.data.ok, t.data.errors, t.data.warnings], ['TOML', true, [], []]);
  assert.deepEqual(t.text.split('\n'), ['Analyzing TOML file "cfg/settings.toml"', 'Process "Check Syntax" of cfg/settings.toml completed successfully']);
  const u = await call('check_syntax', { project: 'data', file: 'src/blinky.ucf' });
  assert.equal(u.isError, true);
  assert.match(u.text, /or a JSON or TOML file, not 'src\/blinky\.ucf'/);
});

test('#6479 check_syntax of a Python program: MicroPython\'s compiler, clean; its error with its hint', async () => {
  await ok('new_project_from_example', { name: 'py', example: 'blinky-pico' });
  const c = await ok('check_syntax', { project: 'py', file: 'pico/main.py' });
  assert.deepEqual([c.data.checker, c.data.ok, c.data.errors, c.data.warnings], ['Python', true, [], []]);
  assert.deepEqual(c.text.split('\n'), ['Analyzing Python file "pico/main.py"', 'Process "Check Syntax" of pico/main.py completed successfully']);
  await ok('write_file', { project: 'py', path: 'pico/bad.py', text: 'from machine import Pin\nwhile True\n    pass\n' });
  const b = await ok('check_syntax', { project: 'py', file: 'pico/bad.py' });
  assert.deepEqual(b.text.split('\n'), ['Analyzing Python file "pico/bad.py"',
    'ERROR:MicroPython - "pico/bad.py" Line 2: SyntaxError: invalid syntax (a \':\' missing at the end of the line?)',
    'Process "Check Syntax" of pico/bad.py failed (1 error(s), 0 warning(s))']);
});
