// A Zynq's PL in its boot image (#4692, core/zynq-ps-boot-pl.js): its .bit read and refused, packed and unpacked; the image started as
// the boot ROM starts it (test/zynq-ps-boot-lib.mjs) in front of a simulated device configuration and PL (test/fixtures/zynq-devcfg-sim.js): the
// words the PL receives the .bit's, all, in order, its frames read back; the level shifters and the PL's resets at each
// moment as UG585's sequence; what the stage writes in its bounds, no bit of the AES's, the security's, the debug's or the
// lock's; each failure leaving the program not started; what does not fit left out, said; the compile's lines, exact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STAGE, bootBitstream, psBootImage, psBootLines } from '../core/zynq-ps-boot.js';
import { DEVCFG_WRITES, bitWords, packWords, plOps } from '../core/zynq-ps-boot-pl.js';
import { BOARDS } from '../core/devices.js';
import { psElf } from '../core/zynq-ps-compile.js';
import { DDR_START } from '../core/zynq-ps-ddr.js';
import { nodePs } from '../core/zynq-ps-clocks.js';
import { psLoadPlan } from '../core/zynq-ps-load.js';
import { psMemory } from '../core/zynq-ps-memory.js';
import { ps7Init } from '../core/zynq-ps7.js';
import { loadBitDbXc7 } from '../packages/silinx-fpga/src/node.js';
import { bitstreamXc7, readBitXc7, updateEcc } from '../packages/silinx-fpga/src/fpga/xc7/bitstream.js';
import { SimZynqDap } from './fixtures/zynq-dap-sim.js';
import { START, T1, bitOf, bootRom, id, program, small, stage, u32 } from './zynq-ps-boot-lib.mjs';

const OCM = nodePs({ board: 'arty-z7', variant: '10' }), DDR = nodePs({ board: 'arty-z7', variant: '10', psMem: 'ddr' });
const Z10 = 'xc7z010clg400-1', SHIFTERS = 0xF8000900, RESETS = 0xF8000240, PCAP_CLK = 0xF8000168;
/** A .bit's words read here, apart from the module. */
const beWords = (b, from) => { const v = new DataView(b.buffer, b.byteOffset); return Array.from({ length: (b.length - from) / 4 }, (_, i) => v.getUint32(from + 4 * i)); };
const unpack = (p) => {
  const out = [];
  for (let k = 0; k < p.length;) {
    const t = p[k++];
    let n = t >> 4, w = 0;
    if (n === 15) for (let f = 1, more = true; more; f *= 128) { more = p[k] > 127; n += (p[k++] % 128) * f; }
    for (let i = 0; i < 4; i++) if (t & (1 << i)) w += p[k++] * 256 ** i;
    out.push(...Array(n).fill(0), w);
  }
  return out;
};
const image = (bit, ps = OCM, device = Z10, size = 3000) => psBootImage({ elf: psElf(program(size, ps.mem ? DDR_START : 0), psMemory(ps)), ps, bit: { bytes: bit, device } });

test('#4692 a .bit read: its words big-endian, from its header\'s length; refused: no sync word, cut short, encrypted, another device\'s, none', () => {
  const b = small(500), r = bitWords(b, Z10);
  assert.deepEqual([...r.words], beWords(b, 25));
  assert.equal(r.words[4], 0xAA995566);
  assert.ok(bitWords(small(5, 0x13722093), Z10).words, 'another revision of the same device');
  assert.ok(bitWords(small(5, 0x03723093), 'xc7z007sclg400-1').words);
  const why = (x, d = Z10) => bitWords(x, d).error;
  assert.equal(why(new Uint8Array(64)), 'its bitstream has no sync word: not a 7-series .bit');
  assert.equal(why(new Uint8Array(0)), 'its bitstream has no sync word: not a 7-series .bit');
  assert.equal(why(bitOf([...id(0x03722093), ...START], { cut: 4 })), 'its bitstream is cut short: its length is not its header\'s');
  assert.equal(why(b.slice(25)), 'its bitstream is cut short: its length is not its header\'s');
  assert.equal(why(small(5, 0x03727093)), 'its bitstream is another device\'s: its ID code is 0x03727093, not 0x03722093');
  assert.equal(why(small(5), 'xc7z007sclg400-1'), 'its bitstream is another device\'s: its ID code is 0x03722093, not 0x03723093');
  assert.equal(why(small(5), 'xc7a35tcpg236-1'), 'its bitstream is for xc7a35tcpg236-1, whose ID code is not known');
  assert.equal(why(bitOf(START)), 'its bitstream has no ID code');
  for (const enc of [[T1(5), 0x541], [T1(0x0B, 4), 1, 2, 3, 4], [T1(0x1A), 100]]) assert.equal(why(bitOf([...enc, ...id(0x03722093)])), 'its bitstream is encrypted: not put in a boot image');
  // (a value among the frames' words that looks like one of those packets is no packet)
  assert.ok(bitWords(bitOf([...id(0x03722093), T1(2, 3), T1(0x0B, 4), T1(0x1A), 0, ...START]), Z10).words);
});

