// A PIC32's C program for a debugger (#12187: core/pic32-debug.js, what the adapter core/bench-sim-pic32.js runs): a
// @silinx/mips-gcc ELF (-g): its lines' numbers against the compiler's own .loc directives (its assembly output: an
// independent record), its globals against a fixed table, its functions; on the emulated PIC32MX360F512L, breakpoints and
// steps, a jump and its delay slot one step, the call stack by $ra (a recursion, a call in a loop), an interrupt taken in a
// program's loop, a reset, a WAIT; the run with a debugger the run with none; kseg1's addresses; an assembly program's lines
// and labels; the globals' and the registers' changes; the RAM's rows. Its .hex's: another firmware, none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NODE, buildFiles } from './mips-gcc-lib.mjs';
import { isPic32Elf, pic32Debug, pic32HexDebug, pic32Memory, pic32NodeDebug, Pic32Calls } from '../core/pic32-debug.js';
import { programDebug } from '../core/program-vars.js';
import { nodeBreaks } from '../core/bench-breaks.js';
import { stackText } from '../core/bench-debug.js';
import { debugElfPath, elfText } from '../core/c-debug.js';
import { loadPic32, pic32Contract } from '../core/bench-sim-pic32.js';
import { engineOf } from '../core/bench-contract.js';

await loadPic32();
const RUN = { timeout: 300000 }, FILE = 'pic32/main.c', FIRMWARE = { ...NODE, firmware: 'pic32/build/pic32.hex' };

const C = `#include <xc.h>
#include <sys/attribs.h>
#pragma config FWDTEN = OFF
volatile unsigned count;
volatile unsigned char flag;
volatile int deep, ticks;
volatile long long big;
__attribute__((noinline)) void bump(unsigned n) {
    count += n;
    flag ^= 1;
}
__attribute__((noinline)) int down(int n) {
    if (n > 0) deep += down(n - 1);
    deep++;
    return n;
}
void __ISR(_TIMER_1_VECTOR, IPL4SOFT) tick(void) {
    ticks++;
    IFS0CLR = _IFS0_T1IF_MASK;
}
int main(void) {
    PR1 = 200;
    IPC1bits.T1IP = 4;
    IEC0SET = _IEC0_T1IE_MASK;
    INTCONbits.MVEC = 1;
    __builtin_enable_interrupts();
    bump(3);
    bump(4);
    down(2);
    big = 5;
    T1CON = 0x8000;
    for (;;) { }
}
`;
let made;
const build = () => (made ??= buildFiles({ 'main.c': C }).then((r) => { assert.deepEqual([r.ok, r.errors, r.warnings], [true, 0, 0], r.lines.join('\n')); return r; }));

/** The program `r` on the board, stopped at the lines `at` of `file`: go(how) to the next stop: [line, its stack]. */
function stopped(r, debug, at, file = FILE) {
  const b = engineOf(pic32Contract({ firmware: { name: 'a.hex', data: r.hex, vars: debug.vars, debug, breaks: nodeBreaks(debug, at.map((line) => ({ file, line }))) } }));
  const go = (how) => {
    if (how) assert.equal(b.resume(how), null);
    b.run(b.now + 2e9);
    const h = b.takeBreak();
    return h && [h.line, stackText(b.debugState().stack).replaceAll(`${file}:`, '')];
  };
  return { b, go, values: () => Object.fromEntries(b.vars.map((v) => [v.name, b.varValue(v)])) };
}

