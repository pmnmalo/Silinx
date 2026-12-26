// A Zynq's PS program in its board's DDR (#4692, core/zynq-ps-memory.js): the setting (`psMem`) kept on the device, set and
// refused by an edit, said by the bench's checks; the startup code and the linker script made for it; its ELF and its
// messages held to the DDR's bounds; a program compiled for the other memory not run; compiled by the browser edition's clang
// and run on both engines: the same UART, a word far in the DDR kept, an exception at the program's own vectors. On a board
// it was not tried.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DDR_START, OCM, OCM_MEMORY, SparseMemory, memorySize, psMemory } from '../core/zynq-ps-memory.js';
import { PS_LINKER_SCRIPT, PS_STARTUP, psBuilt, psDoneLine, psElf, psLinkerScript, psMessages, psOtherMemory, psProgram, psRecord, psStartLine, psStartup } from '../core/zynq-ps-compile.js';
import { psClangMessages } from '../core/zynq-ps-clang.js';
import { psMemError, psProblems, psSummary } from '../core/zynq-ps.js';
import { nodePs } from '../core/zynq-ps-clocks.js';
import { normalizeSystem } from '../core/bench-doc.js';
import { changeNode } from '../core/bench-edit.js';
import { psNodeDebug } from '../core/zynq-ps-debug.js';
import { ZynqPsArmNode } from '../core/bench-sim-zynq-arm.js';
import { runPsElf } from '../core/zynq-ps-arm.js';
import { runPs } from '../core/zynq-ps-sim.js';
import { writeElf32 } from './fixtures/arm-gcc-stub/elf.mjs';
import { compilePs } from './zynq-ps-arm-lib.mjs';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { lateDictionaries, t } = await import('../web/js/i18n.js');
await lateDictionaries;

const MAIN = 'arty/ps/main.c';
const NODE = { id: 'arty', kind: 'fpga', board: 'arty-z7', variant: '20', ps: MAIN, psMem: 'ddr' };
const PS = nodePs(NODE), DDR = psMemory(PS);

test('#4692 the memory of a program: the on-chip one, or the DDR its device asks for and its board has', () => {
  assert.deepEqual(DDR, { id: 'ddr', start: 0x00100000, end: 0x20000000, region: 'DDR', name: 'the DDR', busBits: 16 });
  assert.equal(psMemory(nodePs({ ...NODE, psMem: undefined })), OCM_MEMORY);
  assert.deepEqual([OCM_MEMORY.start, OCM_MEMORY.end, memorySize(OCM_MEMORY), memorySize(DDR)], [OCM.start, OCM.end, '192 KB', '511 MB']);
  assert.deepEqual([nodePs({ ...NODE, board: 'zybo-z7' }).mem, nodePs({ ...NODE, board: 'cora-z7', variant: '10' }).mem,
    nodePs({ ...NODE, board: 'pynq-z1', variant: undefined }).mem, nodePs({ ...NODE, board: 'pynq-z2', variant: undefined }).mem], [undefined, 'ddr', undefined, 'ddr']);
  assert.deepEqual(psMemory({ mem: 'ddr' }), { error: 'its DDR: not described for this board' });
  assert.deepEqual([psMemError('ddr', PS), psMemError('ram', PS), psMemError('ddr', null)], [null,
    'its PS program\'s memory is \'ddr\' (its board\'s DDR), or \'\' (the on-chip memory), not \'ram\'', 'its board has no processing system']);
});

