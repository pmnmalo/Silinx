// Silinx - the MachXO2 and MachXO3 parts (#6184's families in the device database), the parts whose chip database YoWASP's
// nextpnr-machxo2 has (packages/silinx-fpga/src/open-flow-steps.js MACHXO2_PARTS, MACHXO3_PARTS: its 1200 and 6900 dies),
// named as Lattice orders them (LCMXO2-1200HC) in lower case, with the packages nextpnr-machxo2 takes for each.
//
// Sources: Lattice FPGA-DS-02056 (MachXO2 Family Data Sheet, formerly DS1035) and FPGA-DS-02032 (MachXO3 Family Data Sheet),
// Table 1.1: the LUTs, the distributed RAM, the 9 Kbit sysMEM blocks (EBR; the 4300's 10 its 92 Kbit, not in the table), the
// PLLs and the user I/O of each package; the LUTs of the 1200 and the 6900 those nextpnr-machxo2's chip databases count (the
// data sheet's 6900 LUTs, 6864 in the die). The 640U is a 1200 die with 640 LUTs. The packages as nextpnr-machxo2
// names them (its --device's LCMXO2-1200HC-4TG100C), in lower case. HC parts: 3.3 V / 2.5 V supply, speeds -4 to -6; ZE:
// 1.2 V, low power, speeds -1 to -3; the MachXO3's C parts (3.3 V / 2.5 V) and E (1.2 V) speeds -5 and -6.

const pkgs = (o, take) => Object.fromEntries(take.map(k => [k, { userIo: o[k] }]));

const FABRIC = {
  '640u': { luts: 640, ebr: 7, plls: 1, dramKb: 5, packages: { tg144: 107 } },
  '1200': { luts: 1280, ebr: 7, plls: 1, dramKb: 10, packages: { uwg25: 18, sg32: 21, tg100: 79, tg144: 107, mg132: 104 } },
  '4300': { luts: 4300, ebr: 10, plls: 2, dramKb: 34, packages: { bg400: 335 } },
  '6900': { luts: 6864, ebr: 26, plls: 2, dramKb: 54, packages: { bg256: 206, mg256: 206, bg324: 279, mg324: 281, bg400: 335 } },
};

function machxo(family, part, size, take, speeds) {
  const f = FABRIC[size];
  const packages = pkgs(f.packages, take);
  return {
    part, family, logicCells: f.luts, slices: f.luts / 2, luts: f.luts, ffs: f.luts, distRamBits: f.dramKb * 1024,   // (a slice: 2 LUT4s, 2 flip-flops)
    brams: f.ebr, bramSize: 9, bramBits: f.ebr * 9 * 1024, dsp: 0, multipliers: 0, dcms: 0, plls: f.plls,
    maxUserIo: Math.max(...Object.values(packages).map(p => p.userIo)), packages, speeds,
  };
}

const IO = ['LVCMOS33', 'LVCMOS25', 'LVCMOS18', 'LVCMOS15', 'LVCMOS12', 'LVTTL33', 'LVDS25', 'SSTL25_I', 'SSTL18_I', 'HSTL18_I'];
const NOTE = 'Implemented by the open toolchain only (Yosys, nextpnr-machxo2, ecppack: Project Trellis); its constraints are LPF.';

export const MACHXO2_FAMILY = {
  id: 'machxo2', name: 'MachXO2', displayName: 'MachXO2', datasheet: 'FPGA-DS-02056', webpack: false,
  speeds: { '-1': 'Low power, slowest', '-2': 'Low power, mid', '-3': 'Low power, fastest', '-4': 'Standard', '-5': 'Mid', '-6': 'Fastest' }, ioStandards: IO, note: NOTE,
};
export const MACHXO3_FAMILY = {
  id: 'machxo3', name: 'MachXO3', displayName: 'MachXO3', datasheet: 'FPGA-DS-02032', webpack: false,
  speeds: { '-5': 'Standard', '-6': 'Fastest' }, ioStandards: IO, note: NOTE,
};

export const MACHXO2_PACKAGES = {
  uwg25: '25-ball Wafer-Level Chip-Scale Package (WLCSP, 2.5 x 2.5 mm)', sg32: '32-pin Quad Flat No-lead (QFN, 5 x 5 mm)',
  tg100: '100-pin Thin Quad Flat Pack (TQFP)', tg144: '144-pin Thin Quad Flat Pack (TQFP)', mg132: '132-ball Chip-Scale BGA (csBGA, 8 x 8 mm)',
  bg256: '256-ball Chip-Array BGA (caBGA, 14 x 14 mm)', mg256: '256-ball Chip-Scale Fine-pitch BGA (csfBGA, 9 x 9 mm)',
  bg324: '324-ball Chip-Array BGA (caBGA, 15 x 15 mm)', mg324: '324-ball Chip-Scale Fine-pitch BGA (csfBGA, 10 x 10 mm)',
  bg400: '400-ball Chip-Array BGA (caBGA, 17 x 17 mm)',
};

const HC = ['-4', '-5', '-6'], ZE = ['-1', '-2', '-3'], XO3 = ['-5', '-6'];
export const MACHXO2_DEVICES = [
  machxo('machxo2', 'lcmxo2-640uhc', '640u', ['tg144'], HC),
  machxo('machxo2', 'lcmxo2-1200hc', '1200', ['sg32', 'tg100', 'tg144', 'mg132'], HC),
  machxo('machxo2', 'lcmxo2-1200ze', '1200', ['uwg25', 'sg32', 'tg100', 'tg144', 'mg132'], ZE),
  machxo('machxo3', 'lcmxo3l-4300c', '4300', ['bg400'], XO3),
  machxo('machxo3', 'lcmxo3lf-4300c', '4300', ['bg400'], XO3),
  machxo('machxo3', 'lcmxo3l-6900c', '6900', ['bg256', 'bg324', 'bg400'], XO3),
  machxo('machxo3', 'lcmxo3lf-6900c', '6900', ['bg256', 'bg324', 'bg400'], XO3),
  machxo('machxo3', 'lcmxo3lf-6900e', '6900', ['mg256', 'mg324'], XO3),
];
