// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Zynq-7000's DDR controller set up from Silinx (#4692): the register writes that bring up a board's DDR3 from its
// description (core/boards-vivado.js `ps.ddr`), as data, core/zynq-ps7.js's operations, and the words that try the memory
// once it is up (ddrTest). A PS program linked in the DDR (core/zynq-ps-memory.js) is loaded after both
// (core/zynq-ps-load.js). Not tried on a board, nor compared with a ps7_init of Vivado's for these boards.
//
// Each value is worked out here from two documents:
//   UG585, the Zynq-7000 Technical Reference Manual (v1.15): the order of the set-up, what each field holds and its formula
//     ("DDR Memory Controller", "Register Details": ddrc and slcr), the PLL's settings, the training's starting points;
//   the memory's datasheet, Micron's "4Gb: x4, x8, x16 DDR3L SDRAM" (Rev. P, 5/17): the times, the mode registers. The
//     1.5 V part's own (4Gb_DDR3_SDRAM, Rev. N) was read for its speed grades and its addressing, the same.
// Two kinds are not worked out, UG585 giving no rule for them, and are named: DRIVE_SLEW and PHY_FIELDS, Xilinx's own values,
// from its MIT-licensed files. Isomorphic module (browser + Node).
import { divisors, pllOps, slcrOps, SLCR_UNLOCK_KEY, SLCR_LOCK_KEY } from './zynq-ps7.js';

const { write, mask, poll } = slcrOps;
/** The DDR controller's registers: [start, end) (UG585: ddrc). */
export const DDRC_WINDOW = [0xF8006000, 0xF8007000];
/** Where the CPUs and the debug port both see the DDR, with no remapping (UG585, "Address Map"). */
export const DDR_START = 0x00100000;

// The DDR I/Os' drive strength and slew rate. UG585 gives no fields for these four registers: their value is Xilinx's tool's,
// "Values other than the one computed by EDK are not supported". They are Xilinx's own for DDR3, taken, with
// PHY_FIELDS below, from a file: Xilinx/embeddedsw, lib/sw_apps/zynq_fsbl/misc/zc702/ps7_init.c, commit 2652c6eb12f01b1c131ae1ad12fc340fabbbcc1c,
// Copyright (c) 2010 - 2020 Xilinx, Inc., MIT (NOTICE, THIRD-PARTY-NOTICES.md); its ZC706's and ZedBoard's are the same.
// None known for DDR3L.
export const DRIVE_SLEW = {
  DDR3: { DDRIOB_DRIVE_SLEW_ADDR: 0x0018C61C, DDRIOB_DRIVE_SLEW_DATA: 0x00F9861C, DDRIOB_DRIVE_SLEW_DIFF: 0x00F9861C, DDRIOB_DRIVE_SLEW_CLOCK: 0x00F9861C },
};

/** The PHY's fields UG585 gives no way to work out for a board: Xilinx's own for its ZedBoard (a DDR3 at 533 MHz), its
 *  misc/zed/ps7_init.c beside the file above, the same commit, copyright and licence (MIT); its ZC702's and ZC706's are the same. */
export const PHY_FIELDS = {
  weToRe: 8,         // reg_phy_rdc_we_to_re_delay: "depends upon total delay in the system for read operation"
  localOdt: 3,       // reg_phy_idle_local_odt and reg_phy_wr_local_odt: the value for a strength is not given
  rdLocalOdt: 0,     // (reg_phy_rd_local_odt: 0 in that file, UG585's reset value too)
  dllLockDiff: 15,   // reg_phy_dll_lock_diff: the taps the master DLL may vary by, no value recommended
};

// The PLL's settings of the DDR's FDIV, [PLL_CP, PLL_RES, LOCK_CNT] (UG585, "PLL Frequency Control Settings")
const DDR_PLL_CFG = { 21: [2, 12, 475] };