test('#4692 the setting on the device: kept, set, taken off, refused; the checks\' and the description\'s words; Portuguese', () => {
  const sys = normalizeSystem({ nodes: [{ ...NODE, module: 'top' }, { id: 'zybo', kind: 'fpga', module: 'top', board: 'zybo-z7', variant: '20' }] });
  assert.equal(sys.nodes[0].psMem, 'ddr');
  assert.equal('psMem' in normalizeSystem({ nodes: [{ ...NODE, module: 'top', psMem: 'x' }] }).nodes[0], false);
  assert.equal('psMem' in changeNode(sys, 'arty', { psMem: '' }).system.nodes[0], false);
  assert.equal(changeNode(changeNode(sys, 'arty', { psMem: null }).system, 'arty', { psMem: 'ddr' }).system.nodes[0].psMem, 'ddr');
  const none = 'zybo: its board\'s DDR is not described in Silinx: its PS program runs in the on-chip memory';
  const wrong = 'arty: its PS program\'s memory is \'ddr\' (its board\'s DDR), or \'\' (the on-chip memory), not \'ram\'';
  assert.deepEqual([changeNode(sys, 'zybo', { psMem: 'ddr' }), changeNode(sys, 'arty', { psMem: 'ram' })], [{ error: none }, { error: wrong }]);
  assert.deepEqual([psProblems(NODE), psProblems({ ...NODE, id: 'zybo', board: 'zybo-z7', ps: undefined })], [[], [none]]);
  assert.match(psSummary(NODE), /FCLK0 100 MHz, in the DDR$/);
  assert.equal(t(none), 'zybo: a DDR da sua placa não está descrita no Silinx: o programa do seu PS corre na memória interna do chip');
  assert.equal(t(wrong), 'arty: a memória do programa do seu PS é \'ddr\' (a DDR da sua placa) ou \'\' (a memória interna do chip), não \'ram\'');
  assert.deepEqual([t('PS program\'s memory'), t('On-chip memory (192 KB)')], ['Memória do programa do PS', 'Memória interna do chip (192 KB)']);
  assert.equal(t('arty: its PS\'s compiled program was compiled for the on-chip memory, not for the DDR: Compile PS Program, then run it again'),
    'arty: o programa compilado do seu PS foi compilado para a memória interna do chip, não para a DDR: Compilar o Programa do PS e correr outra vez');
});

