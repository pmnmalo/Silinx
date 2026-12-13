// An MSP430 LaunchPad's program in a System's Simulate (#7071, after #7068's STM32): its firmware the .hex its Build made
// (TI's msp430-elf-gcc in WebAssembly, @silinx/msp430-gcc), its Build's ELF kept beside it (build/nodes/<id>/firmware.elf.b64)
// read when the run is made, if its loaded bytes are the .hex's (programDebug: its globals, its C lines; an assembly
// program's lines, as's -g, and its labels, its data's and its routines'; none with no ELF, another firmware or a source
// edited since); an .elf given as the node's firmware read as it is; the MCP's simulate on an MSP-EXP430G2ET's project and
// an MSP-EXP430FR2433's (the MSP430X): a breakpoint on a C line, Step Out, Continue, the call stack by its functions; a
// breakpoint on an assembly line; its globals and its registers (R4..R15, SP, SR) in the VCD; no warning.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { programDebug } from '../core/program-vars.js';
import { msp430HexDebug, msp430NodeDebug } from '../core/msp430-debug.js';
import { debugElfPath, elfText } from '../core/c-debug.js';
import { nodeMsp430 } from '../core/bench-plan.js';
import { buildMsp430Node } from '../core/msp430-device-build.js';
import { MSP430_GCC } from '../core/msp430-gcc-pin.js';
import { scratchEnv } from './server-helpers.js';

process.env.SILINX_MSP430_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);

const MAIN = `#include <msp430.h>
volatile unsigned count;
volatile unsigned char flag;
__attribute__((noinline)) void bump(unsigned n) {
  count += n;
  flag ^= 1;
}
int main(void) {
  WDTCTL = WDTPW | WDTHOLD;
  for (;;) {
    bump(3);
    P1OUT ^= 1;
  }
}
`;
const ASM = `#include <msp430.h>
        .data
total:  .word 0
        .text
        .global main
main:   mov.w #WDTPW|WDTHOLD, &WDTCTL
loop:   call #add3
        jmp loop
add3:   add.w #3, &total
        ret
`;
const NODE = { id: 'g2et', kind: 'mcu', board: 'msp-exp430g2et', firmware: 'g2et/g2et.hex' };

let gcc;
/** The node's sources built by msp430-elf-gcc: { hex, elf }. */
async function build(texts, node = NODE) {
  gcc ??= await (await import('../server/msp430-gcc.js')).serverMsp430Gcc({ log: () => {} });
  const r = await buildMsp430Node(gcc, node, nodeMsp430(node, Object.keys(texts)), async f => texts[f]);
  assert.equal(r.ok, true, r.lines.join('\n'));
  return r;
}

test('#7071 programDebug: an MSP430 node\'s C, its Build\'s ELF beside its .hex its globals, lines and functions; none with no ELF or another firmware', { timeout: 120000 }, async () => {
  const { hex, elf } = await build({ 'g2et/main.c': MAIN });
  const stored = { 'g2et/main.c': MAIN, [debugElfPath('g2et')]: elfText(elf) };
  const read = async p => { if (!(p in stored)) throw new Error(`no ${p}`); return stored[p]; };
  const d = await programDebug(NODE, ['g2et/main.c'], read, hex);
  assert.deepEqual([d.file, d.vars, d.code], ['g2et/main.c', [{ name: 'flag', addr: 0x200, size: 1 }, { name: 'count', addr: 0x202, size: 2 }], {}]);
  assert.deepEqual([...new Set(d.lines.map(l => l.line))].sort((a, b) => a - b), [4, 5, 6, 8, 9, 10, 11, 12]);
  assert.ok(d.lines.every(l => l.file === 'g2et/main.c' && l.addr >= 0xc000));
  assert.deepEqual(d.routines.filter(r => ['bump', 'main'].includes(r.name)).map(r => r.name).sort(), ['bump', 'main']);
  // (no linker's symbol, no register's address among its labels)
  assert.ok(!d.routines.concat(d.data).some(x => /^(end|etext|edata|WDTCTL|P1OUT)$/.test(x.name)));
  // (another firmware: none; the ELF missing: none)
  const other = await build({ 'g2et/main.c': MAIN.replace('bump(3)', 'bump(5)') });
  assert.equal(await programDebug(NODE, ['g2et/main.c'], read, other.hex), null);
  assert.equal(await msp430HexDebug(NODE, ['g2et/main.c'], read, other.hex, 'msp430g2553'), null);
  delete stored[debugElfPath('g2et')];
  assert.equal(await programDebug(NODE, ['g2et/main.c'], read, hex), null);
  // (an .elf given as its firmware: read as it is; not an MSP430's: none)
  const e = msp430NodeDebug({ ...NODE, firmware: 'g2et/app.elf' }, ['g2et/main.c'], elf, 'msp430g2553');
  assert.deepEqual([e.file, e.vars.map(v => v.name)], ['g2et/main.c', ['flag', 'count']]);
  assert.equal(msp430NodeDebug(NODE, ['g2et/main.c'], new Uint8Array(64), 'msp430g2553'), null);
});

