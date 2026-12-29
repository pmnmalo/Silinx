// The Arduino Uno R4 Minima as one of Silinx's processor boards (#10124): its row and its class; its program in the build
// plan (not built, given, not buildable; not programmed yet, said); built by clang as the browser edition and the local
// server build it (core/ra4m1-device-build.js, server/stm32-device-build.js: its lines, its .hex the ELF's image from
// 0x4000, its memory report after the bootloader's 16 KB; an error and a warning by file and line); its starter on the
// bench (core/bench-emu.js): L blinking, its TX and RX LEDs on at 0 and off while floating; a function and an assembly
// routine of its program tried; its pins' 5 V against a 3.3 V input in Check Bench; the MCP server's Build, breakpoints and variables; its drawing where its pinout has it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './ui/core-hooks.js';
import { clangRun } from './stm32-lib.mjs';
import { scratchEnv } from './server-helpers.js';
import { mcuBoard, mcuType, normalizeSystem, readBenchModel } from '../core/bench-doc.js';
import { nodeArm, nodeRa4m1, systemBuildPlan, planLines } from '../core/bench-plan.js';
import { processorProject } from '../core/processor-board.js';
import { buildRa4m1Node } from '../core/ra4m1-device-build.js';
import { programRefusal } from '../core/bench-program.js';
import { systemPlan } from '../core/bench-build.js';
import { emulationBoards, withBoards, watchBoards, boardStates } from '../core/bench-emu.js';
import { systemFromInputs } from '../core/bench-run.js';
import { checkSystem } from '../core/bench-check.js';
import { BOARD_ART, BOARD_PARTS } from '../core/circuit-boards.js';
import { buildStm32Try, tryStm32Function } from '../core/try-c-stm32.js';
import { buildStm32Asm } from '../core/try-asm-stm32.js';
import { tryRoutine } from '../core/try-routine.js';
import { UNO_R4_MINIMA_PINS } from '../core/bench-sim-ra4m1.js';
import { readElf, readHex } from '../packages/silinx-cortexm/src/index.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

const MS = 1e9, ID = 'uno-r4-minima';
const node = (firmware = 'u/build/u.hex') => ({ id: 'u', kind: 'mcu', board: ID, firmware, interfaces: [] });
const sysOf = (n) => normalizeSystem({ name: 's', nodes: [n], links: [] });
const STARTER = processorProject({ name: 'p' }, ID).writes.find((w) => /main\.c$/.test(w.path)).text;
const built = async (c = STARTER) => { const n = node(), prog = nodeRa4m1(n, ['u/main.c']); return { n, prog, r: await buildRa4m1Node(n, prog, async () => c, clangRun) }; };

test('#10124 its row: an Arduino in New Project, its RA4M1 a kind of its own, C, 5 V, its header\'s pins the engine\'s', () => {
  const b = mcuBoard(ID);
  assert.deepEqual([b.name, mcuType(b), b.arch, b.build, b.mcu, b.clockHz, b.vio, b.led, b.langs, b.programmer ?? null], ['Arduino Uno R4 Minima', 'avr', 'ra4m1', 'ra4m1', 'RA4M1', 48e6, 5, 'D13', ['c'], null]);
  assert.deepEqual([...b.pins].sort(), Object.keys(UNO_R4_MINIMA_PINS).sort());
});

test('#10124 the build plan: its C to its .hex by Silinx\'s clang; a firmware given; no C; its board not programmed yet, said', () => {
  const plan = (n, files, exists = files) => { const p = systemBuildPlan(sysOf(n), { files, exists }); return [planLines(p)[1], programRefusal(p.nodes[0])]; };
  assert.deepEqual(plan(node(), ['u/main.c']), ['  u: not built (no u/build/u.hex yet); compiled by Silinx\'s clang to u/build/u.hex', 'Silinx does not program its board yet (its firmware is u/build/u.hex)']);
  assert.deepEqual(plan(node('u/made.hex'), ['u/made.hex']), ['  u: given (its firmware u/made.hex, no C to build); its image u/made.hex', 'Silinx does not program its board yet (its firmware is u/made.hex)']);
  assert.deepEqual(plan(node(null), ['u/notes.txt']), ['  u: not buildable (no C in its folder u/ (its main.c: write one))', 'it has nothing to program (no C in its folder u/ (its main.c: write one))']);
  assert.deepEqual(nodeArm(node(), ['u/main.c', 'u/a.h', 'u/build/x.c', 'v/b.c']), { part: 'ra4m1', sources: ['u/a.h', 'u/main.c'], hex: 'u/build/u.hex' });
  assert.deepEqual(nodeRa4m1({ id: 'x', kind: 'mcu', board: 'arduino-uno' }, ['x/main.c']), { error: 'x: its board arduino-uno is not an Arduino Uno R4' });
});

