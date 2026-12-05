// The MSP430 LaunchPads as Silinx's processor boards (#6648, phase 4b): the MSP-EXP430G2ET and the MSP-EXP430FR2433. A
// node's program (core/system-plan.js nodeMsp430) in the build plan (not built, given, not buildable: their lines);
// built by TI's msp430-elf-gcc in WebAssembly (core/msp430-node-build.js, as the browser and the local server build it;
// the pinned @silinx/msp430-gcc kept in a folder the tests share): its lines, its .hex and ELF, its memory report; a
// compiler's error by file and line; the starter run in the System Emulator (core/system-emu.js): the G2ET's D1 and the
// FR2433's LED1 blinking at half brightness, their buttons (the G2ET's S1 pulled up by the board; the FR2433's floating,
// the program's pull-up's); the boards' crystals not connected (the G2553's ACLK from LFXT1 stopped, said; OFIFG set
// again); the firmware as an ELF; the node's debugger (core/msp430-debug.js): a breakpoint at a C line, its call stack,
// its variables' and registers' changes; the boards' parts and their registries.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { normalizeSystem, mcuBoard } from '../core/system-doc.js';
import { processorProject, msp430Starter, BOARD_TYPES, boardType } from '../core/processor-board.js';
import { nodeMsp430, systemBuildPlan, planLines } from '../core/system-plan.js';
import { buildMsp430Node } from '../core/msp430-node-build.js';
import { systemPlan } from '../core/system-build.js';
import { emulationBoards, withBoards, watchBoards, boardStates, setBoardInput } from '../core/system-emu.js';
import { systemFromInputs } from '../core/system-run.js';
import { programRefusal } from '../core/system-program.js';
import { firmwareRefusal } from '../core/avr-compile.js';
import { BOARD_PARTS } from '../core/circuit-boards.js';
import { Msp430Board } from '../core/system-sim-msp430.js';
import { msp430Debug } from '../core/msp430-debug.js';
import { Msp430, parseElf, parseHex } from '../packages/silinx-msp430/src/index.js';
import { MSP430_GCC } from '../core/msp430-gcc-pin.js';

process.env.SILINX_MSP430_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);
const { serverMsp430Gcc } = await import('../server/msp430-gcc.js');
const gcc = await serverMsp430Gcc();
const MS = 1e9;
const node = (board, id, firmware = `${id}/${id}.hex`) => ({ id, kind: 'mcu', board, firmware, interfaces: [] });
const sysOf = (n) => normalizeSystem({ name: 's', nodes: [n], links: [] });

/** The node's main.c built: buildMsp430Node's result. */
async function built(board, id, c = msp430Starter(board)) {
  const n = node(board, id), prog = nodeMsp430(n, [`${id}/main.c`]);
  return { n, prog, r: await buildMsp430Node(gcc, n, prog, async () => c) };
}
function emulate(n, hex) {
  const sys = sysOf(n), plan = systemPlan(sys, {});
  const inputs = { plan, netlists: {}, firmware: { [n.id]: { name: n.firmware, data: hex } } };
  const boards = emulationBoards(sys, inputs);
  const r = systemFromInputs(sys, withBoards(inputs, boards));
  watchBoards(r.sim, boards);
  return { sim: r.sim, boards };
}

