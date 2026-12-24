// An MSP430's C program for a debugger (#7071, part: what the System node's adapter runs, core/bench-sim-msp430.js): an
// msp430-gcc ELF (@silinx/msp430-gcc, -g) of each device: its lines' numbers against the compiler's own .loc directives
// (its assembly output: an independent record), its globals and functions against the ELF's symbols as a fixed table,
// refused when it is not an MSP430's; the call stack (Msp430Calls) on the emulated MSP430 (silinx-msp430): a breakpoint
// on a C line stops before its instruction, the stack by the C functions (main called by msp430-gcc's crt0), Step Out, Step Over, Continue, the globals'
// values there; CALLA's 20-bit return address and an interrupt's frame (assembly programs); the RAM's rows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { msp430Debug, Msp430Calls, isMsp430Elf, msp430Ram, msp430Memory } from '../core/msp430-debug.js';
import { nodeBreaks } from '../core/bench-breaks.js';
import { stackText } from '../core/bench-debug.js';
import { MSP430_GCC } from '../core/msp430-gcc-pin.js';
import { Msp430Board } from '../core/bench-sim-msp430.js';
import { Msp430, assemble, parseHex } from '../packages/silinx-msp430/src/index.js';

process.env.SILINX_MSP430_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);
const { serverMsp430Gcc } = await import('../server/msp430-gcc.js');

// an assembled program's bytes (a Map by address) as an Intel HEX's text, a record each
const hexOf = (bytes) => [...[...bytes].map(([a, x]) => [1, a >> 8, a & 255, 0, x]), [0, 0, 0, 1]]
  .map((r) => `:${[...r, -r.reduce((x, y) => x + y, 0) & 255].map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join('')}`).join('\n');

const C = `#include <msp430.h>
volatile unsigned count;
volatile unsigned char flag;
long big;
__attribute__((noinline)) void bump(unsigned n) {
  count += n;
  flag ^= 1;
}
__attribute__((noinline)) void twice(void) {
  bump(1);
  bump(2);
}
int main(void) {
  WDTCTL = WDTPW | WDTHOLD;
  for (;;) {
    twice();
    P1OUT ^= 1;
  }
}
`;
const NAMES = { 'main.c': 'msp/main.c' };
const builds = new Map();
async function build(device) {
  if (!builds.has(device)) {
    const gcc = await serverMsp430Gcc({ log: () => {} });
    const r = await gcc.build({ files: { 'main.c': C }, device });
    assert.equal(r.ok, true, r.log);
    // (the compiler's assembly output: its .loc directives, the statements' lines)
    const s = await gcc.compile('main.c', 'main.o', { 'main.c': new TextEncoder().encode(C) }, { device });
    builds.set(device, { ...r, asm: new TextDecoder().decode(s.work['main.s']) });
  }
  return builds.get(device);
}

test('#7071 an msp430-gcc ELF: its C lines as the compiler\'s .loc directives say, its globals in the RAM, its functions; another ELF refused', { timeout: 300000 }, async () => {
  for (const [device, ram] of [['msp430g2553', [0x200, 0x400]], ['msp430fr2433', [0x2000, 0x3000]]]) {
    const r = await build(device);
    assert.equal(isMsp430Elf(r.elf), true);
    assert.deepEqual(msp430Ram(device), ram);
    const d = msp430Debug(r.elf, NAMES, device);
    // (is_stmt as the assembler keeps it: a .loc's sets it for the next ones)
    let stmt = true;
    const locs = [...r.asm.matchAll(/^\s*\.loc 1 (\d+) \d+(.*)$/gm)].flatMap(m => { const k = /is_stmt ([01])/.exec(m[2]); if (k) stmt = k[1] === '1'; return stmt ? [Number(m[1])] : []; });
    assert.deepEqual([...new Set(d.lines.map(l => l.line))].sort((a, b) => a - b), [...new Set(locs)].sort((a, b) => a - b), device);
    assert.ok(d.lines.every(l => l.file === 'msp/main.c' && !(l.addr & 1)), device);
    assert.deepEqual(d.data.map(v => [v.name, v.size]), [['big', 4], ['flag', 1], ['count', 2]], device);
    assert.ok(d.data.every(v => v.addr >= ram[0] && v.addr + v.size <= ram[1]), device);
    assert.deepEqual(d.routines.filter(x => ['bump', 'twice', 'main'].includes(x.name)).map(x => x.name).sort(), ['bump', 'main', 'twice'], device);
  }
  assert.equal(msp430Debug(new Uint8Array(64), NAMES, 'msp430g2553'), null);
  assert.equal(msp430Debug((await build('msp430g2553')).elf, { 'other.c': 'x/other.c' }, 'msp430g2553'), null);
  assert.equal(msp430Ram('msp430f5529'), null);
});

