// Build Plan's and Build All's lines in Portuguese (#9265, web/js/i18n-build.js): every line core/bench-plan.js's plan gives,
// each state, reason, build and programmer; Build All's own lines and each compiler's program and firmware lines; the uart-avr
// example's as its console shows them, exactly. No English word of theirs is left.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { ownBuildLines, planLine, planLines, systemBuildPlan, buildRecord } from '../core/bench-plan.js';
import { firmwareMemory, memoryLines } from '../core/mcu-memory.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

const ENGLISH = /\b(?:the|its|not|of|is|to|by|over|onto|built|build|building|compiled|assembled|programmed|yet|since|last|up|out|with|given|nothing|changed|removed|new|write|missing|made|outside|failed|left)\b/i;
const translated = (l) => { const pt = t(l); assert.notEqual(pt, l, l); assert.doesNotMatch(pt.replace(/\S*[/.]\S*/g, ''), ENGLISH, `${l}\n${pt}`); return pt; };

test('#9265 uart-avr: Build Plan and Build All in Portuguese, exactly', () => {
  const said = [
    ['Build plan (the FPGA nodes first, then the microcontrollers):', 'Plano de construção (primeiro as FPGAs, depois os microcontroladores):'],
    ['  fpga: not built (no build/nodes/fpga/build/uart.bit yet); built by the Silinx toolchain to build/nodes/fpga/build/uart.bit, programmed over JTAG',
      '  fpga: não construído (ainda não há build/nodes/fpga/build/uart.bit); construído pelo toolchain do Silinx para build/nodes/fpga/build/uart.bit, programado por JTAG'],
    ['  uno: not built (no uno/build/hello.hex yet); assembled by Silinx\'s AVR assembler to uno/build/hello.hex, programmed by avrdude (arduino-cli upload)',
      '  uno: não construído (ainda não há uno/build/hello.hex); assemblado pelo assembler AVR do Silinx para uno/build/hello.hex, programado pelo avrdude (arduino-cli upload)'],
    ['fpga: building (not built).', 'fpga: a construir (não construído).'],
    ['fpga: its module uart on basys2 (250), its constraints fpga/uart.ucf, built in build/nodes/fpga/.', 'fpga: o seu módulo uart na basys2 (250), as suas restrições fpga/uart.ucf, construído em build/nodes/fpga/.'],
    ['fpga: built, build/nodes/fpga/build/uart.bit.', 'fpga: construído, build/nodes/fpga/build/uart.bit.'],
    ['uno: its program uno/hello.asm for arduino-uno, by Silinx\'s AVR assembler.', 'uno: o seu programa uno/hello.asm para arduino-uno, pelo assembler AVR do Silinx.'],
    ['uno: its firmware uno/build/hello.hex, 148 bytes of the flash.', 'uno: o seu firmware uno/build/hello.hex, 148 bytes da flash.'],
    ['Build: 2 node(s) built (fpga, uno), 0 failed, 0 left as they were.', 'Construção: 2 dispositivo(s) construído(s) (fpga, uno), 0 falhado(s), 0 deixado(s) como estava(m).'],
    ['Build: 0 node(s) built, 1 failed (uno), 1 left as they were (fpga).', 'Construção: 0 dispositivo(s) construído(s), 1 falhado(s) (uno), 1 deixado(s) como estava(m) (fpga).'],
  ];
  assert.deepEqual(said.map(([en]) => t(en)), said.map(([, pt]) => pt));
});

const FPGA = { id: 'fpga', kind: 'fpga', board: 'basys2', variant: '250', module: 'uart', pins: { clk: 'B8' } };
const mcu = (id, board, o = {}) => ({ id, kind: 'mcu', board, ...o });