test('#6648 the boards: their device, pins (Energia\'s names), LEDs, buttons, UARTs; Board Type msp430; New Project\'s starter', () => {
  const g = mcuBoard('msp-exp430g2et'), f = mcuBoard('msp-exp430fr2433');
  assert.deepEqual([g.arch, g.chip, g.mcu, g.pins.length, g.led, g.buttons, g.pullups, g.crystal, g.uarts.UCA0], ['msp430', 'msp430g2553', 'MSP430G2553', 16, 'P1_0', { S1: 'P1_3' }, ['S1'], false, { tx: 'P1_2', rx: 'P1_1' }]);
  assert.deepEqual(Object.keys(g.leds), ['D1', 'D2', 'D3 red', 'D3 green', 'D3 blue']);
  assert.deepEqual([f.chip, f.pins.length, f.buttons, f.pullups, f.uarts.UCA0, Object.values(f.leds)], ['msp430fr2433', 17, { S1: 'P2_3', S2: 'P2_7' }, [], { tx: 'P1_4', rx: 'P1_5' }, [['P1_0', 'red'], ['P1_1', 'green']]]);
  assert.deepEqual(BOARD_TYPES.at(-1), { id: 'msp430', label: 'MSP430 LaunchPad' });
  assert.equal(boardType('msp-exp430fr2433'), 'msp430');
  const p = processorProject({ name: 'lp', files: [] }, 'msp-exp430g2et');
  assert.deepEqual([p.node, p.firmware, p.writes.map((w) => w.path)], ['g2et', 'g2et/g2et.hex', ['lp.sys.json', 'g2et/main.c']]);
  assert.match(p.writes[1].text, /^\/\* main\.c: the starter program of an MSP-EXP430G2ET project \(its MSP430G2553\)\. Its LED D1 \(P1\.0, green\)/);
  // (the Circuit editor's parts: J1, J2 and J3's pins, their port pins at 3.3 V)
  const part = BOARD_PARTS.find((x) => x.type === 'msp-exp430fr2433');
  assert.deepEqual([part.pins.length, part.pins.filter((q) => q.dir === 'board').map((q) => q.name).sort(), part.bridges], [22, [...f.pins].sort(), [[20, 22]]]);
  assert.deepEqual(BOARD_PARTS.find((x) => x.type === 'msp-exp430g2et').pins.filter((q) => q.dir === 'nc').map((q) => q.name), ['TEST', 'RST']);
});

test('#6648 the build plan: an MSP430 node\'s C to its .hex (not built, given, not buildable), programmed by its eZ-FET', () => {
  const lines = (n, files, exists = files) => planLines(systemBuildPlan(sysOf(n), { files, exists }))[1];
  assert.equal(lines(node('msp-exp430g2et', 'lp'), ['lp/main.c']), '  lp: not built (no lp/lp.hex yet); compiled by Silinx\'s msp430-elf-gcc to lp/lp.hex, programmed by its eZ-FET (Spy-Bi-Wire)');
  assert.equal(lines(node('msp-exp430fr2433', 'fr', 'fr/made.hex'), ['fr/made.hex']), '  fr: given (its firmware fr/made.hex, no C to build); its image fr/made.hex, programmed by its eZ-FET (Spy-Bi-Wire)');
  assert.equal(lines(node('msp-exp430fr2433', 'fr', null), ['fr/notes.txt']), '  fr: not buildable (no C or assembly in its folder fr/ (its main.c: write one)); programmed by its eZ-FET (Spy-Bi-Wire)');
  // (its sources: the folder's C, headers and assembly, its build/ left out)
  assert.deepEqual(nodeMsp430(node('msp-exp430fr2433', 'fr'), ['fr/main.c', 'fr/led.h', 'fr/fast.s', 'fr/swap.S', 'fr/notes.txt', 'fr/build/x.c', 'other/a.c']),
    { device: 'msp430fr2433', sources: ['fr/fast.s', 'fr/led.h', 'fr/main.c', 'fr/swap.S'], hex: 'fr/fr.hex' });
  assert.deepEqual(nodeMsp430(node('arduino-uno', 'u'), ['u/main.c']), { error: 'u: its board arduino-uno is not an MSP430 LaunchPad' });
  assert.equal(firmwareRefusal(node('msp-exp430g2et', 'lp')), null, 'Silinx builds it');
  assert.equal(programRefusal({ id: 'lp', programmer: 'mspdebug', image: 'lp/lp.hex', state: 'up to date' }), 'an MSP430 LaunchPad is not programmed by Silinx yet: load its lp/lp.hex with UniFlash or mspdebug');
});

