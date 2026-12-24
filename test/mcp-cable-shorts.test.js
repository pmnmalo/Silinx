// A short over a cable (#10305), said by the bench's scheduler (core/bench-sim.js: SystemSim.shorts), for every board and
// not by the STM32 alone: two boards of each engine (the Uno's, the Pico's, the Pico 2's, the Nucleo's, the Uno R4's, the G2553
// LaunchPad's, the Explorer 16/32's, the ESP32's, the ESP32-C3's in MicroPython and in C, an FPGA's) with a GPIO cable, through the MCP's try_it:
// `na` drives the line to 0, `nb`, whose end is its input, drives it to 1 (one warning, on `nb`), then pulls it up only
// (none), whichever board is on the bench first.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { clangRun } from './stm32-lib.mjs';
import { hexOf } from './pic24-node-lib.mjs';
import { avrAssemble } from '../core/avr-asm.js';
import { nodeArm } from '../core/bench-plan.js';
import { buildStm32Node } from '../core/stm32-device-build.js';
import { buildRa4m1Node } from '../core/ra4m1-device-build.js';
import { nodeProgramOf, compileProgram } from '../core/device-program-build.js';
import { clangRunner } from '../server/stm32-device-build.js';
import { RISCV } from './esp32c3-riscv-lib.mjs';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-shorts-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function ok(name, args) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  return { text: r.content[0].text, data: r.structuredContent };
}

// an MSP430's Intel HEX: the watchdog stopped, then `ops` ([bis.b or bic.b, a bit, a register]…), then a loop
const msp = (at, wdt, ops) => {
  const w = [0x40b2, 0x5a80, wdt, ...ops.flat(), 0x3fff], bytes = w.flatMap(x => [x & 255, x >> 8]), out = [];
  const line = (a, b0) => { const b = [b0.length, a >> 8, a & 255, 0, ...b0]; return `:${[...b, -b.reduce((x, y) => x + y, 0) & 255].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase()}\n`; };
  for (let i = 0; i < bytes.length; i += 16) out.push(line(at + i, bytes.slice(i, i + 16)));
  return `${out.join('')}${line(0xfffe, [at & 255, at >> 8])}:00000001FF\n`;
};
const BIS = 0xd0f2, BIC = 0xc0f2;
const py = n => ({ 0: `Pin(${n}, Pin.OUT, value=0)`, 1: `Pin(${n}, Pin.OUT, value=1)`, up: `Pin(${n}, Pin.IN, Pin.PULL_UP)` });
const python = n => how => ['main.py', `import time\nfrom machine import Pin\np = ${py(n)[how]}\nwhile True:\n    time.sleep_ms(10)\n`];
const nucleo = how => ['main.c', `#include "stm32.h"\nint main(void) {\n  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN;\n  ${how === 'up' ? 'GPIOA->PUPDR |= 1UL;' : `GPIOA->BSRR = 1UL << ${how === 1 ? 0 : 16};\n  GPIOA->MODER |= 1UL;`}\n  for (;;) { }\n}\n`];
// (D12, the RA4M1's P110, by its PmnPFS: PODR 1, PDR 4, its pull-up PCR 0x10; 'drain': an open drain at 0, NCODR 0x40)
const unoR4 = how => ['main.c', `#include "ra4m1.h"\nint main(void) {\n  R_PMISC->PWPR = 0;\n  R_PMISC->PWPR = R_PMISC_PWPR_PFSWE_Msk;\n  R_PFS->PORT[1].PIN[10].PmnPFS = ${{ 0: 4, 1: 5, up: 0x10, drain: 0x44 }[how]};\n  for (;;) { }\n}\n`];
// (each its own module's name: a design of the bench is found by it)
const fpga = how => [`pin_${how}.vhd`, `library ieee;\nuse ieee.std_logic_1164.all;\nentity pin_${how} is\n  port (clk : in std_logic; p : inout std_logic; led : out std_logic);\nend pin_${how};\narchitecture rtl of pin_${how} is\n  signal n : std_logic := '0';\nbegin\n`
  + `  process (clk) begin\n    if rising_edge(clk) then n <= not n; end if;\n  end process;\n${how === 0 ? "  p <= '0';\n  led <= n;\n" : `  p <= '1' when ${how === 1 ? "n = '0' or n = '1'" : "n = '0' and n = '1'"} else 'Z';\n  led <= p xor n;\n`}end rtl;\n`];

// the ESP32-C3's program in C, its .hex by the RISC-V compiler, no warning ('drain': an open drain at 0)
async function c3(how) {
  const text = `#include "silinx.h"\nint main(void) {\n  gpio_init(4);\n  ${how === 'up' ? 'gpio_pull_up(4);' : `gpio_put(4, ${how === 1 ? 1 : 0});\n  ${how === 'drain' ? 'GPIO_PIN(4) |= 4u;\n  ' : ''}gpio_set_dir(4, GPIO_OUT);`}\n  for (;;) { }\n}\n`;
  const node = { id: 'c3', kind: 'mcu', board: 'esp32-c3-devkitm', lang: 'c', firmware: 'c3/build/c3.hex', interfaces: [] }, { kind, prog } = nodeProgramOf(node, ['c3/main.c']);
  const b = await compileProgram(kind, prog, { node, files: ['c3/main.c'], read: async () => text, log() {}, tools: { clangRiscv: async () => clangRunner(() => {}, { module: RISCV }) } });
  assert.deepEqual([b.ok, b.warnings], [true, 0], b.lines.join('\n'));
  return ['p.hex', b.hex];
}

