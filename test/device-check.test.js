// What check_syntax with nothing named checks in a project with no top module (#8605, core/device-check.js): a single
// processor board's program sources (its folder's, its build folder's and its headers left out, an Arduino's .S too);
// refused with no device, with several, with an FPGA board alone, and with a processor's folder holding no program.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { programSources, checkTarget } from '../core/device-check.js';

const FILES = ['uno/blinky.ino', 'uno/util.h', 'uno/fast.S', 'uno/build/blinky.hex', 'uno/build/x.c', 'uno/lib.cpp', 'pico/main.py', 'pico/lib.py', 'bench/bench.circ.json', 'src/top.vhd'];
const uno = { id: 'uno', kind: 'mcu' }, pico = { id: 'pico', kind: 'mcu' }, fpga = { id: 'fpga', kind: 'fpga' }, bench = { id: 'bench', kind: 'circuit' };

test('#8605 a processor node\'s program sources: its folder\'s, sorted; its build folder, headers and .S left out', () => {
  assert.deepEqual(programSources(uno, FILES), ['uno/blinky.ino', 'uno/lib.cpp']);
  assert.deepEqual(programSources(pico, FILES), ['pico/lib.py', 'pico/main.py']);
  assert.deepEqual(programSources({ id: 'esp', kind: 'mcu' }, FILES), []);
});

test('#8605 the target: a single processor board\'s program; refusals otherwise', () => {
  assert.deepEqual(checkTarget([uno, bench], FILES, 'p'), { node: 'uno', sources: ['uno/blinky.ino', 'uno/lib.cpp'] });
  assert.deepEqual(checkTarget([bench], FILES, 'p'), { error: 'the project \'p\' has no device and no top module: its bench is checked by check_drawing file bench.circ.json (Check Circuit), a module by check_syntax top' });
  assert.deepEqual(checkTarget(undefined, [], 'p'), checkTarget([], [], 'p'));
  assert.deepEqual(checkTarget([uno, fpga, bench], FILES, 'p'), { error: 'the project \'p\' has 2 devices (uno, fpga): give top (an FPGA\'s module) or file (a processor\'s program), or check the bench by check_drawing file bench.circ.json (Check Bench)' });
  assert.deepEqual(checkTarget([fpga], FILES, 'p'), { error: 'the project \'p\' has no top module: give top (set_top sets fpga\'s)' });
  assert.deepEqual(checkTarget([{ id: 'esp', kind: 'mcu' }], FILES, 'p'), { error: 'esp has no program in its folder esp/ (a C or C++ source, a sketch, an assembly program or a Python program: write one)' });
});
