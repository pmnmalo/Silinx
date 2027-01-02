// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it an assembly routine (#6577, #6541's phase 3a: "does this piece do what I think?"): a processor's assembly
// program (an AVR's .asm: core/avr-asm.js; a PIC24's .s / .asm: silinx-pic24's assembler) assembled, the routine at one of
// its labels called on the emulated CPU as a CALL from the harness calls it (its return address the harness's, a branch
// to itself past the program), its input registers set; run until it returns there, or to a limit of cycles. What it
// did: its registers and flags after (those it changed), the data memory's bytes it changed (its stack's left out; by
// their label where one names them), the board's pins it changed, its cycles (the RET's or RETURN's in). The editor's Try
// it panel (web/js/try-routine-ui.js) and the MCP's try_it say the same lines. Isomorphic module, no DOM.
import { mcuBoard } from './bench-doc.js';

/** The most cycles a routine runs before the harness stops it (it did not return). */
export const TRY_CYCLES = 1e6;

const hex = (v, d) => `0x${v.toString(16).toUpperCase().padStart(d, '0')}`;

// an AVR's: its registers r0..r31 and SREG's flags, its RAM, its stack at the RAM's end
const AVR = {
  regs: Array.from({ length: 32 }, (_, i) => `r${i}`), max: 0xff, digits: 2, example: 'r24=200 r22=100',
  flags: ['I', 'T', 'H', 'S', 'V', 'N', 'Z', 'C'],   // (SREG's bits 7..0)
  ram: [0x100, 0x8ff],
};
// a PIC24's: its working registers W0..W14 (W15 the stack's), SR's flags; its stack from 0x7000, its RAM to 0x87FF
const PIC24 = {
  regs: Array.from({ length: 15 }, (_, i) => `W${i}`), max: 0xffff, digits: 4, example: 'W0=5 W1=0x1F',
  flags: ['DC', 'N', 'OV', 'Z', 'C'],   // (SR's bits 8, 3, 2, 1, 0)
  ram: [0x800, 0x87ff], stack: 0x7000,
};

// an MSP430's (#7082): its registers R4..R15 (R0..R3 the PC, SP, SR and the constants'), SR's flags; its program built by
// msp430-elf-gcc (core/try-asm-msp430.js), its RAM the device's
const MSP430 = {
  regs: Array.from({ length: 12 }, (_, i) => `R${i + 4}`), max: 0xffff, digits: 4, example: 'R12=5 R13=0x1F',
  flags: ['V', 'N', 'Z', 'C'],   // (SR's bits 8, 2, 1, 0)
};
// an STM32's (#7288): its registers r0..r12 (r13..r15 the SP, LR and PC), xPSR's flags; its program built by clang
// (core/try-asm-stm32.js), its SRAM the part's
const STM32 = {
  regs: Array.from({ length: 13 }, (_, i) => `r${i}`), max: 0xffffffff, digits: 8, example: 'r0=5 r1=0x1F',
  flags: ['N', 'Z', 'C', 'V'],   // (xPSR's bits 31..28)
};

// a PIC32's (#12186): its registers by their o32 names, no flags (a MIPS has none); its program built by GNU as and ld
// (core/try-asm-pic32.js), its RAM the chip's
export const PIC32_REGS = { v0: 2, v1: 3, a0: 4, a1: 5, a2: 6, a3: 7, t0: 8, t1: 9, t2: 10, t3: 11, t4: 12, t5: 13, t6: 14, t7: 15, t8: 24, t9: 25,
  s0: 16, s1: 17, s2: 18, s3: 19, s4: 20, s5: 21, s6: 22, s7: 23 };
const PIC32 = { regs: Object.keys(PIC32_REGS), max: 0xffffffff, digits: 8, example: 'a0=5 a1=0x1F', flags: [] };

/** The routine `label` of the assembly program `source` (`file` its name) of a processor board `board` called with the
 *  registers `regs` ({ r16: 5 } | { W0: 5 } | { R12: 5 } | an STM32's { r0: 5 }, any case): { label, cycles, returned, regs: { name: [before,
 *  after] }, changed (registers), flags: { name: 0 | 1 }, memory: [{ addr, name, before, after }], pins: [{ pin, before,
 *  after }], lines, warnings } or { error }. An MSP430's program is built by `build()` (#7082: its node's, as its Build
 *  builds it, core/try-asm-msp430.js msp430Program's), an STM32's too (#7288: core/try-asm-stm32.js). */