test('#4692 packed words unpack to themselves: runs of zeros of each length around the count\'s steps, each mask of bytes, none, one', () => {
  const run = (n) => [1, ...Array(n).fill(0), 0x80000000], masks = Array.from({ length: 16 }, (_, m) => [0, 1, 2, 3].reduce((w, i) => w + (m & (1 << i) ? 0xA5 * 256 ** i : 0), 0));
  const cases = [[], [0], [7], [0, 0, 0], masks, Array(5000).fill(0), Array(500).fill(0xFFFFFFFF), Array.from({ length: 3000 }, (_, i) => (i % 7 < 4 ? 0 : i * 0x10001)), ...[1, 13, 14, 15, 16, 141, 142, 143, 144, 16397, 16398, 16399, 70000].map(run)];
  for (const c of cases) assert.deepEqual(unpack(packWords(Uint32Array.from(c))), c);
  assert.deepEqual([...packWords(Uint32Array.from([9, 0, 0, 0xFF000100, ...Array(15 + 300).fill(0), 0x12, 0]))], [0x01, 9, 0x2A, 1, 0xFF, 0xF1, 0xAC, 0x02, 0x12, 0x00]);
  // (the stage unpacks each of them the same: the words the PL receives, a whole number of 4 KB pieces or not)
  for (const c of cases) {
    const bit = bitOf([...id(0x03722093), T1(2, 0), ((2 << 29) | (2 << 27) | c.length) >>> 0, ...c, ...START]), cpu = bootRom(image(bit).bytes, new SimZynqDap(), {}, {});
    assert.equal(stage(cpu, 40 * c.length + 20000), false);
    assert.deepEqual([...cpu.devcfg.words], beWords(bit, 25), `${c.length} words`);
  }
});

test('#4692 a whole .bit of the XC7Z010 booted: the PL receives its words, all, in order, and its frames read back are the ones written', { timeout: 300000 }, () => {
  const db = loadBitDbXc7(Z10), frames = new Map();
  for (const name of [...db.tiles()].filter((_, i) => i % 100 === 0)) for (const b of db.tile(name).blocks.values()) if (!frames.has(b.base)) frames.set(b.base, Uint32Array.from({ length: 101 }, (_, i) => (i % 9 ? 0 : (i * 0x9E3779B1 ^ b.base) >>> 0)));
  const bit = bitstreamXc7(frames, db, { part: Z10 }), boot = image(bit);
  assert.equal(boot.plWhy, null);
  assert.ok(bit.length > 2e6 && boot.pl > 1000 && boot.length <= 192 * 1024 && boot.plWhy === null);
  const dap = new SimZynqDap(), cpu = bootRom(boot.bytes, dap, {}, {});
  while (cpu.pc >= cpu.start && cpu.pc < cpu.start + 4 * STAGE.length && cpu.devcfg.words.length < 6e5) cpu.run(1);
  assert.equal(cpu.pc, 0, 'at the program\'s entry');
  const sync = bit.findIndex((_, i) => u32(bit, i) === 0x665599AA), want = beWords(bit, sync - 12 * 4);
  assert.equal(cpu.devcfg.words.length, want.length);
  assert.ok(want.every((w, i) => w === cpu.devcfg.words[i]));
  assert.equal(cpu.devcfg.commands, Math.ceil(want.length / 1024));
  const back = new Uint8Array(4 * want.length), v = new DataView(back.buffer);
  cpu.devcfg.words.forEach((w, i) => v.setUint32(4 * i, w));
  const read = readBitXc7(back, db);
  for (const [a, w] of frames) assert.deepEqual(read.get(a), updateEcc(Uint32Array.from(w)));
});

