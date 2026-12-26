// The Zynq-7000's DDR controller set up from Silinx (#4692, core/zynq-ps-ddr.js): the register writes made from the Arty
// Z7's and the Cora Z7's descriptions, each field checked against a value worked out by hand from UG585's formula and the
// memory's datasheet at 525 MHz (a clock of 1.9048 ns); the address map decoded back, an address bit at a time; the
// training's starting points; the mode registers; the refusals. Nothing here ran on a board.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ddrInit, ddrAddressMap, ddrTrainingStart, ddrModeRegisters, DDRC_WINDOW, DDR_START, PHY_FIELDS, DRIVE_SLEW, MEMORIES, ddrTest, wrongLanes } from '../core/zynq-ps-ddr.js';
import { ps7Init, ps7Listing, SLCR_UNLOCK_KEY, SLCR_LOCK_KEY } from '../core/zynq-ps7.js';
import { VIVADO_BOARDS } from '../core/boards-vivado.js';

const ps = (id) => VIVADO_BOARDS.find((b) => b.id === id).ps;
const arty = () => structuredClone(ps('arty-z7'));
const withDdr = (o) => { const p = arty(); Object.assign(p.ddr, o); return p; };
const bits = (w, hi, lo) => Math.floor(w / 2 ** lo) % 2 ** (hi - lo + 1);
// the last value written to a DDR controller's register
const reg = (r, offset) => r.init.filter((o) => o.op === 'write' && o.addr === DDRC_WINDOW[0] + offset).at(-1).value;

test('#4692 the DDR\'s times in clocks at 525 MHz: each the datasheet\'s 1066 grade\'s, rounded up, in its register\'s field', () => {
  const r = ddrInit(ps('arty-z7'));
  assert.equal(r.error, undefined);
  const want = [
    // [offset, high, low, clocks, its working]
    [0x004, 11, 0, 127, 'tREFI 7.8 us = 4095 clocks, / 32, rounded down'],
    [0x014, 13, 6, 137, 'tRFC 260 ns = 136.5'], [0x014, 5, 0, 27, 'tRC 50.625 ns = 26.6'], [0x014, 20, 14, 16, 'tDLLK 512 / 32'],
    [0x018, 26, 22, 20, 'tRAS 37.5 ns = 19.7'], [0x018, 21, 16, 35, 'tRAS max 9 x tREFI = 36855, / 1024, rounded down'],
    [0x018, 15, 10, 27, 'tFAW 50 ns = 26.25'], [0x018, 31, 28, 3, 'tCKE 5.625 ns = 2.95, at least 3'],
    [0x018, 4, 0, 18, 'CWL 6 + 4 + tWR 15 ns = 7.9'],
    [0x01C, 31, 28, 7, 'tRCD 13.125 ns = 6.9'], [0x01C, 27, 23, 4, 'tRTP 7.5 ns = 3.9, at least 4'], [0x01C, 19, 15, 4, 'tXP 7.5 ns = 3.9'],
    [0x01C, 14, 10, 14, 'CWL 6 + tWTR 4 + 4'], [0x01C, 9, 5, 7, 'CL 7 + 4 + 2 - CWL 6'], [0x01C, 4, 0, 5, 'CWL 6 - 1'],
    [0x020, 28, 24, 7, 'CL'], [0x020, 15, 12, 7, 'tRP 13.125 ns = 6.9'], [0x020, 7, 5, 6, 'tRRD 10 ns = 5.25, at least 4'], [0x020, 4, 2, 4, 'tCCD'],
    [0x028, 13, 11, 4, 'tMRD'],
    [0x034, 25, 16, 257, 'CKE high 500 us = 262500, / 1024'], [0x034, 13, 4, 359, 'CKE low 700 us = 367500, / 1024'], [0x034, 3, 0, 4, 'a burst of 8'],
    [0x068, 25, 16, 40, 'tWLMRD'], [0x068, 7, 0, 65, 'CL 7 + 8 + 50, as in Xilinx\'s files'],
    [0x078, 25, 20, 4, 'tCKE + 1'], [0x078, 19, 16, 6, 'tCKSRX 10 ns = 5.25, at least 5'], [0x078, 15, 12, 6, 'tCKSRE'],
    [0x0A4, 31, 22, 64, 'tZQCS'], [0x0A4, 21, 12, 512, 'tZQinit'],
    [0x0A8, 27, 20, 103, 'RESET# low 200 us = 105000, / 1024'], [0x0A8, 19, 0, 51269, '100 ms = 52500000, / 1024'],
    [0x0B8, 4, 0, 6, 'CL - 1'], [0x194, 9, 5, 4, 'CL - 3'], [0x194, 4, 0, 2, 'CWL - 4'],
  ];
  for (const [offset, hi, lo, v, how] of want) assert.equal(bits(reg(r, offset), hi, lo), v, `0x${offset.toString(16)} ${hi}:${lo}: ${how}`);
  // no time shorter than the datasheet's, whatever the rounding
  const ns = (clocks) => clocks * 1000 / 525, m = MEMORIES.MT41J256M16;
  assert.ok(ns(7) >= m.tRCD && ns(6) < m.tRCD && ns(27) >= m.tRC && ns(137) >= m.tRFC && ns(20) >= m.tRAS && ns(127 * 32) <= m.tREFI);
});

