// The Language Templates of a processor's C and assembly, Python, constraints and settings.toml (#6532,
// core/source-templates.js): which file gets which; each one checked clean by its language's own check (a sketch's and a
// processor's C by core/cpu-c.js, an assembly by its assembler, core/asm-check.js, Python by MicroPython's compiler,
// core/py-check.js, settings.toml by core/data-check.js), its `$0` once; none for an HDL, Silinx HLS's C, a text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { templatesOf } from '../core/source-templates.js';
import { checkAsm } from '../core/asm-check.js';
import { checkCpuC } from '../core/cpu-c.js';
import { checkPython } from '../core/py-check.js';
import { checkData } from '../core/data-check.js';

const names = (l) => (l ?? []).map((t) => t.name);
const clean = (t) => t.replace('$0', '');

test('templatesOf: each file its own; none for an HDL, Silinx HLS\'s C, a Zynq PS\'s C, a text', () => {
  assert.deepEqual(names(templatesOf('uno/a.ino', 'avr')).slice(0, 2), ['sketch (setup and loop)', 'blink without delay (millis)']);
  assert.equal(templatesOf('uno/a.cpp', 'avr'), templatesOf('uno/a.ino', 'avr'));
  assert.deepEqual(names(templatesOf('uno/a.c', 'avr')), ['main (avr-libc)', 'interrupt (ISR)']);
  assert.deepEqual(names(templatesOf('pic/a.c', 'pic24')), ['main (XC16)', 'Timer1 interrupt']);
  assert.deepEqual(names(templatesOf('uno/a.asm', 'avr')), ['program (reset and loop)', 'delay loop']);
  assert.deepEqual(names(templatesOf('pic/a.s', 'pic24')), ['program (__reset)']);
  assert.equal(names(templatesOf('pico/main.py', 'rp2040')).filter((n) => /^(Micro|Circuit)Python: /.test(n)).length, 6);
  assert.deepEqual(names(templatesOf('top.xdc')), ['pin (PACKAGE_PIN)', 'clock (create_clock)']);
  assert.deepEqual(names(templatesOf('top.pcf')), ['pin (set_io)']);
  assert.deepEqual(names(templatesOf('pico/settings.toml')), ['Wi-Fi (CIRCUITPY_WIFI_SSID)']);
  for (const [p, cpu] of [['src/top.vhd', null], ['hls/fir.c', null], ['ps/main.c', 'ps'], ['notes.txt', null], ['cfg/x.toml', null], ['uno/isr.S', 'avr']]) assert.equal(templatesOf(p, cpu), null, p);
});

test('every template: its $0 once, its name once; checked clean by its language\'s own check', async () => {
  const cases = [['uno/a.ino', 'avr', 'c'], ['uno/a.c', 'avr', 'c'], ['pic/a.c', 'pic24', 'c'], ['uno/a.asm', 'avr', 'asm'], ['pic/a.s', 'pic24', 'asm'], ['pico/a.py', 'rp2040', 'py'], ['pico/settings.toml', null, 'toml']];
  for (const [p, cpu, kind] of cases) {
    const list = templatesOf(p, cpu);
    assert.equal(new Set(names(list)).size, list.length, p);
    for (const t of list) {
      assert.equal(t.text.split('$0').length, 2, `${p} ${t.name}: one $0`);
      const text = clean(t.text);
      const d = kind === 'asm' ? checkAsm(text, p, cpu === 'avr' ? 'avr' : 'pic24')
        : kind === 'c' ? checkCpuC(text, p, cpu, { files: [p] }).diagnostics
          : kind === 'py' ? await checkPython(text, p) : checkData(text, p, 'toml');
      assert.deepEqual(d, [], `${p} ${t.name}`);
    }
  }
  for (const f of ['ucf', 'pcf', 'xdc', 'lpf', 'cst', 'ccf', 'qsf', 'pdc']) for (const t of templatesOf(`top.${f}`)) assert.equal(t.text.split('$0').length, 2, `${f} ${t.name}`);
  assert.deepEqual(templatesOf('top.pdc').map(t => t.name), ['pin (ldc_set_location)', 'clock (create_clock)']);   // (the Lattice Nexus's, #9212)
});
