// Silinx toolchain - a Spartan-6 output pad's drive in the bitstream, by its I/O standard (#10865): two strength fields
// (bits 26 to 32 and 43 to 48 after the pad's first output bit) and a bit of the standards below 2.5 V (2). ISE has a
// value for each standard and drive together, not the sum of the two's changes: LVCMOS33's 8 mA is not LVCMOS25's 8 mA
// moved to LVCMOS33. The slew has bits of its own, the same with any of them.
// Measured on ISE's bitstreams (25 December 2026), every pad of the XC6SLX9 and XC6SLX16, the same bits on each.
//
//   driveBits(standard, mA, bank) -> [the bits set, after the pad's first], or null (a pair ISE has not in that bank, or not measured)

/** The bits of the drive's fields, after the pad's first output bit. */
export const DRIVE_FIELD = [2, 26, 27, 28, 29, 30, 31, 32, 43, 44, 45, 46, 47, 48];

/** Those set, by standard and drive (mA). */
export const PAD_DRIVES = {
  LVCMOS33: {
    2: [27, 29, 30, 32, 45], 4: [27, 28, 30, 31, 45, 46, 47], 6: [27, 28, 29, 30, 31, 32, 45, 46], 8: [47],
    12: [28, 32, 46, 47], 16: [26, 27, 31, 32, 44, 45, 48], 24: [26, 29, 30, 31, 44, 48],
  },
  LVTTL: {
    2: [27, 29, 30, 32, 45, 48], 4: [27, 28, 30, 31, 45, 46, 47, 48], 6: [27, 28, 29, 30, 31, 32, 45, 46, 47], 8: [45, 46],
    12: [28, 32, 48], 16: [26, 27, 31, 32, 46, 47], 24: [26, 29, 30, 31, 44, 45],
  },
  LVCMOS25: {
    2: [27, 29, 30, 32, 45], 4: [27, 28, 30, 31, 45, 46, 48], 6: [27, 28, 29, 30, 31, 32, 47], 8: [],
    12: [28, 32, 44, 45, 47], 16: [26, 27, 31, 32, 44, 45, 46, 48], 24: [26, 29, 30, 31, 43, 45, 47],
  },
  LVCMOS18: {
    2: [2, 27, 29, 30, 32, 45, 46, 47, 48], 4: [2, 27, 28, 30, 32, 47, 48], 6: [2, 27, 28, 29, 30, 32, 46, 47, 48], 8: [2, 30, 32, 44, 45, 47, 48],
    12: [2, 28, 30, 32, 44, 45, 46], 16: [2, 26, 27, 30, 32, 44, 46], 24: [2, 26, 30, 32, 43, 46, 48],
  },
  LVCMOS15: {
    2: [2, 27, 29, 30, 31, 45, 46, 48], 4: [2, 27, 28, 46, 47, 48], 6: [2, 27, 28, 29, 31, 44, 45, 48], 8: [2, 29, 30, 44, 47, 48],
    12: [2, 28, 29, 43, 45, 46, 47, 48], 16: [2, 26, 27, 29, 31, 32, 43, 46],
  },
  LVCMOS12: {
    2: [2, 27, 29, 30, 32, 47], 4: [2, 27, 28, 30, 31, 44, 45, 48], 6: [2, 27, 28, 29, 30, 31, 32, 44, 48], 8: [2, 43, 45],
    12: [2, 28, 32, 43, 44, 45, 46, 47, 48],
  },
};

/**
 * The most each standard drives (mA) in the top and bottom banks (0 and 2), where it is less than in the others: ISE's
 * bitgen has no programming for more there ("This is an illegal condition", PhysDesignRules:1249). LVCMOS15's and
 * LVCMOS12's default, 12 mA, is more.
 */
const TOP_BOTTOM_MOST = { LVCMOS25: 16, LVCMOS18: 16, LVCMOS15: 8, LVCMOS12: 6 };
const inBank = (standard, mA, bank) => !(bank === 0 || bank === 2) || +mA <= (TOP_BOTTOM_MOST[standard] ?? Infinity);

/** An output's drive bits set, after its pad's first output bit: null when its bank (0 to 3; null: any) has not the pair, or no one measured it. */
export const driveBits = (standard, mA, bank = null) => (inBank(standard, mA, bank) ? PAD_DRIVES[standard]?.[mA] ?? null : null);

// what a pad of a bank takes, as the Spartan-3E's databases say it by features (fpga/bitgen.js padFeats): 'I:<standard>',
// 'O:<standard>', 'IO:<standard>', 'O:DRIVE:<mA>' (LVCMOS33's), 'O:<standard>:DRIVE:<mA>'
const featsOf = bank => Object.fromEntries(Object.entries(PAD_DRIVES).flatMap(([std, of]) => [
  ...['I', 'O', 'IO'].map(m => `${m}:${std}`), ...Object.keys(of).filter(mA => inBank(std, mA, bank)).map(mA => `${std === 'LVCMOS33' ? 'O' : `O:${std}`}:DRIVE:${mA}`),
].map(f => [f, 1])));

/** The features of each pad and its bank ({ pad: { …, bank } }), for open-flow-nextpnr.js iosWithoutBits (#10865). pads: sites.js s6Sites's. */
export function padFeatsS6(pads) {
  const by = new Map();
  return Object.fromEntries([...pads].map(([pad, { bank }]) => {
    if (!by.has(bank)) by.set(bank, { ...featsOf(bank), bank });
    return [pad.toUpperCase(), by.get(bank)];
  }));
}