test('#4692 the PL held apart until it is done: the level shifters 0xA and its resets held at each piece and at DONE, then 0xF and released, before the program', () => {
  for (const ps of [OCM, DDR]) {
    const dap = new SimZynqDap(), seen = [], at = () => [dap.slcr.get(SHIFTERS), dap.slcr.get(RESETS), dap.ddrc.size];
    const boot = image(small(3000), ps), cpu = bootRom(boot.bytes, dap, {}, { onDma: () => seen.push(['dma', ...at()]), onDone: () => seen.push(['done', ...at()]) });
    assert.equal(stage(cpu), false);
    assert.equal(cpu.pc, ps === DDR ? DDR_START : 0);
    assert.deepEqual(seen, [['dma', 0xA, 0xF, 0], ['dma', 0xA, 0xF, 0], ['dma', 0xA, 0xF, 0], ['done', 0xA, 0xF, 0]]);
    assert.deepEqual([dap.slcr.get(SHIFTERS), dap.slcr.get(RESETS), dap.slcr.get(0xF8000004)], [0xF, 0, 0x767B]);
    assert.equal(cpu.devcfg.get(0x080), 0x00800000, 'the loopback off, the rest as it was');
    // (all else as with no PL: the SLCR, the DDR controller, the DDR)
    const plain = new SimZynqDap(), other = bootRom(psBootImage({ elf: psElf(program(3000, ps.mem ? DDR_START : 0), psMemory(ps)), ps }).bytes, plain);
    assert.equal(stage(other), false);
    const rest = (m) => [...m].filter(([a]) => ![SHIFTERS, RESETS, PCAP_CLK].includes(a)).sort((x, y) => x[0] - y[0]);
    for (const k of ['slcr', 'ddrc', 'ddrWords']) assert.deepEqual(rest(dap[k]), rest(plain[k]), k);
  }
});

test('#4692 the PCAP\'s clock at most 100 MHz (DS187) on every Zynq board; the PL\'s operations end as ps7_init\'s post-configuration', () => {
  for (const b of BOARDS.filter((x) => x.ps)) {
    const ps = nodePs({ board: b.id, variant: b.variants?.[0]?.id }), { before, after } = plOps(ps), o = before.find((x) => x.addr === PCAP_CLK);
    const twice = ps7Init(ps).clocks.ioPll / ((o.value >>> 8) & 0x3F);
    assert.ok(twice <= 200e6 * (1 + 1e-6) && twice > 150e6 && (o.value & 0x31) === 1, `${b.id}: ${twice}`);
    assert.deepEqual(after.slice(1), ps7Init(ps).post);
    // (Run PS Program's over the USB cable, #10758: the same writes, in the same order)
    assert.deepEqual(after.slice(1), psLoadPlan({ elf: psElf(program(64, ps.mem ? DDR_START : 0), psMemory(ps)), ps }).post, b.id);
  }
});

test('#4692 what is written in the device configuration: its bounds alone; no bit of the AES\'s, the security\'s, the debug\'s, no lock, in the table and by the stage', () => {
  const { before, after } = plOps(OCM);
  assert.deepEqual(Object.entries(DEVCFG_WRITES).map(([a, m]) => [(+a).toString(16), m.toString(16)]), [['f8007000', '4e000000'], ['f800700c', 'ffffffff'], ['f8007018', 'ffffffff'],
    ['f800701c', 'ffffffff'], ['f8007020', 'ffffffff'], ['f8007024', 'ffffffff'], ['f8007080', '10']]);
  for (const o of [...before, ...after]) {
    if (o.addr < 0xF8001000) continue;
    if (o.op === 'poll') { assert.ok([0xF8007014, 0xF800700C].includes(o.addr)); continue; }
    assert.equal((o.mask & ~DEVCFG_WRITES[o.addr]) >>> 0, 0, `${o.reg} ${o.mask.toString(16)}`);
  }
  const cpu = bootRom(image(small(3000)).bytes, new SimZynqDap(), {}, {});
  assert.equal(stage(cpu), false);
  assert.ok(cpu.devcfg.writes.length > 20);
  for (const [off, v, was] of cpu.devcfg.writes) {
    const may = DEVCFG_WRITES[0xF8007000 + off];
    assert.ok(may, `0x${off.toString(16)} written`);
    assert.equal(((v ^ was) & ~may) >>> 0, 0, `0x${off.toString(16)}: ${v.toString(16)} over ${was.toString(16)}`);
  }
});