// A 4 Gb x16 DDR3 of Micron's -125 grade at the 1066 grade's times (-187E, 7-7-7), which it is compatible with (Table 55, note
// 1): at 525 MHz its own 13.75 ns of tRCD and tRP would take 8 clocks. ns, or clocks (…Ck); `max(4 CK, 7.5 ns)` as [4, 7.5].
const DDR3_1066_4GB_X16 = {
  tCkMin: 1.875, tCkMax: 2.5, cl: 7, cwl: 6,                    // (Table 53: CL 7, CWL 6)
  tRCD: 13.125, tRP: 13.125, tRC: 50.625, tRAS: 37.5,           // (Table 53)
  tRRD: [4, 10], tFAW: 50, tWR: 15, tWTR: [4, 7.5], tRTP: [4, 7.5], tCCDCk: 4, tMRDCk: 4,   // (Table 58, x16: a 2 KB page)
  tRFC: 260, tREFI: 7800, tDLLKCk: 512, tZQinitCk: 512, tZQCSCk: 64,
  tCKE: [3, 5.625], tXP: [3, 7.5], tCKSRE: [5, 10], tCKSRX: [5, 10], tWLMRDCk: 40,
  rowBits: 15, colBits: 10, bankBits: 3,                       // (Table 2: 32K rows, 1K columns, 8 banks)
};
export const MEMORIES = { MT41K256M16: DDR3_1066_4GB_X16, MT41J256M16: DDR3_1066_4GB_X16 };

// a register's word from its fields [value, high bit, low bit, name]; a value its field cannot hold throws
function word(fields) {
  let w = 0;
  for (const [v, hi, lo, name] of fields) {
    if (!Number.isInteger(v) || v < 0 || v >= 2 ** (hi - lo + 1)) throw new RangeError(`the DDR controller's ${name} cannot be ${v}`);
    w += v * 2 ** lo;
  }
  return w >>> 0;
}

// A time in clocks, rounded up; [clocks, ns]: the greater of the two (a rounding's error allowed for)
const clocks = (t, mhz) => (Array.isArray(t) ? Math.max(t[0], clocks(t[1], mhz)) : Math.ceil(t * mhz / 1000 - 1e-6));

/** The address map's three registers for a memory on a 16 or 32-bit bus, a row's bits above the bank's, above the column's:
 *  a field is the byte address's bit less its base (UG585, "Row/Bank/Column Address Mapping"); 15, a bit not used. */
export function ddrAddressMap({ rowBits, colBits, bankBits }, busBits) {
  const half = busBits === 16;
  // (a column's bit c is the address's c + 1 on 16 bits, c + 2 on 32; the fields b2 to b11, their bases 5 to 14, hold the
  // address's bits from 5 up: columns 4 up on 16 bits, 3 up on 32)
  const colTop = colBits + (half ? 1 : 2);          // (the first address bit above the column)
  const col = (base) => (base < colTop ? 0 : 15);
  const bank = colTop, row = bank + bankBits;
  const rowBit = (n, base) => (n < rowBits ? row + n - base : 15);
  return {
    bank: word([[col(9), 19, 16, 'addrmap_col_b6'], [col(8), 15, 12, 'addrmap_col_b5'],
      [bank + 2 - 7, 11, 8, 'addrmap_bank_b2'], [bank + 1 - 6, 7, 4, 'addrmap_bank_b1'], [bank - 5, 3, 0, 'addrmap_bank_b0']]),
    col: word([[col(14), 31, 28, 'addrmap_col_b11'], [col(13), 27, 24, 'addrmap_col_b10'], [col(12), 23, 20, 'addrmap_col_b9'],
      [col(11), 19, 16, 'addrmap_col_b8'], [col(10), 15, 12, 'addrmap_col_b7'], [col(7), 11, 8, 'addrmap_col_b4'],
      [col(6), 7, 4, 'addrmap_col_b3'], [col(5), 3, 0, 'addrmap_col_b2']]),
    row: word([[rowBit(15, 24), 27, 24, 'addrmap_row_b15'], [rowBit(14, 23), 23, 20, 'addrmap_row_b14'],
      [rowBit(13, 22), 19, 16, 'addrmap_row_b13'], [rowBit(12, 21), 15, 12, 'addrmap_row_b12'],
      [rowBit(2, 11), 11, 8, 'addrmap_row_b2_11'], [rowBit(1, 10), 7, 4, 'addrmap_row_b1'], [rowBit(0, 9), 3, 0, 'addrmap_row_b0']]),
  };
}