export async function tryRoutine({ board, source, file = '', label, regs = {}, maxCycles = TRY_CYCLES, build }) {
  const b = mcuBoard(board);
  const cpu = CPUS[b?.arch];
  if (!cpu) return { error: `a routine is tried on an Arduino's, a PIC24's, an MSP430's, an STM32's or a PIC32's assembly program (not ${board})` };
  const spec = cpu.spec, given = {};
  for (const [k, v] of Object.entries(regs)) {
    const n = spec.regs.find(x => x.toLowerCase() === k.toLowerCase());
    if (!n) return { error: `${k}: not an input register (${spec.regs[0]}..${spec.regs.at(-1)})` };
    if (!Number.isInteger(v) || v < 0 || v > spec.max) return { error: `${k}: from 0 to ${spec.max}` };
    given[n] = v;
  }
  const missing = r => { const l = codeLabels(r); return l.includes(label) ? null : { error: `no routine '${label}' in ${file || 'the program'} (its labels: ${l.join(', ') || 'none'})` }; };
  // (an MSP430's or an STM32's labels first from its text: a routine not there needs no build)
  if (build) { const t = missing(await cpu.program(source, file, { device: b.chip, board: b })); if (t) return t; }
  const r = await cpu.program(source, file, { build, device: b.chip, board: b });
  if (r.error) return r;
  const no = missing(r);
  if (no) return no;
  const run = await cpu.call(r, b, label, given, maxCycles);
  if (run.error) return run;
  return { label, ...run, warnings: run.warnings ?? [], lines: tryLines(label, run, spec.digits, r.data ?? []) };
}

// a program's code labels (not its data's), in their addresses' order
const codeLabels = r => { const data = new Set((r.data ?? []).map(v => v.name)); return Object.keys(r.labels).filter(n => !data.has(n) && r.isCode(n)).sort((a, b) => r.labels[a] - r.labels[b]); };

/** The routines Try it offers in the assembly program `source` of the board `board`: its code labels, or { error }. */
export async function routinesOf(board, source, file = '') {
  const cpu = CPUS[mcuBoard(board)?.arch];
  if (!cpu) return { error: `not an Arduino's, a PIC24's, an MSP430's, an STM32's or a PIC32's (${board})` };
  const r = await cpu.program(source, file, { device: mcuBoard(board).chip, board: mcuBoard(board) });
  return r.error ? r : { routines: codeLabels(r), registers: cpu.spec.regs, example: cpu.spec.example };
}

/** Input registers as typed ('r24=200, r22=0x64'): { regs } or { error }. */
export function parseRegisters(text) {
  const regs = {};
  for (const part of String(text ?? '').split(/[\s,;]+/).filter(Boolean)) {
    const m = /^([rRwW]\d{1,2}|[vatsVATS]\d)=(0x[0-9a-f]+|0b[01]+|\d+)$/i.exec(part);
    if (!m) return { error: `${part}: a register and its value (r24=200, W0=0x1F)` };
    if (/^[vats]/i.test(m[1])) { regs[m[1].toLowerCase()] = Number(m[2]); continue; }   // (a PIC32's, #12186)
    regs[m[1][0] === 'r' || m[1][0] === 'R' ? `r${m[1].slice(1)}` : `W${m[1].slice(1)}`] = Number(m[2]);
  }
  return { regs };
}

// an AVR's program assembled: its words, its labels, a code label's test
async function avrProgram(source, file, { board } = {}) {
  const { avrAssemble, avrNames } = await import('./avr-asm.js');
  const r = avrAssemble(source, { file, names: await avrNames(board?.mcu) });
  if (r.errors.length) return { error: `${file || 'the program'} does not assemble: ${r.errors.length} error(s), the first: line ${r.errors[0].line}: ${r.errors[0].message}` };
  // (a code label: its word's address within the program)
  return { ...r, isCode: n => r.labels[n] < r.words.length };
}

