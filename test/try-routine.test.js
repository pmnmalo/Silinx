// Try it an assembly routine (#6577, #6541's phase 3a: core/try-routine.js): an AVR's and a PIC24's routine called with
// its input registers until it returns, what it did exactly (its cycles counted by hand, its registers, flags, memory by
// its label, the pins); one that does not return, stopped at its limit; the program's routines (its code labels, not its
// data's); the registers typed; the refusals. The MCP's try_routine on a single device project's program.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseRegisters, routinesOf, tryRoutine } from '../core/try-routine.js';
import { scratchEnv } from './server-helpers.js';

// an AVR's: r24 + r22 into r24 and res, D13 an output, high (add 1, sts 2, sbi 2, sbi 2, ret 4: 11 cycles)
const AVR = ['.dseg', 'res: .byte 1', '.cseg', 'main: rjmp main', '; r24 + r22', 'add2: add r24, r22', 'sts res, r24', 'sbi 0x04, 5', 'sbi 0x05, 5', 'ret'].join('\n');
// a PIC24's: W0 + W1 into W0 and sum, RA2 an output, high (add, mov, clr, bclr, bset 1 each, return 3: 8 cycles)
const PIC = ['.global __reset', '.bss', 'sum: .space 2', '.text', '__reset: bra __reset', 'add2: add w0, w1, w0', 'mov w0, sum', 'clr ANSA', 'bclr TRISA, #2', 'bset LATA, #2', 'return', 'config __FWDT, FWDTEN_OFF'].join('\n');

test('#6577 an AVR\'s routine: its registers in, what it did out, its cycles', async () => {
  const r = await tryRoutine({ board: 'arduino-uno', source: AVR, file: 'uno/m.asm', label: 'add2', regs: { r24: 200, r22: 100 } });
  assert.deepEqual(r.lines, [
    'add2 returned after 11 cycle(s).',
    'Registers changed: r24 0xC8 → 0x2C.',
    'Flags: I=0 T=0 H=0 S=0 V=0 N=0 Z=0 C=1.',
    'Memory changed: res 0x00 → 0x2C.',
    'Pins changed: D13 z → 1.',
  ]);
  assert.deepEqual([r.returned, r.cycles, r.regs.r24, r.regs.r22, r.flags.C], [true, 11, [200, 44], [100, 100], 1]);
  assert.deepEqual(r.memory, [{ addr: 0x100, before: 0, after: 44 }]);
  assert.deepEqual(r.pins, [{ pin: 'D13', before: null, after: 1 }]);
  // (its stack, the return address and what it pushes, not among the memory changed)
  const push = ['push_it: push r24', 'pop r25', 'ret'].join('\n');
  const p = await tryRoutine({ board: 'arduino-nano', source: push, label: 'push_it', regs: { r24: 7 } });
  assert.deepEqual(p.lines.slice(0, 2), ['push_it returned after 8 cycle(s).', 'Registers changed: r25 0x00 → 0x07.']);
  assert.deepEqual(p.memory, []);
});

test('#6577 a PIC24\'s routine: W0 + W1, its carry, its .bss, RA2', async () => {
  const r = await tryRoutine({ board: 'explorer-1632', source: PIC, file: 'pic/m.s', label: 'add2', regs: { W0: 0xffff, W1: 2 } });
  assert.deepEqual(r.lines, [
    'add2 returned after 8 cycle(s).',
    'Registers changed: W0 0xFFFF → 0x0001.',
    'Flags: DC=1 N=0 OV=0 Z=0 C=1.',
    'Memory changed: sum+0 0x00 → 0x01.',
    'Pins changed: RA2 z → 1.',
  ]);
  assert.deepEqual(r.regs.W1, [2, 2]);
});

test('#6577 a routine that does not return: stopped at its limit', async () => {
  const r = await tryRoutine({ board: 'arduino-uno', source: AVR, label: 'main', maxCycles: 1000 });
  assert.equal(r.returned, false);
  assert.equal(r.lines[0], 'main did not return within 1000 cycles: stopped.');
});

test('#6577 the routines offered, the registers typed, the refusals', async () => {
  assert.deepEqual(await routinesOf('arduino-uno', AVR), { routines: ['main', 'add2'], registers: Array.from({ length: 32 }, (_, i) => `r${i}`), example: 'r24=200 r22=100' });
  assert.deepEqual((await routinesOf('explorer-1632', PIC)).routines, ['__reset', 'add2']);
  assert.deepEqual(parseRegisters('r24=200, r22=0x64 R1=0b11'), { regs: { r24: 200, r22: 100, r1: 3 } });
  assert.deepEqual(parseRegisters('w0=5 W14=0x1F'), { regs: { W0: 5, W14: 31 } });
  assert.deepEqual(parseRegisters('r24:3'), { error: 'r24:3: a register and its value (r24=200, W0=0x1F)' });
  const no = async (o, error) => assert.deepEqual(await tryRoutine({ board: 'arduino-uno', source: AVR, file: 'uno/m.asm', label: 'add2', ...o }), { error });
  await no({ label: 'res' }, 'no routine \'res\' in uno/m.asm (its labels: main, add2)');
  await no({ regs: { r32: 1 } }, 'r32: not an input register (r0..r31)');
  await no({ regs: { r24: 256 } }, 'r24: from 0 to 255');
  await no({ source: 'frob' }, 'uno/m.asm does not assemble: 1 error(s), the first: line 1: no instruction frob');
  await no({ board: 'pico' }, 'a routine is tried on an Arduino\'s, a PIC24\'s, an MSP430\'s or an STM32\'s assembly program (not pico)');
  assert.deepEqual(await tryRoutine({ board: 'explorer-1632', source: PIC, label: 'add2', regs: { W15: 1 } }), { error: 'W15: not an input register (W0..W14)' });
});

let tmp;
before(async () => { tmp = await scratchEnv('silinx-try-routine-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#6577 the MCP\'s try_routine: a single device project\'s program, its routine, its lines', async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  await call('tool_sets', { enable: ['verify'] });
  assert.equal((await call('new_project', { name: 'tr', board: 'arduino-uno' })).isError, false);
  await P.writeFile('tr', 'uno/blink.asm', AVR);
  const r = await call('try_routine', { project: 'tr', file: 'uno/blink.asm', routine: 'add2', registers: { r24: 200, r22: 100 } });
  assert.equal(r.isError, false, r.content[0].text);
  assert.deepEqual(r.content[0].text.split('\n'), ['add2 returned after 11 cycle(s).', 'Registers changed: r24 0xC8 → 0x2C.', 'Flags: I=0 T=0 H=0 S=0 V=0 N=0 Z=0 C=1.', 'Memory changed: res 0x00 → 0x2C.', 'Pins changed: D13 z → 1.']);
  assert.deepEqual([r.structuredContent.node, r.structuredContent.cycles, r.structuredContent.returned], ['uno', 11, true]);
  const bad = await call('try_routine', { project: 'tr', file: 'tr.sys.json', routine: 'x' });
  assert.equal(bad.isError, true);
  assert.equal(bad.content[0].text, 'try_routine: file: tr.sys.json is in no processor node\'s folder of the project \'tr\'');
  const none = await call('try_routine', { project: 'tr', file: 'uno/blink.asm', routine: 'nope' });
  assert.equal(none.content[0].text, 'try_routine: no routine \'nope\' in uno/blink.asm (its labels: main, add2)');
});
