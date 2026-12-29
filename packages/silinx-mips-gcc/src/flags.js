// @silinx/mips-gcc - the commands gcc's driver would run (#11103): GCC 16.2.0's mipsel-elf-gcc's for the flags below (its
// -###: the MIPS port's specs, ASM_SPEC's -O by the compiler's level and its -g), checked by build/oracle.mjs, whose native
// driver makes the same .hex. The paths are the tools' virtual file system's: the sysroot at /sysroot, the build in /w.

/** The chips: their program flash's and data memory's bytes. */
export const DEVICES = { pic32mx360f512l: { flash: 524288, flashAt: 0x1d000000, ram: 32768 } };
/** The chip's core: MIPS32 release 2, little endian, with no floating-point unit. */
export const TARGET = ['-march=mips32r2', '-mabi=32', '-msoft-float', '-mno-abicalls', '-G0'];
/** How the code is written: at fixed addresses, a register read and written whole, each function and variable in a section of
 *  its own (the linker drops those not used), no unwinding tables. */
export const CODE = ['-fno-pic', '-fstrict-volatile-bitfields', '-fno-asynchronous-unwind-tables', '-ffunction-sections', '-fdata-sections'];
/** The include folders, the system's (no warning of theirs is a program's): the chip's, the C library's, GCC's. */
const INCLUDE = ['pic32', 'picolibc', 'gcc'].flatMap((d) => ['-isystem', `/sysroot/${d}/include`]);

const cc1Target = ['-G', '0', '-mel', '-march=mips32r2', '-mabi=32', '-msoft-float', '-mno-abicalls', '-mllsc', '-mips32r2', '-mno-shared'];
const known = (name) => { if (!DEVICES[name]) throw new Error(`@silinx/mips-gcc: no device '${name}' (${Object.keys(DEVICES).join(', ')})`); };

/** A source preprocessed alone to `out`, for its #pragma config lines: [{ tool, args }]. */
export const preprocessSteps = (src, out, { extra = [] } = {}) => [
  { tool: 'cc1', args: ['-E', '-quiet', '-nostdinc', ...INCLUDE, ...extra, '-w', src, ...cc1Target, '-o', out] }];

/**
 * A source's compile: [{ tool, args }] (cc1 to its assembly, then as; a .S preprocessed by cc1, then as; a .s assembled).
 * `src` its path in /w, `obj` its object's; debug (-g); optimize ('-Os'); extra: more flags for the compiler (-Wall, -Dname).
 */
export function compileSteps(src, obj, { debug = true, optimize = '-Os', extra = [] } = {}) {
  const s = obj.replace(/\.o$/, '.s'), base = src.split('/').pop();
  const as = (input, lines) => ({ tool: 'as', args: [...(lines ? ['--gdwarf-5'] : []), '-G', '0', '-EL', '-mips32r2', optimize === '-O0' ? '-O1' : '-O2',
    ...(debug ? ['-g'] : []), '-mabi=32', '-march=mips32r2', '-mno-shared', '-msoft-float', '-o', obj, input] });
  if (/\.s$/.test(src)) return [as(src, debug)];
  if (/\.S$/.test(src)) {
    return [{ tool: 'cc1', args: ['-E', '-lang-asm', '-quiet', '-nostdinc', ...INCLUDE, ...extra, src, ...cc1Target, ...(debug ? ['-g', '-fworking-directory'] : []), optimize,
      '-fno-directives-only', '-o', s] }, as(s, debug)];
  }
  return [{ tool: 'cc1', args: ['-quiet', '-nostdinc', ...INCLUDE, ...extra, src, '-quiet', '-dumpbase', base, '-dumpbase-ext', '.c', ...cc1Target,
    ...(debug ? ['-g'] : []), optimize, ...CODE, '-o', s] }, as(s)];
}

/** What is linked beside the program's objects: the chip's linker script, its start-up code, the C libraries and libgcc. The
 *  configuration words before the script, which asks whether they are defined: after it, they would not be yet. */
export const linkArgs = (objs, { device = 'pic32mx360f512l', config = [], root = '/sysroot' } = {}) => [...config, '-T', `${root}/pic32/${device}.ld`, '--gc-sections',
  `${root}/pic32/crt0.o`, ...objs, `-L${root}/picolibc/lib`, `-L${root}/gcc/lib`, '--start-group', '-lc', '-lm', '-lgcc', '--end-group'];

/** The link and the .hex: [{ tool, args }]; config: the configuration words' options (config.js). */
export function linkSteps(objs, { device = 'pic32mx360f512l', config = [], elf = 'program.elf', hex = 'program.hex' } = {}) {
  known(device);
  return [{ tool: 'ld', args: ['-EL', '-o', elf, ...linkArgs(objs, { device, config })] }, { tool: 'objcopy', args: ['-O', 'ihex', elf, hex] }];
}
