// A processor's C and C++ (#6127, #6128, #6129, core/cpu-c.js): which processor a project's source is for, on the
// examples' projects (a PIC24's single device project, an Arduino's and a Zynq's System, an FPGA project), and its Check Syntax:
// a PIC24's XC16 program with <xc.h>, its SFRs and its interrupt's attribute, an Arduino's sketch, a Zynq PS program,
// clean (no warning); Silinx HLS's messages never; its errors (brackets, comments, strings, the preprocessor) and its
// warnings (a header it does not know) exactly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { checkCpuC, cpuC, cpuOfSources, isCpuSource } from '../core/cpu-c.js';
import { checkC } from '../core/c-check.js';
import { benchFileOf } from '../core/bench-doc.js';
import { withBenchDevices } from '../core/bench-shape.js';

const ex = (d) => new URL(`../examples/${d}/`, import.meta.url);
function cpuOfExample(d) {
  const pj = JSON.parse(fs.readFileSync(new URL('silinx.json', ex(d)), 'utf8'));
  // (its System its bench's, #6477)
  const sys = benchFileOf(fs.readdirSync(ex(d), { recursive: true }).map((f) => String(f).split(path.sep).join('/')));
  const texts = sys ? { [sys]: fs.readFileSync(new URL(sys, ex(d)), 'utf8') } : {};
  // (read with its bench, as the project is opened, #7925: what its bench holds, no type of project read)
  return cpuOfSources(withBenchDevices(pj, texts[sys]), { files: sys ? [sys] : [], texts });
}
const msgs = (r) => r.diagnostics.map((d) => [d.line, d.col, d.severity, d.message]);

const PIC = `#include <xc.h>
#include <libpic30.h>
#include <p24FJ1024GB610.h>
#include <stdint.h>
#include "lcd.h"
#pragma config FWDTEN = OFF
#define FCY 16000000UL
/* Timer 1's interrupt: LED D3 */
void __attribute__((interrupt, no_auto_psv)) _T1Interrupt(void) {
  IFS0bits.T1IF = 0;
  LATAbits.LATA0 ^= 1;
}
int main(void) {
  volatile uint16_t *p = &LATA;
  TRISA = 0x0000;
  T1CON = 0x8030; PR1 = 0xFFFF; IEC0bits.T1IE = 1;
  while (1) { *p |= 'a'; __delay_ms(10); }
}
`;

test('#6127 which processor a source is for: a PIC24\'s, an Arduino\'s, a Zynq PS program\'s, an FPGA\'s none', () => {
  assert.equal(cpuOfExample('blinky-pic24')('pic/main.c'), 'pic24');
  assert.equal(cpuOfExample('blinky-pic24')('pic/lcd.h'), 'pic24');
  assert.equal(cpuOfExample('uart-avr')('uno/sketch.ino'), 'avr');
  assert.equal(cpuOfExample('uart-avr')('uno/util.cpp'), 'avr');
  assert.equal(cpuOfExample('uart-avr')('fpga/top.c'), null);   // (the System's FPGA's: Silinx HLS's)
  assert.equal(cpuOfExample('uart-zynq')('zybo/ps/main.c'), 'ps');
  assert.equal(cpuOfExample('isqrt-fpga')('src/isqrt.c'), null);
  assert.equal(cpuOfExample('isqrt-fpga')('ps/main.c'), null);   // (no Zynq: no PS)
  assert.deepEqual(['a.c', 'a.cpp', 'a.ino', 'a.h', 'a.hpp', 'a.cc', 'a.cxx', 'a.hh', 'a.v', 'a.py', 'a.s'].map(isCpuSource),
    [true, true, true, true, true, true, true, true, false, false, false]);
  assert.deepEqual(['pic24', 'avr', 'ps', 'rp2040', 'esp32c3', 'esp32'].map((c) => cpuC(c).name), ['XC16 C', 'Arduino C/C++', 'Zynq PS C', 'Raspberry Pi Pico C', 'ESP32-C3 C', 'Arduino C/C++']);
});

test('#9232 an ESP32-C3\'s C: its processor by its chip, its headers known, the Pico\'s registers\' not; its .py its own too', () => {
  const bench = JSON.stringify({ format: 'silinx-circuit', version: 1, parts: [{ id: 'U1', type: 'esp32-c3-devkitm', x: 0, y: 0, label: 'c3', lang: 'c' }], wires: [] });
  const cpu = cpuOfSources(withBenchDevices({ name: 'p', files: [] }, bench), { files: ['bench.circ.json', 'c3/main.c', 'c3/main.py'], texts: { 'bench.circ.json': bench } });
  assert.deepEqual([cpu('c3/main.c'), cpu('c3/main.py')], ['esp32c3', 'esp32c3']);
  const c = (h) => msgs(checkCpuC(`#include <${h}>\nint main(void) { return 0; }\n`, 'c3/main.c', 'esp32c3', { files: ['c3/main.c'] }));
  for (const h of ['silinx.h', 'pico.h', 'esp32c3.h', 'stdint.h']) assert.deepEqual(c(h), [], h);
  assert.equal(c('rp2040.h').length, 1);
});