test('#12187 its ELF: its C lines as the compiler\'s .loc directives say, its globals, its functions; another ELF, another source refused', RUN, async () => {
  const r = await build(), d = pic32NodeDebug(NODE, [FILE], r.elf);
  const gcc = await (await import('../server/mips-gcc.js')).serverMipsGcc();
  const s = await gcc.compile('main.c', 'main.o', { 'main.c': new TextEncoder().encode(C.replace(/^#pragma config.*$/m, '')) }, { debug: true });
  const asm = new TextDecoder().decode(s.work['main.s']);
  // (the file's own number, and is_stmt, which a .loc sets for the next ones)
  const own = /^\s*\.file (\d+) "(?:[^"]*\/)?main\.c"/m.exec(asm)[1];
  let stmt = true;
  const locs = [...asm.matchAll(/^\s*\.loc (\d+) (\d+) \d+(.*)$/gm)].flatMap((m) => { const k = /is_stmt ([01])/.exec(m[3]); if (k) stmt = k[1] === '1'; return stmt && m[1] === own ? [Number(m[2])] : []; });
  assert.ok(locs.length > 10);
  assert.deepEqual([...new Set(d.lines.map((l) => l.line))].sort((a, b) => a - b), [...new Set(locs)].sort((a, b) => a - b));
  assert.ok(d.lines.every((l) => l.file === FILE && l.addr >= 0x9d000000 && l.addr < 0x9d080000 && !(l.addr & 3)));
  assert.deepEqual(d.data.map((v) => [v.name, v.size]).sort(), [['big', 8], ['count', 4], ['deep', 4], ['flag', 1], ['ticks', 4]]);
  assert.ok(d.data.every((v) => v.addr >= 0x80000000 && v.addr + v.size <= 0x80008000));
  assert.deepEqual(d.vars.map((v) => v.name).sort(), ['count', 'deep', 'flag', 'ticks']);
  assert.deepEqual(d.routines.filter((x) => /^[a-z]/.test(x.name)).map((x) => x.name).sort(), ['bump', 'down', 'main', 'tick']);
  assert.deepEqual([isPic32Elf(r.elf), isPic32Elf(new Uint8Array(64)), pic32Debug(new Uint8Array(64), {}), pic32Debug(r.elf, { 'other.c': 'pic32/other.c' })], [true, false, null, null]);
});

test('#12187 programDebug: its Build\'s ELF beside its .hex; none with no ELF (a .hex made elsewhere) or another firmware', RUN, async () => {
  const r = await build(), stored = { [debugElfPath('pic32')]: elfText(r.elf) };
  const read = async (p) => { if (!(p in stored)) throw new Error(`no ${p}`); return stored[p]; };
  assert.deepEqual(await programDebug(FIRMWARE, [FILE], read, r.hex), pic32NodeDebug(NODE, [FILE], r.elf));
  const other = await buildFiles({ 'main.c': C.replace('bump(3)', 'bump(5)') });
  assert.equal(await pic32HexDebug(FIRMWARE, [FILE], read, other.hex), null);
  assert.equal(await programDebug({ ...FIRMWARE, firmware: 'pic32/mine.hex' }, [FILE], read, other.hex), null);
  // (a part of it, the program cut short)
  assert.equal(await pic32HexDebug(FIRMWARE, [FILE], read, r.hex.split('\n').filter((l, i) => i !== 5).join('\n')), null);
  delete stored[debugElfPath('pic32')];
  assert.equal(await programDebug(FIRMWARE, [FILE], read, r.hex), null);
});

test('#12187 breakpoints and steps on the board: out, over, into, a recursion, an interrupt\'s function, a loop of one jump; its globals there', RUN, async () => {
  const r = await build(), { b, go, values } = stopped(r, pic32NodeDebug(NODE, [FILE], r.elf), [9, 14, 18]);
  const MAIN = (n) => `main (${n}) ← __silinx_start`;
  assert.deepEqual(go(), [9, `bump (9) ← ${MAIN(27)}`]);
  assert.deepEqual(values(), { count: 0, flag: 0, deep: 0, ticks: 0 });
  assert.deepEqual(go({ mode: 'out' }), [28, MAIN(28)]);
  assert.deepEqual(go({ mode: 'over' }), [9, `bump (9) ← ${MAIN(28)}`]);   // (its breakpoint)
  assert.deepEqual(go({ mode: 'into' }), [10, `bump (10) ← ${MAIN(28)}`]);
  assert.deepEqual(go({ mode: 'over' }), [29, MAIN(29)]);
  assert.deepEqual(values(), { count: 7, flag: 0, deep: 0, ticks: 0 });
  // (the recursion: the line after the call is reached by the innermost one's own way too, no return)
  assert.deepEqual(go({}), [14, `down (14) ← down (13) ← down (13) ← ${MAIN(29)}`]);
  assert.deepEqual(go({}), [14, `down (14) ← down (13) ← ${MAIN(29)}`]);
  assert.deepEqual(go({}), [14, `down (14) ← ${MAIN(29)}`]);
  // (the timer's interrupt, taken in the loop: its function called by Silinx's own entry)
  assert.deepEqual(go({}), [18, `tick (18) ← __silinx_interrupt ← ${MAIN(32)}`]);
  assert.deepEqual(go({ mode: 'out' }), [32, MAIN(32)]);
  assert.equal(values().ticks, 1);
  for (const mode of ['into', 'over', 'into']) assert.deepEqual(go({ mode }), [32, MAIN(32)], mode);
  assert.deepEqual(go({ mode: 'cursor', line: 19 }), [18, `tick (18) ← __silinx_interrupt ← ${MAIN(32)}`]);
  assert.match(b.resume({ mode: 'cursor', line: 99 }).error, /no instruction at line 99/);
  assert.deepEqual(b.messages(), []);
});

test('#12187 two files\' variables of one name, a static each, and an assembly label of it: each said with its file, its own value', RUN, async () => {
  const unit = (f, k) => `static volatile int n; static volatile int only_${f};\nvoid ${f}(void) { n += ${k}; only_${f}++; }\n`;
  const files = { 'main.c': 'static volatile int n;\nvoid a(void); void b(void); void c(void);\nint main(void) { a(); b(); c(); n = 7;\n  for (;;) { }\n}\n', 'lib/u.c': unit('a', 2), 'x/u.c': unit('b', 3),
    'lib/w.s': '    .data\nn:  .word 1\n    .text\n    .global c\nc:  li $t0, 5\n    sw $t0, n\n    jr $ra\n' };
  const r = await (await (await import('../server/mips-gcc.js')).serverMipsGcc()).build({ files }), d = pic32NodeDebug(NODE, Object.keys(files).map((f) => `pic32/${f}`), r.elf);
  assert.equal(r.ok, true, r.log);
  assert.deepEqual(d.data.map((v) => v.name).sort(), ['lib/u.c:n', 'lib/w.s:n', 'main.c:n', 'only_a', 'only_b', 'x/u.c:n']);
  const { go, values } = stopped(r, d, [4], 'pic32/main.c');
  go();
  assert.deepEqual(values(), { 'lib/u.c:n': 2, 'main.c:n': 7, only_a: 1, only_b: 1, 'lib/w.s:n': 5, 'x/u.c:n': 3 });
});

test('#12187 every step into an instruction, never between a jump and its delay slot; the run stopped at every line the run with none', RUN, async () => {
  const r = await build(), d = pic32NodeDebug(NODE, [FILE], r.elf), free = engineOf(pic32Contract({ firmware: { name: 'a.hex', data: r.hex } }));
  const { b } = stopped(r, d, [...new Set(d.lines.map((l) => l.line))]);
  let stops = 0;
  while (b.now < 1e9) {
    b.run(1e9);
    if (!b.takeBreak()) continue;
    assert.equal(b.pic.mcu.cpu.slot, false);
    b.resume({});
    stops++;
  }
  free.run(1e9);
  assert.ok(stops > 100, `${stops} stops`);
  const state = (x) => [x.registers(), x.now, x.pic.mcu.cpu.cycles, [...x.pic.mcu.cpu.bus.find(0).bytes.slice(0, 32)]];
  assert.deepEqual(state(b), state(free));
});

const ASM = `        .data
total:  .word 0
        .text
        .set noreorder
        .globl main
main:   lui $s0, %hi(total)
loop:   jal add3
        li $a0, 3
        b loop
        nop
add3:   lw $t0, %lo(total)($s0)
        addu $t0, $t0, $a0
        jr $ra
        sw $t0, %lo(total)($s0)
`;

test('#12187 an assembly program: its labels; a breakpoint on a delay slot\'s line stops at its jump; a jump and its slot one step', RUN, async () => {
  const gcc = await (await import('../server/mips-gcc.js')).serverMipsGcc();
  const r = await gcc.build({ files: { 'main.S': ASM } });
  assert.equal(r.ok, true, r.log);
  const d = pic32NodeDebug(NODE, ['pic32/main.S'], r.elf), at = (n) => d.routines.find((x) => x.name === n).addr;
  assert.deepEqual(d.data, [{ name: 'total', addr: 0x80000000, size: 4 }]);
  assert.deepEqual([at('loop') - at('main'), at('add3') - at('main')], [4, 20]);
  const { b, go, values } = stopped(r, d, [14], 'pic32/main.S');
  const stack = (n) => `add3 (${n}) ← loop (7) ← __silinx_start`;
  assert.deepEqual(go(), [14, stack(13)]);
  assert.equal(b.pic.mcu.cpu.pc >>> 0, at('add3') + 8);
  assert.equal(values().total, 0);
  assert.deepEqual(go({ mode: 'into' }), [9, 'loop (9) ← __silinx_start']);   // (jr and its sw: one step)
  assert.equal(values().total, 3);
  assert.deepEqual(go({ mode: 'into' }), [7, 'loop (7) ← __silinx_start']);
  assert.deepEqual(go({ mode: 'into' }), [11, stack(11)]);
  assert.equal(b.registers().a0, 3);   // (its slot run)
});

test('#12187 the call stack: a reset empties it; an interrupt\'s return by its ERET; kseg1\'s RAM rows at its own addresses', () => {
  const c = new Pic32Calls({ debug: { lines: [], routines: [] } }), sp = 0x80001000, at = (pc, o = {}) => ({ pc, sp, ra: 0, ...o });
  c.after(0x9d000100, sp, at(0x9d000200, { ra: 0x9d000108 }));
  c.after(0x9d000200, sp, at(0x80000180, { ra: 0x9d000108, taken: true }));
  c.after(0x80000180, sp, at(0x80000300, { ra: 0x80000188 }));
  assert.equal(c.frames.length, 3);
  c.after(0x80000310, sp, at(0x9d000200, { eret: true }));
  assert.deepEqual(c.frames.map((f) => f.from), [0x9d000100]);
  c.after(0x9d000204, sp, at(0xbfc00000));
  assert.deepEqual(c.frames, []);
  const rows = pic32Memory((a) => a & 255, { labels: [{ name: 'x', addr: 0xa0000010, size: 4 }], sp: 0x80007ff0, size: 0x8000 });
  assert.deepEqual(rows.map((r) => [r.addr, r.bytes[0], r.labels]), [[0xa0000010, 0x10, [{ name: 'x', at: 0 }]], [0xa0007ff0, 0xf0, []]]);
});

test('#12187 its globals\' and registers\' changes, each from its value at the start; a WAIT is no step', RUN, async () => {
  const r = await buildFiles({ 'main.c': C.replace('for (;;) { }', 'for (;;) {\n        __asm__ volatile ("wait");\n        count++;\n    }') });
  assert.equal(r.ok, true, r.lines.join('\n'));
  const { b, go } = stopped(r, pic32NodeDebug(NODE, [FILE], r.elf), [34]), seen = [], regs = new Map();
  b.watchVars((n, t, x) => seen.push([n, x]));
  b.watchRegs((n, t, x) => regs.set(n, x));
  assert.deepEqual([regs.size, b.regNames().every(([n, w]) => w === 32 && regs.get(n) === b.registers()[n])], [33, true]);
  assert.equal(go()[0], 34);
  assert.deepEqual(seen.filter(([n]) => n === 'count').map(([, x]) => x), [0, 3, 7]);
  assert.deepEqual(seen.filter(([n]) => n === 'ticks').map(([, x]) => x), [0, 1]);
  assert.deepEqual(b.regNames().map(([n]) => regs.get(n)), b.regNames().map(([n]) => b.registers()[n]));
  // (asleep until the next tick: over it, the line after the WAIT)
  assert.deepEqual(['into', 'into', 'over'].map((mode) => go({ mode })[0]), [32, 33, 34]);
  b.watchRegs(null);
  assert.equal(b.onReg, null);
});
