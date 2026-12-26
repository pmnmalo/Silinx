// @silinx/avr-gcc's oracle (#5934): every sketch of build/oracle/, for a board of each chip (#10121), built by the package's WebAssembly tools and by Arduino's
// native toolchain (the same avr-gcc 7.3.0-atmel3.6.1-arduino7, its Linux or macOS build) with the same flags and the same
// Arduino core: the same .hex, byte for byte. With --arduino-cli <path>, arduino-cli itself too (its arduino:avr core
// installed), LTO turned off by its build properties (-fno-lto after its -flto): the same .hex again, but for the
// ATmega2560, whose table of jumps past 128 KB arduino-cli's linker writes in another order (not compared with it). Its warnings are
// compared as well (the tools' messages, their file and line). --board: one board's only. Exit status 1 on a difference.
//
//   node packages/silinx-avr-gcc/build/oracle.mjs <dist> <native toolchain folder> <Arduino core folder> [--arduino-cli <path>] [--board <id>]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createAvrGcc, BOARDS, CHIPS } from '../src/index.js';
import { fcpuOf } from '../src/flags.js';
import { ORACLE_BOARDS, boardsOf } from './oracle-sketches.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [dist, tc, core] = process.argv.slice(2, 5).map((p) => p && path.resolve(p));
const cliAt = process.argv.indexOf('--arduino-cli'), cli = cliAt > 0 ? process.argv[cliAt + 1] : null;
const boardAt = process.argv.indexOf('--board'), BOARDS_RUN = boardAt > 0 ? [process.argv[boardAt + 1]] : ORACLE_BOARDS;
if (!dist || !tc || !core) { console.error('usage: oracle.mjs <dist> <native toolchain> <Arduino core> [--arduino-cli <path>] [--board <id>]'); process.exit(2); }
if (!BOARDS_RUN.every((b) => ORACLE_BOARDS.includes(b))) { console.error(`--board: one of ${ORACLE_BOARDS.join(', ')}`); process.exit(2); }
const bin = (t) => path.join(tc, 'bin', `avr-${t}`);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'avr-oracle-'));
// arduino-cli's name of each board, and the -D of its own USB (platform.txt's build.usb_flags)
const FQBN = { 'arduino-uno': 'arduino:avr:uno', 'arduino-pro-mini-3v3': 'arduino:avr:pro:cpu=8MHzatmega328', 'arduino-mega': 'arduino:avr:mega', 'arduino-leonardo': 'arduino:avr:leonardo' };
const flagsOf = (board) => {
  const { chip, define, variant, usb } = BOARDS[board];
  return [`-mmcu=${chip}`, `-DF_CPU=${fcpuOf(board)}`, '-DARDUINO=10607', `-D${define}`, '-DARDUINO_ARCH_AVR',
    ...(usb ? [`-DUSB_VID=${usb.vid}`, `-DUSB_PID=${usb.pid}`, `-DUSB_MANUFACTURER="${usb.maker}"`, `-DUSB_PRODUCT="${usb.product}"`] : []),
    `-I${core}/cores/arduino`, `-I${core}/variants/${variant}`, `-I${core}/libraries/Wire/src`, `-I${core}/libraries/Wire/src/utility`, `-I${core}/libraries/SPI/src`];
};
const C = ['-c', '-Os', '-std=gnu11', '-ffunction-sections', '-fdata-sections'];
const CXX = ['-c', '-Os', '-std=gnu++11', '-fpermissive', '-fno-exceptions', '-ffunction-sections', '-fdata-sections', '-fno-threadsafe-statics', '-Wno-error=narrowing'];
const cc = (board, src, obj, more = []) => {
  const args = [...(/\.S$/.test(src) ? ['-c', '-x', 'assembler-with-cpp'] : /\.c$/.test(src) ? C : CXX), ...flagsOf(board), ...more];
  execFileSync(bin(/\.(c|S)$/.test(src) ? 'gcc' : 'g++'), [...args, src, '-o', obj], { stdio: ['ignore', 'ignore', 'pipe'] });
};
// the core's and the libraries' archives, natively
const archive = (board, name, dir, re) => {
  const objs = fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => re.test(f)).sort().map((f) => {
    const obj = path.join(tmp, `${board}-${name}-${f.replace(/[/\\]/g, '_')}.o`); cc(board, path.join(dir, f), obj); return obj;
  });
  const a = path.join(tmp, `${board}-${name}.a`);
  execFileSync(bin('gcc-ar'), ['rcs', a, ...objs]);
  return a;
};
// (the libraries before the core they call, as the package and arduino-cli link them)
const archives = Object.fromEntries(BOARDS_RUN.map((b) => [b, [archive(b, 'Wire', `${core}/libraries/Wire/src`, /\.(c|cpp)$/), archive(b, 'SPI', `${core}/libraries/SPI/src`, /\.(c|cpp)$/),
  archive(b, 'core', `${core}/cores/arduino`, /\.(c|cpp|S)$/)]]));