test('#4692 the DDR\'s set-up in UG585\'s order: the controller in reset, its PLL locked, the I/Os, the DCI calibrated, then out of reset, its training waited for', () => {
  const r = ddrInit(ps('arty-z7')), names = r.init.map((o) => `${o.op} ${o.reg}`);
  assert.deepEqual(r.clocks, { ddrPll: 1050e6, ddr3x: 525e6, ddr2x: 350e6, dci: 10e6 });
  assert.equal(r.start, 0x00100000);
  assert.equal(r.bytes, 512 * 1024 * 1024);
  assert.equal(DDR_START, r.start);
  const triples = r.init.map((o) => [o.addr, o.mask, o.value]);
  // the PLL (FDIV 21: PLL_CP 2, PLL_RES 12, LOCK_CNT 475), the clocks (DDR_2x / 3, DDR_3x / 2; the DCI / 15 / 7)
  assert.deepEqual(triples.slice(0, 11), [
    [0xF8006000, 0xFFFFFFFF, 0x204], [0xF8000008, 0xFFFFFFFF, SLCR_UNLOCK_KEY],
    [0xF8000114, 0x003FFFF0, (475 << 12) | (2 << 8) | (12 << 4)], [0xF8000104, 0x0007F000, 21 << 12],
    [0xF8000104, 0x10, 0x10], [0xF8000104, 1, 1], [0xF8000104, 1, 0], [0xF800010C, 2, 2], [0xF8000104, 0x10, 0],
    [0xF8000124, 0xFFF00003, 0x0C200003], [0xF8000128, 0x03F03F01, (7 << 20) | (15 << 8) | 1]]);
  // the I/Os: the address, the command and the clock outputs; the lower 16 bits terminated, the upper ones off
  const io = Object.fromEntries(r.init.filter((o) => /^DDRIOB_/.test(o.reg)).map((o) => [o.reg, o.value]));
  assert.deepEqual([io.DDRIOB_ADDR0, io.DDRIOB_ADDR1, io.DDRIOB_CLOCK], [0x600, 0x600, 0x600]);
  assert.deepEqual([io.DDRIOB_DATA0, io.DDRIOB_DIFF0, io.DDRIOB_DATA1, io.DDRIOB_DIFF1], [0x672, 0x674, 0x800, 0x800]);
  assert.equal(io.DDRIOB_DDR_CTRL, 0x220);
  for (const [n, v] of Object.entries(DRIVE_SLEW.DDR3)) assert.equal(io[n], v, n);
  // the end: the DCI calibrated and the SLCR locked again before the reset is released, then the training
  assert.deepEqual(triples.slice(-4), [[0xF8000B74, 0x2000, 0x2000], [0xF8000004, 0xFFFFFFFF, SLCR_LOCK_KEY],
    [0xF8006000, 0xFFFFFFFF, 0x205], [0xF8006054, 7, 1]]);
  // every register of the controller is written in reset: the reset is released once, last
  assert.equal(r.init.filter((o) => o.reg === 'ddrc_ctrl' && o.op === 'write' && o.value & 1).length, 1);
  assert.equal(names.indexOf('write ddrc_ctrl'), 0);
  // aligned, unsigned, in the SLCR or the controller; a register of the controller is written whole, once (but its control)
  for (const o of r.init) {
    assert.ok(o.addr % 4 === 0 && [o.mask, o.value].every((v) => Number.isInteger(v) && v >= 0 && v <= 0xFFFFFFFF), o.reg);
    assert.ok((o.addr >= 0xF8000000 && o.addr < 0xF8001000) || (o.addr >= DDRC_WINDOW[0] && o.addr < DDRC_WINDOW[1]), o.reg);
  }
  const ddrc = r.init.filter((o) => o.addr > DDRC_WINDOW[0] && o.op === 'write').map((o) => o.addr);
  assert.equal(new Set(ddrc).size, ddrc.length);
  // a poll for a value other than its mask's bits says it in the listing
  assert.match(ps7Listing(r.init), /poll {2}0xF8006054 0x00000007 0x00000001 {2}mode_sts_reg$/);
});

