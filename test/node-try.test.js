// Try it a node from the bench (#6651): core/node-try.js nodeTry, the file a node's Try it opens: a processor's program
// (MicroPython, AVR assembly, a sketch, a PIC24's assembly or C), an FPGA node's top module's drawing, a circuit node's
// circuit; the refusals of a node with nothing to try.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nodeTry, tryDrawingFiles } from '../core/node-try.js';

const uno = { id: 'uno', kind: 'mcu', board: 'arduino-uno' };

test('a processor\'s program: its assembly, its sketch\'s main .ino, its firmware\'s named first', () => {
  assert.deepEqual(nodeTry(uno, ['uno/hello.asm', 'uno/hello.hex', 'fpga/top.vhd']), { file: 'uno/hello.asm', how: 'program' });
  assert.deepEqual(nodeTry(uno, ['uno/a.ino', 'uno/b.ino', 'uno/util.c']), { file: 'uno/a.ino', how: 'program' });
  assert.deepEqual(nodeTry({ ...uno, firmware: 'uno/b.hex' }, ['uno/a.ino', 'uno/b.ino']), { file: 'uno/b.ino', how: 'program' });
  // (a sketch and an .asm: the sketch, as its build)
  assert.deepEqual(nodeTry(uno, ['uno/a.ino', 'uno/x.asm']), { file: 'uno/a.ino', how: 'program' });
  // (its build's files left out)
  assert.deepEqual(nodeTry(uno, ['uno/build/x.asm']), { error: 'uno: no sketch in its folder uno/ (an .ino: write one, its program, calling its drawings\' <module>_init() and <module>_tick())' });
});

test('a MicroPython node\'s: its firmware\'s .py, else main.py, code.py, the first', () => {
  const pico = { id: 'pico', kind: 'mcu', board: 'pico' };
  assert.deepEqual(nodeTry(pico, ['pico/lib.py', 'pico/main.py']), { file: 'pico/main.py', how: 'program' });
  assert.deepEqual(nodeTry(pico, ['pico/lib.py', 'pico/code.py']), { file: 'pico/code.py', how: 'program' });
  assert.deepEqual(nodeTry({ ...pico, firmware: 'pico/lib.py' }, ['pico/lib.py', 'pico/main.py']), { file: 'pico/lib.py', how: 'program' });
  assert.deepEqual(nodeTry({ id: 'esp', kind: 'mcu', board: 'esp32-devkitc' }, ['esp/a.py', 'esp/b.py']), { file: 'esp/a.py', how: 'program' });
  assert.deepEqual(nodeTry(pico, ['uno/main.py']), { error: 'pico: no .py in its folder pico/ to try' });
});

test('a PIC24\'s: its assembly program, else its C', () => {
  const pic = { id: 'pic', kind: 'mcu', board: 'explorer-1632' };
  assert.deepEqual(nodeTry(pic, ['pic/main.s']), { file: 'pic/main.s', how: 'program' });
  assert.deepEqual(nodeTry(pic, ['pic/util.c', 'pic/main.c', 'pic/x.h']), { file: 'pic/main.c', how: 'program' });
  assert.match(nodeTry(pic, ['pic/a.s', 'pic/b.s']).error, /^pic: 2 assembly files in its folder pic\//);
  assert.equal(nodeTry(pic, []).error, 'pic: no C or assembly in its folder pic/ (a .c or a .s: write one)');
});

test('an FPGA node\'s top module\'s drawing, by its name or its generated HDL\'s module; an HDL top refused', () => {
  const fpga = { id: 'fpga', kind: 'fpga', board: 'basys2', module: 'Top' };
  const files = ['fpga/top.sch.json', 'fpga/top.vhd', 'fpga/fsm.fsm.json', 'other/top.sch.json'];
  const texts = { 'fpga/top.sch.json': JSON.stringify({ name: 'top' }), 'fpga/fsm.fsm.json': JSON.stringify({ name: 'ctl' }), 'other/top.sch.json': JSON.stringify({ name: 'top' }) };
  assert.deepEqual(tryDrawingFiles(files, { id: 'fpga', kind: 'fpga' }), ['fpga/fsm.fsm.json', 'fpga/top.sch.json']);
  assert.deepEqual(nodeTry(fpga, files, texts), { file: 'fpga/top.sch.json', how: 'drawing' });
  assert.deepEqual(nodeTry({ ...fpga, module: 'ctl' }, files, texts), { file: 'fpga/fsm.fsm.json', how: 'drawing' });
  // (another node's drawing of that name not its)
  assert.deepEqual(nodeTry({ ...fpga, id: 'f2' }, files, texts), { error: 'f2: its top module Top is no drawing (a schematic, a state diagram, a Petri net, an ASM chart or a circuit): Simulate Node runs it' });
  assert.deepEqual(nodeTry({ ...fpga, module: undefined }, files, texts), { error: 'fpga: no top module to try (its Top module, in its Properties)' });
  // (a design node's alike)
  assert.deepEqual(nodeTry({ id: 'fpga', kind: 'design', module: 'top' }, files, texts), { file: 'fpga/top.sch.json', how: 'drawing' });
});

test('a circuit node\'s circuit; a terminal, a broker and a board that is no processor\'s refused', () => {
  assert.deepEqual(nodeTry({ id: 'bench', kind: 'circuit', circuit: 'bench/bench.circ.json' }), { file: 'bench/bench.circ.json', how: 'drawing' });
  assert.deepEqual(nodeTry({ id: 'c', kind: 'circuit' }), { error: 'c: no circuit to try' });
  assert.deepEqual(nodeTry({ id: 'term', kind: 'terminal' }), { error: 'term: a terminal has no Try it' });
  assert.deepEqual(nodeTry({ id: 'mqtt', kind: 'broker' }), { error: 'mqtt: a broker has no Try it' });
  assert.deepEqual(nodeTry({ id: 'x', kind: 'mcu', board: 'basys2' }, []), { error: "x: no microcontroller board 'basys2'" });
});
