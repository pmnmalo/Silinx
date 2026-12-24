// A pin the program drives shows what it drives (#9642), a UART's RX no cable takes too: the bench holds such a pin idle
// at 1 from outside (core/bench-build.js; its USB serial port's terminal, #5885, the same), and NodeEngine (core/bench-contract.js) said that 1 for good. The adapter
// alone (a pin driven, then an input again; a pull weaker than what is set; an input waiting for the next run), then
// every processor board's RX pins on a bench with nothing connected, each program driving them to 0 and to 1: the Uno's
// and the Nano's, the PIC24's, the STM32s', the MSP430s', assembled or built here; the Picos' in MicroPython.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NodeEngine } from '../core/bench-contract.js';
import { MCU_BOARDS, newSystem } from '../core/bench-doc.js';
import { addNode } from '../core/bench-edit.js';
import { systemInputs, systemFromInputs, loadEngines, disposeSystem } from '../core/bench-run.js';
import { runSteps } from '../core/bench-stimulus.js';
import { pinLevelNow } from '../core/bench-expect.js';
import { avrAssemble, avrNames } from '../core/avr-asm.js';
import { hexOf } from './pic24-node-lib.mjs';
import { dspicHex } from './dspic33-node-lib.mjs';
import { writeHex } from '../packages/silinx-pic24/src/pic16/index.js';
import { words } from './pic24-pic16-lib.mjs';
import { fw, BACK, NOP } from './pic24-pic32-node-lib.mjs';
import { buildClang, clangRun } from './stm32-lib.mjs';
import { ra4m1Program } from '../core/ra4m1-compile.js';
import { stm32ClangBuild } from '../core/stm32-clang.js';

await import('../server/rp2040-firmware.js');

// a node of the contract with one pin both ways: `drive` what its program drives from a time on (null: an input), its pull
class OnePin {
  constructor(script, pull = null) {
    this.script = script; this.pull = pull; this.input = null; this.drive = null; this.now = 0; this.lookahead = null; this.fidelity = [];
    this.ports = [{ name: 'P', kind: 'pin', dir: 'inout', width: 1, volts: 3.3 }];
    this.engine = { pulled: () => this.drive == null && this.pull != null };
  }
  value() { return this.drive ?? this.input ?? this.pull; }
  run(t1, events = []) {
    const outputs = [];
    for (const e of events) this.input = e.value;
    while (this.script.length && this.script[0].t <= t1) { const s = this.script.shift(); this.drive = s.value; outputs.push({ pin: 'P', t: s.t, value: s.value ?? this.pull }); }
    this.now = t1;
    return { outputs, t: t1 };
  }
  messages() { return []; }
  save() { return {}; }
  restore() {}
}

test('#9642 the adapter\'s pin set from outside: what the node drives, then the outside\'s again once it is an input', () => {
  const e = new NodeEngine(new OnePin([{ t: 10, value: 0 }, { t: 20, value: 1 }, { t: 30, value: 0 }, { t: 40, value: null }]));
  assert.equal(e.value('P'), null, 'floating');
  e.setPin('P', 1);
  assert.equal(e.value('P'), 1, 'set, before the run that gives it');
  const at = (t) => { e.advanceTo(t); return e.value('P'); };
  assert.deepEqual([at(5), at(15), at(25), at(35), at(45)], [1, 0, 1, 0, 1]);
  e.setPin('P', 0);
  assert.deepEqual([e.value('P'), at(50)], [0, 0]);
});

test('#9642 the adapter\'s pin only pulled up by its node: as set from outside, the pull weaker', () => {
  const e = new NodeEngine(new OnePin([], 1));
  assert.equal(e.value('P'), 1);
  e.setPin('P', 0);
  e.advanceTo(5);
  assert.equal(e.value('P'), 0);
});

