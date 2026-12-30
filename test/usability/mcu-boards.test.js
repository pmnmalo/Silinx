// Usability (#9253, area B): each processor family's board as a person uses it (docs/user/en/processor-boards.md), from
// its blinky example (the same program on every family: a knight rider on the shield's LEDs, the steps counted on its
// LCD, SW0 reset, SW1 the binary counter, SW2 pause, SW3 inverted): the Arduino Uno (a sketch, Silinx's avr-gcc), the
// Raspberry Pi Pico and the ESP32 (MicroPython), the micro:bit (MicroPython, its .hex), the Nucleo-F401RE (C, clang),
// the MSP-EXP430G2ET (C, msp430-elf-gcc) and the PIC24's Explorer 16/32 (C, Silinx's XC16). On each: its program's
// "Knight rider" changed in the code editor, its device's Build (its lines exactly: what built it, its firmware, its
// memory), its row's Try it, then the shield's switches clicked and what it shows read against the program (lib/
// mcu-actions.js's reference): paused, the LEDs the knight's of the steps the LCD counts; the binary counter; inverted;
// reset. After every step the project's state, the Errors and Warnings tabs and the console's lines exactly (the
// emulation slowed down to keep up left out: this computer's speed). In Portuguese too (SILINX_USABILITY_LANG=pt). The
// compilers and firmware the UI tests download, from the same pinned packages, in the same temporary folders.
import { before, after } from 'node:test';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from '../ui/harness.js';
import { boardArtOf, clickOnBoard } from '../ui/try-device.js';
import { BenchSession } from './lib/bench-project.js';
import { NOT_SIMULATED } from './lib/not-simulated.js';
import { mcuActions, SLOW, PAUSED, blinkyLeds, blinkyLcd } from './lib/mcu-actions.js';
import { same } from './lib/project-session.js';
import { AVR_GCC } from '../../core/avr-gcc-pin.js';
import { MSP430_GCC } from '../../core/msp430-gcc-pin.js';
import { XC16_OPEN } from '../../core/xc16-pin.js';

process.env.SILINX_AVR_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-avr-gcc-tests', AVR_GCC.version);
process.env.SILINX_MSP430_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);
process.env.SILINX_XC16_DIR ??= path.join(os.tmpdir(), 'silinx-xc16-tests', XC16_OPEN.version);
process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
process.env.SILINX_MICROBIT_CACHE ??= path.join(os.tmpdir(), 'silinx-microbit');
process.env.SILINX_MICROPYTHON_JSPI_CACHE ??= path.join(os.tmpdir(), 'silinx-micropython-jspi');

const FILE = 'test/usability/mcu-boards.test.js';
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const TITLE = 'Usability';

// (a MicroPython program's Build: checked, not compiled; its memory its file system's)
const PY = (dev, board, chip, fs, ram) => [`${dev}: its MicroPython program (1 file(s) of ${dev}/) for the ${board}, checked by MicroPython's compiler (a Python program is not compiled: the board runs it as it is).`,
  `Memory of ${dev} (${chip}, ${board}):`, `  File system: ${fs} on MicroPython's file system`, `  RAM: not known (${ram} bytes): its objects live in MicroPython's heap at run time`];
// (a compiled program's: its compiler, its firmware, its flash and its RAM)
const MEM = (dev, chip, board, flash, ram) => [`Memory of ${dev} (${chip}, ${board}):`, `  Flash: ${flash}`, `  RAM: ${ram}`];
const JSPI = (board, dev) => `Try it: ${dev}: ${board} ${dev}: MicroPython on this thread (JSPI).`;

