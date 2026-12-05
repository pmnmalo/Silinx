// @silinx/msp430-gcc's driver (#6648): the commands TI's msp430-elf-gcc 9.3.1.11 runs for `-mmcu=<device> -I <support>
// -L <support> -Os [-g]`, read from its specs (gcc/config/msp430/msp430.h, driver-msp430.c) and from TI's devices.csv rows
// (MSP430G2553: CPU_TYPE 0, MPY_TYPE 0; MSP430FR2433: CPU_TYPE 2, MPY_TYPE 8), without the built package: the CPU and the
// multilib a device selects, its multiplier's library, the include folders, the startup and end files of its multilib, the
// libraries' group, the device's linker script, --gc-sections unless -g; a .S preprocessed, a .s assembled; an unknown device
// refused. The built package's output against TI's native toolchain is the release workflow's oracle (build/oracle.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compileSteps, linkSteps, DEVICES } from '../packages/silinx-msp430-gcc/src/flags.js';

test('#6648 the devices: their CPU, multilib and multiplier\'s library as devices.csv\'s rows select them', () => {
  assert.deepEqual(Object.keys(DEVICES), ['msp430g2553', 'msp430fr2433']);
  assert.deepEqual([DEVICES.msp430g2553.cpu, DEVICES.msp430g2553.multilib, DEVICES.msp430g2553.mul], ['msp430', '430', 'mul_none']);
  assert.deepEqual([DEVICES.msp430fr2433.cpu, DEVICES.msp430fr2433.multilib, DEVICES.msp430fr2433.mul], ['msp430xv2', '', 'mul_f5']);
  // their main memory with the vectors (0xC000-0xFFFF; 0xC400-0xFFFF) and RAM (0x0200-0x03FF; 0x2000-0x2FFF)
  assert.deepEqual([DEVICES.msp430g2553.flash, DEVICES.msp430g2553.ram], [0x10000 - 0xC000, 0x400 - 0x200]);
  assert.deepEqual([DEVICES.msp430fr2433.flash, DEVICES.msp430fr2433.ram], [0x10000 - 0xC400, 0x3000 - 0x2000]);
});

test('#6648 a C source: cc1 with the device\'s options and its include folders, then as with the CPU (as TI\'s driver\'s -###: --traditional-format, ASM_SPEC\'s -mP)', () => {
  const [cc1, as] = compileSteps('main.c', 'main.c.o', { device: 'msp430g2553' });
  assert.equal(cc1.tool, 'cc1');
  assert.deepEqual(cc1.args, ['-quiet', '-nostdinc', '-I', '/sysroot/ti', '-imultilib', '430', '-isystem', '/sysroot/gcc/include', '-isystem', '/sysroot/gcc/include-fixed',
    '-isystem', '/sysroot/msp430-elf/include', 'main.c', '-quiet', '-dumpbase', 'main.c', '-mmcu=msp430g2553', '-mdevices-csv-loc=/sysroot/ti/devices.csv', '-mcpu=msp430',
    '-auxbase-strip', 'main.c.o', '-g', '-Os', '-o', 'main.c.s']);
  assert.deepEqual(as, { tool: 'as', args: ['--traditional-format', '-mP', '-mcpu=msp430', '-o', 'main.c.o', 'main.c.s'] });
  // the FR2433: the default multilib (no -imultilib), the MSP430X CPUXv2; no -g, -O2, a define
  const [fr, fras] = compileSteps('src/a.c', 'src_a.c.o', { device: 'msp430fr2433', debug: false, optimize: '-O2', extra: ['-DFAST'] });
  assert.ok(!fr.args.includes('-imultilib') && !fr.args.includes('-g'));
  assert.deepEqual(fr.args.slice(fr.args.indexOf('-DFAST')), ['-DFAST', 'src/a.c', '-quiet', '-dumpbase', 'a.c', '-mmcu=msp430fr2433', '-mdevices-csv-loc=/sysroot/ti/devices.csv',
    '-mcpu=msp430xv2', '-auxbase-strip', 'src_a.c.o', '-O2', '-o', 'src_a.c.s']);
  assert.deepEqual(fras.args, ['--traditional-format', '-mP', '-mcpu=msp430xv2', '-o', 'src_a.c.o', 'src_a.c.s']);
});