/** Each engine's board (its type its name's, else `type`; `lang` its program's): its pin, its program for `how` (0 or 1: driven; 'up': pulled up only), [its file, its text], the run's time (ms). */
const BOARDS = {
  'arduino-uno': { pin: 'D2', ms: 20, program: how => ['p.hex', avrAssemble([`ldi r16, ${how === 'up' ? 0 : 4}`, 'out 0x0A, r16', `ldi r17, ${how === 0 ? 0 : 4}`, 'out 0x0B, r17', 'end: rjmp end']).hex] },
  pico: { pin: 'GP2', ms: 400, program: python(2) },
  pico2: { pin: 'GP2', ms: 400, program: python(2) },
  'nucleo-f401re': { pin: 'PA0', ms: 10, program: nucleo },
  'uno-r4-minima': { pin: 'D12', ms: 10, program: unoR4 },
  'msp-exp430g2et': { pin: 'P1_4', ms: 10, program: how => ['p.hex', msp(0xc000, 0x0120, [[how === 0 ? BIC : BIS, 0x10, 0x21], [BIS, 0x10, how === 'up' ? 0x27 : 0x22]])] },
  // (LATF, then TRISF, or IOCPUF)
  'explorer-1632': { pin: 'RF4', ms: 10, program: how => ['p.hex', hexOf(how === 'up' ? ['mov #0x10, w0', 'mov w0, 0x06d6', 'end: bra end'] : [`mov #${how ? 0x10 : 0}, w0`, 'mov w0, 0x06ca', 'mov #0xffef, w0', 'mov w0, 0x06c6', 'end: bra end'])] },
  'esp32-devkitc': { pin: 'GPIO4', ms: 20, program: python(4) },
  'esp32-c3-devkitm': { pin: 'GPIO4', ms: 20, program: python(4) },
  'esp32-c3-devkitm in C': { type: 'esp32-c3-devkitm', lang: 'c', pin: 'GPIO4', ms: 10, program: c3 },
  'fpga-basys2': { pin: 'p', ms: 3, program: fpga },
};

let k = 0;
/** try_it on a bench of two `type` boards, a GPIO cable from na's pin (its output) to nb's (its input), `first` placed first:
 *  its warnings and errors. */
async function cable(of, a, b, first = 'na') {
  const { pin, ms, program, type = of, lang } = BOARDS[of], project = `sh${++k}`;
  const add = { na: { op: 'add', type, id: 'N1', at: [0, 0], label: 'na' }, nb: { op: 'add', type, id: 'N2', at: [400, 0], label: 'nb' } };
  await ok('new_project', { name: project, start: 'multi' });
  await ok('edit_circuit', { project, path: 'bench.circ.json', operations: [add[first], add[first === 'na' ? 'nb' : 'na']] });
  for (const [node, how] of [['na', a], ['nb', b]]) {
    const [file, text] = await program(how);
    await ok('write_file', { project, path: `${node}/${file}`, text });
    if (file.endsWith('.c')) {
      const n = { id: node, kind: 'mcu', board: type, firmware: `${node}/build/${node}.hex` }, prog = nodeArm(n, await P.fileTree(project));
      const r = await (type === 'uno-r4-minima' ? buildRa4m1Node : buildStm32Node)(n, prog, f => P.readFile(project, f), clangRun);
      assert.equal(r.ok, true, r.error);
      await P.writeFile(project, prog.hex, r.hex);
    }
    if (type === 'fpga-basys2') {
      await ok('write_file', { project, path: `${node}/constraints/pin_${how}.ucf`, text: 'NET "clk" LOC = "B8";\nNET "p" LOC = "C6";\nNET "led" LOC = "M5";\n' });
      await ok('set_top', { project, node, top: `pin_${how}` });
    }
  }
  await ok('edit_circuit', { project, path: 'bench.circ.json', operations: [
    { op: 'interface', id: 'N1', add: { kind: 'gpio', name: 'o', pins: [pin], dir: 'out' } }, { op: 'interface', id: 'N2', add: { kind: 'gpio', name: 'i', pins: [pin], dir: 'in' } }, { op: 'cable', a: 'na.o', b: 'nb.i' }] });
  if (type !== 'fpga-basys2') {
    const bench = JSON.parse(await P.readFile(project, 'bench.circ.json')), file = (await program(0))[0];
    for (const p of bench.parts.filter(x => /^n[ab]$/.test(x.label))) Object.assign(p, { firmware: `${p.label}/${file.endsWith('.c') ? `build/${p.label}.hex` : file}`, ...(lang ? { lang } : {}) });
    await P.writeFile(project, 'bench.circ.json', JSON.stringify(bench));
  }
  const s = await ok('try_it', { project, bench: 'bench.circ.json', time_ns: ms * 1e6 });
  return [s.data.warnings, s.data.errors];
}

for (const [type, { pin }] of Object.entries(BOARDS)) {
  test(`#10305 two ${type}: a cable's line driven to 0 by one and to 1 by the other said once, pulled up by the other not`, async () => {
    const short = [[`nb: ${pin} driven to 1 while na's ${pin} drives it to 0 over the cable c1: a short circuit`], []];
    assert.deepEqual(await cable(type, 0, 1), short);
    assert.deepEqual(await cable(type, 0, 1, 'nb'), short, 'nb on the bench first');
    assert.deepEqual(await cable(type, 0, 'up'), [[], []]);
    assert.deepEqual(await cable(type, 1, 1), [[], []], 'both to 1');
    assert.deepEqual(await cable(type, 'up', 0), [[], []], 'its output end only pulled up');
  });
}

for (const type of ['esp32-c3-devkitm in C', 'uno-r4-minima']) test(`#10305 ${type}: its open drain at 0 shorts nothing`, async () => {
  assert.deepEqual(await cable(type, 'drain', 1), [[], []]);
});