test('#6648 built by msp430-elf-gcc: its lines, its .hex and ELF, its memory, no warnings; a compiler\'s error at its file and line', async () => {
  const { r } = await built('msp-exp430fr2433', 'fr');
  assert.equal(r.ok, true, r.lines.join('\n'));
  assert.deepEqual(r.lines.map((l) => l.replace(/\d+ bytes/, 'N bytes')).slice(0, 2), [
    'System node fr: its program (1 C and assembly file(s) of fr/) for the MSP430FR2433 (MSP-EXP430FR2433), by Silinx\'s msp430-elf-gcc 9.3.1 (TI\'s MSP430 toolchain in WebAssembly, @silinx/msp430-gcc 0.1.0).',
    'System node fr: its firmware fr/fr.hex, N bytes of the FRAM.']);
  assert.deepEqual(r.memory.rows.map((x) => x.name), ['Flash', 'RAM']);
  assert.equal(r.warnings, 0);
  assert.deepEqual([...r.elf.subarray(0, 4)], [0x7f, 0x45, 0x4c, 0x46]);
  // (the ELF's loaded bytes: the .hex's)
  assert.deepEqual(new Map(parseElf(r.elf)), new Map(parseHex(r.hex)));
  const bad = await built('msp-exp430g2et', 'lp', '#include <msp430.h>\nint main(void) {\n#warning check the clock\n    P1OUT = nothing;\n}\n');
  assert.equal(bad.r.ok, false);
  assert.deepEqual(bad.r.lines.slice(1), ['ERROR: lp/main.c:4:13: \'nothing\' undeclared (first use in this function)', 'WARNING: lp/main.c:3:2: #warning check the clock [-Wcpp]']);
  assert.equal(bad.r.error, 'lp: its program did not build (1 error(s), 1 warning(s))');
});

test('#6648 the System Emulator: the starters\' LEDs blinking; the G2ET\'s S1 (pulled up by the board), the FR2433\'s S1 (its program\'s pull-up)', async () => {
  for (const [board, id, led] of [['msp-exp430g2et', 'g2et', 'D1'], ['msp-exp430fr2433', 'fr2433', 'LED1']]) {
    const { n, r } = await built(board, id);
    const { sim, boards } = emulate(n, r.hex);
    const [b] = boards;
    assert.equal(b.inputs.find((i) => i.kind === 'btn').name, 'S1');
    sim.run(2000 * MS);
    assert.equal(Math.round(boardStates(sim, boards, 0, 2000 * MS)[id].lights[led] * 10) / 10, 0.5, `${board}: ${led} on half the time`);
  }
  // (a program that lights D1 while S1 is pressed: S1 released at 1, the board's pull-up)
  const copy = '#include <msp430.h>\nint main(void) {\n    WDTCTL = WDTPW | WDTHOLD;\n    P1DIR |= BIT0;\n    for (;;) P1OUT = (P1IN & BIT3) ? 0 : BIT0;\n}\n';
  const g = await built('msp-exp430g2et', 'g2et', copy);
  let { sim, boards } = emulate(g.n, g.r.hex);
  sim.run(10 * MS);
  assert.equal(boardStates(sim, boards, 0, 10 * MS).g2et.lights.D1, 0, 'S1 released: D1 off');
  setBoardInput(sim, boards[0], 'P1_3', 1);
  sim.run(20 * MS);
  assert.ok(boardStates(sim, boards, 10 * MS, 20 * MS).g2et.lights.D1 > 0.9, 'S1 pressed: D1 on');
  // (the FR2433's S1 on P2.3: released floating, read 1 through the program's pull-up; pressed 0: LED2 on)
  const fr = await built('msp-exp430fr2433', 'fr2433', '#include <msp430.h>\nint main(void) {\n    WDTCTL = WDTPW | WDTHOLD;\n    P1DIR |= BIT1;\n    P2REN |= BIT3;\n    P2OUT |= BIT3;\n    PM5CTL0 &= ~LOCKLPM5;\n    for (;;) P1OUT = (P2IN & BIT3) ? 0 : BIT1;\n}\n');
  ({ sim, boards } = emulate(fr.n, fr.r.hex));
  assert.deepEqual(boards[0].rest, [], 'nothing of the board pulls it');
  setBoardInput(sim, boards[0], 'P2_3', 1);
  sim.run(10 * MS);
  assert.ok(boardStates(sim, boards, 0, 10 * MS).fr2433.lights.LED2 > 0.9);
  setBoardInput(sim, boards[0], 'P2_3', 0);
  sim.run(20 * MS);
  assert.equal(boardStates(sim, boards, 10 * MS, 20 * MS).fr2433.lights.LED2 < 0.1, true, 'released: its pull-up\'s 1, LED2 off');
});