// the address bit a map's field selects for the DRAM's row, bank and column bits (UG585: the field plus its base; 15 unused)
function decodeMap(map, busBits) {
  const f = (w, lo) => Math.floor(w / 2 ** lo) % 16, on = (v, base) => (v === 15 ? null : v + base), out = {};
  [0, 1, 2].forEach((n) => { out[`bank${n}`] = on(f(map.bank, 4 * n), 5 + n); });
  // (the column's fields b2 to b11, a column bit higher on a 16-bit bus; its bit 10 is the precharge's, so none here)
  const first = busBits === 16 ? 1 : 0;
  [[map.col, 0, 2, 5], [map.col, 4, 3, 6], [map.col, 8, 4, 7], [map.bank, 12, 5, 8], [map.bank, 16, 6, 9], [map.col, 12, 7, 10], [map.col, 16, 8, 11], [map.col, 20, 9, 12]]
    .forEach(([w, lo, n, base]) => { const a = on(f(w, lo), base); if (a !== null) out[`col${n + 1 + first}`] = a; });
  [[0, 9], [4, 10]].forEach(([lo, base], n) => { out[`row${n}`] = on(f(map.row, lo), base); });
  for (let n = 2; n <= 11; n++) out[`row${n}`] = on(f(map.row, 8), 11 + n - 2);
  [[12, 21], [16, 22], [20, 23], [24, 24]].forEach(([lo, base], i) => { const a = on(f(map.row, lo), base); if (a !== null) out[`row${12 + i}`] = a; });
  return out;
}

test('#4692 the DDR\'s address map: every address bit from 5 up to the memory\'s size selects one row, bank or column bit, on 16 and on 32 bits', () => {
  const m = MEMORIES.MT41J256M16;
  assert.deepEqual(ddrAddressMap(m, 16), { bank: 0x666, col: 0xFFFF0000, row: 0x0F555555 });
  for (const [bus, top] of [[16, 29], [32, 30]]) {
    const d = decodeMap(ddrAddressMap(m, bus), bus), used = Object.values(d).sort((a, b) => a - b);
    assert.deepEqual(used, Array.from({ length: top - 5 }, (_, i) => i + 5), `${bus} bits`);
    // the rows above the banks, above the columns, each in order
    const lo = bus === 16 ? 11 : 12;
    assert.deepEqual([d.bank0, d.bank1, d.bank2, d.row0, d.row14], [lo, lo + 1, lo + 2, lo + 3, lo + 17]);
    assert.equal(ddrInit(withDdr(bus === 16 ? {} : { busBits: 32, delayNs: [0.2, 0.2, 0.2, 0.2], dqsToClkNs: [0, 0, 0, 0] })).bytes, 2 ** top);
  }
});

test('#4692 the training\'s starting points: write leveling\'s and the read gate\'s in 256ths of a clock, the DRAM\'s clock inverted for a small skew', () => {
  // the Arty Z7's: 0.040 ns = 0.021 clocks; the gate 2 x 0.223 ns = 0.234 clocks, less 0.125, the half clock added
  assert.deepEqual(ddrTrainingStart(ps('arty-z7').ddr, 525), { invert: true, writeLevel: [5, 7], gate: [155, 152] });
  // a skew of a clock and a half: a clock's start, nothing inverted
  assert.deepEqual(ddrTrainingStart({ delayNs: [1], dqsToClkNs: [3] }, 500), { invert: false, writeLevel: [256], gate: [224] });
  // never below 0: a DQS longer than the clock; a delay under an eighth of a clock with no inversion
  assert.deepEqual(ddrTrainingStart({ delayNs: [0], dqsToClkNs: [-0.033] }, 525).writeLevel, [0]);
  assert.deepEqual(ddrTrainingStart({ delayNs: [0], dqsToClkNs: [2] }, 500).gate, [0]);
  // in the registers: the lanes in use alone; the command's edge half a clock away, a whole one from the inverted clock
  const r = ddrInit(ps('arty-z7'));
  assert.deepEqual([0x12C, 0x130, 0x134, 0x138].map((o) => reg(r, o)), [(155 << 10) | 5, (152 << 10) | 7, 0, 0]);
  assert.deepEqual([0x118, 0x11C, 0x120, 0x124].map((o) => reg(r, o) & 1), [1, 1, 0, 0]);
  assert.deepEqual([bits(reg(r, 0x190), 19, 10), bits(reg(r, 0x190), 7, 7)], [0x100, 1]);
  const far = ddrInit(withDdr({ dqsToClkNs: [1.5, 1.5] }));
  assert.deepEqual([bits(reg(far, 0x190), 19, 10), bits(reg(far, 0x190), 7, 7)], [0x80, 0]);
  // the three trainings on
  assert.equal(bits(reg(r, 0x0B0), 28, 26), 7);
  assert.equal(bits(reg(r, 0x194), 16, 14), 7);
});