// the MSP430's program in machine code at `at`: its watchdog stopped, its pins unlocked (the FR2433), `bit` of its port driven
const msp = (at, wdt, dir, out, bit, v, unlock = []) => {
  const w = [0x40b2, 0x5a80, wdt, ...unlock, v ? 0xd0f2 : 0xc0f2, bit, out, 0xd0f2, bit, dir, 0x3fff];
  const line = (a, bytes) => { const b = [bytes.length, a >> 8, a & 255, 0, ...bytes]; return `:${[...b, -b.reduce((x, y) => x + y, 0) & 255].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase()}\n`; };
  const le = (x) => [x & 255, x >> 8], bytes = w.flatMap(le), out16 = [];
  for (let i = 0; i < bytes.length; i += 16) out16.push(line(at + i, bytes.slice(i, i + 16)));
  return `${out16.join('')}${line(0xfffe, le(at))}:00000001FF\n`;
};
const stm = async (part, rcc, port_, bit, v) => {
  const mode = part !== 'stm32f103c8' ? `${port_}->MODER = (${port_}->MODER & ~(3UL << ${2 * bit})) | (1UL << ${2 * bit});` : `${port_}->CRH = (${port_}->CRH & ~(15UL << ${4 * (bit - 8)})) | (2UL << ${4 * (bit - 8)});`;
  const r = await buildClang(part, { 'p/main.c': `#include "stm32.h"\nint main(void) { ${rcc}; ${port_}->BSRR = 1UL << ${v ? bit : bit + 16}; ${mode} for (;;); }\n` }, { dir: 'p', name: 'p' });
  assert.deepEqual([r.errors, r.warnings], [[], []]);
  return r.elf;
};
const ra4m1 = async (body) => {
  const r = await stm32ClangBuild(ra4m1Program(['p/main.c'], { dir: 'p', name: 'p' }), { 'p/main.c': `#include "ra4m1.h"\nint main(void) { ${body} for (;;); }\n` }, clangRun);
  assert.deepEqual([r.errors, r.warnings], [[], []]);
  return r.elf;
};
const avr = (v) => avrAssemble(['ldi r16, 1', 'out 0x0A, r16', `ldi r17, ${v}`, 'out 0x0B, r17', 'end: rjmp end']).hex;
const M2560 = await avrNames('ATmega2560');
const mega = (port, bit, v) => avrAssemble(['.include "m2560def.inc"', `ldi r16, ${1 << bit}`, `ldi r17, ${v << bit}`, `sts ${M2560.REGISTERS[`DDR${port}`] + (M2560.REGISTERS[`DDR${port}`] < 0x40 ? 0x20 : 0)}, r16`,
  `sts ${M2560.REGISTERS[`PORT${port}`] + (M2560.REGISTERS[`PORT${port}`] < 0x40 ? 0x20 : 0)}, r17`, 'end: rjmp end'], { names: M2560 }).hex;