test('#10124 built by clang: its lines, its .hex the ELF\'s image from 0x4000, its memory after the bootloader; no warning; an error and a warning by file and line', async () => {
  const { r } = await built();
  assert.equal(r.ok, true, r.error);
  const elf = readElf(r.elf), flash = elf.segments.reduce((s, x) => s + x.bytes.length, 0);
  assert.equal(r.lines.length, 5);
  assert.deepEqual([r.lines[0], r.lines[1], r.lines[2], r.lines[3], r.warnings], [
    'u: its program (1 C and assembly file(s) of u/) for the RA4M1 (Arduino Uno R4 Minima), by clang and lld in this browser.',
    `u: its firmware u/build/u.hex, ${flash} byte(s) of flash.`, 'Memory of u (RA4M1, Arduino Uno R4 Minima):',
    `  Flash: ${flash} of 245760 bytes (0%)`, 0]);
  assert.match(r.lines[4], /^ {2}RAM: \d+ of 32768 bytes \(0%\), its static data \(its global variables\)$/);
  const hex = readHex(r.hex), bytes = (s) => new Map(s.flatMap((x) => [...x.bytes].map((v, i) => [x.address + i, v])));
  assert.deepEqual(bytes(hex.segments), bytes(elf.segments));
  assert.equal(Math.min(...hex.segments.map((s) => s.address)), 0x4000);
  const bad = await built('#include "ra4m1.h"\nint f(void) {\n  int unused;\n  return 1;\n}\nint main(void) {\n  return missing;\n}\n');
  assert.equal(bad.r.error, 'its program did not build (1 error(s), 1 warning(s))');
  assert.deepEqual(bad.r.lines.slice(1), ['ERROR: u/main.c:7:10: use of undeclared identifier \'missing\'', 'WARNING: u/main.c:3:7: unused variable \'unused\' [-Wunused-variable]']);
});

test('#10124 the local server\'s Build: by clang in WebAssembly, its .hex and its ELF written; no arm-none-eabi-gcc asked for', async () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-uno-r4-ws-')), prev = process.env.SILINX_WORKSPACE;
  process.env.SILINX_WORKSPACE = ws;
  try {
    const P = await import('../server/projects.js');
    const { compileStm32NodeClang } = await import('../server/stm32-device-build.js');
    await P.createProject({ name: 'r4', start: 'multi', bench: false });
    const made = processorProject(await P.readProject('r4'), ID);
    for (const w of made.writes) await P.writeFile('r4', w.path, w.text);
    const n = readBenchModel(made.writes[0].text).system.nodes[0], log = [];
    assert.deepEqual([n.id, n.board, n.firmware], ['unor4', ID, 'unor4/build/unor4.hex']);
    const r = await compileStm32NodeClang({ log: (l) => log.push(l), checkCancelled() {} }, 'r4', { files: await P.fileTree('r4') }, n, clangRun);
    assert.deepEqual([r.node, r.hex, r.warnings], ['unor4', 'unor4/build/unor4.hex', 0]);
    assert.match(log[0], /^unor4: its program \(1 C and assembly file\(s\) of unor4\/\) for the RA4M1 \(Arduino Uno R4 Minima\), by clang/);
    assert.equal(readHex(await P.readFile('r4', 'unor4/build/unor4.hex')).segments[0].address, 0x4000);
    assert.match(await P.readFile('r4', 'build/nodes/unor4/firmware.elf.b64'), /^f0VMR/);
  } finally { process.env.SILINX_WORKSPACE = prev; fs.rmSync(ws, { recursive: true, force: true }); }
});