/** The training's starting points, in 256ths of a clock, a byte lane each (UG585, "DRAM Training"): write leveling's, the
 *  DQS-to-clock skew less half a clock, not below 0; the read gate's, twice the board's delay less an eighth. When the first
 *  would be below 0 (a skew under half a clock, "too small") the DRAM's clock is inverted, half a clock added to both. */
export function ddrTrainingStart({ delayNs, dqsToClkNs }, mhz) {
  const cycles = (ns) => ns * mhz / 1000, units = (c) => Math.max(0, Math.floor(c * 256 + 1e-6));
  const invert = dqsToClkNs.some((ns) => cycles(ns) < 0.5), half = invert ? 0.5 : 0;
  return {
    invert,
    writeLevel: dqsToClkNs.map((ns) => units(cycles(ns) + half - 0.5)),
    gate: delayNs.map((ns) => units(2 * cycles(ns) + half - 0.125)),
  };
}

/** The mode registers MR0 to MR3 (the memory's datasheet): a burst of 8, its latencies, the DLL reset; the output drive 40 ohm
 *  (RZQ/6), as the PS's own termination (UG585, "DCI Settings"); the write termination RTT_nom 60 ohm (RZQ/4), a choice: UG585
 *  gives 120, 60 and 40 and none for a board. */
export function ddrModeRegisters({ cl, cwl }, writeRecovery) {
  const WR = { 5: 1, 6: 2, 7: 3, 8: 4, 10: 5, 12: 6, 14: 7 }, wr = WR[writeRecovery] ?? WR[writeRecovery + 1];
  if (cl < 5 || cl > 11 || cwl < 5 || cwl > 8 || !wr) throw new RangeError(`no mode registers for CL ${cl}, CWL ${cwl}, a write recovery of ${writeRecovery}`);
  return [(wr << 9) | (1 << 8) | ((cl - 4) << 4), 1 << 2, (cwl - 5) << 3, 0];
}