// each family: its example, its device, the program's file (its "Knight rider" as it is written there), its board (Project
// opened's), its Build's own lines (between its Started and its end; `made`: the firmware it adds to the project's files)
// and Try it's after its first three
const FAMILIES = [
  { id: 'arduino', omits: NOT_SIMULATED.avr, made: 'uno/build/blinky.hex', device: 'uno', file: 'uno/blinky.ino', board: 'Arduino Uno', build: [
    'uno: its sketch uno/blinky.ino (1 file(s) of uno/) for arduino-uno, by Silinx\'s avr-gcc 7.3.0 (Arduino\'s toolchain in WebAssembly, @silinx/avr-gcc 0.3.0).',
    'uno: its firmware uno/build/blinky.hex, 4410 bytes of the flash.',
    ...MEM('uno', 'ATmega328P', 'Arduino Uno', '4410 of 32256 bytes (14%)', '145 of 2048 bytes (7%), its static data (its global variables)')] },
  { id: 'pico', omits: NOT_SIMULATED.pico, device: 'pico', file: 'pico/main.py', board: 'Raspberry Pi Pico', build: PY('pico', 'Raspberry Pi Pico', 'RP2040', '3393 of 1441792 bytes (0%), 1 file(s)', 270336) },
  { id: 'esp32', omits: NOT_SIMULATED.esp32, device: 'esp32', file: 'esp32/main.py', board: 'ESP32 DevKitC', build: PY('esp32', 'ESP32 DevKitC', 'ESP32-WROOM-32', '3371 of 2097152 bytes (0%), 1 file(s)', 532480),
    tried: [JSPI('ESP32', 'esp32')] },
  { id: 'microbit', omits: NOT_SIMULATED.microbit, device: 'microbit', file: null, board: 'BBC micro:bit v2', made: 'microbit/build/microbit.hex', build: [...PY('microbit', 'BBC micro:bit v2', 'nRF52833', '2292 of 20480 bytes (11%), 1 file(s)', 131072),
    'microbit: its .hex for the micro:bit\'s USB drive, microbit/build/microbit.hex: MicroPython v2.1.2 for the micro:bit v2 (MicroPython v1.18 on CODAL) and main.py in its file system (2432 of 20480 bytes).'],
    tried: [JSPI('BBC micro:bit v2', 'microbit')] },
  { id: 'nucleo', omits: NOT_SIMULATED.stm32, made: 'nucleo/build/nucleo.hex', device: 'nucleo', file: 'nucleo/main.c', board: 'Nucleo-F401RE', build: [
    'nucleo: its program (3 C and assembly file(s) of nucleo/) for the STM32F401RE (Nucleo-F401RE), by clang and lld in WebAssembly on this computer.',
    'nucleo: its firmware nucleo/build/nucleo.hex, 3192 byte(s) of flash.',
    ...MEM('nucleo', 'STM32F401RE', 'Nucleo-F401RE', '3192 of 524288 bytes (1%)', '116 of 98304 bytes (0%), its static data (its global variables)')] },
  { id: 'g2et', omits: NOT_SIMULATED.msp430, made: 'g2et/build/g2et.hex', device: 'g2et', file: 'g2et/main.c', board: 'MSP-EXP430G2ET', build: [
    'g2et: its program (3 C and assembly file(s) of g2et/) for the MSP430G2553 (MSP-EXP430G2ET), by Silinx\'s msp430-elf-gcc 9.3.1 (TI\'s MSP430 toolchain in WebAssembly, @silinx/msp430-gcc 0.2.1).',
    'g2et: its firmware g2et/build/g2et.hex, 4039 bytes of the flash.',
    ...MEM('g2et', 'MSP430G2553', 'MSP-EXP430G2ET', '4039 of 16384 bytes (25%)', '66 of 512 bytes (13%), its static data (its global variables)')] },
  { id: 'pic24', omits: NOT_SIMULATED.pic24, made: 'pic/build/blinky.hex', device: 'pic', file: 'pic/blinky.c', old: 'Knight rider    ', neu: `${TITLE}       `, board: 'Explorer 16/32', shield: false, build: [
    'pic: its program (2 C and assembly file(s) of pic/) for the PIC24FJ1024GB610 (Explorer 16/32), by Silinx\'s XC16 v2.10 (Microchip\'s XC16 in WebAssembly, @silinx/xc16 0.2.0), -O1 (XC16\'s free licence: -O0 to -O2), in build/nodes/pic/firmware/.',
    'pic: its firmware pic/build/blinky.hex, 476 program word(s).',
    ...MEM('pic', 'PIC24FJ1024GB610', 'Explorer 16/32', '476 of 352256 program words (0%)', '522 of 32768 bytes (2%), its static data (its global variables)')] },
];
// (Try it's lines: the device on its board, the bench compiled, what its engines do not simulate, #5499, #10220, the
// bench ready: its devices, its boards; then the family's own)
const TRIED = (f) => [`Try it: ${f.device} on its board`, `Try it: ${f.device}: compiling…`, f.omits(f.device), ...(f.shield === false ? [] : [NOT_SIMULATED.circuit('bench')]), f.shield === false ? `Try it: ${f.device}: ${f.device} ready, 1 board(s).` : `Try it: ${f.device}: ${f.device}, bench ready, 2 board(s).`, ...(f.tried ?? [])];