test('#6648 the G2ET\'s crystal not connected: ACLK from LFXT1 stopped (said), LFXT1OF set, OFIFG set again after a clear; the VLO runs', () => {
  const cpu = new Msp430('MSP430G2553', { crystal: false });
  cpu.r[2] = 0;   // (no program: in LPM4 from its reset, its clocks off; awake here)
  cpu.clocks.checkStops();
  assert.equal(cpu.bus.read8(0x0053) & 1, 1, 'LFXT1OF');
  assert.equal(cpu.clocks.freq('ACLK'), 0);
  assert.deepEqual(cpu.log, ['ACLK has no clock: LFXT1 is in its crystal\'s mode (BCSCTL3\'s LFXT1S 0) and no crystal is connected (the VLO: LFXT1S_2)']);
  cpu.bus.write8(0x0002, cpu.bus.read8(0x0002) & ~0x02);
  assert.equal(cpu.bus.read8(0x0002) & 0x02, 0x02, 'OFIFG set again: the fault lasts');
  cpu.bus.write8(0x0053, 0x20);   // (LFXT1S_2: the VLO)
  assert.deepEqual([cpu.clocks.freq('ACLK'), cpu.bus.read8(0x0053) & 1], [12000, 0]);
  cpu.bus.write8(0x0002, 0);
  assert.equal(cpu.bus.read8(0x0002) & 0x02, 0);
  const withCrystal = new Msp430('MSP430G2553');
  withCrystal.r[2] = 0;
  withCrystal.clocks.checkStops();
  assert.equal(withCrystal.clocks.freq('ACLK'), 32768, 'with its crystal (the package\'s default)');
});

test('#6648 the node\'s firmware as its ELF; its debugger: a breakpoint at a C line, the call stack, the variables\' and registers\' changes', async () => {
  const c = '#include <msp430.h>\nvolatile int count;\n__attribute__((noinline)) static void bump(void) {\n    count++;\n}\nint main(void) {\n    WDTCTL = WDTPW | WDTHOLD;\n    for (;;) bump();\n}\n';
  const r = await gcc.build({ files: { 'main.c': c }, device: 'msp430g2553', debug: true });
  assert.equal(r.ok, true, r.log);
  const debug = msp430Debug(r.elf, { 'main.c': 'lp/main.c' }, 'msp430g2553');
  const line = debug.lines.find((l) => l.file === 'lp/main.c' && l.line === 4);
  const fw = { name: 'lp/lp.elf', data: r.elf, debug, vars: debug.data.filter((v) => v.size <= 4), breaks: [{ addr: line.addr, file: 'lp/main.c', line: 4 }] };
  const b = new Msp430Board({ device: 'MSP430G2553', crystal: false, firmware: fw });
  assert.equal(b.finished, null);
  assert.equal(b.debuggable(), true);
  b.run(1e9);
  const hit = b.takeBreak();
  assert.deepEqual([hit.file, hit.line], ['lp/main.c', 4]);
  assert.deepEqual(b.debugState().stack.map((f) => f.routine), ['bump', 'main', '__crt0_call_main'], 'the C runtime\'s call of main at its bottom');
  assert.ok(b.debugState().memory.some((row) => row.labels.some((l) => l.name === 'count')), 'the RAM\'s rows name its global');
  // (its variable's changes and its registers', watched; on again until the next stop)
  const seen = [], regs = [];
  b.watchVars((name, t, v) => seen.push([name, v]));
  b.watchRegs((name, t, v) => regs.push(name));
  b.resume({ mode: 'continue' });
  b.run(2e9);
  assert.deepEqual(seen.slice(0, 2), [['count', 0], ['count', 1]]);
  assert.ok(regs.includes('SP') && regs.includes('R12'), regs.join());
  assert.deepEqual(b.regNames().slice(-2), [['SP', 16], ['SR', 9]]);
  assert.deepEqual(b.messages(), []);
});