test('#6127 a PIC24\'s XC16 program with <xc.h>, its SFRs and its interrupt: no error, no warning; Silinx HLS refused it', () => {
  assert.deepEqual(msgs(checkCpuC(PIC, 'pic/main.c', 'pic24', { files: ['pic/main.c', 'pic/lcd.h'] })), []);
  // (as before, HLS's checks of it: the header xc.h not HLS's, the message of the issue)
  assert.ok(checkC(PIC, 'pic/main.c').diagnostics.some((d) => /^the header 'xc.h' is not one of Silinx HLS's/.test(d.message)));
});

test('#6128 an Arduino\'s sketch and C++ with its headers; #6129 a Zynq PS program: no error, no warning', () => {
  const ino = '#include <Arduino.h>\n#include <avr/io.h>\n#include <avr/interrupt.h>\n#include <util/delay.h>\n#include <Wire.h>\n'
    + 'ISR(TIMER1_COMPA_vect) { PORTB ^= _BV(PB5); }\nvoid setup() { Serial.begin(9600); pinMode(13, OUTPUT); }\nvoid loop() { Serial.println(F("hi")); delay(500); }\n';
  assert.deepEqual(msgs(checkCpuC(ino, 'uno/sketch.ino', 'avr')), []);
  const cpp = 'class Led { public: Led(int p) : pin(p) {} void on() { digitalWrite(pin, HIGH); } private: int pin; };\nstatic Led led(13);\n';
  assert.deepEqual(msgs(checkCpuC(`#include <Arduino.h>\n${cpp}`, 'uno/led.cpp', 'avr')), []);
  const ps = fs.readFileSync(new URL('../examples/uart-zynq/zybo/ps/main.c', import.meta.url), 'utf8');
  assert.deepEqual(msgs(checkCpuC(ps, 'zybo/ps/main.c', 'ps')), []);
});

test('#6127 a processor\'s C\'s errors: brackets, a comment, a string, the preprocessor; its headers', () => {
  const src = 'int f(int a { return a]; }\n/* open\n';
  assert.deepEqual(msgs(checkCpuC(src, 'a.c', 'pic24')), [
    [1, 23, 'error', "']' closes the '{' of line 1"], [1, 26, 'error', "'}' closes the '(' of line 1"], [2, 1, 'error', 'a comment /* is not closed']]);
  assert.deepEqual(msgs(checkCpuC('void f(void) { }\n}\nint a[3;\n', 'a.c', 'pic24')), [[2, 1, 'error', "'}' closes no '{'"], [3, 6, 'error', "the '[' is not closed"]]);
  const pre = '#endif\n#else\n#iff X\n#include stdio.h\n#if 1\nchar *s = "abc;\nint x = 1 @ 2;\n';
  assert.deepEqual(msgs(checkCpuC(pre, 'a.c', 'pic24')), [
    [1, 1, 'error', '#endif with no #if'], [2, 1, 'error', '#else with no #if'], [3, 1, 'error', '#iff is not a preprocessor directive'],
    [4, 1, 'error', '#include names a header: #include <stdint.h> or #include "file.h"'], [5, 1, 'error', 'the #if has no #endif'],
    [6, 11, 'error', 'missing closing "'], [7, 11, 'error', "unexpected character '@'"]]);
  // (a header of the project, by its source's folder; one not in it; a system header Silinx does not know: a warning)
  const inc = '#include "lcd.h"\n#include "../common/util.h"\n#include "gone.h"\n#include <dsp.h>\n#include <vector>\n#include <xil_io.h>\n';
  const files = ['pic/lcd.h', 'common/util.h'];
  assert.deepEqual(msgs(checkCpuC(inc, 'pic/main.c', 'pic24', { files })), [
    [3, 1, 'error', "the header 'gone.h' is not in the project"],
    [4, 1, 'warning', "the header 'dsp.h' is not one of XC16's that Silinx knows: Build says whether XC16 has it"],
    [5, 1, 'warning', "the header 'vector' is not one of XC16's that Silinx knows: Build says whether XC16 has it"],
    [6, 1, 'warning', "the header 'xil_io.h' is not one of XC16's that Silinx knows: Build says whether XC16 has it"]]);
  assert.deepEqual(msgs(checkCpuC('#include <xc.h>\n', 'uno/a.c', 'avr')), [[1, 1, 'warning', "the header 'xc.h' is not one of avr-gcc's that Silinx knows: Build says whether avr-gcc has it"]]);
  assert.deepEqual(msgs(checkCpuC('#include <Arduino.h>\n', 'ps/main.c', 'ps')), [[1, 1, 'warning', "the header 'Arduino.h' is not one of arm-none-eabi-gcc's that Silinx knows: Compile PS Program says whether arm-none-eabi-gcc has it"]]);
  // (a header guard, a continued line, a comment over lines, brackets in strings and characters: none)
  const ok = '#ifndef A_H\n#define A_H\n#define M(x) \\\n  ((x) + 1)\n/* a\n b */ int a[2] = { M(1), \'{\' };\nconst char *s = "(";\n#endif\n#\n';
  assert.deepEqual(msgs(checkCpuC(ok, 'a.h', 'pic24')), []);
});