const FR = [0x4382, 0x0130];   // (clr.w &PM5CTL0)
/** Each board's RX pins and a program driving one: [file, its data]. */
const DRIVES = {
  'arduino-uno': { D0: v => ['p/p.hex', avr(v)] },
  'arduino-nano': { D0: v => ['p/p.hex', avr(v)] },
  'arduino-pro-mini': { D0: v => ['p/p.hex', avr(v)] },
  'arduino-pro-mini-3v3': { D0: v => ['p/p.hex', avr(v)] },
  // (its D0 PE0, D19 PD2, D17 PH0, D15 PJ0, #10121)
  'arduino-mega': Object.fromEntries([['D0', 'E', 0], ['D19', 'D', 2], ['D17', 'H', 0], ['D15', 'J', 0]].map(([p, k, b]) => [p, v => ['p/p.hex', mega(k, b, v)]])),
  // (its D0 PD2)
  'arduino-leonardo': { D0: v => ['p/p.hex', avrAssemble(['ldi r16, 4', 'out 0x0A, r16', `ldi r17, ${v << 2}`, 'out 0x0B, r17', 'end: rjmp end']).hex] },
  'pro-micro': { D0: v => ['p/p.hex', avrAssemble(['ldi r16, 4', 'out 0x0A, r16', `ldi r17, ${v << 2}`, 'out 0x0B, r17', 'end: rjmp end']).hex] },
  'pro-micro-3v3': { D0: v => ['p/p.hex', avrAssemble(['ldi r16, 4', 'out 0x0A, r16', `ldi r17, ${v << 2}`, 'out 0x0B, r17', 'end: rjmp end']).hex] },
  // (ANSF, LATF and TRISF)
  'explorer-1632': { RF4: v => ['p/p.hex', hexOf(['clr 0x06ce', `mov #${v ? 0x10 : 0}, w0`, 'mov w0, 0x06ca', 'mov #0xffef, w0', 'mov w0, 0x06c6', 'end: bra end'])] },
  // (LATF and TRISF, #5506)
  'explorer-1632-dspic33': { RF4: v => ['p/p.hex', dspicHex([`mov #${v ? 0x10 : 0}, w0`, 'mov w0, 0x0e54', 'mov #0xffef, w0', 'mov w0, 0x0e50', 'end: bra end'])] },
  'explorer-1632-pic32': { RF4: v => ['p/p.hex', fw([['SW', 'LATF', v << 4], ['SW', 'TRISFCLR', 0x10], BACK(1), NOP]).data] },
  // (TRISC in bank 1, then PORTC)
  picdem2plus: { RC7: v => ['p/p.hex', writeHex({ 0: words([['BSF', 3, 5], ['BCF', 7, 7], ['BCF', 3, 5], [v ? 'BSF' : 'BCF', 7, 7], ['GOTO', 4]]), 0x2007: [0x3f3a] })] },
  picdem4: { RB1: v => ['p/p.hex', writeHex({ 0: words([['BSF', 3, 5], ['BCF', 6, 1], ['BCF', 3, 5], [v ? 'BSF' : 'BCF', 6, 1], ['GOTO', 4]]), 0x2007: [0x3f10] })] },
  'nucleo-f401re': { PA3: async v => ['p/out/p.elf', await stm('stm32f401re', 'RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN', 'GPIOA', 3, v)] },
  'nucleo-f446re': { PA3: async v => ['p/out/p.elf', await stm('stm32f446re', 'RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN', 'GPIOA', 3, v)] },
  bluepill: { PA10: async v => ['p/out/p.elf', await stm('stm32f103c8', 'RCC->APB2ENR |= RCC_APB2ENR_IOPAEN', 'GPIOA', 10, v)] },
  blackpill: { PA10: async v => ['p/out/p.elf', await stm('stm32f411ce', 'RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN', 'GPIOA', 10, v)] },
  // (D0 is P301: PCNTR1's PODR and PDR)
  'uno-r4-minima': { D0: async v => ['p/out/p.elf', await ra4m1(`R_PORT3->PODR = ${v ? 2 : 0}; R_PORT3->PDR = 2;`)] },
  // (and P110, the JTAG's TDI after a reset, pulled up: its PmnPFS, a pin of its port)
  'uno-r4-wifi': { D0: async v => ['p/out/p.elf', await ra4m1(`R_PORT3->PODR = ${v ? 2 : 0}; R_PORT3->PDR = 2;`)],
    P110: async v => ['p/out/p.elf', await ra4m1(`R_PFS_Unlock(); R_PFS->PORT[1].PIN[10].PmnPFS = ${v ? 5 : 4};`)] },
  'msp-exp430g2et': { P1_1: v => ['p/p.hex', msp(0xc000, 0x0120, 0x0022, 0x0021, 2, v)] },
  'msp-exp430fr2433': { P1_5: v => ['p/p.hex', msp(0xc400, 0x01cc, 0x0204, 0x0202, 0x20, v, FR)], P2_5: v => ['p/p.hex', msp(0xc400, 0x01cc, 0x0205, 0x0203, 0x20, v, FR)] },
};
for (const b of ['pico', 'pico-w', 'pico2', 'pico2-w']) {
  DRIVES[b] = Object.fromEntries([1, 5].map(n => [`GP${n}`, v => ['p/main.py', `from machine import Pin\nimport time\nPin(${n}, Pin.OUT, value=${v})\nwhile True:\n    time.sleep_ms(10)\n`]]));
}