test('#4692 what is linked: the DDR\'s region and the vectors\' address, the on-chip memory\'s files as before; its ELF and its messages in its bounds', () => {
  assert.match(psLinkerScript(DDR), /DDR \(rwx\) : ORIGIN = 0x00100000, LENGTH = 0x1FF00000/);
  assert.equal(psLinkerScript(DDR).includes('OCM'), false);
  assert.match(psStartup(DDR), /cpsid if, #0x13 .*\n {2}ldr r0, =_start\n {2}mcr p15, 0, r0, c12, c0, 0 /);
  assert.deepEqual([psLinkerScript(), psStartup()], [PS_LINKER_SCRIPT, PS_STARTUP]);
  assert.equal(/c12|DDR'/.test(PS_STARTUP), false);
  const prog = psProgram(NODE, [MAIN]), elf = (addr) => psElf(writeElf32([{ addr, bytes: new Uint8Array(8) }], { entry: addr }), prog.memory);
  assert.deepEqual([prog.memory, psProgram({ ...NODE, board: 'zybo-z7' }, [MAIN]).error], [DDR, 'arty: its board\'s DDR is not described in Silinx: its PS program runs in the on-chip memory']);
  assert.equal(elf(DDR_START).entry, DDR_START);
  assert.deepEqual(elf(0), { error: 'its ELF: a segment at 0x00000000–0x00000007, outside the DDR\'s 0x00100000–0x1FFFFFFF (its linker script)' });
  assert.match(psStartLine(NODE, prog, 'gcc'), /Silinx's linker script \(the DDR\)/);
  assert.equal(psDoneLine(NODE, 'a.elf', elf(DDR_START), DDR), 'arty: its PS program a.elf, 8 bytes loaded in the DDR (8 of its 511 MB used, its .bss and stack included), its entry 0x00100000.');
  const over = ['ERROR: the program does not fit in the DDR\'s 511 MB (its stack\'s 16 KB included): 1200 bytes too many'];
  assert.deepEqual(psMessages('ld: region `DDR\' overflowed by 1200 bytes', undefined, DDR).errors, over);
  assert.deepEqual(psClangMessages('ld.lld: error: section \'.bss\' will not fit in region \'DDR\': overflowed by 1200 bytes', undefined, DDR).errors, over);
});

test('#4692 a program compiled for one memory is not run in the other: said', async () => {
  const files = { [MAIN]: 'int main(void) { return 0; }' }, ocm = { ...NODE, psMem: undefined };
  const built = async (from, now) => {
    const record = JSON.stringify(await psRecord(psProgram(from, [MAIN]), async (f) => files[f]));
    return psBuilt(now, [MAIN], async (p) => (p.endsWith('.elf') ? new Uint8Array(4) : p.endsWith('.json') ? record : files[p]));
  };
  const no = (a, b) => ({ error: `arty: its PS's compiled program was compiled for ${a}, not for ${b}: Compile PS Program, then run it again` });
  assert.deepEqual([await built(ocm, NODE), await built(NODE, ocm)], [no('the on-chip memory', 'the DDR'), no('the DDR', 'the on-chip memory')]);
  assert.deepEqual([(await built(NODE, NODE)).error, (await built(ocm, ocm)).error], [undefined, undefined]);
  assert.equal('memory' in await psRecord(psProgram(ocm, [MAIN]), async (f) => files[f]), false);
  assert.equal(psOtherMemory(null, psProgram(ocm, [MAIN])), null, 'a program of before, with no record: the on-chip memory\'s');
});

test('#4692 a memory of pieces: bytes, halfwords and words, little-endian, across two of its pieces; 0 where nothing was written', () => {
  const m = new SparseMemory();
  m.write(0x0010FFFE, 4, 0x81223344);
  assert.deepEqual([m.read(0x0010FFFE, 4), m.read(0x0010FFFE, 1), m.read(0x00110000, 2), m.read(0x00110002, 4), m.pieces.size], [0x81223344, 0x44, 0x8122, 0, 2]);
});

// its UART, a byte at a time; a word, a halfword and a double word far in the DDR, past the program
const HELLO = `#include <stdint.h>
#define REG(a) (*(volatile uint32_t *)(a))
static volatile int count = 3;
static uint32_t table[4096];
static void put(char c) { while (REG(0xE000002C) & 0x10u) { } REG(0xE0000030) = (uint32_t)c; }
int main(void) {
  REG(0xE0000004) = 0x20; REG(0xE0000018) = 124; REG(0xE0000034) = 6; REG(0xE0000000) = 0x14;
  REG(0x10000000) = 0x12345678;
  *(volatile uint16_t *)0x10000002 = 0xABCD;
  *(volatile uint64_t *)0x1FFFFFF8 = 0x1122334455667788ull;
  table[4095] = (uint32_t)count;
  put(REG(0x10000000) == 0xABCD5678u ? 'A' : 'a');
  put(*(volatile uint8_t *)0x10000003 == 0xAB ? 'B' : 'b');
  put(*(volatile uint64_t *)0x1FFFFFF8 == 0x1122334455667788ull ? 'C' : 'c');
  put(REG(0x18000000) == 0 ? 'D' : 'd');
  put((char)('0' + table[4095]));
  for (;;) { }
}
`;

test('#4692 a program in the DDR compiled and run on both engines: linked at 0x00100000, the same bytes, the DDR past it kept; its debugger\'s lines there', { timeout: 120000 }, async () => {
  const elf = await compilePs(HELLO, { memory: DDR }), e = psElf(elf, DDR);
  assert.deepEqual([e.error, e.entry, e.segments[0].addr], [undefined, DDR_START, DDR_START]);
  const said = (r) => String.fromCharCode(...r.uart.bytes.map((b) => b.byte));
  const c = runPs(HELLO, { ps: PS, untilNs: 1e6 }), a = runPsElf(elf, { ps: PS, untilNs: 1e6 });
  assert.deepEqual([said(c), said(a), a.error, a.messages, c.error, c.diagnostics], ['ABCD3', 'ABCD3', null, [], null, []]);
  // (the same program with no DDR: the ELF refused, the C's access to the DDR's address said)
  const ocm = nodePs({ ...NODE, psMem: undefined });
  assert.throws(() => runPsElf(elf, { ps: ocm }), /outside the on-chip memory's/);
  assert.match(runPs(HELLO, { ps: ocm, untilNs: 1e6 }).error.message, /the program writes 0x10000000, where the PS's model has no register/);
  const node = new ZynqPsArmNode({ id: 'arty_ps', ps: PS, program: { name: 'a.elf', data: elf } });
  assert.deepEqual([node.log, node.memory()], [[], { start: DDR.start, end: DDR.end }]);
  const d = psNodeDebug(NODE, [MAIN], elf);
  assert.ok(d.lines.length > 5 && d.data.some((v) => v.name === 'count' && v.addr > DDR_START));
  assert.ok(node.breakAt(e.entry) === null && node.breakAt(0).error);
});

test('#4692 an exception in the DDR goes to the program\'s own vectors, not to address 0', { timeout: 120000 }, async () => {
  // (Silinx's vector of an undefined instruction, 4 bytes after _start, waits there)
  const elf = await compilePs('int main(void) { __asm__ volatile("udf #1"); return 0; }', { memory: DDR });
  const r = runPsElf(elf, { ps: PS, untilNs: 1e5 });
  assert.equal(r.error, null);
  assert.equal(r.messages.length, 1);
  const { PsArm } = await import('../core/zynq-ps-arm.js'), run = new PsArm({ ps: PS, elf });
  run.runTo(1e8);
  assert.equal(run.cpu.pc, DDR_START + 4);
});
