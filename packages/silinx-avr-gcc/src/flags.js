// @silinx/avr-gcc - the commands gcc's driver would run (#5934): avr-gcc 7.3.0's, as `avr-gcc -###` writes them for the
// Arduino AVR core's recipes (its platform.txt, 1.8.8) on a board's chip (#10121: the ATmega328P, the ATmega2560, the
// ATmega32U4), LTO left out (no linker plugin in WebAssembly).
// The paths are the tools' virtual file system's: the sysroot at /sysroot, the Arduino core at /arduino, the build in /w.

/** The Arduino AVR core's version (its headers and archives in the package's arduino/). */
export const ARDUINO_CORE = '1.8.8';
/** The chips: their name in the compiler's defines and libraries, their architecture and its folder of libraries (libc,
 *  libm, libgcc: `libs`, `gccLibs`; the chip's own library and startup are in `libs`), their flash's 64 KB segments, where
 *  their RAM starts, their Arduino archives' folder. The ATmega328P's folders are the package's first ones (0.1.0's). */
export const CHIPS = {
  atmega328p: { name: 'ATmega328P', arch: 'avr5', segments: 1, data: '0x800100', libs: '/sysroot/avr/lib', gccLibs: '/sysroot/gcc/lib', arduino: '/arduino/lib' },
  atmega2560: { name: 'ATmega2560', arch: 'avr6', segments: 4, data: '0x800200', libs: '/sysroot/avr/lib/avr6', gccLibs: '/sysroot/gcc/lib/avr6', arduino: '/arduino/lib/atmega2560' },
  atmega32u4: { name: 'ATmega32U4', arch: 'avr5', segments: 1, data: '0x800100', libs: '/sysroot/avr/lib', gccLibs: '/sysroot/gcc/lib', arduino: '/arduino/lib/atmega32u4' },
};
/** The boards: their chip, their -D defines and variant, their upload's most bytes and their RAM (the core's boards.txt;
 *  the Nano's ATmega328 one, its old bootloader's; the Pro Mini's 5 V, 16 MHz one), a board with its chip's own USB its names there (`usb`),
 *  one not at 16 MHz its clock (`fcpu`, #10430: its Arduino core is then compiled, src/core-build.js). */
export const BOARDS = {
  'arduino-uno': { chip: 'atmega328p', define: 'ARDUINO_AVR_UNO', variant: 'standard', flash: 32256, ram: 2048 },
  'arduino-nano': { chip: 'atmega328p', define: 'ARDUINO_AVR_NANO', variant: 'eightanaloginputs', flash: 30720, ram: 2048 },
  'arduino-pro-mini': { chip: 'atmega328p', define: 'ARDUINO_AVR_PRO', variant: 'eightanaloginputs', flash: 30720, ram: 2048 },
  'arduino-pro-mini-3v3': { chip: 'atmega328p', define: 'ARDUINO_AVR_PRO', variant: 'eightanaloginputs', flash: 30720, ram: 2048, fcpu: '8000000L' },
  'arduino-mega': { chip: 'atmega2560', define: 'ARDUINO_AVR_MEGA2560', variant: 'mega', flash: 253952, ram: 8192 },
  'arduino-leonardo': { chip: 'atmega32u4', define: 'ARDUINO_AVR_LEONARDO', variant: 'leonardo', flash: 28672, ram: 2560, usb: { vid: '0x2341', pid: '0x8036', maker: 'Unknown', product: 'Arduino Leonardo' } },
  // (SparkFun's, on Arduino's own core: built as a Leonardo, the same chip, pins' numbers and LEDs' levels)
  'pro-micro': { chip: 'atmega32u4', define: 'ARDUINO_AVR_LEONARDO', variant: 'leonardo', flash: 28672, ram: 2560, usb: { vid: '0x2341', pid: '0x8036', maker: 'Unknown', product: 'Arduino Leonardo' } },
  'pro-micro-3v3': { chip: 'atmega32u4', define: 'ARDUINO_AVR_LEONARDO', variant: 'leonardo', flash: 28672, ram: 2560, usb: { vid: '0x2341', pid: '0x8036', maker: 'Unknown', product: 'Arduino Leonardo' }, fcpu: '8000000L' },
};
/** A board's chip (CHIPS's). */
export const chipOf = (board) => CHIPS[BOARDS[board].chip];
/** A board's clock, F_CPU's value; the clock the package's archives are built for. */
export const CORE_FCPU = '16000000L';
export const fcpuOf = (board) => BOARDS[board]?.fcpu ?? CORE_FCPU;
/** A board's Arduino archives, in their link's order (the libraries before the core they call). */
export const archivesOf = (board) => ['Wire', 'SPI', 'core'].map((a) => `${chipOf(board).arduino}/${a}.a`);
const usbDefines = (u) => (u ? [`-DUSB_VID=${u.vid}`, `-DUSB_PID=${u.pid}`, `-DUSB_MANUFACTURER="${u.maker}"`, `-DUSB_PRODUCT="${u.product}"`] : []);
const DEFINES = (board, fcpu) => [`-D__AVR_${chipOf(board).name}__`, `-D__AVR_DEVICE_NAME__=${BOARDS[board].chip}`, '-DF_CPU=' + fcpu, '-DARDUINO=10607', `-D${BOARDS[board].define}`, '-DARDUINO_ARCH_AVR', ...usbDefines(BOARDS[board].usb)];
/** The include folders: the core's, its variant's, the libraries' (Wire, SPI), then the system's. */
const includes = (board) => ['-nostdinc', '-I', '/arduino/core', '-I', `/arduino/variants/${BOARDS[board].variant}`,
  '-I', '/arduino/libraries/Wire/src', '-I', '/arduino/libraries/Wire/src/utility', '-I', '/arduino/libraries/SPI/src',
  '-isystem', '/sysroot/gcc/include', '-isystem', '/sysroot/gcc/include-fixed', '-isystem', '/sysroot/avr/include', '-imultilib', chipOf(board).arch];