// the program run on the device's emulated CPU as an adapter runs it: the debugger checked before each instruction and
// told after it; go() to the next stop: { where, stack }
async function loaded(device, breakpoints) {
  const r = await build(device), d = msp430Debug(r.elf, NAMES, device);
  const debug = { file: d.file, code: {}, lines: d.lines, routines: d.routines, data: d.data };
  const x = { d, dbg: new Msp430Calls({ debug, breaks: nodeBreaks(debug, breakpoints) }), cpu: new Msp430(device.toUpperCase()) };
  x.cpu.load(parseHex(r.hex));
  const word = a => x.cpu.bus.read16(a);
  x.go = (limit = 1e5) => {
    for (let n = 0; n < limit; n++) {
      const where = x.dbg.check(x.cpu.pc);
      if (where) { x.dbg.halted = true; return { where, stack: stackText(x.dbg.stack(x.cpu.pc)) }; }
      const pc0 = x.cpu.pc, sp0 = x.cpu.sp;
      x.cpu.step();
      if (x.cpu.pc !== pc0) x.dbg.after(pc0, sp0, x.cpu.pc, x.cpu.sp, word);
    }
    return null;
  };
  x.value = v => { let n = 0; for (let k = v.size - 1; k >= 0; k--) n = n * 256 + x.cpu.bus.read8(v.addr + k); return n; };
  return x;
}

test('#7071 the call stack on the emulated MSP430: a breakpoint, Step Out, Continue, a tail call, Step Over; the globals there', { timeout: 300000 }, async () => {
  for (const device of ['msp430g2553', 'msp430fr2433']) {
    const x = await loaded(device, [{ file: 'msp/main.c', line: 6 }]);
    const s1 = x.go();
    assert.deepEqual([s1.where.line, s1.stack], [6, 'bump (msp/main.c:6) ← twice (msp/main.c:10) ← main (msp/main.c:16) ← __crt0_call_main'], device);
    assert.deepEqual([x.value(x.d.data.find(v => v.name === 'count')), x.value(x.d.data.find(v => v.name === 'flag'))], [0, 0]);
    // (Step Out: back in twice, after its first call)
    assert.equal(x.dbg.resume({ mode: 'out' }, x.cpu.pc), null);
    const s2 = x.go();
    assert.deepEqual([s2.where.line, s2.stack], [11, 'twice (msp/main.c:11) ← main (msp/main.c:16) ← __crt0_call_main'], device);
    assert.deepEqual([x.value(x.d.data.find(v => v.name === 'count')), x.value(x.d.data.find(v => v.name === 'flag'))], [1, 1]);
    // (Continue: the breakpoint again, from the second call)
    assert.equal(x.dbg.resume({}), null);
    const s3 = x.go();
    assert.deepEqual([s3.where.line, s3.stack], [6, 'bump (msp/main.c:6) ← twice (msp/main.c:11) ← main (msp/main.c:16) ← __crt0_call_main'], device);
    // (Step Out: twice's second call a tail call at -Os, a branch to bump, so bump returns to main, after twice's call)
    x.dbg.resume({ mode: 'out' }, x.cpu.pc);
    const s4 = x.go();
    assert.deepEqual([s4.where.line, s4.stack], [17, 'main (msp/main.c:17) ← __crt0_call_main'], device);
    assert.equal(x.value(x.d.data.find(v => v.name === 'count')), 3);
    // (Step Over: the loop's next turn, its for line)
    x.dbg.resume({ mode: 'over' }, x.cpu.pc);
    const s5 = x.go();
    assert.deepEqual([s5.where.line, s5.stack], [15, 'main (msp/main.c:15) ← __crt0_call_main'], device);
    // (its RAM's rows: its globals' labels, its stack's top)
    const rows = msp430Memory(a => x.cpu.bus.read8(a), { labels: x.d.data, sp: x.cpu.sp, device });
    assert.deepEqual(rows[0].labels.map(l => l.name), ['big', 'flag', 'count']);
    assert.ok(rows.some(r => r.addr <= x.cpu.sp && x.cpu.sp < r.addr + 16), device);
  }
});