/** The program `c` on the bench alone: a function giving the board's state over [t0, t1] ms, and the run. */
async function bench(c) {
  const { n, r } = await built(c);
  assert.deepEqual([r.ok, r.warnings], [true, 0], r.error);
  const sys = sysOf(n), inputs = { plan: systemPlan(sys, {}), netlists: {}, firmware: { u: { name: n.firmware, data: r.hex } } };
  const boards = emulationBoards(sys, inputs), run = systemFromInputs(sys, withBoards(inputs, boards));
  watchBoards(run.sim, boards);
  return { boards, sim: run.sim, over: (t0, t1) => { run.sim.run(t0 * MS); boardStates(run.sim, boards, 0, t0 * MS); run.sim.run(t1 * MS); return boardStates(run.sim, boards, t0 * MS, t1 * MS).u; } };
}

test('#10124 on the bench: the starter\'s L on half of each second; TX and RX lit at 0, off at 1 and while floating; no message', async () => {
  const s = await bench();
  assert.deepEqual([s.boards[0].board.id, s.boards[0].led, s.boards[0].leds], [ID, 'D13', [{ name: 'TX', pin: 'P012', colour: 'yellow', on: 0 }, { name: 'RX', pin: 'P013', colour: 'yellow', on: 0 }]]);
  const a = s.over(0, 1000);
  assert.equal(Math.round(a.led * 10) / 10, 0.5);
  assert.deepEqual([a.lights, s.sim.messages('warning'), s.sim.messages('error')], [{ TX: 0, RX: 0 }, [], []], 'P012 and P013 not driven: off');
  const lit = await bench('#include "ra4m1.h"\nint main(void) {\n  R_PORT0->PODR = 1U << 13;\n  R_PORT0->PDR = 3U << 12;\n  for (;;) { }\n}\n');
  const b = lit.over(10, 20);
  assert.deepEqual([b.led, b.lights], [0, { TX: 1, RX: 0 }], 'P012 at 0, P013 at 1');
});

test('#10124 Try it: a C function called with its arguments, an assembly routine with its registers, on the RA4M1', async () => {
  const c = '#include "ra4m1.h"\nint add(int a, int b) { return a + b; }\nint main(void) { return add(1, 2); }\n';
  const n = node(), prog = nodeRa4m1(n, ['u/main.c']);
  const r = await tryStm32Function({ build: (o) => buildStm32Try(n, prog, async () => c, clangRun, o.harness), board: ID, files: { 'main.c': c }, file: 'main.c', fn: 'add', args: [20, 22] });
  assert.equal(r.error, undefined);
  assert.match(r.lines.join('\n'), /\b42\b/);
  const s = '    .syntax unified\n    .thumb\n    .text\n    .global twice\n    .type twice, %function\n    .thumb_func\ntwice:\n    adds r0, r0, r0\n    bx lr\n';
  const main = '#include "ra4m1.h"\nint twice(int);\nint main(void) { return twice(1); }\n', texts = { 'u/main.c': main, 'u/twice.s': s };
  const p = nodeRa4m1(n, Object.keys(texts));
  const t = await tryRoutine({ board: ID, source: s, file: 'u/twice.s', label: 'twice', regs: { r0: 21 }, build: () => buildStm32Asm(n, p, async (f) => texts[f], clangRun) });
  assert.equal(t.error, undefined);
  assert.deepEqual([t.returned, t.regs.r0[1], t.warnings], [true, 42, []]);
});

