// The STM32 boards as Silinx's processor boards (#6647, phase 5): the Nucleo-F401RE and the Blue Pill. A node's program
// (core/bench-plan.js nodeStm32) in the build plan (not built, built, given, not buildable: their lines); built by clang as the
// browser edition builds it (core/stm32-device-build.js: its lines, its .hex the ELF's image, its memory report; a
// compiler's error and warning by file and line) and by the local server's arm-none-eabi-gcc (server/stm32-device-build.js,
// on test/fixtures/arm-gcc-stub: the .hex, the ELF kept for the debugger, the record, the memory report; no gcc on this
// computer said); the starter run in the System Emulator (core/bench-emu.js): the Nucleo's LD2 blinking at half
// brightness over a second, B1 pressed read by the program, the Blue Pill's LED on at 0; Program not refused (phase 5b);
// the Intel HEX writer (silinx-cortexm's writeHex) against its reader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { clangRun } from './stm32-lib.mjs';
import { normalizeSystem, readBenchModel } from '../core/bench-doc.js';
import { processorProject } from '../core/processor-board.js';
import { nodeStm32 } from '../core/bench-plan.js';
import { stm32Starter } from '../core/processor-board.js';
import { buildStm32Node } from '../core/stm32-device-build.js';
import { systemBuildPlan, planLines } from '../core/bench-plan.js';
import { systemPlan } from '../core/bench-build.js';
import { emulationBoards, withBoards, watchBoards, boardStates, setBoardInput } from '../core/bench-emu.js';
import { systemFromInputs } from '../core/bench-run.js';
import { programRefusal } from '../core/bench-program.js';
import { firmwareRefusal } from '../core/avr-compile.js';
import { writeHex, readHex, readElf } from '../packages/silinx-cortexm/src/index.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MS = 1e9;
const node = (board, id, firmware = `${id}/${id}.hex`) => ({ id, kind: 'mcu', board, firmware, interfaces: [] });
const sysOf = (n) => normalizeSystem({ name: 's', nodes: [n], links: [] });

/** The node's main.c built by clang: buildStm32Node's result. */
async function built(board, id, c = stm32Starter(board)) {
  const n = node(board, id), prog = nodeStm32(n, [`${id}/main.c`]);
  return { n, prog, r: await buildStm32Node(n, prog, async () => c, clangRun) };
}

const WIN = process.platform === 'win32' ? 'the stand-in for arm-none-eabi-gcc is a script run by its #! line, not on Windows' : false;   // (#7117, as test/stm32-compile-server.test.js's)

test('#6647 the build plan: an STM32 node\'s C to its .hex (not built, out of date, given, not buildable), programmed by an ST-Link', () => {
  const lines = (n, files, exists = files) => planLines(systemBuildPlan(sysOf(n), { files, exists }))[1];
  assert.equal(lines(node('nucleo-f401re', 'nucleo'), ['nucleo/main.c']), '  nucleo: not built (no nucleo/nucleo.hex yet); compiled by arm-none-eabi-gcc (in the browser, clang) to nucleo/nucleo.hex, programmed by an ST-Link (SWD)');
  assert.equal(lines(node('bluepill', 'bp'), ['bp/main.c', 'bp/bp.hex']), '  bp: out of date (its last build left no record of its sources); compiled by arm-none-eabi-gcc (in the browser, clang) to bp/bp.hex, programmed by an ST-Link (SWD)');
  assert.equal(lines(node('bluepill', 'bp', 'bp/made.hex'), ['bp/made.hex']), '  bp: given (its firmware bp/made.hex, no C to build); its image bp/made.hex, programmed by an ST-Link (SWD)');
  assert.equal(lines(node('bluepill', 'bp', null), ['bp/notes.txt']), '  bp: not buildable (no C in its folder bp/ (its main.c: write one)); programmed by an ST-Link (SWD)');
  // (its sources: the folder's C, headers, assembly and linker script, its build/ left out)
  assert.deepEqual(nodeStm32(node('bluepill', 'bp'), ['bp/main.c', 'bp/led.h', 'bp/fast.s', 'bp/my.ld', 'bp/notes.txt', 'bp/build/x.c', 'other/a.c']),
    { part: 'stm32f103c8', sources: ['bp/fast.s', 'bp/led.h', 'bp/main.c', 'bp/my.ld'], hex: 'bp/bp.hex' });
  assert.deepEqual(nodeStm32(node('arduino-uno', 'u'), ['u/main.c']), { error: 'u: its board arduino-uno is not an STM32 board' });
  assert.equal(firmwareRefusal(node('nucleo-f401re', 'n')), null, 'Silinx builds it');
  assert.equal(programRefusal({ programmer: 'stlink', image: 'n/n.hex', state: 'up to date' }), null, 'Silinx programs it (phase 5b: OpenOCD, or the browser)');
});

