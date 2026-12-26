// @silinx/xc16 - the commands xc16-gcc's driver would run (#7812): XC16 v2.10's, as its driver gives them for
// `xc16-gcc -mcpu=<device> -O1 [-g]` (its -v: cc1's options, as's --relax and -p<device>, ld's -p<device> and --heap),
// but -omf=elf (the GPL source's cc1 refuses it: ELF is its only object format) and the devices' database's path given
// (cc1's -mresource, the binutils' -mdfp=<folder>, which read <folder>/bin/c30_device.info). The runtime is Silinx's own
// (no Microchip library): its crt0, its linker script, its headers. The paths are the tools' virtual file system's: the
// database in /xc16/bin, gcc's freestanding headers in /sysroot/include, Silinx's runtime in /sysroot/silinx, the build in /w.

/**
 * The devices: their family; the program memory's instruction words (the configuration words' page excluded), the RAM's bytes;
 * their linker script and libraries' folder (in /sysroot/silinx); more for cc1 and ld. The dsPIC33EP512MU810's (#11044): a
 * silicon fault of its family (two reads of the program memory in a row, psrd_psrd) kept out by the compiler; ld's own check
 * of it runs xc16-objdump through a shell, neither of them here. Its cc1 warns that a local's address "may require an extended
 * pointer", since the stack may grow above 0x7FFF: Silinx's crt0 keeps it below, so every plain pointer is good (-mno-eds-warn).
 */
export const DEVICES = {
  '24FJ1024GB610': { family: '24F', words: 0x0abf00 / 2, ram: 0x8000, gld: 'p24FJ1024GB610.gld', lib: 'lib', cc1: [], ld: [] },
  '33EP512MU810': { family: '33E', words: 0x055800 / 2, ram: 0xd000, gld: 'p33EP512MU810.gld', lib: 'lib/33EP512MU810', cc1: ['-merrata=psrd_psrd', '-mno-eds-warn'], ld: ['--no-psrd-psrd-check'] },
};
/** The optimisation levels XC16's free edition has (-O3 is -O2 there, -Os without its size optimisation: patch 07). */
export const LEVELS = ['-O0', '-O1', '-O2', '-Os', '-O3'];
/** The heap's bytes, XC16's guide's (the C library's input and output need one). */
export const HEAP = 512;
const RESOURCE = '/xc16/bin/c30_device.info';
const DFP = '-mdfp=/xc16';

const device = (name) => {
  const d = DEVICES[name];
  if (!d) throw new Error(`@silinx/xc16: no device '${name}' (${Object.keys(DEVICES).join(', ')})`);
  return d;
};
const level = (o) => {
  if (!LEVELS.includes(o)) throw new Error(`@silinx/xc16: no optimisation level '${o}' (${LEVELS.join(', ')})`);
  return o;
};
/** The include folders: Silinx's device headers (<xc.h>), picolibc's (the C library's, #7816), then gcc's freestanding ones. */
const includes = ['-nostdinc', '-isystem', '/sysroot/silinx/include', '-isystem', '/sysroot/picolibc/include', '-isystem', '/sysroot/include'];
/** XC16's smart IO off (#7816): its cc1 renames a printf-family call by the conversions of its format (__sprintf_cdnopsuxX), which
 *  Microchip's libraries answer; picolibc's printf is one. A program with no such call compiles as XC16's xc16-gcc does. */
const SMART_IO = '-msmart-io=0';

/**
 * A source's compile: [{ tool, args }] (cc1 to its assembly, then as; a .S preprocessed by cc1, then as; a .s
 * assembled). `src` its path in /w, `obj` its object's; device; debug (-g); optimize ('-O1'); extra: more flags for the
 * compiler (-Dname, -Wall).
 */
export function compileSteps(src, obj, { device: name = '24FJ1024GB610', debug = true, optimize = '-O1', extra = [] } = {}) {
  const d = device(name);
  const s = obj.replace(/\.o$/, '.s'), base = src.split('/').pop();
  const as = (input, g = false) => ({ tool: 'as', args: ['--relax', `-p${name}`, DFP, ...(g ? ['-g'] : []), '-o', obj, input] });
  if (/\.s$/.test(src)) return [as(src, debug)];
  if (/\.S$/.test(src)) {
    return [{ tool: 'cc1', args: ['-E', '-lang-asm', '-quiet', ...includes, ...extra, src, `-mresource=${RESOURCE}`, `-mcpu=${name}`, '-o', s] }, as(s, debug)];
  }
  return [{ tool: 'cc1', args: ['-quiet', ...includes, SMART_IO, ...extra, src, `-mresource=${RESOURCE}`, '-quiet', '-dumpbase', base, `-mcpu=${name}`, ...d.cc1,
    '-auxbase-strip', obj, ...(debug ? ['-g'] : []), level(optimize), '-o', s] }, as(s)];
}

/**
 * The link (crt0, the objects, the C library (picolibc's libc and libm, #7816) and gcc's helpers, Silinx's linker
 * script for the device; the heap XC16's guide's) and the .hex (bin2hex,
 * its addresses the program memory's, -a): [{ tool, args }]. bin2hex writes the ELF's name with .hex.
 */
export function linkSteps(objs, { device: name = '24FJ1024GB610', elf = 'program.elf', heap = HEAP } = {}) {
  const d = device(name);
  return [
    { tool: 'ld', args: [`-p${name}`, DFP, ...d.ld, `--heap=${heap}`, `-L/sysroot/silinx/${d.lib}`, '-T', `/sysroot/silinx/${d.gld}`,
      '-Map', elf.replace(/\.elf$/, '.map'), '-o', elf, `/sysroot/silinx/${d.lib}/silinx-crt0.o`, ...objs,
      '--start-group', '-lc', '-lm', '-lpic30', '-lgcc', '--end-group'] },
    { tool: 'bin2hex', args: [elf, '-a', DFP] },
  ];
}