// a PIC24's program assembled and linked as XC16's linker places it
async function pic24Program(source, file) {
  const { assembleProgram } = await import('../packages/silinx-pic24/src/asm.js');
  const { LINK } = await import('../packages/silinx-pic24/src/gb610-names.js');
  const r = assembleProgram(source, { file });
  if (r.errors.length) return { error: `${file || 'the program'} does not assemble: ${r.errors.length} error(s), the first: line ${r.errors[0].line}: ${r.errors[0].message}` };
  // (its code from the linker's code base, past the vector table: XC16's layout, #7895, #7915)
  return { ...r, isCode: n => r.labels[n] < 2 * r.words.length && r.labels[n] >= LINK.CODE_BASE };
}

// the board's pins' levels now (`level(pin)`; a pin the CPU has no port bit of, a Nano's A6 and A7, left out)
const levels = (b, level) => Object.fromEntries(b.pins.flatMap(p => { try { return [[p, level(p)]]; } catch { return []; } }));
const pinChanges = (before, after) => Object.keys(before).filter(p => before[p] !== after[p]).map(p => ({ pin: p, before: before[p], after: after[p] }));

// the routine called on an AVR (avr8js, core/bench-sim-avr.js's node: its ports), its return address past the program
async function callAvr(r, b, label, regs, maxCycles) {
  const { AvrNode, loadAvr8js } = await import('./bench-sim-avr.js');
  await loadAvr8js();
  const halt = r.words.length, words = new Uint16Array(halt + 1);
  words.set(r.words);
  words[halt] = 0xcfff;   // (rjmp .: the harness's, where the routine returns)
  const node = new AvrNode({ board: b.id, firmware: { program: words } });
  const { cpu, chip } = node, d = cpu.data;
  // (a CALL's: the return address pushed, its low byte first, at the RAM's end)
  const ram0 = chip.ramStart, ramEnd = ram0 + chip.ram - 1, sp = ramEnd - chip.retBytes;
  for (let i = 0; i < chip.retBytes; i++) d[ramEnd - i] = (halt >> (8 * i)) & 0xff;
  cpu.dataView.setUint16(0x5d, sp, true);
  for (const [k, v] of Object.entries(regs)) d[Number(k.slice(1))] = v;
  cpu.pc = r.labels[label];
  const regsBefore = AVR.regs.map((_, i) => d[i]), ram = d.slice(ram0, ramEnd + 1), pins = levels(b, p => node.value(p));
  const c0 = cpu.cycles;
  let low = sp;
  while (cpu.pc !== halt && cpu.cycles - c0 < maxCycles) {
    node.step(c0 + maxCycles);
    low = Math.min(low, cpu.dataView.getUint16(0x5d, true));
  }
  const memory = [];
  for (let a = ram0; a <= ramEnd; a++) if (a <= low && d[a] !== ram[a - ram0]) memory.push({ addr: a, before: ram[a - ram0], after: d[a] });
  return {
    cycles: cpu.cycles - c0, returned: cpu.pc === halt,
    regs: Object.fromEntries(AVR.regs.map((n, i) => [n, [regsBefore[i], d[i]]])),
    flags: Object.fromEntries(AVR.flags.map((f, i) => [f, (d[0x5f] >> (7 - i)) & 1])),
    memory, pins: pinChanges(pins, levels(b, p => node.value(p))),
  };
}

