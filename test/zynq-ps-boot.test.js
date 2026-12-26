// A Zynq's PS program as a boot image (#4692, core/zynq-ps-boot.js): the boot ROM's header word by word, as UG585 gives it, UG1283
// (AMD's Bootgen User Guide) and the fields of Antmicro's zynq-mkbootimage the same; the first stage's writes in their bounds;
// the first stage's words its source's, assembled by LLVM; the image started as the boot ROM starts it (a stand-in of the test's
// own: the header checked, the image copied to the on-chip memory, a jump) on the Cortex-A9 emulator, the simulated Zynq's
// registers and DDR behind it (test/fixtures/zynq-dap-sim.js): what it leaves is what the JTAG load leaves, a program in the on-chip memory
// and in the DDR; a PLL that does not lock, a DDR that does not train or loses a bit: the program not started; a compiled
// program booted, its UART's bytes; one too large refused; the compile's line. Its PL: test/zynq-ps-boot-pl.test.js. On a board it was not tried.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOOT_HEADER, STAGE, STAGE_SOURCE, psBootImage, psBootLines, psBootPath, stageTable } from '../core/zynq-ps-boot.js';
import { BOARDS } from '../core/devices.js';
import { psElf } from '../core/zynq-ps-compile.js';
import { DDR_START } from '../core/zynq-ps-ddr.js';
import { nodePs } from '../core/zynq-ps-clocks.js';
import { psMemory } from '../core/zynq-ps-memory.js';
import { loadPs, psLoadPlan } from '../core/zynq-ps-load.js';
import { readElf32 } from '../core/elf32.js';
import { Adept, Djtg, Chain } from '../core/adept.js';
import { SimZynqDap, simZynqBoard } from './fixtures/zynq-dap-sim.js';
import { build } from './cortexa-lib.mjs';
import { compilePs } from './zynq-ps-arm-lib.mjs';
import { bootRom, inMemory, program, stage, u32 } from './zynq-ps-boot-lib.mjs';

const OCM = nodePs({ board: 'arty-z7', variant: '20' }), DDR = nodePs({ board: 'arty-z7', variant: '20', psMem: 'ddr' });
// every Zynq board and variant with a PS, each in the on-chip memory and, where its board's is described, in the DDR
const ALL = BOARDS.filter((b) => b.ps).flatMap((b) => (b.variants ?? [{}]).flatMap((v) => ['', 'ddr'].map((psMem) => ({ name: [b.id, v.id, psMem].filter(Boolean).join(' '), ps: nodePs({ board: b.id, variant: v.id, psMem }), psMem }))))
  .filter((x) => x.ps && (x.ps.mem ?? '') === x.psMem);
const image = (elf, ps) => psBootImage({ elf: psElf(elf, psMemory(ps)), ps });

const sorted = (m) => [...m.entries()].sort((a, b) => a[0] - b[0]);

test('#4692 the header: every word as UG585\'s table of the boot ROM\'s header', () => {
  const { bytes, start, length } = image(program(3000), OCM);
  assert.deepEqual([BOOT_HEADER, bytes.length, start], [0x900, 0x900 + length, 3008]);
  const words = { 0x20: 0xAA995566, 0x24: 0x584C4E58, 0x28: 0, 0x2C: 0x01010000, 0x30: 0x900, 0x34: length, 0x38: 0, 0x3C: start, 0x40: length, 0x44: 1 };
  for (const [a, v] of Object.entries(words)) assert.equal(u32(bytes, +a), v, `0x${(+a).toString(16)}`);
  for (let a = 0; a < 0x20; a += 4) assert.equal(u32(bytes, a), 0xEAFFFFFE);
  // (256 pairs of register writes, 0x0A0 to 0x89F: none)
  for (let a = 0xA0; a < 0x8A0; a += 8) assert.deepEqual([u32(bytes, a), u32(bytes, a + 4)], [0xFFFFFFFF, 0]);
  assert.equal(length % 64, 0);
});