test('#7071 programDebug: an MSP430 node\'s assembly, its lines (as\'s -g) and its labels: its data\'s in the RAM, its routines\'', { timeout: 120000 }, async () => {
  const { hex, elf } = await build({ 'g2et/main.S': ASM });
  const stored = { 'g2et/main.S': ASM, [debugElfPath('g2et')]: elfText(elf) };
  const d = await programDebug(NODE, ['g2et/main.S'], async p => stored[p], hex);
  assert.deepEqual([d.file, d.vars], ['g2et/main.S', [{ name: 'total', addr: 0x200, size: 2 }]]);
  assert.deepEqual(d.lines.map(l => l.line), [6, 7, 8, 9, 10]);
  assert.deepEqual(d.routines.filter(r => !r.name.startsWith('__') && r.name !== 'memmove').map(r => r.name).sort(), ['add3', 'loop', 'main']);
});

let tmp;
before(async () => { tmp = await scratchEnv('silinx-msp430-c-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const mcp = async () => {
  const { handle } = await import('../server/mcp.js');
  let id = 0;
  return async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
};
const stacks = r => r.content[0].text.split('\n').filter(l => /Call stack/.test(l)).map(l => l.replace(/^Simulate Bench: Call stack: /, ''));

test('#7071 the MCP: Simulate stops at a line of an MSP430\'s C, Step Out, Continue, its call stack; its globals and registers in the VCD', { timeout: 240000 }, async () => {
  const call = await mcp();
  const P = await import('../server/projects.js');
  const { readVcd } = await import('../core/vcd.js');
  assert.equal((await call('new_project', { name: 'mc', board: 'msp-exp430g2et' })).isError, false);
  await P.writeFile('mc', 'g2et/main.c', MAIN);
  await P.trustProject('mc');
  const b = await call('run_process', { project: 'mc', process: 'firmware', node: 'g2et' });
  assert.equal(b.isError, false, b.content[0].text);
  assert.equal((await call('set_process_properties', { project: 'mc', simulation: { breakpoints: [{ file: 'g2et/main.c', line: 5 }] } })).isError, false);
  const r = await call('simulate', { project: 'mc', time_ns: 1e6, debug: ['out', 'continue'] });
  assert.equal(r.isError, false, r.content[0].text);
  assert.deepEqual(stacks(r), ['bump (g2et/main.c:5) ← main (g2et/main.c:11) ← __crt0_call_main.', 'main (g2et/main.c:12) ← __crt0_call_main.',
    'bump (g2et/main.c:5) ← main (g2et/main.c:11) ← __crt0_call_main.']);
  assert.deepEqual([r.structuredContent.warnings, r.structuredContent.errors], [[], []]);
  const sigs = readVcd(fs.readFileSync(path.join(P.projectDir('mc'), r.structuredContent.vcd), 'utf8')).signals;
  assert.deepEqual([...sigs.keys()].filter(k => k.includes('.vars.')), ['mc.g2et.vars.flag', 'mc.g2et.vars.count']);
  assert.deepEqual([...sigs.keys()].filter(k => k.includes('.regs.')).map(k => k.replace('mc.g2et.regs.', '')),
    [...Array.from({ length: 12 }, (_, i) => `R${i + 4}`), 'SP', 'SR']);
});

test('#7071 the MCP: Simulate stops at a line of an MSP-EXP430FR2433\'s assembly (the MSP430X), Step Over, its label in the VCD', { timeout: 240000 }, async () => {
  const call = await mcp();
  const P = await import('../server/projects.js');
  const { readVcd } = await import('../core/vcd.js');
  assert.equal((await call('new_project', { name: 'ma', board: 'msp-exp430fr2433' })).isError, false);
  await P.deleteFile?.('ma', 'fr2433/main.c');
  await P.writeFile('ma', 'fr2433/main.S', ASM);
  await P.trustProject('ma');
  const b = await call('run_process', { project: 'ma', process: 'firmware', node: 'fr2433' });
  assert.equal(b.isError, false, b.content[0].text);
  assert.equal((await call('set_process_properties', { project: 'ma', simulation: { breakpoints: [{ file: 'fr2433/main.S', line: 9 }] } })).isError, false);
  const r = await call('simulate', { project: 'ma', time_ns: 1e6, debug: ['over'] });
  assert.equal(r.isError, false, r.content[0].text);
  // (its caller the routine by its nearest label, loop; main called by the start-up code's CALL, right before it)
  assert.deepEqual(stacks(r), ['add3 (fr2433/main.S:9) ← loop (fr2433/main.S:7) ← __crt0_call_main.', 'add3 (fr2433/main.S:10) ← loop (fr2433/main.S:7) ← __crt0_call_main.']);
  assert.deepEqual([r.structuredContent.warnings, r.structuredContent.errors], [[], []]);
  const sigs = readVcd(fs.readFileSync(path.join(P.projectDir('ma'), r.structuredContent.vcd), 'utf8')).signals;
  assert.deepEqual([...sigs.keys()].filter(k => k.includes('.vars.')), ['ma.fr2433.vars.total']);
});