test('#7071 CALLA\'s 20-bit return address and an interrupt\'s frame kept; their returns leave them', () => {
  // (an MSP430X program: CALLA to a routine past 64 KB's first page, then RETA)
  const src = ['.org 0xC400', 'start: mov #0x3000, SP', 'calla #sub', 'loop: jmp loop', '.org 0xD000', 'sub: nop', 'reta', '.org 0xFFFE', '.word start'].join('\n');
  const { bytes, symbols } = assemble(src);
  const cpu = new Msp430('MSP430FR2433');
  cpu.load(bytes);
  const dbg = new Msp430Calls({ debug: { lines: [], routines: [{ name: 'start', addr: symbols.get('start') }, { name: 'sub', addr: symbols.get('sub') }] } });
  const word = a => cpu.bus.read16(a), step = () => { const pc0 = cpu.pc, sp0 = cpu.sp; cpu.step(); dbg.after(pc0, sp0, cpu.pc, cpu.sp, word); };
  step(); step();
  assert.deepEqual([cpu.pc, dbg.frames.length, stackText(dbg.stack(cpu.pc))], [symbols.get('sub'), 1, 'sub ← start']);
  step(); step();
  assert.deepEqual([cpu.pc, dbg.frames.length], [symbols.get('loop'), 0]);
  // (an interrupt taken at `loop`: its frame, its RETI's return leaving it)
  dbg.after(symbols.get('loop'), 0x3000, symbols.get('sub'), 0x2ffc, word, true);
  assert.equal(stackText(dbg.stack(symbols.get('sub'))), 'sub ← start');
  dbg.after(symbols.get('sub'), 0x2ffc, symbols.get('loop'), 0x3000, word);
  assert.equal(dbg.frames.length, 0);
});

test('#7071 a CALL of the next instruction a call (the start-up code\'s CALL #main, an assembly program\'s main right after it); a PUSH of the next address not one', () => {
  const src = ['.org 0xC000', 'start: mov #0x0400, SP', 'call #main', 'main: push #after', 'after: nop', 'loop: jmp loop', '.org 0xFFFE', '.word start'].join('\n');
  const { bytes, symbols } = assemble(src);
  const cpu = new Msp430('MSP430G2553');
  cpu.load(bytes);
  const dbg = new Msp430Calls({ debug: { lines: [], routines: [{ name: 'start', addr: symbols.get('start') }, { name: 'main', addr: symbols.get('main') }] } });
  const word = a => cpu.bus.read16(a), step = () => { const pc0 = cpu.pc, sp0 = cpu.sp; cpu.step(); dbg.after(pc0, sp0, cpu.pc, cpu.sp, word); };
  step(); step();
  assert.deepEqual([cpu.pc, dbg.frames.length, stackText(dbg.stack(cpu.pc))], [symbols.get('main'), 1, 'main ← start']);
  // (PUSH #after: the next instruction's address on the stack, no call)
  step();
  assert.deepEqual([cpu.pc, cpu.sp, dbg.frames.length], [symbols.get('after'), 0x03fc, 1]);
});

test('#10474 a loop of one instruction, for (;;) { }: Step Into and Step Over stop at its next turn, Step Out does not; a sleep is no step', () => {
  const stoppedIn = (loop) => {
    const { bytes, symbols } = assemble(['.org 0xC000', 'start: mov #0x0400, SP', 'main: mov #0x5A80, &0x0120', ...loop, '.org 0xFFFE', '.word start'].join('\n'));
    const lines = ['main', 'l3', 'l4'].filter((n) => symbols.has(n)).map((n, k) => ({ file: 'msp/main.s', line: k + 2, addr: symbols.get(n) }));
    const debug = { file: 'msp/main.s', code: {}, lines, routines: [{ name: 'main', addr: symbols.get('main') }], data: [] };
    const b = new Msp430Board({ firmware: { name: 'p.hex', data: hexOf(bytes), debug, breaks: nodeBreaks(debug, [{ file: 'msp/main.s', line: 2 }]) } });
    assert.equal(b.finished, null);
    b.run(1e9);
    assert.equal(at(b)[0], 2);
    return b;
  };
  const at = (b) => { const h = b.takeBreak(); return h && [h.line, stackText(b.debugState().stack)]; };
  const step = (b, mode) => { assert.equal(b.resume({ mode }), null); b.run(b.now + 1e9); return at(b); };
  const b = stoppedIn(['l3: jmp l3']), HERE = [3, 'main (msp/main.s:3)'];
  assert.deepEqual(step(b, 'into'), HERE);
  for (const mode of ['into', 'over', 'into']) {
    const n = b.node.cpu.instructions;
    assert.deepEqual(step(b, mode), HERE, mode);
    assert.equal(b.node.cpu.instructions, n + 1, `${mode}: one turn`);
  }
  assert.equal(step(b, 'out'), null);
  const w = stoppedIn(['l3: bis #0x10, SR', 'l4: jmp l3']);   // (CPUOFF)
  assert.equal(step(w, 'into')[0], 3);
  assert.equal(step(w, 'into'), null);
});