test('#4692 the memory\'s mode registers, by its datasheet: CL 7, write recovery 8, the DLL reset; 40 and 60 ohm; CWL 6', () => {
  assert.deepEqual(ddrModeRegisters({ cl: 7, cwl: 6 }, 8), [0b0100100110000, 0b100, 0b1000, 0]);
  // a write recovery of 9 is the next the memory has, 10 (its code 5)
  assert.equal(ddrModeRegisters({ cl: 7, cwl: 6 }, 9)[0] >> 9, 5);
  for (const [c, wr] of [[{ cl: 4, cwl: 6 }, 8], [{ cl: 7, cwl: 9 }, 8], [{ cl: 7, cwl: 6 }, 20]]) assert.throws(() => ddrModeRegisters(c, wr), /no mode registers for CL/);
  const r = ddrInit(ps('arty-z7'));
  assert.deepEqual([reg(r, 0x30), reg(r, 0x2C)], [0x00040930, 0x00000008]);
});

test('#4692 the PYNQ-Z2\'s DDR: the Arty Z7\'s set-up but its own training\'s starting points, its DQS longer than its clock', () => {
  // the gate: 2 x 0.279 ns = 0.293 clocks, 2 x 0.260 ns = 0.273, less 0.125, the half clock added; write leveling's below 0: 0
  assert.deepEqual(ddrTrainingStart(ps('pynq-z2').ddr, 525), { invert: true, writeLevel: [0, 0], gate: [170, 165] });
  const z2 = ddrInit(ps('pynq-z2')), a7 = ddrInit(ps('arty-z7'));
  assert.deepEqual([z2.error, z2.bytes, z2.clocks], [undefined, 512 * 1024 * 1024, a7.clocks]);
  assert.equal(z2.init.length, a7.init.length);
  assert.deepEqual(z2.init.map((o, i) => [o.addr, o.value, a7.init[i].value]).filter(([, v, w]) => v !== w),
    [[0xF800612C, 170 << 10, (155 << 10) | 5], [0xF8006130, 165 << 10, (152 << 10) | 7]]);
});

test('#4692 what UG585 has no rule for: Xilinx\'s values, each in its field, named with their files, their commit and licence', () => {
  assert.deepEqual(PHY_FIELDS, { weToRe: 8, localOdt: 3, rdLocalOdt: 0, dllLockDiff: 15 });
  const r = ddrInit(ps('arty-z7'));
  assert.deepEqual([bits(reg(r, 0x50), 11, 8), bits(reg(r, 0x48), 17, 12), bits(reg(r, 0x194), 13, 10)], [8, 0b111100, 15]);
  assert.deepEqual(DRIVE_SLEW, { DDR3: { DDRIOB_DRIVE_SLEW_ADDR: 0x0018C61C, DDRIOB_DRIVE_SLEW_DATA: 0x00F9861C, DDRIOB_DRIVE_SLEW_DIFF: 0x00F9861C, DDRIOB_DRIVE_SLEW_CLOCK: 0x00F9861C } });
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  for (const f of ['core/zynq-ps-ddr.js', 'NOTICE', 'THIRD-PARTY-NOTICES.md']) {
    assert.match(read(f), /2652c6eb12f01b1c131ae1ad12fc340fabbbcc1c/, f);
    assert.match(read(f), /misc\/zed\/ps7_init\.c/, f);
  }
});