test('#6648 assembly: a .S preprocessed by cc1 (-E -lang-asm) then assembled, a .s assembled as it is', () => {
  const [cpp, as] = compileSteps('swap.S', 'swap.S.o', { device: 'msp430fr2433' });
  assert.deepEqual(cpp.args.slice(0, 3), ['-E', '-lang-asm', '-quiet']);
  assert.ok(cpp.args.includes('-mmcu=msp430fr2433') && cpp.args.includes('-mcpu=msp430xv2'));
  assert.deepEqual(cpp.args.slice(-2), ['-o', 'swap.S.s']);
  assert.deepEqual(as.args.slice(-2), ['swap.S.o', 'swap.S.s']);
  assert.deepEqual(compileSteps('raw.s', 'raw.s.o', { debug: false }), [{ tool: 'as', args: ['--traditional-format', '-mP', '-mcpu=msp430', '-o', 'raw.s.o', 'raw.s'] }]);
});

test('#7071 assembly\'s lines for a debugger: -g to as on a .s and a .S when debug is on (the default), not on a C source\'s (cc1\'s own lines)', () => {
  assert.deepEqual(compileSteps('raw.s', 'raw.s.o'), [{ tool: 'as', args: ['--traditional-format', '-mP', '-mcpu=msp430', '-g', '-o', 'raw.s.o', 'raw.s'] }]);
  assert.deepEqual(compileSteps('swap.S', 'swap.S.o')[1].args, ['--traditional-format', '-mP', '-mcpu=msp430', '-g', '-o', 'swap.S.o', 'swap.S.s']);
  assert.ok(!compileSteps('swap.S', 'swap.S.o', { debug: false })[1].args.includes('-g'));
  assert.ok(!compileSteps('main.c', 'main.c.o')[1].args.includes('-g'));
});

test('#6648 the link: crt0 and crtbegin of the multilib, its library folders, the objects, the libraries\' group with the multiplier\'s, the linker script', () => {
  const [ld, objcopy] = linkSteps(['a.c.o', 'b.c.o'], { device: 'msp430g2553', debug: false });
  assert.deepEqual(ld.args, ['--gc-sections', '-o', 'program.elf', '/sysroot/msp430-elf/lib/430/crt0.o', '/sysroot/gcc/lib/430/crtbegin_no_eh.o',
    '-L/sysroot/ti', '-L/sysroot/gcc/lib/430', '-L/sysroot/msp430-elf/lib/430', '-L/sysroot/gcc/lib', '-L/sysroot/msp430-elf/lib', 'a.c.o', 'b.c.o',
    '-lgcc', '--start-group', '-lmul_none', '-lc', '-lgcc', '-lcrt', '-lnosys', '--end-group', '--script=msp430g2553.ld', '-lgcc', '/sysroot/gcc/lib/430/crtend_no_eh.o', '-lgcc']);
  // (TI's ld knows no --eh-frame-hdr: its driver gives none)
  assert.ok(!ld.args.includes('--eh-frame-hdr'));
  assert.deepEqual(objcopy, { tool: 'objcopy', args: ['-O', 'ihex', 'program.elf', 'program.hex'] });
  // with -g no --gc-sections (LINK_SPEC: %{!g:--gc-sections}); the FR2433's default multilib and F5 multiplier
  const [fr] = linkSteps(['m.c.o'], { device: 'msp430fr2433' });
  assert.ok(!fr.args.includes('--gc-sections'));
  assert.deepEqual(fr.args.slice(0, 6), ['-o', 'program.elf', '/sysroot/msp430-elf/lib/crt0.o', '/sysroot/gcc/lib/crtbegin_no_eh.o', '-L/sysroot/ti', '-L/sysroot/gcc/lib']);
  assert.ok(fr.args.includes('-lmul_f5') && fr.args.includes('--script=msp430fr2433.ld') && fr.args.includes('/sysroot/gcc/lib/crtend_no_eh.o'));
  assert.ok(!fr.args.some((a) => a.includes('/430')));
});

test('#6648 an unknown device refused, the known ones said', () => {
  assert.throws(() => compileSteps('a.c', 'a.o', { device: 'msp430f5529' }), /^Error: @silinx\/msp430-gcc: no device 'msp430f5529' \(msp430g2553, msp430fr2433\)$/);
  assert.throws(() => linkSteps(['a.o'], { device: 'atmega328p' }), /no device 'atmega328p'/);
});