test('#10124 Check Bench: a 3.3 V board on its UART: its 5 V output on an input that does not take it, and the board\'s high under the 4 V it needs (#5498), each a warning', () => {
  const uart = (name) => [{ name, kind: 'uart', baud: 9600, frame: '8N1' }];
  const levels = (board, name) => checkSystem(normalizeSystem({ name: 's', nodes: [{ id: 'u', kind: 'mcu', board: ID, interfaces: uart('SCI2') }, { id: 'b', kind: 'mcu', board, interfaces: uart(name) }],
    links: [{ id: 'serial', kind: 'uart', a: 'u.SCI2', b: `b.${name}` }] }), {}).filter((x) => /\d V/.test(x.message)).map((x) => `${x.severity}: ${x.message}`);
  const low = (pin) => `warning: serial: b's ${pin}, a 3.3 V output, drives u's D0, a 5 V input of the Arduino Uno R4 Minima: the input may not read it high (at most 3.3 V, it needs 4 V); use a level shifter`;
  assert.deepEqual(levels('pico', 'UART0'), ['warning: serial: u\'s D1, a 5 V output, drives b\'s GP1, a 3.3 V input of the Raspberry Pi Pico: the real board may be damaged; use a level shifter or a divider', low('GP0')]);
  // (a Nucleo-F401RE's PA3 takes 5 V)
  assert.deepEqual(levels('nucleo-f401re', 'USART2'), [low('PA2')]);
});

test('#10124 its drawing: its outline 68.6 x 53.3 mm (2.7 x 2.1 inch), its headers an Uno\'s with BOOT, 0.74 inch from the left; its LEDs on the board, their tips', async () => {
  const { arduinoArt, UNO_R4_LEDS } = await import('../web/js/emulator-arduino.js');
  const { mcuPlaces } = await import('../web/js/circuit-draw-mcu.js');
  const { ledTip, partTip } = await import('../web/js/circuit-draw-tips.js');
  const a = BOARD_ART[ID], part = BOARD_PARTS.find((p) => p.type === ID), uno = BOARD_PARTS.find((p) => p.type === 'arduino-uno');
  assert.deepEqual([a.w / a.pitch, a.h / a.pitch, Math.round(100 * a.pin1[0] / a.pitch) / 100], [27, 21, 7.4]);
  const at = (p) => Object.fromEntries(p.pins.filter((q) => q.name !== 'BOOT').map((q) => [q.name + (q.name === 'GND' ? q.dx : ''), [q.dx, q.dy]]));
  assert.deepEqual(at(part), at(uno), 'a shield\'s pins');
  assert.deepEqual(part.pins.filter((q) => q.name === 'BOOT').map((q) => [q.dx, q.dy]), [[4, 19]]);
  const art = arduinoArt(mcuBoard(ID));
  assert.deepEqual(mcuPlaces(ID).map((q) => [q.kind, q.part, q.x, q.y]), Object.entries(UNO_R4_LEDS).map(([s, p]) => ['led', s, p.x, p.y]));
  for (const p of [art.l, art.on, ...Object.values(UNO_R4_LEDS)]) assert.ok(p.x > 0 && p.x < a.w && p.y > 0 && p.y < a.h);
  assert.deepEqual([ledTip(ID), partTip(ID, 'TX'), partTip(ID, 'RX')], ['LED L (D13)', 'TX (P012)', 'RX (P013)']);
  assert.doesNotMatch(art.art, /NaN|undefined/);
  for (const s of ['UNO R4', 'MINIMA', 'BOOT', 'SWD', 'ICSP', 'RA4M1']) assert.ok(art.art.includes(`>${s}<`), s);
});