// the routine called on a PIC24 (silinx-pic24), its return address past the program
async function callPic24(r, b, label, regs, maxCycles) {
  const { Pic24Node } = await import('../packages/silinx-pic24/src/index.js');
  const halt = 2 * r.words.length;
  const node = new Pic24Node({ program: [...r.words, 0x37ffff], primaryHz: 8e6 });   // (bra .: the harness's)
  const cpu = node.cpu, m = cpu.mem;
  const { Explorer1632 } = await import('../packages/silinx-pic24/src/index.js');
  const ports = new Explorer1632(node.device) && node.device.ports;
  m[15] = PIC24.stack; m[0x20 >> 1] = PIC24.ram[1] - 1;   // (W15 its stack, SPLIM its RAM's end)
  cpu.winit = 0xffff;   // (every W register taken as written: a pointer in one given is the routine's)
  cpu.push(halt & 0xffff); cpu.push((halt >> 16) & 0x7f);   // (a CALL's: PC<15:0>, then PC<22:16>)
  for (const [k, v] of Object.entries(regs)) m[Number(k.slice(1))] = v;
  cpu.pc = r.labels[label];
  const byte = a => (m[a >> 1] >> ((a & 1) * 8)) & 0xff;
  const regsBefore = PIC24.regs.map((_, i) => m[i]), ram = [];
  for (let a = PIC24.ram[0]; a <= PIC24.ram[1]; a++) ram.push(byte(a));
  const pins = levels(b, p => ports.level(p));
  const c0 = cpu.cycles;
  let high = m[15];
  while (cpu.pc !== halt && cpu.cycles - c0 < maxCycles) { cpu.step(); high = Math.max(high, m[15]); }
  const memory = [];
  for (let a = PIC24.ram[0]; a <= PIC24.ram[1]; a++) if (!(a >= PIC24.stack - 4 && a < high) && byte(a) !== ram[a - PIC24.ram[0]]) memory.push({ addr: a, before: ram[a - PIC24.ram[0]], after: byte(a) });
  const sr = cpu.sr;
  return {
    cycles: cpu.cycles - c0, returned: cpu.pc === halt,
    regs: Object.fromEntries(PIC24.regs.map((n, i) => [n, [regsBefore[i], m[i]]])),
    flags: { DC: (sr >> 8) & 1, N: (sr >> 3) & 1, OV: (sr >> 2) & 1, Z: (sr >> 1) & 1, C: sr & 1 },
    memory, pins: pinChanges(pins, levels(b, p => ports.level(p))),
  };
}

// a routine's call as the console says it: what it changed (its registers, its flags, its memory by its label, the
// pins), its cycles; `w` a register's hexadecimal digits; `data` the program's data labels ({ name, addr, size })
function tryLines(label, run, w, data = []) {
  const named = a => { const v = data.find(x => a >= x.addr && a < x.addr + x.size); return v ? (v.size > 1 ? `${v.name}+${a - v.addr}` : v.name) : hex(a, 4); };
  const changed = Object.entries(run.regs).filter(([, [a, b]]) => a !== b);
  const lv = v => (v == null ? 'z' : String(v));
  return [
    run.returned ? `${label} returned after ${run.cycles} cycle(s).` : `${label} did not return within ${run.cycles} cycles: stopped.`,
    `Registers changed: ${changed.map(([n, [a, b]]) => `${n} ${hex(a, w)} → ${hex(b, w)}`).join(', ') || 'none'}.`,
    ...(Object.keys(run.flags).length ? [`Flags: ${Object.entries(run.flags).map(([f, v]) => `${f}=${v}`).join(' ')}.`] : []),
    `Memory changed: ${run.memory.map(x => `${named(x.addr)} ${hex(x.before, 2)} → ${hex(x.after, 2)}`).join(', ') || 'none'}.`,
    `Pins changed: ${run.pins.map(p => `${p.pin} ${lv(p.before)} → ${lv(p.after)}`).join(', ') || 'none'}.`,
  ];
}

// each processor's: its registers' description, its program assembled, the routine called (by its board's architecture)
const CPUS = {
  avr: { spec: AVR, program: avrProgram, call: callAvr }, pic24: { spec: PIC24, program: pic24Program, call: callPic24 },
  msp430: { spec: MSP430, program: async (...a) => (await import('./try-asm-msp430.js')).msp430Program(...a), call: async (...a) => (await import('./try-asm-msp430.js')).callMsp430(...a) },
  stm32: { spec: STM32, program: async (...a) => (await import('./try-asm-stm32.js')).stm32AsmProgram(...a), call: async (...a) => (await import('./try-asm-stm32.js')).callStm32(...a) },
  pic32: { spec: PIC32, program: async (...a) => (await import('./try-asm-pic32.js')).pic32AsmProgram(...a), call: async (...a) => (await import('./try-asm-pic32.js')).callPic32(...a) },
  // (an Arduino Uno R4's, #10124: a Cortex-M4 too, its program by clang, its SRAM at the same place)
  ra4m1: { spec: STM32, program: async (...a) => (await import('./try-asm-stm32.js')).stm32AsmProgram(...a), call: async (...a) => (await import('./try-asm-stm32.js')).callStm32(...a) },
};