test('#9265 the plan\'s every wording: each state, reason, toolchain and programmer', () => {
  const seen = new Set();
  const plan = (nodes, o) => { for (const l of planLines(systemBuildPlan({ nodes }, o))) seen.add(l); };
  const boards = [mcu('uno', 'arduino-uno'), mcu('pic', 'explorer-1632'), mcu('nuc', 'nucleo-f401re'), mcu('msp', 'msp-exp430g2et'), mcu('pico', 'pico'), mcu('mb', 'microbit-v2'),
    mcu('cp', 'pico', { runtime: 'circuitpython' })];
  const src = ['uno/a.ino', 'pic/main.c', 'nuc/main.c', 'msp/main.c', 'pico/main.py', 'mb/main.py', 'cp/code.py', 'fpga/uart.vhd'];
  plan([FPGA, ...boards], { files: src });
  plan(boards, { files: src, sketch: 'arduino-cli' });
  plan([mcu('uno', 'arduino-uno'), mcu('pic', 'explorer-1632')], { files: ['uno/a.asm', 'pic/a.s'] });
  plan([FPGA, ...boards, mcu('x', 'nope')], { files: [] });   // (their folders empty: not buildable, each why)
  const hexes = boards.slice(0, 4).map((n) => ({ ...n, firmware: `${n.id}/x.hex` }));
  plan(hexes, { files: hexes.map((n) => n.firmware) });   // (given)
  plan(hexes, { files: [] });   // (their .hex missing)
  plan([{ ...FPGA, module: null }, { ...FPGA, id: 'b', board: null }, { ...FPGA, id: 'c', board: 'nope' }, { ...FPGA, id: 'd', pins: {} }], {});
  // out of date, each why; up to date
  const image = 'build/nodes/fpga/build/uart.bit', files = ['fpga/uart.vhd'], hashes = { 'fpga/uart.vhd': 'h' }, exists = [...files, image];
  const record = buildRecord(FPGA, files, hashes);
  plan([FPGA], { files, hashes, exists });
  plan([FPGA], { files, hashes, exists, records: { fpga: record } });
  plan([FPGA], { files, hashes: { 'fpga/uart.vhd': 'i' }, exists, records: { fpga: record } });
  plan([FPGA], { files: [...files, 'fpga/b.vhd'], hashes, exists, records: { fpga: record } });
  plan([FPGA], { files: [], hashes, exists, records: { fpga: record } });
  for (const [k, v] of Object.entries({ kind: 'k', board: 'nexys2', variant: '100', module: 'm', constraints: 'fpga/c.ucf', firmware: 'f', runtime: 'r', lang: 'l' })) {
    plan([FPGA], { files, hashes, exists, records: { fpga: { ...record, node: { ...record.node, [k]: v } } } });
  }
  const all = [...seen].join('\n');
  for (const s of ['up to date', 'out of date', 'not built', 'given', 'nothing to build', 'not buildable']) assert.match(all, new RegExp(`: ${s}\\b`), s);
  for (const s of ['built by the Silinx toolchain', 'avr-gcc', 'arduino-cli to', 'AVR assembler', 'XC16', 'silinx-pic24', 'arm-none-eabi-gcc', 'msp430-elf-gcc', 'JTAG', 'avrdude', 'PICkit', 'REPL', 'CIRCUITPY', 'MICROBIT', 'ST-Link', 'eZ-FET']) assert.ok(all.includes(s), s);
  for (const l of seen) translated(l);
  // a device's own Build refused, a reason within a reason's parentheses
  assert.equal(t(`uno: nothing to build: ${planLine(systemBuildPlan({ nodes: [mcu('uno', 'arduino-uno')] }).nodes[0]).slice(5)}`),
    'uno: nada para construir: não se pode construir (sem sketch na sua pasta uno/ (um .ino: escreva um, o seu programa, que chama <module>_init() e <module>_tick() dos seus desenhos)); programado pelo avrdude (arduino-cli upload)');
});

test('#9265 a build\'s own lines: each compiler\'s program, its firmware, its memory, its failure', () => {
  for (const l of [
    'uno: its sketch uno/a.ino (2 file(s) of uno/) for arduino-uno (arduino:avr:uno), by arduino-cli, in build/nodes/uno/firmware/.',
    'pic: its program pic/a.s for the PIC24FJ1024GB610 (Explorer 16/32), by silinx-pic24\'s assembler.',
    'nuc: its program (3 C and assembly file(s) of nuc/) for the STM32F401RE (Nucleo-F401RE), by arm-none-eabi-gcc 13.2, in build/nodes/nuc/firmware/.',
    'uno: its firmware set to uno/build/a.hex in bench.circ.json.', 'msp: its firmware msp/build/msp.hex, 3969 bytes of the FRAM.', 'nuc: its firmware nuc/build/nuc.hex, 900 byte(s) of flash.',
    'pic: its firmware pic/build/a.hex, 31 program word(s).', 'fpga: done.', 'ERROR: uno: uno: its sketch did not compile (1 error(s), 0 warning(s))', 'Process failed: the device(s) uno failed',
    'The bench has no FPGA or microcontroller to build.', 'the bench of \'Lab\' has no FPGA or microcontroller to build', 'a build of \'Lab\' is already running (job 3); wait for it or cancel it',
    ...memoryLines(firmwareMemory(mcu('uno', 'arduino-uno'), { flash: 40000, ram: 1900 })), ...memoryLines(firmwareMemory(mcu('pic', 'explorer-1632'), { flash: 31, assembly: true })),
  ]) translated(l);
  assert.equal(t('uno: a compiler\'s own words'), 'uno: a compiler\'s own words');
});

test('#9265 Build All\'s own lines, drawn in the interface\'s language, told from the toolchains\' output', () => {
  const own = ownBuildLines();
  const OURS = ['Build plan (the FPGA nodes first, then the microcontrollers):', '  fpga: not built (no x.bit yet)', '  uno: up to date', 'fpga: building (not built).',
    'fpga: its module uart on basys2 (250), its constraints fpga/uart.ucf, built in build/nodes/fpga/.'];
  const TOOLS = ['Silinx implementation with the Silinx toolchain (no ISE): P top=uart device=xc3s250ecp132-4', 'Device: xc3s250ecp132-4: device description', '=== SILINX STEP synth ===',
    '  Number of IOs: 24 out of 92 26%', 'Bitstream: build/uart.bit (169287 bytes, every feature in the bit database)', 'WARNING: fpga/uart.vhd:3: a tool\'s', ''];
  const THEN = ['fpga: built, build/nodes/fpga/build/uart.bit.', 'ERROR: uno: no sketch in its folder', 'Memory of uno (ATmega328P, Arduino Uno):', '  Flash: 2 of 32256 bytes (0%)', '  RAM: 0 of 2048 bytes (0%)',
    'Build: 1 node(s) built (fpga), 1 failed (uno), 0 left as they were.'];
  const said = [...OURS, ...TOOLS, ...THEN];
  assert.deepEqual(said.filter(l => own(l)), [...OURS, ...THEN]);
});