test('#6647 built by clang, as the browser edition builds it: its lines, its .hex the ELF\'s image, its memory; no warnings', async () => {
  const { r, prog } = await built('nucleo-f401re', 'nucleo');
  assert.equal(r.ok, true, r.error);
  const elf = readElf(r.elf), flash = elf.segments.reduce((s, x) => s + x.bytes.length, 0);
  assert.deepEqual(r.lines, [
    'nucleo: its program (1 C and assembly file(s) of nucleo/) for the STM32F401RE (Nucleo-F401RE), by clang and lld in this browser.',
    `nucleo: its firmware nucleo/nucleo.hex, ${flash} byte(s) of flash.`,
    'Memory of nucleo (STM32F401RE, Nucleo-F401RE):',
    `  Flash: ${flash} of 524288 bytes (0%)`,
    '  RAM: 4 of 98304 bytes (0%), its static data (its global variables)',
  ]);
  assert.equal(r.warnings, 0);
  assert.equal(prog.hex, 'nucleo/nucleo.hex');
  const hex = readHex(r.hex), bytesOf = (segs) => new Map(segs.flatMap((s) => [...s.bytes].map((v, i) => [s.address + i, v])));
  assert.deepEqual(bytesOf(hex.segments), bytesOf(elf.segments), 'the .hex holds the ELF\'s segments\' bytes');
  assert.equal(hex.entry, elf.entry);
});

test('#6647 a program\'s error and warning by file and line; its build failed, said', async () => {
  const { r } = await built('bluepill', 'bp', '#include "stm32.h"\nint f(void) {\n  int unused;\n  return 1;\n}\nint main(void) {\n  return missing;\n}\n');
  assert.equal(r.ok, false);
  assert.equal(r.error, 'its program did not build (1 error(s), 1 warning(s))');
  assert.deepEqual(r.lines.slice(1), ['ERROR: bp/main.c:7:10: use of undeclared identifier \'missing\'', 'WARNING: bp/main.c:3:7: unused variable \'unused\' [-Wunused-variable]']);
});

/** The node's System emulated with its firmware `hex`: its scheduler, its boards. */
function emulate(n, hex) {
  const sys = sysOf(n), plan = systemPlan(sys, {});
  const inputs = { plan, netlists: {}, firmware: { [n.id]: { name: n.firmware, data: hex } } };
  const boards = emulationBoards(sys, inputs);
  const r = systemFromInputs(sys, withBoards(inputs, boards));
  watchBoards(r.sim, boards);
  return { sim: r.sim, boards };
}

