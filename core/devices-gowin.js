// Silinx - the Gowin parts (#2303's family in the device database): the GW1NR-9C of the Tang Nano 9K, the GW2AR-18C of the
// Tang Nano 20K (#6641) and the GW2A-18C of the Tang Primer 20K (#6642), the parts whose devices nextpnr-himbaechel-gowin is
// given here (packages/silinx-fpga/src/open-flow-gowin.js GOWIN_DEVICES).
//
// Sources: Gowin DS117 (GW1NR series data sheet), DS226 (GW2AR series) and DS102 (GW2A series), Table 1-1 and the package
// tables: the LUT4s, flip-flops, shadow SRAM, the 18 Kbit block SRAMs, the 18x18 multipliers and the QN88(P)'s and the PG256's
// user I/O; nextpnr-himbaechel-gowin's chip database counts the same LUT4s, flip-flops, block SRAMs and multipliers, and the
// rPLLs it places (2 on the QN88s, 4 on the PG256). Their speed grades C6/I5 and C8/I7, written -6 and -8.

export const GOWIN_FAMILY = {
  id: 'gowin', name: 'Gowin GW1N', displayName: 'Gowin GW1N', datasheet: 'DS117', webpack: false,
  speeds: { '-6': 'C6/I5', '-8': 'C8/I7' }, ioStandards: ['LVCMOS33', 'LVCMOS25', 'LVCMOS18', 'LVCMOS15', 'LVCMOS12', 'LVDS25', 'SSTL15', 'SSTL18_I'],
  note: 'Implemented by the open toolchain only (Yosys, nextpnr-himbaechel-gowin: Project Apicula, and gowin_pack, Silinx\'s port of Apicula\'s); its constraints are CST.',
};

export const GOWIN_PACKAGES = { qn88: '88-pad QFN (QN88P)', pg256: '256-ball PBGA (PG256)' };

export const GOWIN_DEVICES_DB = [
  {
    part: 'gw1nr-9c', family: 'gowin', logicCells: 8640, slices: 4320, luts: 8640, ffs: 6480, distRamBits: 17280,   // (a slice of nextpnr's: 2 LUT4s)
    brams: 26, bramSize: 18, bramBits: 26 * 18 * 1024, dsp: 20, multipliers: 20, dspType: 'MULT18X18', dcms: 0, plls: 2,
    maxUserIo: 71, packages: { qn88: { userIo: 71 } }, speeds: ['-6'], psram: '64 Mbit',
  },
  {
    part: 'gw2ar-18c', family: 'gowin', logicCells: 20736, slices: 10368, luts: 20736, ffs: 15552, distRamBits: 41472,
    brams: 46, bramSize: 18, bramBits: 46 * 18 * 1024, dsp: 48, multipliers: 48, dspType: 'MULT18X18', dcms: 0, plls: 2,
    maxUserIo: 66, packages: { qn88: { userIo: 66 } }, speeds: ['-8'], sdram: '64 Mbit',
  },
  {
    part: 'gw2a-18c', family: 'gowin', logicCells: 20736, slices: 10368, luts: 20736, ffs: 15552, distRamBits: 41472,
    brams: 46, bramSize: 18, bramBits: 46 * 18 * 1024, dsp: 48, multipliers: 48, dspType: 'MULT18X18', dcms: 0, plls: 4,
    maxUserIo: 207, packages: { pg256: { userIo: 207 } }, speeds: ['-8'],
  },
];