test('#4692 what the first stage writes: the SLCR, the DDR controller, the DDR; the header asks for no encryption and no write of the ROM\'s', () => {
  for (const [ps, addr] of [[OCM, 0], [DDR, DDR_START]]) {
    const { bytes, start } = image(program(3000, addr), ps), seen = new Set();
    for (let a = 0x900 + start + 4 * STAGE.length; u32(bytes, a) !== 0xFFFFFFFF; a += 12) {
      const w = u32(bytes, a) & ~3;
      seen.add((w >>> 0) >= 0xF8000000 && (w >>> 0) < 0xF8001000 ? 'SLCR' : (w >>> 0) >= 0xF8006000 && (w >>> 0) < 0xF8007000 ? 'DDRC' : w >= DDR_START && w < 0x20000000 ? 'DDR' : `0x${(w >>> 0).toString(16)}`);
    }
    assert.deepEqual([...seen].sort(), addr ? ['DDR', 'DDRC', 'SLCR'] : ['SLCR']);
  }
});

test('#4692 the first stage: its words are its source\'s, assembled', { timeout: 120000 }, async () => {
  const e = readElf32(await build({ asm: `.global _start\n.section .vectors,"ax"\n_start:\n${STAGE_SOURCE}` }));
  const b = e.segments[0].bytes;
  assert.deepEqual(Array.from({ length: b.length / 4 }, (_, i) => u32(b, 4 * i)), [...STAGE]);
});

test('#4692 a mask\'s value outside its mask is not written: the table\'s as loadPs takes it; a write\'s and a poll\'s kept whole', () => {
  const at = 0xF8000100, op = (o) => ({ op: o, reg: 'X', addr: at, mask: 0x00FF, value: 0x1234 });
  assert.deepEqual(stageTable({ init: [op('mask'), op('write'), op('poll')], blocks: [], entry: 0 }, []),
    [[at + 1, 0xFF, 0x34], [at, 0xFF, 0x1234], [at + 2, 0xFF, 0x1234], [0xFFFFFFFF, 0, 0]]);
});

test('#4692 each Zynq board\'s note says where its program runs and how it is started: from an SD card too, the DDR where the board\'s is described', () => {
  const said = BOARDS.filter((b) => b.ps).map((b) => [b.id, /\(its PS program, bare-metal C in ([^)]+)\)/.exec(b.deviceNotes)?.[1]]);
  const ddr = 'the on-chip memory or the DDR, over JTAG or from an SD card', none = 'the on-chip memory, over JTAG or from an SD card; no DDR';
  assert.deepEqual(said, [['zybo-z7', none], ['arty-z7', ddr], ['pynq-z1', `${none}, no PYNQ Linux`], ['pynq-z2', `${ddr}; no PYNQ Linux`], ['cora-z7', ddr]]);
  for (const b of BOARDS.filter((x) => x.ps)) assert.equal(/or the DDR/.test(b.deviceNotes), !!b.ps.ddr, b.id);
});

test('#4692 booted, every Zynq board and variant is as after the JTAG load: its SLCR, its DDR controller, the program where it runs, the CPU at its entry', async () => {
  assert.deepEqual(ALL.map((x) => x.name), ['zybo-z7 20', 'zybo-z7 10', 'arty-z7 20', 'arty-z7 20 ddr', 'arty-z7 10', 'arty-z7 10 ddr',
    'pynq-z1', 'pynq-z2', 'pynq-z2 ddr', 'cora-z7 10', 'cora-z7 10 ddr', 'cora-z7 07s', 'cora-z7 07s ddr']);
  for (const { ps, psMem, name } of ALL) {
    const addr = psMem ? DDR_START : 0;
    const elf = program(3000, addr), dap = new SimZynqDap(), cpu = bootRom(image(elf, ps).bytes, dap);
    assert.equal(stage(cpu), false);
    assert.equal(cpu.pc, addr, `${name}: at its entry`);
    const sim = simZynqBoard(), chain = new Chain(new Djtg(await new Adept(sim.board).open(), 0));
    await chain.init();
    const plan = psLoadPlan({ elf: psElf(elf, psMemory(ps)), ps });
    await loadPs(chain, plan);
    for (const k of ['slcr', 'ddrc', 'ddrWords']) assert.deepEqual(sorted(dap[k]), sorted(sim.dap[k]), `${name}: ${k}`);
    assert.equal(dap.ddrWords.size > 0, psMem === 'ddr');
    const words = plan.blocks[0].words;
    assert.deepEqual(Array.from(words, (_, i) => (addr ? dap.ddrWords.get(addr + 4 * i) : cpu.bus.read(4 * i, 4))), [...words]);
  }
});