test('#6647 the System Emulator: the Nucleo\'s LD2 blinking, B1 pressed read by the program; the Blue Pill\'s LED on at 0', async () => {
  // (the starter: its LED half a second on, half off)
  const nu = await built('nucleo-f401re', 'nucleo');
  let { sim, boards } = emulate(nu.n, nu.r.hex);
  const [b] = boards;
  assert.deepEqual([b.kind, b.board.id, b.led, b.ledOn, b.inputs.find((i) => i.kind === 'btn'), b.inputs.some((i) => i.kind === 'pin' && i.pin === 'PC13')],
    ['mcu', 'nucleo-f401re', 'PA5', 1, { pin: 'PC13', kind: 'btn', activeLow: true, name: 'B1' }, false]);
  sim.run(1000 * MS);
  assert.equal(Math.round(boardStates(sim, boards, 0, 1000 * MS).nucleo.led * 10) / 10, 0.5, 'on half the second');
  // (a program that copies B1 to LD2: B1 released at 1 (pulled up), pressed 0)
  const copy = '#include "stm32.h"\nint main(void) {\n  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN | RCC_AHB1ENR_GPIOCEN;\n  GPIOA->MODER |= GPIO_MODER_MODER5_0;\n'
    + '  for (;;) { if (GPIOC->IDR & (1UL << 13)) GPIOA->BSRR = GPIO_BSRR_BR5; else GPIOA->BSRR = GPIO_BSRR_BS5; }\n}\n';
  const cp = await built('nucleo-f401re', 'nucleo', copy);
  assert.equal(cp.r.ok, true, cp.r.error);
  ({ sim, boards } = emulate(cp.n, cp.r.hex));
  sim.run(10 * MS);
  assert.equal(boardStates(sim, boards, 0, 10 * MS).nucleo.led, 0, 'B1 released: LD2 off');
  setBoardInput(sim, boards[0], 'PC13', 1);
  sim.run(20 * MS);
  assert.equal(boardStates(sim, boards, 10 * MS, 20 * MS).nucleo.led > 0.9, true, 'B1 pressed: LD2 on');
  // (the Blue Pill's starter: its LED PC13, on at 0)
  const bp = await built('bluepill', 'bluepill');
  ({ sim, boards } = emulate(bp.n, bp.r.hex));
  assert.deepEqual([boards[0].led, boards[0].ledOn, boards[0].inputs.filter((i) => i.kind !== 'pin')], ['PC13', 0, []]);
  sim.run(400 * MS);
  boardStates(sim, boards, 0, 400 * MS);
  sim.run(500 * MS);
  let s = boardStates(sim, boards, 400 * MS, 500 * MS).bluepill;
  assert.deepEqual([s.led, s.pins.PC13], [0, 1], 'toggled at once to 1: off its first half second');
  sim.run(1000 * MS);
  s = boardStates(sim, boards, 500 * MS, 1000 * MS).bluepill;
  assert.deepEqual([Math.round(s.led * 100) / 100, s.pins.PC13], [1, 0], 'PC13 low its second half second: lit');
  // (#9843: a program that never drives PC13: the pin floating, its LED off, over a window and at an instant; an open
  // drain at 1, as many programs drive it, off too, and at 0 lit)
  const led = async (main) => {
    const p = await built('bluepill', 'bluepill', `#include "stm32.h"\nint main(void) {\n  RCC->APB2ENR |= RCC_APB2ENR_IOPCEN;\n${main}  for (;;) { }\n}\n`);
    assert.equal(p.r.ok, true, p.r.error);
    const e = emulate(p.n, p.r.hex);
    e.sim.run(10 * MS);
    boardStates(e.sim, e.boards, 0, 10 * MS);
    e.sim.run(20 * MS);
    const over = boardStates(e.sim, e.boards, 10 * MS, 20 * MS).bluepill, now = boardStates(e.sim, e.boards, 20 * MS, 20 * MS).bluepill;
    return [over.pins.PC13, over.led, now.led];
  };
  assert.deepEqual(await led(''), [null, 0, 0], 'not driven');
  const drain = '  GPIOC->CRH = (GPIOC->CRH & ~(0xFUL << 20)) | (0x6UL << 20);\n';
  assert.deepEqual(await led(`  GPIOC->BSRR = 1UL << 13;\n${drain}`), [null, 0, 0], 'an open drain at 1');
  assert.deepEqual(await led(`  GPIOC->BSRR = 1UL << 29;\n${drain}`), [0, 1, 1], 'an open drain at 0');
});