// the DDR controller's registers' writes: [offset, name, word]
function ddrcWords(ddr, m, mhz) {
  const ck = (t) => clocks(t, mhz), us = (t) => Math.ceil(t * mhz / 1024 - 1e-6);   // (us: in 1024 clocks, rounded up)
  const { cl, cwl } = m, wr = ck(m.tWR), half = ddr.busBits === 16, lanes = ddr.busBits / 8, D = PHY_FIELDS;
  const mr = ddrModeRegisters(m, wr), map = ddrAddressMap(m, ddr.busBits), start = ddrTrainingStart(ddr, mhz);
  const each = (offset, name, of) => [0, 1, 2, 3].map((i) => [offset + 4 * i, `${name}${i}`, of(i, i < lanes)]);
  return [
    // (the refresh interval rounded down; no second rank; its reserved bits at their reset values)
    [0x004, 'Two_rank_cfg', word([[1, 20, 19, 'reserved'], [0, 18, 14, 'addrmap_cs_bit0'], [1, 13, 12, 'reserved'], [Math.floor(m.tREFI * mhz / 1000 / 32), 11, 0, 't_rfc_nom_x32']])],
    // (the queues: UG585's reset values, for performance only)
    [0x008, 'HPR_reg', 0x03C0780F], [0x00C, 'LPR_reg', 0x03C0780F], [0x010, 'WR_reg', 0x0007F80F],
    [0x014, 'DRAM_param_reg0', word([[Math.ceil(m.tDLLKCk / 32), 20, 14, 'post_selfref_gap_x32'], [ck(m.tRFC), 13, 6, 't_rfc_min'], [ck(m.tRC), 5, 0, 't_rc']])],
    // (tRAS max: 9 x tREFI, in 1024 clocks, rounded down; the power-down's delay, not enabled, its reset value)
    [0x018, 'DRAM_param_reg1', word([[ck(m.tCKE), 31, 28, 't_cke'], [ck(m.tRAS), 26, 22, 't_ras_min'], [Math.floor(9 * m.tREFI * mhz / 1000 / 1024), 21, 16, 't_ras_max'],
      [ck(m.tFAW), 15, 10, 't_faw'], [6, 9, 5, 'powerdown_to_x32'], [cwl + 4 + wr, 4, 0, 'wr2pre']])],
    [0x01C, 'DRAM_param_reg2', word([[ck(m.tRCD), 31, 28, 't_rcd'], [Math.max(ck(m.tRTP), 4), 27, 23, 'rd2pre'], [0, 22, 20, 'pad_pd'], [ck(m.tXP), 19, 15, 't_xp'],
      [cwl + ck(m.tWTR) + 4, 14, 10, 'wr2rd'], [cl + 4 + 2 - cwl, 9, 5, 'rd2wr'], [cwl - 1, 4, 0, 'write_latency']])],
    [0x020, 'DRAM_param_reg3', word([[1, 29, 29, 'mode_ddr1_ddr2'], [cl, 28, 24, 'read_latency'], [8, 20, 16, 'refresh_to_x32'], [ck(m.tRP), 15, 12, 't_rp'],
      [2, 11, 8, 'refresh_margin'], [ck(m.tRRD), 7, 5, 't_rrd'], [m.tCCDCk, 4, 2, 't_ccd']])],
    [0x024, 'DRAM_param_reg4', 0x0000003C],
    [0x028, 'DRAM_init_param', word([[m.tMRDCk, 13, 11, 't_mrd'], [0, 10, 7, 'pre_ocd_x32'], [7, 6, 0, 'final_wait_x32']])],
    [0x02C, 'DRAM_EMR_reg', word([[mr[3], 31, 16, 'emr3'], [mr[2], 15, 0, 'emr2']])],
    [0x030, 'DRAM_EMR_MR_reg', word([[mr[1], 31, 16, 'emr'], [mr[0], 15, 0, 'mr']])],
    // (the start-up: RESET# low 200 us, then CKE low 500 us more, 700 us from the start; CKE high, UG585's 500 us, over tXPR)
    [0x034, 'DRAM_burst8_rdwr', word([[us(500), 25, 16, 'post_cke_x1024'], [us(700), 13, 4, 'pre_cke_x1024'], [4, 3, 0, 'burst_rdwr']])],
    [0x038, 'DRAM_disable_DQ', 0],
    [0x03C, 'DRAM_addr_map_bank', map.bank], [0x040, 'DRAM_addr_map_col', map.col], [0x044, 'DRAM_addr_map_row', map.row],
    [0x048, 'DRAM_ODT_reg', word([[D.localOdt, 17, 16, 'idle_local_odt'], [D.localOdt, 15, 14, 'wr_local_odt'], [D.rdLocalOdt, 13, 12, 'rd_local_odt'],
      [1, 11, 9, 'reserved'], [1, 8, 6, 'reserved'], [1, 5, 3, 'rank0_wr_odt'], [1, 2, 0, 'rank0_rd_odt']])],
    // (8 samples a step, recommended)
    [0x050, 'phy_cmd_timeout_rddata_cpt', word([[8, 31, 28, 'wrlvl_num_of_dq0'], [8, 27, 24, 'gatelvl_num_of_dq0'], [1, 16, 16, 'use_fixed_re'], [D.weToRe, 11, 8, 'rdc_we_to_re_delay']])],
    [0x058, 'DLL_calib', 0x00000101],
    [0x05C, 'ODT_delay_hold', word([[4, 15, 12, 'wr_odt_hold'], [0, 7, 4, 'wr_odt_delay'], [3, 3, 0, 'rd_odt_delay']])],
    [0x060, 'ctrl_reg1', 0x0000003E], [0x064, 'ctrl_reg2', 0x00020000],
    [0x068, 'ctrl_reg3', word([[m.tWLMRDCk, 25, 16, 'dfi_t_wlmrd'], [0x40, 15, 8, 'rdlvl_rr'], [cl + D.weToRe + 50, 7, 0, 'wrlvl_ww']])],
    [0x06C, 'ctrl_reg4', 0x00001610],
    [0x078, 'ctrl_reg5', word([[ck(m.tCKE) + 1, 25, 20, 't_ckesr'], [ck(m.tCKSRX), 19, 16, 't_cksrx'], [ck(m.tCKSRE), 15, 12, 't_cksre'],
      [1, 11, 8, 'dram_clk_enable'], [1, 7, 4, 'dram_clk_disable'], [1, 3, 0, 'ctrl_delay']])],
    [0x07C, 'ctrl_reg6', 0x00032222],
    [0x0A4, 'CHE_T_ZQ', word([[m.tZQCSCk, 31, 22, 't_zq_short_nop'], [m.tZQinitCk, 21, 12, 't_zq_long_nop'], [512, 11, 2, 't_mod'], [1, 1, 1, 'ddr3'], [0, 0, 0, 'dis_auto_zq']])],
    // (ZQCS each 100 ms, UG585's typical)
    [0x0A8, 'CHE_T_ZQ_Short_Interval_Reg', word([[us(200), 27, 20, 'dram_rstn_x1024'], [Math.floor(100000 * mhz / 1024), 19, 0, 't_zq_short_interval_x1024']])],
    [0x0AC, 'deep_pwrdwn_reg', 0],
    // (the three trainings on, their longest wait UG585's typical, the time-out bits cleared)
    [0x0B0, 'reg_2c', word([[1, 28, 28, 'rd_data_eye_train'], [1, 27, 27, 'rd_dqs_gate_level'], [1, 26, 26, 'wr_level_en'], [0xFFF, 23, 12, 'rdlvl_max_x1024'], [0xFFF, 11, 0, 'wrlvl_max_x1024']])],
    [0x0B4, 'reg_2d', 0x00000200],
    [0x0B8, 'dfi_timing', word([[0x40, 24, 15, 't_ctrlup_max'], [3, 14, 5, 't_ctrlup_min'], [cl - 1, 4, 0, 't_rddata_en']])],
    [0x0F4, 'ECC_scrub', 0x00000008],
    [0x114, 'phy_rcvr_enable', 0],
    // the PHY, a byte lane each: the lanes in use, the training's starting points, the ratios a training replaces at reset
    ...each(0x118, 'PHY_Config', (i, used) => word([[0x40, 30, 24, 'dq_offset'], [used ? 1 : 0, 0, 0, 'data_slice_in_use']])),
    ...each(0x12C, 'phy_init_ratio', (i, used) => word([[used ? start.gate[i] : 0, 19, 10, 'gatelvl_init_ratio'], [used ? start.writeLevel[i] : 0, 9, 0, 'wrlvl_init_ratio']])),
    ...each(0x140, 'phy_rd_dqs_cfg', () => 0x40), ...each(0x154, 'phy_wr_dqs_cfg', () => 0),
    ...each(0x168, 'phy_we_cfg', () => 0x40), ...each(0x17C, 'wr_data_slv', () => 0x80),
    // (a command changes half a clock from the DRAM clock's rising edge: 0x80 of 256, or a whole clock when that is inverted)
    [0x190, 'reg_64', word([[1, 28, 28, 'reserved'], [start.invert ? 0x100 : 0x80, 19, 10, 'ctrl_slave_ratio'], [start.invert ? 1 : 0, 7, 7, 'invert_clkout']])],
    [0x194, 'reg_65', word([[1, 16, 16, 'use_rd_data_eye_level'], [1, 15, 15, 'use_rd_dqs_gate_level'], [1, 14, 14, 'use_wr_level'], [D.dllLockDiff, 13, 10, 'dll_lock_diff'],
      [Math.max(cl - 3, 1), 9, 5, 'rd_rl_delay'], [Math.max(cwl - 4, 1), 4, 0, 'wr_rl_delay']])],
    [0x2A8, 'lpddr_ctrl0', 0],
    // its bus's width, last, still in reset (reg_ddrc_rdwr_idle_gap at its reset value)
    [0x000, 'ddrc_ctrl', word([[4, 13, 7, 'rdwr_idle_gap'], [half ? 1 : 0, 3, 2, 'data_bus_width'], [0, 0, 0, 'soft_rstb']])],
  ];
}

