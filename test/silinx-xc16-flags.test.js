// @silinx/xc16's driver (#7812, packages/silinx-xc16/src/flags.js): the commands XC16 v2.10's xc16-gcc runs for
// `-mcpu=24FJ1024GB610 -O<level> [-g]` (its -v), but -omf=elf, which the GPL source's cc1 refuses, and the devices'
// database's path given; Silinx's runtime linked (its crt0, its linker script) with no Microchip library.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compileSteps, linkSteps, DEVICES, LEVELS, HEAP } from '../packages/silinx-xc16/src/flags.js';

// (#7816: picolibc's headers between Silinx's and gcc's; XC16's smart IO off for a C source, picolibc's printf being one)
const INC = ['-nostdinc', '-isystem', '/sysroot/silinx/include', '-isystem', '/sysroot/picolibc/include', '-isystem', '/sysroot/include'];

test('#7812 a C source: cc1 to its assembly, as with --relax; -g and the level cc1\'s; extra flags before the source', () => {
  assert.deepEqual(compileSteps('main.c', 'main.c.o'), [
    { tool: 'cc1', args: ['-quiet', ...INC, '-msmart-io=0', 'main.c', '-mresource=/xc16/bin/c30_device.info', '-quiet', '-dumpbase', 'main.c', '-mcpu=24FJ1024GB610',
      '-auxbase-strip', 'main.c.o', '-g', '-O1', '-o', 'main.c.s'] },
    { tool: 'as', args: ['--relax', '-p24FJ1024GB610', '-mdfp=/xc16', '-o', 'main.c.o', 'main.c.s'] },
  ]);
  const [cc1] = compileSteps('src/a.c', 'src_a.c.o', { debug: false, optimize: '-Os', extra: ['-Wall', '-DN=3'] });
  assert.deepEqual(cc1.args, ['-quiet', ...INC, '-msmart-io=0', '-Wall', '-DN=3', 'src/a.c', '-mresource=/xc16/bin/c30_device.info', '-quiet', '-dumpbase', 'a.c',
    '-mcpu=24FJ1024GB610', '-auxbase-strip', 'src_a.c.o', '-Os', '-o', 'src_a.c.s']);
});

test('#7812 assembly: .s assembled (with -g, its lines), .S preprocessed by cc1 first', () => {
  assert.deepEqual(compileSteps('swap.s', 'swap.s.o'), [{ tool: 'as', args: ['--relax', '-p24FJ1024GB610', '-mdfp=/xc16', '-g', '-o', 'swap.s.o', 'swap.s'] }]);
  assert.deepEqual(compileSteps('isr.S', 'isr.S.o', { debug: false }), [
    { tool: 'cc1', args: ['-E', '-lang-asm', '-quiet', ...INC, 'isr.S', '-mresource=/xc16/bin/c30_device.info', '-mcpu=24FJ1024GB610', '-o', 'isr.S.s'] },
    { tool: 'as', args: ['--relax', '-p24FJ1024GB610', '-mdfp=/xc16', '-o', 'isr.S.o', 'isr.S.s'] },
  ]);
});

test('#7812 the link: Silinx\'s crt0 first, the objects, its linker script, the heap; bin2hex its program memory\'s addresses', () => {
  assert.deepEqual(linkSteps(['main.c.o', 'swap.s.o']), [
    { tool: 'ld', args: ['-p24FJ1024GB610', '-mdfp=/xc16', '--heap=512', '-L/sysroot/silinx/lib', '-T', '/sysroot/silinx/p24FJ1024GB610.gld',
      '-Map', 'program.map', '-o', 'program.elf', '/sysroot/silinx/lib/silinx-crt0.o', 'main.c.o', 'swap.s.o',
      '--start-group', '-lc', '-lm', '-lpic30', '-lgcc', '--end-group'] },
    { tool: 'bin2hex', args: ['program.elf', '-a', '-mdfp=/xc16'] },
  ]);
  assert.equal(HEAP, 512);
  assert.deepEqual(Object.keys(DEVICES), ['24FJ1024GB610', '33EP512MU810']);
  // the program memory up to the configuration words' page (FSEC, 0x0ABF00), the RAM 0x0800..0x87FF
  assert.deepEqual(DEVICES['24FJ1024GB610'], { family: '24F', words: 0x55f80, ram: 0x8000, gld: 'p24FJ1024GB610.gld', lib: 'lib', cc1: [], ld: [] });
});

test('#7812 the free edition\'s levels only; an unknown device', () => {
  assert.deepEqual(LEVELS, ['-O0', '-O1', '-O2', '-Os', '-O3']);
  assert.throws(() => compileSteps('a.c', 'a.o', { optimize: '-O9' }), /no optimisation level '-O9'/);
  assert.throws(() => compileSteps('a.c', 'a.o', { device: '30F4011' }), /no device '30F4011' \(24FJ1024GB610, 33EP512MU810\)/);
  assert.throws(() => linkSteps(['a.o'], { device: '30F4011' }), /no device '30F4011'/);
});

test('#11044 the dsPIC33EP512MU810: its own name, linker script and libraries; the family\'s silicon fault kept out by cc1, ld\'s check of it (another program) off', () => {
  const device = '33EP512MU810';
  assert.deepEqual(compileSteps('main.c', 'main.c.o', { device }), [
    { tool: 'cc1', args: ['-quiet', ...INC, '-msmart-io=0', 'main.c', '-mresource=/xc16/bin/c30_device.info', '-quiet', '-dumpbase', 'main.c', '-mcpu=33EP512MU810',
      '-merrata=psrd_psrd', '-mno-eds-warn', '-auxbase-strip', 'main.c.o', '-g', '-O1', '-o', 'main.c.s'] },
    { tool: 'as', args: ['--relax', '-p33EP512MU810', '-mdfp=/xc16', '-o', 'main.c.o', 'main.c.s'] },
  ]);
  assert.deepEqual(linkSteps(['main.c.o'], { device })[0].args, ['-p33EP512MU810', '-mdfp=/xc16', '--no-psrd-psrd-check', '--heap=512', '-L/sysroot/silinx/lib/33EP512MU810',
    '-T', '/sysroot/silinx/p33EP512MU810.gld', '-Map', 'program.map', '-o', 'program.elf', '/sysroot/silinx/lib/33EP512MU810/silinx-crt0.o', 'main.c.o',
    '--start-group', '-lc', '-lm', '-lpic30', '-lgcc', '--end-group']);
  // the program memory to 0x0557FE, the RAM 0x1000 to 0xDFFF (DS70616G's figures 4-1 and 4-3)
  assert.deepEqual([DEVICES[device].words, DEVICES[device].ram], [0x2ac00, 0xd000]);
});
