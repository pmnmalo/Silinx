// Silinx - the Gowin parts (#2303's family in the device database): the GW1NR-9C of the Tang Nano 9K, the GW2AR-18C of the
// Tang Nano 20K (#6641), the GW2A-18C of the Tang Primer 20K (#6642) and the GW5A-25A of the Tang Primer 25K (#6864) the GW1NSR-4C of the Tang Nano 4K (#6961) and the GW1NZ-1 of the Tang Nano 1K (#6984), the parts whose devices nextpnr-himbaechel-gowin is
// given here (packages/silinx-fpga/src/open-flow-gowin.js GOWIN_DEVICES).
//
// Sources: Gowin DS117 (GW1NR series data sheet), DS226 (GW2AR series) and DS102 (GW2A series), Table 1-1 and the package
// tables: the LUT4s, flip-flops, shadow SRAM, the 18 Kbit block SRAMs, the 18x18 multipliers and the QN88(P)'s and the PG256's
// user I/O; nextpnr-himbaechel-gowin's chip database counts the same LUT4s, flip-flops, block SRAMs and multipliers, and the
// rPLLs it places (2 on the QN88s, 4 on the PG256). Their speed grades C6/I5 and C8/I7, written -6 and -8. The GW5A-25A: Gowin
// DS1103 (GW5A series data sheet) and nextpnr-himbaechel-gowin's chip database: 23040 LUT4s and flip-flops, 56 block SRAMs, 28 DSPs
// (27x18 multipliers), 6 PLLs, no distributed RAM in its flow (synth_gowin -nolutram); its MG121N's 86 user I/O, Apicula's pinout;
// its speed grade C1/I0, written -1. The GW1NSR-4C (#6961): Gowin DS861 (GW1NSR series data sheet), a GW1NS-4 with its PSRAM and its
// Cortex-M3 (not used here): 4608 LUT4s, 3456 flip-flops, 10 block SRAMs, 16 multipliers, 2 PLLs; its QN48P's 39 user I/O,
// Apicula's pinout; its speed grade C6/I5, written -6. The GW1NZ-1 (#6984): Gowin DS841 (GW1NZ series data sheet): 1152 LUT4s, 864
// flip-flops, 4 Kbit shadow SRAM, 4 block SRAMs, no multipliers, 1 PLL; its QN48's 41 user I/O, Apicula's pinout; C6/I5, -6.

export const GOWIN_FAMILY = {
  id: 'gowin', name: 'Gowin GW1N', displayName: 'Gowin GW1N', datasheet: 'DS117', webpack: false,
  speeds: { '-6': 'C6/I5', '-8': 'C8/I7', '-1': 'C1/I0' }, ioStandards: ['LVCMOS33', 'LVCMOS25', 'LVCMOS18', 'LVCMOS15', 'LVCMOS12', 'LVDS25', 'SSTL15', 'SSTL18_I'],
  note: 'Implemented by the open toolchain only (Yosys, nextpnr-himbaechel-gowin: Project Apicula, and gowin_pack, Silinx\'s port of Apicula\'s); its constraints are CST.',
};

export const GOWIN_PACKAGES = { qn88: '88-pad QFN (QN88P)', pg256: '256-ball PBGA (PG256)', mg121: '121-ball MBGA (MG121N)', qn48: '48-pad QFN (QN48P, QN48)' };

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
  {
    part: 'gw5a-25a', family: 'gowin', logicCells: 23040, slices: 11520, luts: 23040, ffs: 23040, distRamBits: 0,
    brams: 56, bramSize: 18, bramBits: 56 * 18 * 1024, dsp: 28, multipliers: 28, dspType: 'MULT27X18', dcms: 0, plls: 6,
    maxUserIo: 86, packages: { mg121: { userIo: 86 } }, speeds: ['-1'],
  },
  {
    part: 'gw1nsr-4c', family: 'gowin', logicCells: 4608, slices: 2304, luts: 4608, ffs: 3456, distRamBits: 0,
    brams: 10, bramSize: 18, bramBits: 10 * 18 * 1024, dsp: 16, multipliers: 16, dspType: 'MULT18X18', dcms: 0, plls: 2,
    maxUserIo: 39, packages: { qn48: { userIo: 39 } }, speeds: ['-6'], psram: '64 Mbit',
  },
  {
    part: 'gw1nz-1', family: 'gowin', logicCells: 1152, slices: 576, luts: 1152, ffs: 864, distRamBits: 4096,
    brams: 4, bramSize: 18, bramBits: 4 * 18 * 1024, dsp: 0, multipliers: 0, dcms: 0, plls: 1,
    maxUserIo: 41, packages: { qn48: { userIo: 41 } }, speeds: ['-6'],
  },
];