test('#4692 a PL that is never ready or never done, a DMA that does not end, each of its errors: the program not started, the PL\'s signals not let in', () => {
  const errors = [22, 21, 20, 18, 15, 14, 11, 6].map((b) => 2 ** b), bytes = image(small(1500)).bytes;
  for (const fail of ['init', 'done', 'dma', ...errors]) {
    const dap = new SimZynqDap(), cpu = bootRom(bytes, dap, {}, { fail });
    assert.ok(stage(cpu, 60000), `${fail}: at 0x${cpu.pc.toString(16)}`);
    assert.equal(dap.slcr.get(SHIFTERS), 0xA, String(fail));
    assert.equal(dap.slcr.get(RESETS), 0xF, String(fail));
  }
});

test('#4692 a bitstream that does not fit, or is refused: the image as with none, why said; one that just fits taken', () => {
  const noise = (n) => bitOf([...id(0x03722093), T1(2, 0), ((2 << 29) | (2 << 27) | n) >>> 0, ...Array.from({ length: n }, (_, i) => (i * 0x9E3779B1 | 0x01010101) >>> 0), ...START]);
  const plain = psBootImage({ elf: psElf(program(3000), psMemory(OCM)), ps: OCM });
  assert.deepEqual([plain.pl, plain.plWhy], [null, null]);
  const big = image(noise(50000)), over = +/\((\d+) bytes too many\)$/.exec(big.plWhy)[1];
  assert.match(big.plWhy, /^its bitstream, 2\d{5} bytes packed, does not fit beside the program in the 192 KB the chip's boot ROM loads \(\d+ bytes too many\)$/);
  assert.deepEqual([big.pl, big.bytes], [null, plain.bytes]);
  const fits = image(noise(50000 - Math.ceil(over / 5)));
  assert.deepEqual([fits.length, fits.plWhy], [192 * 1024, null]);
  assert.equal(image(noise(50000 - Math.ceil(over / 5) + 16)).pl, null);
  const other = image(small(5, 0x03727093));
  assert.deepEqual([other.pl, other.plWhy, other.bytes], [null, 'its bitstream is another device\'s: its ID code is 0x03727093, not 0x03722093', plain.bytes]);
});

test('#4692 the bitstream taken from the build plan: only one up to date; the compile\'s lines, a warning when the program uses a PL not there', async () => {
  const node = { id: 'arty', board: 'arty-z7', variant: '10', module: 'top' }, again = 'run Generate Programming File, then Compile PS Program';
  const read = async (f) => (f === 'a.bit' ? new Uint8Array([1]) : null), from = (e, r = read) => bootBitstream(node, e, r);
  assert.deepEqual(await from({ state: 'up to date', image: 'a.bit' }), { bit: { bytes: new Uint8Array([1]), device: 'xc7z010' } });
  const none = { why: `it has no bitstream yet: ${again}` };
  for (const e of [null, { state: 'not built', image: 'a.bit' }, { state: 'not buildable', image: null }, { state: 'up to date', image: 'b.bit' }]) assert.deepEqual(await from(e), none);
  assert.deepEqual(await from({ state: 'up to date', image: 'a.bit' }, () => { throw new Error('gone'); }), none);
  const old = await from({ state: 'out of date', image: 'a.bit', reason: 'arty/top.vhd changed since its last build' });
  assert.deepEqual(old, { why: `its bitstream is out of date (arty/top.vhd changed since its last build): ${again}` });

  const bytes = new Uint8Array(4096), said = 'arty: its boot image build/nodes/arty/ps/out/BOOT.bin, 4096 bytes: in the root of a microSD card (FAT), the board\'s boot jumper on SD, it ';
  const end = 'starts the program at power-on (not proved on a board yet)';
  assert.deepEqual(psBootLines(node, { bytes, pl: 2000, plWhy: null }), [`${said}configures the PL (its bitstream, 2000 bytes packed) and ${end}.`]);
  assert.deepEqual(psBootLines(node, { bytes, pl: null, plWhy: null }, old.why), [`${said}${end}; it does not configure the PL: ${old.why}.`]);
  assert.deepEqual(psBootLines({ id: 'arty' }, { bytes, pl: null, plWhy: null }, none.why), [`${said}${end}.`]);
  for (const uses of [{ psMap: 'a.regs.json' }, { psFn: { name: 'f' } }, { psEmio: '54' }]) {
    assert.deepEqual(psBootLines({ ...node, ...uses }, { bytes, pl: null, plWhy: 'its bitstream is too big' }, null),
      [`${said}${end}.`, 'WARNING: arty: its boot image does not configure the PL, which this program uses: its bitstream is too big.']);
  }
});