for (const f of FAMILIES) {
  uiTest(`usability: processor boards: blinky-${f.id}: its program changed, Build, Try it, the shield's switches`, E, async (page) => {
    await page.setViewport(1680, 1050);
    const name = `Usab${f.id[0].toUpperCase()}${f.id.slice(1)}`;
    await makeProject(env, { name, template: `blinky-${f.id}` });
    const s = new BenchSession(page, env, { file: FILE, title: `processor boards: blinky-${f.id}` });
    const m = mcuActions(page, s.a);
    s.quiet = [SLOW];
    await s.start();
    let was = await s.act('Open Project…', { name }, () => s.a.open(name), { lines: [`Project "${name}" opened (the ${f.board} board).`] });
    if (f.file) was = await s.act(`Edit ${f.file}`, { old: 'Knight rider', neu: TITLE }, () => m.replace(f.file, f.old ?? 'Knight rider', f.neu ?? TITLE), { want: { active: `file:${f.file}` }, lines: [] });
    let said;
    await s.act(`Build (${f.device})`, {}, async () => { said = await m.build(f.device); }, {
      changes: !!f.made, lines: null,
      expect: async (now) => {
        same(said, await s.trs([`Started : "Build (${f.device})".`, ...f.build, `Process "Build (${f.device})" completed successfully`]), 'its Build\'s lines');
        same([...now.tree].sort(), [...was.tree, ...(f.made ? [f.made] : [])].sort(), 'the project\'s files: its firmware added');
      },
    });
    await s.act('Try it', {}, async () => { await m.tryIt(f.device); }, { want: { active: 'circ:bench.circ.json' }, lines: TRIED(f), ignore: [SLOW] });
    if (f.shield === false) {
      // (the Explorer 16/32's own LCD and LEDs D10..D3, S3 its mode; no pause switch: Try it's ⏸ Pause. Its program sets
      // the LEDs before it writes the LCD: paused between the two, the LEDs one step ahead of the count)
      const D = ['D10', 'D9', 'D8', 'D7', 'D6', 'D5', 'D4', 'D3'], art = await boardArtOf(page, 'pic');
      const ahead = (got, want) => [0, 1].some((k) => JSON.stringify(got) === JSON.stringify({ lcd: blinkyLcd(n, want), leds: blinkyLeds(n + k, want) }));
      let n = 0, got;
      await page.waitFor(() => Number(/Steps (\d{4})/.exec(window.Silinx.active.circuitEditor.sim().boards().X1?.lcd?.[1] ?? '')?.[1] ?? -1) >= 3, [], { what: '3 steps counted', timeout: 60000 });
      await s.act('⏸ Pause', {}, async () => { await m.tryButton('⏸ Pause'); got = await m.board('X1', D); }, {
        changes: false, lines: PAUSED, ignore: [SLOW],
        expect: () => { n = Number(/Steps (\d{4})/.exec(got.lcd[1])[1]); if (!ahead(got, { title: TITLE })) throw new Error(`the board: ${JSON.stringify(got)}, not the program's at ${n} steps`); },
      });
      await s.act('▶ Run, S3 (the binary counter)', {}, async () => {
        await m.tryButton('▶ Run'); await clickOnBoard(page, art, 'S3');
        await page.waitFor(() => window.Silinx.active.circuitEditor.sim().boards().X1?.lcd?.[0]?.startsWith('Binary counter'), [], { what: 'the binary counter', timeout: 30000 });
        // (its LEDs the binary counter's from its next step on: a step more counted first)
        const at = () => page.eval(() => Number(/Steps (\d{4})/.exec(window.Silinx.active.circuitEditor.sim().boards().X1?.lcd?.[1] ?? '')?.[1] ?? -1));
        const c = await at();
        await page.waitFor((k) => Number(/Steps (\d{4})/.exec(window.Silinx.active.circuitEditor.sim().boards().X1?.lcd?.[1] ?? '')?.[1] ?? -1) > k, [c], { what: 'a step in binary', timeout: 30000 });
        await m.tryButton('⏸ Pause'); got = await m.board('X1', D);
      }, {
        changes: false, lines: PAUSED, ignore: [SLOW],
        expect: () => { n = Number(/Steps (\d{4})/.exec(got.lcd[1])[1]); if (!ahead(got, { binary: true })) throw new Error(`the board: ${JSON.stringify(got)}, not the binary counter at ${n} steps`); },
      });
      await s.act('Try it ✕', {}, () => m.stopTry(), { changes: false, lines: [], ignore: [SLOW] });
      return;
    }
    if (f.file) await m.untilTitle(TITLE);   // (the program's own text: not translated)
    // (a few steps counted first: the LCD's count at 3 or more; the micro:bit's knight off LD0)
    await m.untilSteps(3, !f.file);
    // (the shield as the program shows it, read once it is still: paused by SW2, its count `n` the LCD's; the micro:bit,
    // no LCD, its count the binary counter's)
    const lcd = !!f.file, title = f.file ? TITLE : 'Knight rider';
    let n = 0, knight = null;
    const counted = (got) => Number(/^Steps (\d{4})/.exec(got.lcd[1])?.[1]);
    const shows = (want) => async (got) => { same(got, { lcd: lcd ? blinkyLcd(n, want) : ['', ''], leds: blinkyLeds(n, want) }, 'the shield'); };
    let got;
    await s.act('SW2 on (pause)', { sw: 2 }, async () => { await m.switch(2, true); got = await m.still(); }, {
      changes: false, lines: [], ignore: [SLOW],
      expect: async () => { if (lcd) { n = counted(got); await shows({ title })(got); } else knight = got.leds; },
    });
    await s.act('SW1 on (binary)', { sw: 1 }, async () => { await m.switch(1, true); got = await m.still(); }, {
      changes: false, lines: [], ignore: [SLOW],
      expect: async () => {
        if (!lcd) { n = parseInt(got.leds, 2); same(knight, blinkyLeds(n), 'the knight\'s LED before, of the count the binary counter shows'); }
        await shows({ binary: true })(got);
      },
    });
    await s.act('SW3 on (inverted)', { sw: 3 }, async () => { await m.switch(3, true); got = await m.still(); }, { changes: false, lines: [], ignore: [SLOW], expect: () => shows({ binary: true, inverted: true })(got) });
    await s.act('SW0 on (reset)', { sw: 0 }, async () => { await m.switch(0, true); got = await m.still(); n = 0; }, { changes: false, lines: [], ignore: [SLOW], expect: () => shows({ binary: true, inverted: true })(got) });
    await s.act('Try it ✕', {}, () => m.stopTry(), { changes: false, lines: [], ignore: [SLOW] });
  }, { timeout: 420000 });
}