// (D12, the RA4M1's P110, pulled up, then driven to 0: a circuit on it hears the pull's 1 back; a real short is its circuit's to say)
test('#10124 #10295 its D12, pulled up, then driven to 0: on a gate\'s input no short circuit said; wired to its 5V, said once, by its circuit', { timeout: 300000 }, async () => {
  const tmp = await scratchEnv('silinx-uno-r4-d12-');
  try {
    const { handle } = await import('../server/mcp.js');
    const P = await import('../server/projects.js');
    const ok = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return r.structuredContent; };
    const main = '#include "ra4m1.h"\nint main(void) {\n  R_PMISC->PWPR = 0;\n  R_PMISC->PWPR = R_PMISC_PWPR_PFSWE_Msk;\n  R_PFS->PORT[1].PIN[10].PmnPFS = R_PFS_PORT_PIN_PmnPFS_PCR_Msk;\n  for (volatile int i = 0; i < 2000; i++) { }\n  R_PFS->PORT[1].PIN[10].PmnPFS = 4;\n  for (;;) { }\n}\n';
    for (const [name, wires, want] of [['gate', (u) => [{ op: 'add', type: '7404', id: 'U1', at: [u.x + 60, u.y] }, { op: 'wire', from: `${u.id}.D12`, to: 'U1.1' }], 0], ['rail', (u) => [{ op: 'wire', from: `${u.id}.D12`, to: `${u.id}.5V` }], 1]]) {
      await ok('new_project', { name, board: ID });
      await ok('write_file', { project: name, path: 'unor4/main.c', text: main });
      const n = { id: 'unor4', kind: 'mcu', board: ID, firmware: 'unor4/build/unor4.hex' }, prog = nodeRa4m1(n, await P.fileTree(name));
      const b = await buildRa4m1Node(n, prog, (f) => P.readFile(name, f), clangRun);
      assert.equal(b.ok, true, b.error);
      await P.writeFile(name, prog.hex, b.hex);
      const u = JSON.parse(await P.readFile(name, 'bench.circ.json')).parts.find((p) => p.type === ID);
      await ok('edit_circuit', { project: name, path: 'bench.circ.json', operations: wires(u) });
      const s = await ok('try_it', { project: name, bench: 'bench.circ.json', time_ns: 5e6 });
      assert.deepEqual([s.warnings.length, s.errors], [want, []], s.warnings.join('\n'));
      if (want) assert.match(s.warnings[0], /^bench: a short circuit at [\d.]+ µs: unor4 D12, unor4 pin 23 \(5V\) driven to 0 and 1 at once$/);
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('#10124 the MCP: a new project of the board, its Build, Simulate stopped at a line of its C with its call stack, its globals and registers in the VCD; the messages in Portuguese', { timeout: 300000 }, async () => {
  const tmp = await scratchEnv('silinx-uno-r4-mcp-');
  try {
    const { handle } = await import('../server/mcp.js');
    const P = await import('../server/projects.js');
    const { readVcd } = await import('../core/vcd.js');
    let id = 0;
    const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
    const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.content[0].text); return r; };
    await ok('new_project', { name: 'r4', board: ID });
    const main = '#include "ra4m1.h"\nint count;\n__attribute__((noinline)) int bump(int by) {\n  count += by;\n  return count;\n}\nint main(void) {\n  for (;;) {\n    bump(3);\n    R_PORT1->PODR ^= 1U << 11;\n  }\n}\n';
    await ok('write_file', { project: 'r4', path: 'unor4/main.c', text: main });
    await ok('set_process_properties', { project: 'r4', simulation: { breakpoints: [{ file: 'unor4/main.c', line: 4 }] } });
    // (built first: its .hex is not there)
    const r = await ok('simulate', { project: 'r4', time_ns: 1e6, debug: ['out', 'continue'] });
    const said = r.content[0].text.split('\n').filter((l) => /Call stack/.test(l)).map((l) => l.replace(/^.*Call stack: /, ''));
    assert.deepEqual(said.map((l) => l.split(' ← ')[0]), ['bump (unor4/main.c:4)', 'main (unor4/main.c:10)', 'bump (unor4/main.c:4)']);
    assert.deepEqual([r.structuredContent.warnings, r.structuredContent.errors], [[], []]);
    assert.ok((await P.fileTree('r4')).includes('unor4/build/unor4.hex'));
    const sigs = [...readVcd(fs.readFileSync(path.join(P.projectDir('r4'), r.structuredContent.vcd), 'utf8')).signals.keys()];
    assert.deepEqual(sigs.filter((k) => k.includes('.vars.')), ['r4.unor4.vars.count']);
    assert.ok(sigs.includes('r4.unor4.regs.R0'));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  assert.equal(t('Silinx does not program its board yet (its firmware is u/build/u.hex)'), 'O Silinx ainda não programa a sua placa (o seu firmware é u/build/u.hex)');
  assert.equal(t('x: its board arduino-uno is not an Arduino Uno R4'), 'x: a sua placa arduino-uno não é um Arduino Uno R4');
});