/** The words that try a DDR once it is set up, [address, value] each, all written before the first is read back: each of a
 *  word's bits alone, at DDR_START (each data line of each byte lane, high among low ones); a word of its own at each address
 *  with one bit more than DDR_START's, up to `bytes` (two addresses the same place in the memory, a line of the address, the
 *  bank or the column wrong, do not keep both). */
export function ddrTest(bytes) {
  const out = Array.from({ length: 32 }, (_, i) => [DDR_START + 4 * i, 2 ** i]);
  for (let bit = 128; bit < bytes; bit *= 2) if (bit !== DDR_START) out.push([DDR_START + bit, (0xA5000000 + Math.log2(bit) * 0x00010101) >>> 0]);
  return out.filter(([a]) => a < bytes);
}

/** The byte lanes (`busBits` / 8 of them) where a word read back differs from the one written. */
export const wrongLanes = (got, want, busBits) => [...new Set([0, 1, 2, 3].filter((i) => ((got ^ want) >>> (8 * i)) & 0xff).map((i) => i % (busBits / 8)))].sort();

/**
 * The DDR's set-up for a board's `ps`: { init (the operations, in order), clocks: { ddrPll, ddr3x (the DRAM's), ddr2x, dci },
 * start, bytes (the memory: DDR_START up to `bytes`) } or { error }. A poll waits until the register's bits under its mask are
 * its value: the DDR PLL's lock, the DCI's calibration, then the controller's normal operation, its training done.
 * ps.ddr: { memory (MEMORIES), type: 'DDR3', busBits: 16 | 32, fdiv, div3x, div2x, delayNs, dqsToClkNs (a byte lane each) }
 */