test('#4692 a PLL that does not lock, a DDR that does not train, a byte lane or an address line wrong: the CPU stays in the first stage', () => {
  const stuck = (ps, addr, o) => {
    const dap = new SimZynqDap(o), cpu = bootRom(image(program(3000, addr), ps).bytes, dap);
    assert.ok(stage(cpu, 30000), `at 0x${cpu.pc.toString(16)}`);
    assert.notEqual(dap.ddrWords.get(DDR_START), 0xEAFFFFFE, 'the program not copied');
  };
  stuck(OCM, 0, { pllLocks: false });
  for (const ddr of [false, { keep: 0x00ff00ff }, { alias: 1 << 24 }]) stuck(DDR, DDR_START, { ddr });
});

test('#4692 a compiled program booted: its .bss zeroed where the first stage was, its UART\'s bytes', { timeout: 120000 }, async () => {
  const C = `#define REG(a) (*(volatile unsigned *)(a))
static unsigned zeros[4096];
int main(void) {
  unsigned bad = 0;
  for (int i = 0; i < 4096; i++) bad |= zeros[i];
  for (const char *s = bad ? "dirty" : "Hi"; *s; s++) REG(0xE0000030) = *s;
  for (;;) { }
}
`;
  for (const ps of [OCM, DDR]) {
    const memory = psMemory(ps), elf = await compilePs(C, { memory }), boot = image(elf, ps), fifo = [], dap = new SimZynqDap();
    const uart = { read: () => 0, write: (off, size, v) => { if (off === 0x30) fifo.push(v & 0xff); } };
    if (ps === OCM) assert.ok(boot.start + 4 * STAGE.length < psElf(elf, memory).memsz, 'the stage inside its .bss');
    const cpu = bootRom(boot.bytes, dap, uart);
    assert.equal(stage(cpu), false);
    inMemory(cpu, dap, uart).run(400000);
    assert.equal(String.fromCharCode(...fifo), 'Hi');
  }
});

test('#4692 a program too large for the boot ROM refused, one that just fits taken; the compile\'s line', () => {
  const big = (size) => psBootImage({ elf: { entry: DDR_START, segments: [{ addr: DDR_START, bytes: new Uint8Array(size), memsz: size }] }, ps: DDR });
  const over = big(192 * 1024);
  assert.match(over.error, /^the program's 196608 bytes and what starts it, \d+, are more than the on-chip memory's 192 KB, all that the chip's boot ROM loads$/);
  const rest = +/starts it, (\d+)/.exec(over.error)[1];
  assert.deepEqual([big(192 * 1024 - rest).length, !!big(192 * 1024 - rest + 4).error], [192 * 1024, true]);
  assert.deepEqual(psBootImage({ elf: { error: 'no ELF' }, ps: OCM }), { error: 'no ELF' });
  const n = { id: 'arty' }, boot = { bytes: new Uint8Array(4096) };
  assert.equal(psBootPath(n), 'build/nodes/arty/ps/out/BOOT.bin');
  const line = 'arty: its boot image build/nodes/arty/ps/out/BOOT.bin, 4096 bytes: in the root of a microSD card (FAT), the board\'s boot jumper on SD, it starts the program at power-on (not proved on a board yet)';
  assert.deepEqual(psBootLines(n, boot), [`${line}.`]);
  assert.deepEqual(psBootLines(n, { error: 'why' }), ['arty: no boot image: why.']);
});