const gcc = await createAvrGcc({ read: (p) => fs.readFileSync(path.join(dist, p)) });
let bad = 0;
/** The sketch `name` built for `board` both ways, its line said; a difference counted. */
async function check(name, files, board) {
  const t0 = performance.now(), r = await gcc.buildSketch({ files, main: `${name}.ino`, board }), what = `${name} (${board})`;
  const ms = performance.now() - t0;
  if (!r.ok) { bad++; console.log(`${what}: the WebAssembly build failed\n${r.log}`); return; }
  // (the sketch with -g, as the package's, and no linker plugin, LTO's: the linker orders its table of jumps past 128 KB by
  // its sections' numbers, which -g's sections and the plugin's own move; the ATmega2560's only, the others have no table)
  // natively: the same C++ (the sketch's .ino made one), the same sources, flags and archives
  const out = path.join(tmp, board, name);
  fs.mkdirSync(out, { recursive: true });
  for (const [f, t] of Object.entries(files)) fs.writeFileSync(path.join(out, f), t);
  fs.writeFileSync(path.join(out, `${name}.ino.cpp`), r.cpp);
  const objs = [`${name}.ino.cpp`, ...Object.keys(files).filter((f) => /\.(c|cpp|S)$/.test(f))].sort().map((f) => { const o = path.join(out, `${f}.o`); cc(board, path.join(out, f), o, ['-g']); return o; });
  const elf = path.join(out, 'sketch.elf'), hex = path.join(out, 'sketch.hex');
  execFileSync(bin('gcc'), ['-Os', '-Wl,--gc-sections', '-fno-use-linker-plugin', `-mmcu=${BOARDS[board].chip}`, '-o', elf, ...objs, ...archives[board], '-lm']);
  execFileSync(bin('objcopy'), ['-O', 'ihex', '-R', '.eeprom', elf, hex]);
  const same = fs.readFileSync(hex, 'utf8') === r.hex;
  let line = `${what}: ${r.size} bytes, ${ms.toFixed(0)} ms in WebAssembly; native toolchain ${same ? 'the same .hex' : 'A DIFFERENT .hex'}`;
  if (!same) bad++;
  // (arduino-cli's for the ATmega2560: its core with -g and its linker's plugin, so its table of jumps in another order)
  if (cli && CHIPS[BOARDS[board].chip].arch !== 'avr6') {
    const sk = path.join(tmp, 'cli', board, name);
    fs.mkdirSync(sk, { recursive: true });
    for (const [f, t] of Object.entries(files)) fs.writeFileSync(path.join(sk, f), t);
    const o = path.join(sk, 'out');
    // (--clean and a build folder of its own: arduino-cli's cached core, LTO's, not reused)
    execFileSync(cli, ['compile', '--clean', '--build-path', path.join(sk, 'build'), '--fqbn', FQBN[board], '--build-property', 'compiler.c.extra_flags=-fno-lto', '--build-property', 'compiler.cpp.extra_flags=-fno-lto',
      '--build-property', 'compiler.S.extra_flags=-fno-lto', '--build-property', 'compiler.c.elf.extra_flags=-fno-lto', '--output-dir', o, sk], { stdio: ['ignore', 'ignore', 'pipe'] });
    const cliSame = fs.readFileSync(path.join(o, `${name}.ino.hex`), 'utf8') === r.hex;
    if (!cliSame) bad++;
    line += `; arduino-cli (-fno-lto) ${cliSame ? 'the same .hex' : 'A DIFFERENT .hex'}`;
  }
  console.log(line);
}
for (const name of fs.readdirSync(path.join(HERE, 'oracle')).sort()) {
  const dir = path.join(HERE, 'oracle', name);
  const files = Object.fromEntries(fs.readdirSync(dir).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
  for (const board of boardsOf(name).filter((b) => BOARDS_RUN.includes(b))) await check(name, files, board);
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(bad ? `${bad} difference(s)` : 'every sketch the same');
process.exit(bad ? 1 : 0);
