// @silinx/msp430-gcc - the commands gcc's driver would run (#6648): TI's msp430-elf-gcc 9.3.1.11's, as its specs give them
// (gcc/config/msp430/msp430.h: DRIVER_SELF_SPECS, ASM_SPEC, LINK_SPEC, STARTFILE_SPEC, LIB_SPEC, ENDFILE_SPEC; its
// driver-msp430.c: the CPU and the multiplier's library a device's row of devices.csv selects) for
// `msp430-elf-gcc -mmcu=<device> -I <support files> -L <support files> -Os [-g]`, LTO left out (no linker plugin in
// WebAssembly). The paths are the tools' virtual file system's: the sysroot at /sysroot (TI's support files in /sysroot/ti),
// the build in /w.

/** The devices: their CPU (-mcpu, devices.csv's CPU_TYPE), multilib (430: the MSP430's; '': the MSP430X's small model),
 *  hardware multiplier's library (MPY_TYPE), the main memory's bytes (flash or FRAM, the vectors' included) and the RAM's. */
export const DEVICES = {
  msp430g2553: { cpu: 'msp430', multilib: '430', mul: 'mul_none', flash: 16384, ram: 512 },
  msp430fr2433: { cpu: 'msp430xv2', multilib: '', mul: 'mul_f5', flash: 15360, ram: 4096 },
};

const device = (name) => {
  const d = DEVICES[name];
  if (!d) throw new Error(`@silinx/msp430-gcc: no device '${name}' (${Object.keys(DEVICES).join(', ')})`);
  return d;
};
/** The include folders: TI's support files (-I), then the system's, as the driver gives them to cc1. */
const includes = (d) => ['-nostdinc', '-I', '/sysroot/ti', ...(d.multilib ? ['-imultilib', d.multilib] : []),
  '-isystem', '/sysroot/gcc/include', '-isystem', '/sysroot/gcc/include-fixed', '-isystem', '/sysroot/msp430-elf/include'];
/** The device's options, as DRIVER_SELF_SPECS adds them (devices.csv where -I found it, the CPU from its row), in the order
 *  TI's driver gives them (its -###, the oracle's log). */
const target = (name) => [`-mmcu=${name}`, '-mdevices-csv-loc=/sysroot/ti/devices.csv', `-mcpu=${device(name).cpu}`];

/**
 * A source's compile: [{ tool, args }] (cc1 to its assembly, then as; a .S preprocessed by cc1, then as; a .s assembled).
 * `src` its path in /w, `obj` its object's (as TI's driver runs as: --traditional-format, ASM_SPEC's -mP and -mcpu); device; debug (-g); optimize ('-Os'); extra: more flags for the compiler (-Dname).
 */
export function compileSteps(src, obj, { device: name = 'msp430g2553', debug = true, optimize = '-Os', extra = [] } = {}) {
  const d = device(name), s = obj.replace(/\.o$/, '.s'), base = src.split('/').pop();
  // (an assembly source's lines for a debugger, #7071: -g to as; a C source's come from cc1's own)
  const as = (input, g = false) => ({ tool: 'as', args: ['--traditional-format', '-mP', `-mcpu=${d.cpu}`, ...(g ? ['-g'] : []), '-o', obj, input] });
  if (/\.s$/.test(src)) return [as(src, debug)];
  if (/\.S$/.test(src)) {
    return [{ tool: 'cc1', args: ['-E', '-lang-asm', '-quiet', ...includes(d), ...extra, src, ...target(name), '-fno-directives-only', '-o', s] }, as(s, debug)];
  }
  return [{ tool: 'cc1', args: ['-quiet', ...includes(d), ...extra, src, '-quiet', '-dumpbase', base, ...target(name), '-auxbase-strip', obj,
    ...(debug ? ['-g'] : []), optimize, '-o', s] }, as(s)];
}

/**
 * The link (collect2's ld: crt0, the objects, the C library, libgcc and the multiplier's library, the device's linker
 * script; --gc-sections unless debug, as LINK_SPEC) and the .hex (objcopy): [{ tool, args }].
 */
export function linkSteps(objs, { device: name = 'msp430g2553', debug = true, elf = 'program.elf', hex = 'program.hex' } = {}) {
  const d = device(name), m = d.multilib ? `/${d.multilib}` : '';
  return [
    { tool: 'ld', args: [...(debug ? [] : ['--gc-sections']), '-o', elf, `/sysroot/msp430-elf/lib${m}/crt0.o`, `/sysroot/gcc/lib${m}/crtbegin_no_eh.o`,
      '-L/sysroot/ti', ...(m ? [`-L/sysroot/gcc/lib${m}`, `-L/sysroot/msp430-elf/lib${m}`] : []), '-L/sysroot/gcc/lib', '-L/sysroot/msp430-elf/lib',
      ...objs, '-lgcc', '--start-group', `-l${d.mul}`, '-lc', '-lgcc', '-lcrt', '-lnosys', '--end-group', `--script=${name}.ld`, '-lgcc',
      `/sysroot/gcc/lib${m}/crtend_no_eh.o`, '-lgcc'] },
    { tool: 'objcopy', args: ['-O', 'ihex', elf, hex] },
  ];
}