export function ddrInit(ps) {
  const ddr = ps?.ddr, err = (e) => ({ error: e });
  if (!ddr) return err('its DDR: not described for this board');
  const m = MEMORIES[ddr.memory];
  if (!m) return err(`its DDR's memory ${ddr.memory}: no times known for it (${Object.keys(MEMORIES).join(', ')})`);
  const slew = DRIVE_SLEW[ddr.type];
  if (!slew) return err(`its DDR, ${ddr.type}: no drive strengths known for it (${Object.keys(DRIVE_SLEW).join(', ')})`);
  if (![16, 32].includes(ddr.busBits)) return err(`its DDR's bus of ${ddr.busBits} bits: 16 or 32`);
  const lanes = ddr.busBits / 8;
  for (const k of ['delayNs', 'dqsToClkNs']) if (ddr[k]?.length !== lanes || !ddr[k].every(Number.isFinite)) return err(`its DDR's ${k}: one for each of its ${lanes} byte lanes`);
  const row = DDR_PLL_CFG[ddr.fdiv], pll = ps.clkHz * ddr.fdiv;
  if (!row) return err(`the DDR PLL's FDIV ${ddr.fdiv}: no PLL settings known for it (FDIV ${Object.keys(DDR_PLL_CFG).join(', ')})`);
  if (pll < 780e6 || pll > 1600e6) return err(`the DDR PLL at ${Math.round(pll / 1e6)} MHz: outside 780 to 1600 MHz`);
  if (!(ddr.div3x >= 2 && ddr.div3x <= 63) || ddr.div3x % 2) return err(`the DDR_3x clock's divisor ${ddr.div3x}: an even one, from 2 to 62`);
  if (!Number.isInteger(ddr.div2x) || ddr.div2x < 1 || ddr.div2x > 63) return err(`the DDR_2x clock's divisor ${ddr.div2x}: from 1 to 63`);
  const hz = pll / ddr.div3x, mhz = hz / 1e6, tCk = 1000 / mhz;
  if (tCk < m.tCkMin - 1e-6 || tCk >= m.tCkMax) return err(`its DDR at ${Math.round(mhz * 1000) / 1000} MHz: outside ${1000 / m.tCkMax} to ${Math.round(1e4 / m.tCkMin) / 10} MHz, the memory's for CL ${m.cl}`);
  const dci = divisors(Math.ceil(pll / 10e6 - 1e-6));   // (the DCI's clock: 10 MHz, or just under)
  if (!dci) return err(`the DCI's clock: the DDR PLL's ${Math.round(pll / 1e6)} MHz makes no 10 MHz`);
  let regs;
  try { regs = ddrcWords(ddr, m, mhz); } catch (e) { return err(`its DDR cannot be set up: ${e.message}`); }

  const ddrc = ([offset, name, value]) => ({ op: 'write', addr: DDRC_WINDOW[0] + offset, mask: 0xFFFFFFFF, value, reg: name });
  const ctrl = regs.at(-1)[2];
  // a DDR I/O's configuration (UG585, "DDR IOB Configuration"): an output, no pull-up; a bidirectional one's DCI termination and its
  // receiver (1: against VREF, 2: differential). Its power-saving modes stay off: not before the training is done
  const OUT = 3 << 9, bidir = (receiver) => OUT | (3 << 5) | (1 << 4) | (receiver << 1), OFF = 1 << 11;   // (OFF: the reset value)
  const iob = (name, v) => mask(name, 0xFFF, v), upper = ddr.busBits === 32;
  const init = [
    ddrc([0, 'ddrc_ctrl', ctrl]),   // (the controller in reset before its clock changes)
    write('SLCR_UNLOCK', SLCR_UNLOCK_KEY),
    ...pllOps('DDR', ddr.fdiv, 1, row),
    mask('DDR_CLK_CTRL', 0xFFF00003, ddr.div2x * 2 ** 26 + ddr.div3x * 2 ** 20 + 3),
    mask('DCI_CLK_CTRL', 0x03F03F01, (dci[1] << 20) | (dci[0] << 8) | 1),
    iob('DDRIOB_ADDR0', OUT), iob('DDRIOB_ADDR1', OUT),
    iob('DDRIOB_DATA0', bidir(1)), iob('DDRIOB_DATA1', upper ? bidir(1) : OFF),
    iob('DDRIOB_DIFF0', bidir(2)), iob('DDRIOB_DIFF1', upper ? bidir(2) : OFF),
    iob('DDRIOB_CLOCK', OUT),
    ...Object.entries(slew).map(([name, v]) => write(name, v)),
    // (VREF from its pads, the lower 16 bits' or both halves'; VRP and VRN the DCI's references)
    mask('DDRIOB_DDR_CTRL', 0x27F, (1 << 9) | ((upper ? 3 : 1) << 5)),
    // the DCI: reset, its options for DDR3 (NREF_OPT4 001), enabled; it calibrates by itself, 1 to 2 ms
    mask('DDRIOB_DCI_CTRL', 1, 1), mask('DDRIOB_DCI_CTRL', 1, 0), mask('DDRIOB_DCI_CTRL', 1, 1),
    mask('DDRIOB_DCI_CTRL', 0x001EFFC2, (1 << 11) | 2),
    ...regs.map(ddrc),
    poll('DDRIOB_DCI_STATUS', 1 << 13),
    write('SLCR_LOCK', SLCR_LOCK_KEY),
    // out of reset: it starts the DRAM and trains it, then is in normal operation (1)
    ddrc([0, 'ddrc_ctrl', ctrl + 1]),
    { op: 'poll', addr: DDRC_WINDOW[0] + 0x54, mask: 7, value: 1, reg: 'mode_sts_reg' },
  ];
  return {
    init, start: DDR_START, bytes: 2 ** (m.rowBits + m.colBits + m.bankBits) * lanes,
    clocks: { ddrPll: pll, ddr3x: hz, ddr2x: pll / ddr.div2x, dci: pll / dci[0] / dci[1] },
  };
}