test('#4692 the boards with a DDR described: the Arty Z7 and the Cora Z7, the same set-up, and the PYNQ-Z2; their PS\'s own unchanged by it', () => {
  assert.deepEqual(VIVADO_BOARDS.filter((b) => b.ps?.ddr).map((b) => [b.id, b.ps.ddr.memory]), [['arty-z7', 'MT41J256M16'], ['pynq-z2', 'MT41J256M16'], ['cora-z7', 'MT41K256M16']]);
  assert.deepEqual(ddrInit(ps('cora-z7')), ddrInit(ps('arty-z7')));
  assert.equal(ddrInit(ps('pynq-z1')).error, 'its DDR: not described for this board');
  const { ddr, ...none } = ps('arty-z7');
  assert.deepEqual(ps7Init(ps('arty-z7')), ps7Init(none));
  assert.ok(ps7Init(none).init.every((o) => o.addr < DDRC_WINDOW[0] && !/DDR/.test(o.reg)));
});

test('#4692 a DDR that cannot be set up is refused, with why', () => {
  const cases = [
    [undefined, 'its DDR: not described for this board'], [ps('zybo-z7'), 'its DDR: not described for this board'],
    [withDdr({ memory: 'X' }), 'its DDR\'s memory X: no times known for it (MT41K256M16, MT41J256M16)'],
    [withDdr({ type: 'DDR3L' }), 'its DDR, DDR3L: no drive strengths known for it (DDR3)'],
    [withDdr({ busBits: 8 }), 'its DDR\'s bus of 8 bits: 16 or 32'],
    [withDdr({ busBits: 32 }), 'its DDR\'s delayNs: one for each of its 4 byte lanes'],
    [withDdr({ dqsToClkNs: [0.04] }), 'its DDR\'s dqsToClkNs: one for each of its 2 byte lanes'],
    [withDdr({ fdiv: 22 }), 'the DDR PLL\'s FDIV 22: no PLL settings known for it (FDIV 21)'],
    [{ ...arty(), clkHz: 100e6 / 3 }, 'the DDR PLL at 700 MHz: outside 780 to 1600 MHz'],
    [withDdr({ div3x: 3 }), 'the DDR_3x clock\'s divisor 3: an even one, from 2 to 62'],
    [withDdr({ div2x: 0 }), 'the DDR_2x clock\'s divisor 0: from 1 to 63'],
    [withDdr({ div3x: 4 }), 'its DDR at 262.5 MHz: outside 400 to 533.3 MHz, the memory\'s for CL 7'],
  ];
  for (const [p, error] of cases) assert.deepEqual(ddrInit(p), { error });
  // (a delay too long for its field)
  assert.match(ddrInit(withDdr({ delayNs: [4, 0.2] })).error, /^its DDR cannot be set up: the DDR controller's gatelvl_init_ratio cannot be \d+$/);
});

test('#4692 the words that try the memory: each data bit alone, a word of its own at each address bit, all inside it; the byte lanes of a wrong word', () => {
  const bytes = ddrInit(ps('arty-z7')).bytes, t = ddrTest(bytes), at = new Map(t);
  assert.equal(at.size, t.length, 'no address twice');
  assert.ok(t.every(([a, v]) => a % 4 === 0 && a >= DDR_START && a < bytes && Number.isInteger(v) && v >= 0 && v < 2 ** 32));
  assert.deepEqual(t.slice(0, 32).map(([, v]) => v), Array.from({ length: 32 }, (_, i) => 2 ** i));
  assert.equal(new Set(t.map(([, v]) => v)).size, t.length, 'no value twice');
  // (a memory whose address bit k is not there keeps one word of two: found for each k but the start's own)
  for (let k = 2; k < 29; k++) {
    if (2 ** k === DDR_START) continue;
    const mem = new Map(), place = (a) => (Math.floor(a / 2 ** k) % 2 ? a - 2 ** k : a);
    for (const [a, v] of t) mem.set(place(a), v);
    assert.ok(t.some(([a, v]) => mem.get(place(a)) !== v), `address bit ${k}`);
  }
  assert.deepEqual([wrongLanes(0x11223344, 0x11223344, 16), wrongLanes(0x11223344, 0x11223345, 16), wrongLanes(0x11AA3344, 0x11223344, 16), wrongLanes(0x11AA3344, 0x11223344, 32), wrongLanes(0, 0xFFFFFFFF, 16)], [[], [0], [0], [2], [0, 1]]);
});