/** The pin's level at the start and once the program runs, whether the bench holds it idle (else its USB serial port's
 *  terminal drives it, from the run's start), what the bench draws,
 *  and the run's warnings. */
async function shown(board, pin, [firmware, data]) {
  const m = addNode(newSystem('t'), { kind: 'mcu', id: 'p', board });
  const sys = { ...m.system, nodes: m.system.nodes.map(n => ({ ...n, firmware })) };
  const inputs = await systemInputs(sys, { firmware: async () => data });
  await loadEngines(inputs.system);
  const run = systemFromInputs(inputs.system, inputs);
  try {
    run.sim.watch('p', [pin]);   // (what the bench draws the pin from, core/bench-emu.js's boardStates)
    const start = pinLevelNow(run.sim, 'p', pin), end = data.includes('machine') ? 300e9 : 20e9;   // (MicroPython's start-up, a Pico W's longer)
    while (run.sim.now < end) await runSteps(run, [], end, { deadline: performance.now() + 1000 });
    assert.deepEqual(run.sim.messages('error'), [], `${board}: no error`);
    return { idle: inputs.plan.idle.some(i => i.pin === pin && i.value === 1), start, level: pinLevelNow(run.sim, 'p', pin), drawn: run.sim.watched.get(`p.${pin}`).at(-1), warnings: run.sim.messages('warning') };
  } finally { disposeSystem(run); }
}

test('#9642 the boards whose UART\'s RX the bench holds idle: each here, or its engine\'s own test', () => {
  // (the ESP32s and the Nano 33 BLE Rev2 run in a Worker, their pins their own adapter's; the micro:bit's RX floats, nothing held)
  const own = MCU_BOARDS.filter(b => !['esp32', 'nrf52840'].includes(b.arch) && !b.rxFloats);
  assert.deepEqual(own.map(b => b.id).sort(), Object.keys(DRIVES).sort());
  for (const b of own) assert.deepEqual(Object.keys(DRIVES[b.id]).sort(), Object.values(b.uarts).map(u => u.rx).sort(), b.id);
});
for (const [board, pins] of Object.entries(DRIVES)) {
  test(`#9642 ${board}: ${Object.keys(pins).join(', ')}, held at 1 from outside, driven to 0 and to 1 by its program`, async () => {
    for (const [pin, program] of Object.entries(pins)) for (const v of [0, 1]) {
      // (the Picos' UARTs, the PICDEMs', the FR2433's second one, a Mega's Serial1 to Serial3, a Leonardo's and a Pro Micro's Serial1, an Uno R4 WiFi's SCI2: no USB serial port's; an STM32 and an Uno R4 say the USB chip's 1 is shorted)
      const idle = /^pico/.test(board) || pin === 'P2_5' || pin === 'RC7' || pin === 'RB1' || /^D1[579]$/.test(pin) || ['arduino-leonardo' || (board === 'uno-r4-wifi' && pin === 'D0'), 'pro-micro', 'pro-micro-3v3'].includes(board), short = v === 0 && (/^PA/.test(pin) || board === 'uno-r4-minima' || pin === 'P110');
      assert.deepEqual(await shown(board, pin, await program(v)), { idle, start: idle || pin === 'P110' ? 1 : null, level: v, drawn: v,
        warnings: short ? [`p: ${pin} driven to 0 by the part and to 1 from outside: a short circuit on the board`] : [] }, `${pin} driven to ${v}`);
    }
  });
}