test('#6647 the local server\'s build: arm-none-eabi-gcc (a stand-in) makes its .hex, the ELF kept, its record, its memory; no gcc said', { skip: WIN }, async () => {
  const { compileStm32Node, stm32Gcc } = await import('../server/stm32-device-build.js');
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-stm32-ws-')), prev = process.env.SILINX_WORKSPACE;
  process.env.SILINX_WORKSPACE = ws;
  process.env.STUB_ADDR = String(0x08000000);
  try {
    const P = await import('../server/projects.js');
    await P.createProject({ name: 'nu', start: 'multi', bench: false });
    const r = processorProject(await P.readProject('nu'), 'nucleo-f401re');
    for (const w of r.writes) await P.writeFile('nu', w.path, w.text);
    const n = readBenchModel(r.writes[0].text).system.nodes[0];
    const log = [], job = { log: (l) => log.push(l), checkCancelled() {} };
    const made = await compileStm32Node(job, 'nu', { files: await P.fileTree('nu') }, n, { path: path.join(ROOT, 'test/fixtures/arm-gcc-stub/arm-none-eabi-gcc'), version: '13.2' });
    assert.deepEqual(made, { node: 'nucleo', hex: 'nucleo/build/nucleo.hex', size: 8, warnings: 0, set: false });
    assert.deepEqual(log, [
      'nucleo: its program (1 C and assembly file(s) of nucleo/) for the STM32F401RE (Nucleo-F401RE), by arm-none-eabi-gcc 13.2 on this computer, in build/nodes/nucleo/firmware/.',
      'nucleo: its firmware nucleo/build/nucleo.hex, 8 byte(s) of flash.',
      'Memory of nucleo (STM32F401RE, Nucleo-F401RE):',
      '  Flash: 8 of 524288 bytes (0%)',
      '  RAM: not known (98304 bytes): not reported by its build',   // (the stand-in\'s ELF has no _ebss)
    ]);
    const hex = readHex(await P.readFile('nu', 'nucleo/build/nucleo.hex'));
    assert.deepEqual(hex.segments.map((s) => [s.address, s.bytes.length]), [[0x08000000, 8]]);
    assert.match(await P.readFile('nu', 'build/nodes/nucleo/firmware.elf.b64'), /^f0VMR/, 'the ELF, base64');
    // (a Library drawing it lists, #7388, #7428: its C made for its pins, a unit of its build beside its own, #7842; once
    // "not made yet", the build refused)
    const fsm = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8'));
    delete fsm.generatedFile;
    await P.writeFile('nu', 'lib/traffic.fsm.json', JSON.stringify(fsm));
    log.length = 0;
    const listed = await compileStm32Node(job, 'nu', { files: await P.fileTree('nu') }, { ...n, modules: ['traffic'] }, { path: path.join(ROOT, 'test/fixtures/arm-gcc-stub/arm-none-eabi-gcc'), version: '13.2' });
    assert.equal(listed.warnings, 0);
    assert.deepEqual(log.slice(0, 2), ['nucleo: its Library modules, made for its pins: traffic.c (lib/traffic.fsm.json)',
      'nucleo: its program (2 C and assembly file(s) of nucleo/) for the STM32F401RE (Nucleo-F401RE), by arm-none-eabi-gcc 13.2 on this computer, in build/nodes/nucleo/firmware/.']);
    assert.match(fs.readFileSync(path.join(P.projectDir('nu'), 'build/nodes/nucleo/firmware/src/traffic.c'), 'utf8'), /^void traffic_tick\(void\) \{$/m, 'its C in the build\'s src/');
    assert.ok(!(await P.fileTree('nu')).includes('nucleo/traffic.c'), 'nothing written beside the node\'s sources');
    // (no arm-none-eabi-gcc on this computer: said; the ISE machine's image not used for an STM32)
    await assert.rejects(stm32Gcc(async () => ({ available: true, via: 'ssh', local: { reason: 'arm-none-eabi-gcc not found' } })),
      { message: 'an STM32 node\'s Build needs arm-none-eabi-gcc on this computer (the Arm GNU Toolchain): arm-none-eabi-gcc not found' });
  } finally {
    process.env.SILINX_WORKSPACE = prev;
    delete process.env.STUB_ADDR;
  }
});

test('#6647 silinx-cortexm\'s writeHex: 16 bytes a record, an extended linear address at each 64 KB, the entry; read back the same', () => {
  const bytes = Uint8Array.from({ length: 40 }, (_, i) => i);
  const text = writeHex([{ address: 0x0800fff8, bytes }], 0x08000101);
  assert.deepEqual(text.split('\n'), [
    ':020000040800F2', ':08FFF8000001020304050607E5', ':020000040801F1', ':1000000008090A0B0C0D0E0F1011121314151617F8',
    ':1000100018191A1B1C1D1E1F2021222324252627E8', ':0400000508000101ED', ':00000001FF', '']);
  const r = readHex(text);
  assert.deepEqual([r.entry, r.segments.length, r.segments[0].address, [...r.segments[0].bytes]], [0x08000101, 1, 0x0800fff8, [...bytes]]);
  assert.equal(writeHex([]), ':00000001FF\n');
});