const targetOf = (chip) => [`-mn-flash=${chip.segments}`, '-mno-skip-bug', `-mmcu=${chip.arch}`];

/**
 * A source's compile: [{ tool, args }] (cc1 / cc1plus to its assembly, then as; a .S preprocessed by cc1, then as).
 * `src` its path in /w, `obj` its object's; board, fcpu as the build's; extra: more flags for the compiler (-Dname).
 */
export function compileSteps(src, obj, { board = 'arduino-uno', fcpu = fcpuOf(board), extra = [] } = {}) {
  const s = obj.replace(/\.o$/, '.s'), base = src.split('/').pop(), inc = includes(board), defs = [...DEFINES(board, fcpu), ...extra], chip = chipOf(board), target = targetOf(chip);
  const as = { tool: 'as', args: [`-mmcu=${chip.arch}`, '-mno-skip-bug', '-o', obj, s] };
  if (/\.S$/.test(src)) return [{ tool: 'cc1', args: ['-E', '-lang-asm', '-quiet', ...inc, ...defs, src, ...target, '-fno-directives-only', '-o', s] }, as];
  if (/\.c$/.test(src)) {
    return [{ tool: 'cc1', args: ['-quiet', ...inc, ...defs, src, ...target, '-quiet', '-dumpbase', base, '-auxbase-strip', obj, '-Os', '-std=gnu11', '-ffunction-sections', '-fdata-sections', '-o', s] }, as];
  }
  return [{ tool: 'cc1plus', args: ['-quiet', ...inc, ...defs, src, ...target, '-quiet', '-dumpbase', base, '-auxbase-strip', obj, '-Os', '-Wno-error=narrowing', '-std=gnu++11',
    '-fpermissive', '-fno-exceptions', '-ffunction-sections', '-fdata-sections', '-fno-threadsafe-statics', '-fno-rtti', '-fno-enforce-eh-specs', '-o', s] }, as];
}

/** The link (collect2's ld, the board's chip's startup and libraries) and the .hex (objcopy): [{ tool, args }]. */
export function linkSteps(objs, archives, { board = 'arduino-uno', elf = 'sketch.elf', hex = 'sketch.hex' } = {}) {
  const chip = chipOf(board), part = BOARDS[board].chip;
  return [
    { tool: 'ld', args: [`-m${chip.arch}`, '-T', `/sysroot/ldscripts/${chip.arch}.x`, '-Tdata', chip.data, '-o', elf, `${chip.libs}/crt${part}.o`, `-L${chip.gccLibs}`,
      `-L${chip.libs}`, '--gc-sections', ...objs, ...archives, '-lm', '--start-group', '-lgcc', '-lm', '-lc', `-l${part}`, '--end-group'] },
    { tool: 'objcopy', args: ['-O', 'ihex', '-R', '.eeprom', elf, hex] },
  ];
}
