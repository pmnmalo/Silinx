// Silinx - the boards of Vivado ML Standard's other 7-series families (#3895), AMD Vivado's (their flow: server/vivado.js), their
// pins from Digilent's master XDCs (the commit the Basys 3's are from):
// - the Digilent Arty S7 (-50: XC7S50, -25: XC7S25; CSGA324), a Spartan-7: its 12 MHz oscillator (the 100 MHz one is on bank 34,
//   at 1.35 V for the DDR3: SSTL135), 4 LEDs, 2 RGB LEDs, 4 switches (SW3 on bank 34 too: left out), 4 buttons, the USB-UART;
// - the Digilent Zybo Z7 (-20: XC7Z020, -10: XC7Z010; CLG400), a Zynq-7000, its programmable logic only (no processing system
//   set up): its 125 MHz clock (from the Ethernet PHY), 4 LEDs, an RGB LED (LED6; LED5 the Z7-20's only: left out), 4
//   switches, 4 buttons; its USB-UART is the PS's (MIO), none in the PL.
// - the Digilent Arty Z7 (-20: XC7Z020, -10: XC7Z010; CLG400), a Zynq-7000, its programmable logic only (#4682): its 125 MHz
//   clock (from the Ethernet PHY), 4 LEDs, 2 RGB LEDs, 2 switches, 4 buttons, the Pmods JA and JB and the shield header's
//   IO0..IO13 (the Z7-20's other shield pins, on its bank 13, left out); its USB-UART the PS's (MIO).
// - the Digilent PYNQ-Z1 (Rev. C; XC7Z020-1, CLG400; #4692), the Arty Z7-20's twin: its parts on the same pins, by its own
//   master XDC (PYNQ-Z1_C.xdc, as Xilinx's QNN-MO-PYNQ has it, BSD-3-Clause) and its processing system by the PYNQ base
//   design's (Xilinx/PYNQ v3.0.1, boards/Pynq-Z1/base/base.tcl, BSD-3-Clause); its microphone, its audio output and the
//   shield's IO26..IO41 not resources here.
// - the TUL PYNQ-Z2 (XC7Z020-1, CLG400; #4692): the PYNQ-Z1's parts on the same pins and its processing system set up the
//   same, by the PYNQ base design's constraints and block design (Xilinx/PYNQ v3.0.1, boards/Pynq-Z2/base, BSD-3-Clause);
//   its clock (125 MHz on H16) and its Raspberry Pi header's pins by TUL's PYNQ-Z2 Reference Manual v1.1 (section 5, table
//   22). Eight of that header's pins are PMODA's (named by ja); its audio codec and the shield's analog pins not
//   resources here.
// - RealDigital's Boolean Board (XC7S50-1, CSGA324; #6643), a Spartan-7, its pins from RealDigital's Boolean XDC: its 100 MHz
//   oscillator, 16 LEDs, 16 switches, 4 buttons, 2 RGB LEDs, two 4-digit displays (DISP1: D0, DISP2: D1; common anode, all
//   active low), the USB-UART; its Pmods JA..JD from its schematic (the XDC has none), each pair's P then N;
// - RealDigital's Urbana (XC7S50-2, CSGA324; #6643), the same board's larger sibling (DDR3, USB host, SD): its XDC's pins,
//   its switches, buttons and displays on bank 35 at 2.5 V (LVCMOS25); its Pmods JA, JB and JAB (the 6 between them; JB2 is
//   K14 / J15, as its schematic has it, not the XDC's H13 / H14, JA2's).
// Their HDMI (TMDS), audio, Bluetooth and servo headers are not resources here.
// No seven-segment display, VGA or 8 LEDs on the Digilent ones: the examples' ports with no pin on the board on its Pmods (group 'Headers', #3709: an
// input with a pull-down), as Vivado's write_bitstream refuses a port with no pin (UCIO-1). The Zybo Z7's Pmod JB is the
// Z7-20's only: left out.

const DIGILENT_XDC = 'https://github.com/Digilent/digilent-xdc/blob/c8644a9fe31cc803789643124545d56b3bef4600/';
const io = (name, label, pins, dir, group, extra) => ({ name, label, pins, dir, iostandard: 'LVCMOS33', group, ...(extra ? { extra } : {}) });
const pmod = (name, pins) => { const n = name.toUpperCase(); return io(name, `Pmod ${n} (${n}1-4, ${n}7-10)`, pins, 'inout', 'Headers'); };
const v25 = (r) => ({ ...r, iostandard: 'LVCMOS25' });
const REALDIGITAL = 'https://www.realdigital.org/downloads/';
// a RealDigital board's two 4-digit displays (#6643): DISP1's (D0) the examples' seg / dp / an, DISP2's (D1) seg_d1 / dp_d1 /
// an_d1, its digits the emulator's 4..7 (core/emulate.js); seg: CA..CG, then DP (the XDC's D0_SEG[7])
const displays = (d0, d1, v = (r) => r) => [
  v(io('seg', '7-segment DISP1 cathodes CA..CG (D0_SEG, active low)', d0.seg.slice(0, 7), 'out', '7-segment', { activeLow: true, order: 'seg[0]=CA ... seg[6]=CG' })),
  v(io('dp', '7-segment DISP1 decimal point (D0_SEG[7], active low)', d0.seg.slice(7), 'out', '7-segment', { activeLow: true })),
  v(io('an', '7-segment DISP1 anodes AN0..AN3 (D0_AN, active low)', d0.an, 'out', '7-segment', { activeLow: true })),
  v(io('seg_d1', '7-segment DISP2 cathodes CA..CG (D1_SEG, active low)', d1.seg.slice(0, 7), 'out', '7-segment', { activeLow: true, order: 'seg_d1[0]=CA ... seg_d1[6]=CG' })),
  v(io('dp_d1', '7-segment DISP2 decimal point (D1_SEG[7], active low)', d1.seg.slice(7), 'out', '7-segment', { activeLow: true })),
  v(io('an_d1', '7-segment DISP2 anodes AN0..AN3 (D1_AN, active low)', d1.an, 'out', '7-segment', { activeLow: true, digit0: 4 })),
];
// the boards' FT2232HQ, its JTAG Digilent's (Vivado's hardware manager sees it)
const RD_PROGRAMMER = { preferred: 'openFPGALoader', tools: { openFPGALoader: { cable: 'digilent', usb: 'FT2232H', webusb: 'digilent', onboard: true, verified: false, note: 'The on-board USB-JTAG (FTDI FT2232HQ), the PROG UART micro-USB.' } } };

const ARTY_S7 = {
  id: 'arty-s7',
  name: 'Digilent Arty S7',
  vendor: 'Digilent',
  device: { family: 'spartan7', part: 'xc7s50', package: 'csga324', speed: '-1' },
  variants: [
    { id: '50', label: 'Arty S7-50 (XC7S50)', device: { family: 'spartan7', part: 'xc7s50', package: 'csga324', speed: '-1' }, default: true },
    { id: '25', label: 'Arty S7-25 (XC7S25)', device: { family: 'spartan7', part: 'xc7s25', package: 'csga324', speed: '-1' } },
  ],
  deviceNotes: 'The Arty S7 (Rev. E). The 100 MHz oscillator and SW3 are on bank 34, at 1.35 V for the DDR3 (SSTL135): not resources here.',
  jtagChain: [{ name: 'xc7s50', role: 'fpga' }],
  flash: { type: 'spi', part: 'Quad-SPI flash, 128 Mbit', sizeMbit: 128, xcf: false, verified: false, note: 'The quad-SPI flash the FPGA loads at power-up (JP2 on SPI); written by Vivado\'s hardware manager or openFPGALoader.' },
  programmer: {
    preferred: 'openFPGALoader',
    tools: {
      openFPGALoader: { board: 'arty_s7_50', usb: 'FT2232H', webusb: 'digilent', onboard: true, verified: false, note: 'The on-board USB-JTAG (FTDI FT2232HQ); openFPGALoader\'s arty_s7_25 for the S7-25.' },
    },
  },
  source: 'Digilent Arty-S7-50-Master.xdc (Rev. E; the Arty-S7-25-Master.xdc\'s pins are the same)',
  sourceUrl: `${DIGILENT_XDC}Arty-S7-50-Master.xdc`,
  xdc: { config: { CONFIG_VOLTAGE: '3.3', CFGBVS: 'VCCO', 'BITSTREAM.GENERAL.COMPRESS': 'TRUE', 'BITSTREAM.CONFIG.CONFIGRATE': '50', 'BITSTREAM.CONFIG.SPI_BUSWIDTH': '4', CONFIG_MODE: 'SPIx4' } },
  resources: [
    io('clk', '12 MHz oscillator (CLK12MHZ)', ['F14'], 'in', 'Clock', { period: '83.333 ns' }),
    io('led', 'LEDs LD2..LD5', ['E18', 'F13', 'E13', 'H15'], 'out', 'LEDs', { activeHigh: true }),
    io('led0_rgb', 'RGB LED LD0 (red, green, blue)', ['J15', 'G17', 'F15'], 'out', 'LEDs', { activeHigh: true }),
    io('led1_rgb', 'RGB LED LD1 (red, green, blue)', ['E15', 'F18', 'E14'], 'out', 'LEDs', { activeHigh: true }),
    io('sw', 'Slide switches SW0..SW2 (SW3 on bank 34, at 1.35 V: left out)', ['H14', 'H18', 'G18'], 'in', 'Switches'),
    io('btn', 'Push buttons BTN0..BTN3', ['G15', 'K16', 'J16', 'H13'], 'in', 'Buttons', { activeHigh: true }),
    io('uart_rx', 'USB-UART RXD (uart_txd_in, into the FPGA)', ['V12'], 'in', 'USB-UART'),
    io('uart_tx', 'USB-UART TXD (uart_rxd_out, from the FPGA)', ['R12'], 'out', 'USB-UART'),
    pmod('ja', ['L17', 'L18', 'M14', 'N14', 'M16', 'M17', 'M18', 'N18']),
    pmod('jb', ['P17', 'P18', 'R18', 'T18', 'P14', 'P15', 'N15', 'P16']),
    pmod('jc', ['U15', 'V16', 'U17', 'U18', 'U16', 'P13', 'R13', 'V14']),
    pmod('jd', ['V15', 'U12', 'V13', 'T12', 'T13', 'R11', 'T11', 'U11']),
  ],
};

const ZYBO_Z7 = {
  id: 'zybo-z7',
  name: 'Digilent Zybo Z7',
  vendor: 'Digilent',
  device: { family: 'zynq', part: 'xc7z020', package: 'clg400', speed: '-1' },
  variants: [
    { id: '20', label: 'Zybo Z7-20 (XC7Z020)', device: { family: 'zynq', part: 'xc7z020', package: 'clg400', speed: '-1' }, default: true },
    { id: '10', label: 'Zybo Z7-10 (XC7Z010)', device: { family: 'zynq', part: 'xc7z010', package: 'clg400', speed: '-1' } },
  ],
  deviceNotes: 'The Zybo Z7 (Rev. B): its programmable logic, and its processing system set up by Silinx (its PS program, bare-metal C in the on-chip memory, over JTAG or from an SD card; no DDR). Its USB-UART and its QSPI flash are the PS\'s.',
  // (#4683: in cascade, TDI first: the ARM DAP, the processing system's debug port, then the PL's TAP)
  jtagChain: [{ name: 'arm_dap', role: 'dap' }, { name: 'xc7z020/xc7z010', role: 'fpga' }],
  // its processing system, as Silinx's ps7_init sets it up (core/zynq-ps7.js, #4686; Digilent's board preset's clocks):
  // a 33.333 MHz PS_CLK, the CPU at 667 MHz, the IO PLL at 1 GHz, the USB-UART on UART1 (MIO 48 TX, 49 RX, bank 501 at
  // 1.8 V), FCLK0 at 50 MHz; LD4 on MIO 7 (bank 500, 3.3 V), BTN4 and BTN5 on MIO 50 and 51
  ps: { clkHz: 100e6 / 3, armFdiv: 40, cpuDiv: 2, ioFdiv: 30, uart: { id: 1, tx: 48, rx: 49, io: 'LVCMOS18', refHz: 100e6 }, fclk0Hz: 50e6,
    gpio: [{ name: 'LD4', mio: 7, dir: 'out', io: 'LVCMOS33' }, { name: 'BTN4', mio: 50, dir: 'in', io: 'LVCMOS18' }, { name: 'BTN5', mio: 51, dir: 'in', io: 'LVCMOS18' }] },
  flash: { type: 'spi', part: 'Quad-SPI flash, 128 Mbit (the processing system\'s)', sizeMbit: 128, xcf: false, verified: false, note: 'The PS boots from it: a boot image (an FSBL and the .bit, bootgen), not written from Silinx. The .bit is loaded over JTAG.' },
  programmer: {
    preferred: 'openFPGALoader',
    tools: {
      openFPGALoader: { board: 'zybo_z7_20', usb: 'FT2232H', webusb: 'digilent', onboard: true, verified: false, note: 'The on-board USB-JTAG (FTDI FT2232HQ): the .bit into the PL; openFPGALoader\'s zybo_z7_10 for the Z7-10.' },
    },
  },
  source: 'Digilent Zybo-Z7-Master.xdc (Rev. B, the Z7-20 and the Z7-10)',
  sourceUrl: `${DIGILENT_XDC}Zybo-Z7-Master.xdc`,
  // (a Zynq's PL: none of an FPGA's configuration properties, server/vivado.js)
  xdc: { config: {} },
  resources: [
    io('clk', '125 MHz clock (sysclk, from the Ethernet PHY)', ['K17'], 'in', 'Clock', { period: '8 ns' }),
    io('led', 'LEDs LD0..LD3', ['M14', 'M15', 'G14', 'D18'], 'out', 'LEDs', { activeHigh: true }),
    io('led6_rgb', 'RGB LED LD6 (red, green, blue)', ['V16', 'F17', 'M17'], 'out', 'LEDs', { activeHigh: true }),
    io('sw', 'Slide switches SW0..SW3', ['G15', 'P15', 'W13', 'T16'], 'in', 'Switches'),
    io('btn', 'Push buttons BTN0..BTN3', ['K18', 'P16', 'K19', 'Y16'], 'in', 'Buttons', { activeHigh: true }),
    pmod('ja', ['N15', 'L14', 'K16', 'K14', 'N16', 'L15', 'J16', 'J14']),
    pmod('jc', ['V15', 'W15', 'T11', 'T10', 'W14', 'Y14', 'T12', 'U12']),
    pmod('jd', ['T14', 'T15', 'P14', 'R14', 'U14', 'U15', 'V17', 'V18']),
    pmod('je', ['V12', 'W16', 'J15', 'H15', 'V13', 'U17', 'T17', 'Y17']),
  ],
};

const ARTY_Z7 = {
  id: 'arty-z7',
  name: 'Digilent Arty Z7',
  vendor: 'Digilent',
  device: { family: 'zynq', part: 'xc7z020', package: 'clg400', speed: '-1' },
  variants: [
    { id: '20', label: 'Arty Z7-20 (XC7Z020)', device: { family: 'zynq', part: 'xc7z020', package: 'clg400', speed: '-1' }, default: true },
    { id: '10', label: 'Arty Z7-10 (XC7Z010)', device: { family: 'zynq', part: 'xc7z010', package: 'clg400', speed: '-1' } },
  ],
  deviceNotes: 'The Arty Z7 (Rev. B): its programmable logic, and its processing system set up by Silinx (its PS program, bare-metal C in the on-chip memory or the DDR, over JTAG or from an SD card). Its USB-UART and its QSPI flash are the PS\'s.',
  // (#4683: the Zybo Z7's chain, the ARM DAP then the PL's TAP)
  jtagChain: [{ name: 'arm_dap', role: 'dap' }, { name: 'xc7z020/xc7z010', role: 'fpga' }],
  // its processing system, as Silinx's ps7_init sets it up (core/zynq-ps7.js, #4686; as the PYNQ-Z1's, its twin): a
  // 50 MHz PS_CLK, the CPU at 650 MHz, the IO PLL at 1.6 GHz, the USB-UART on UART0 (MIO 14 RX, 15 TX, bank 500 at
  // 3.3 V), FCLK0 at 100 MHz; no PS LEDs or buttons
  ps: { clkHz: 50e6, armFdiv: 26, cpuDiv: 2, ioFdiv: 32, uart: { id: 0, rx: 14, tx: 15, io: 'LVCMOS33', refHz: 100e6 }, fclk0Hz: 100e6, gpio: [],
    // its DDR3 (#4692, core/zynq-ps-ddr.js), by Digilent's board files (vivado-boards, MIT: arty-z7-10 and -20's preset.xml): a
    // Micron MT41J256M16 RE-125, 16 bits at 525 MHz (the DDR PLL 1050 MHz), its two byte lanes' board delay and DQS-to-clock skew
    ddr: { memory: 'MT41J256M16', type: 'DDR3', busBits: 16, fdiv: 21, div3x: 2, div2x: 3, delayNs: [0.223, 0.212], dqsToClkNs: [0.040, 0.058] } },
  flash: { type: 'spi', part: 'Quad-SPI flash, 128 Mbit (the processing system\'s)', sizeMbit: 128, xcf: false, verified: false, note: 'The PS boots from it: a boot image (an FSBL and the .bit, bootgen), not written from Silinx. The .bit is loaded over JTAG.' },
  programmer: {
    preferred: 'openFPGALoader',
    tools: {
      openFPGALoader: { board: 'arty_z7_20', usb: 'FT2232H', webusb: 'digilent', onboard: true, verified: false, note: 'The on-board USB-JTAG (FTDI FT2232HQ): the .bit into the PL; openFPGALoader\'s arty_z7_10 for the Z7-10.' },
    },
  },
  source: 'Digilent Arty-Z7-20-Master.xdc (Rev. B; the Arty-Z7-10-Master.xdc\'s pins are the same, the Z7-20\'s bank 13 apart)',
  sourceUrl: `${DIGILENT_XDC}Arty-Z7-20-Master.xdc`,
  // (a Zynq's PL: none of an FPGA's configuration properties, server/vivado.js)
  xdc: { config: {} },
  resources: [
    io('clk', '125 MHz clock (sysclk, from the Ethernet PHY)', ['H16'], 'in', 'Clock', { period: '8 ns' }),
    io('led', 'LEDs LD0..LD3', ['R14', 'P14', 'N16', 'M14'], 'out', 'LEDs', { activeHigh: true }),
    io('led4_rgb', 'RGB LED LD4 (red, green, blue)', ['N15', 'G17', 'L15'], 'out', 'LEDs', { activeHigh: true }),
    io('led5_rgb', 'RGB LED LD5 (red, green, blue)', ['M15', 'L14', 'G14'], 'out', 'LEDs', { activeHigh: true }),
    io('sw', 'Slide switches SW0..SW1', ['M20', 'M19'], 'in', 'Switches'),
    io('btn', 'Push buttons BTN0..BTN3', ['D19', 'D20', 'L20', 'L19'], 'in', 'Buttons', { activeHigh: true }),
    pmod('ja', ['Y18', 'Y19', 'Y16', 'Y17', 'U18', 'U19', 'W18', 'W19']),
    pmod('jb', ['W14', 'Y14', 'T11', 'T10', 'V16', 'W16', 'V12', 'W13']),
    io('ck_io', 'Shield header IO0..IO13 (ck_io0-13)', ['T14', 'U12', 'U13', 'V13', 'V15', 'T15', 'R16', 'U17', 'V17', 'V18', 'T16', 'R17', 'P18', 'N17'], 'inout', 'Headers'),
  ],
};

const PYNQ_Z1 = {
  id: 'pynq-z1',
  name: 'Digilent PYNQ-Z1',
  vendor: 'Digilent',
  device: { family: 'zynq', part: 'xc7z020', package: 'clg400', speed: '-1' },
  deviceNotes: 'The PYNQ-Z1 (Rev. C): its programmable logic, and its processing system set up by Silinx (its PS program, bare-metal C in the on-chip memory, over JTAG or from an SD card; no DDR, no PYNQ Linux). Its USB-UART and its QSPI flash are the PS\'s.',
  // (the Arty Z7's chain, the ARM DAP then the PL's TAP)
  jtagChain: [{ name: 'arm_dap', role: 'dap' }, { name: 'xc7z020', role: 'fpga' }],
  // its processing system, as the PYNQ base design's: a 50 MHz PS_CLK, the CPU at 650 MHz, the USB-UART on UART0 (MIO 14
  // RX, 15 TX, bank 500 at 3.3 V), FCLK0 at 100 MHz; the PLLs' FDIVs its ps7_init's (test/zynq-ps7.test.js)
  ps: { clkHz: 50e6, armFdiv: 26, cpuDiv: 2, ioFdiv: 32, uart: { id: 0, rx: 14, tx: 15, io: 'LVCMOS33', refHz: 100e6 }, fclk0Hz: 100e6, gpio: [] },
  flash: { type: 'spi', part: 'Quad-SPI flash (the processing system\'s)', xcf: false, verified: false, note: 'The PS boots from it: a boot image (an FSBL and the .bit, bootgen), not written from Silinx. The .bit is loaded over JTAG.' },
  programmer: {
    preferred: 'openFPGALoader',
    tools: {
      // (openFPGALoader's pynq_z1 is on its generic ft2232 cable, not Digilent's)
      openFPGALoader: { board: 'pynq_z1', usb: 'FT2232H', webusb: 'ft2232', onboard: true, verified: false, note: 'The on-board USB-JTAG, the PROG UART micro-USB: the .bit into the PL.' },
    },
  },
  source: 'Digilent PYNQ-Z1_C.xdc (Rev. C)',
  sourceUrl: 'https://github.com/Xilinx/QNN-MO-PYNQ/blob/b41cf6ec2b6d7c9e68bda0d988e2eb3223d3f2a6/qnn/src/library/script/pynqZ1-Z2/PYNQ-Z1_C.xdc',
  // (a Zynq's PL: none of an FPGA's configuration properties, server/vivado.js)
  xdc: { config: {} },
  resources: [
    io('clk', '125 MHz clock (sysclk)', ['H16'], 'in', 'Clock', { period: '8 ns' }),
    io('led', 'LEDs LD0..LD3', ['R14', 'P14', 'N16', 'M14'], 'out', 'LEDs', { activeHigh: true }),
    io('led4_rgb', 'RGB LED LD4 (red, green, blue)', ['N15', 'G17', 'L15'], 'out', 'LEDs', { activeHigh: true }),
    io('led5_rgb', 'RGB LED LD5 (red, green, blue)', ['M15', 'L14', 'G14'], 'out', 'LEDs', { activeHigh: true }),
    io('sw', 'Slide switches SW0..SW1', ['M20', 'M19'], 'in', 'Switches'),
    io('btn', 'Push buttons BTN0..BTN3', ['D19', 'D20', 'L20', 'L19'], 'in', 'Buttons', { activeHigh: true }),
    pmod('ja', ['Y18', 'Y19', 'Y16', 'Y17', 'U18', 'U19', 'W18', 'W19']),
    pmod('jb', ['W14', 'Y14', 'T11', 'T10', 'V16', 'W16', 'V12', 'W13']),
    io('ck_io', 'Shield header IO0..IO13 (ck_io0-13)', ['T14', 'U12', 'U13', 'V13', 'V15', 'T15', 'R16', 'U17', 'V17', 'V18', 'T16', 'R17', 'P18', 'N17'], 'inout', 'Headers'),
  ],
};

const BOOLEAN = {
  id: 'boolean',
  name: 'RealDigital Boolean Board',
  vendor: 'RealDigital',
  device: { family: 'spartan7', part: 'xc7s50', package: 'csga324', speed: '-1' },
  deviceNotes: 'The Boolean Board. Its HDMI output (TMDS), PWM audio, Bluetooth (BLE) module and servo headers are not resources here.',
  jtagChain: [{ name: 'xc7s50', role: 'fpga' }],
  flash: { type: 'spi', part: 'Quad-SPI flash S25FL128S, 128 Mbit', sizeMbit: 128, xcf: false, verified: false, note: 'The quad-SPI flash the FPGA loads at power-up (J13 on PROM); written by Vivado\'s hardware manager or openFPGALoader.' },
  programmer: RD_PROGRAMMER,
  source: 'RealDigital Boolean XDC (and its schematic: the Pmods)',
  sourceUrl: `${REALDIGITAL}8d5c167add28c014173edcf51db78bb9.txt`,
  xdc: { config: { CONFIG_VOLTAGE: '3.3', CFGBVS: 'VCCO' } },
  resources: [
    io('clk', '100 MHz oscillator (clk)', ['F14'], 'in', 'Clock', { period: '10 ns' }),
    io('led', 'LEDs LD0..LD15', ['G1', 'G2', 'F1', 'F2', 'E1', 'E2', 'E3', 'E5', 'E6', 'C3', 'B2', 'A2', 'B3', 'A3', 'B4', 'A4'], 'out', 'LEDs', { activeHigh: true }),
    io('sw', 'Slide switches SW0..SW15', ['V2', 'U2', 'U1', 'T2', 'T1', 'R2', 'R1', 'P2', 'P1', 'N2', 'N1', 'M2', 'M1', 'L1', 'K2', 'K1'], 'in', 'Switches'),
    io('btn', 'Push buttons BTN0..BTN3', ['J2', 'J5', 'H2', 'J1'], 'in', 'Buttons', { activeHigh: true }),
    io('rgb0', 'RGB LED RGB0 (red, green, blue)', ['V6', 'V4', 'U6'], 'out', 'LEDs', { activeHigh: true }),
    io('rgb1', 'RGB LED RGB1 (red, green, blue)', ['U3', 'V3', 'V5'], 'out', 'LEDs', { activeHigh: true }),
    ...displays({ seg: ['D7', 'C5', 'A5', 'B7', 'A7', 'D6', 'B5', 'A6'], an: ['D5', 'C4', 'C7', 'A8'] },
      { seg: ['F4', 'J3', 'D2', 'C2', 'B1', 'H4', 'D1', 'C1'], an: ['H3', 'J4', 'F3', 'E4'] }),
    io('uart_rx', 'USB-UART RXD (UART_rxd, UART_TXD_IN: into the FPGA)', ['V12'], 'in', 'USB-UART'),
    io('uart_tx', 'USB-UART TXD (UART_txd, UART_RXD_OUT: from the FPGA)', ['U11'], 'out', 'USB-UART'),
    pmod('ja', ['B13', 'A13', 'B14', 'A14', 'E12', 'D12', 'C13', 'C14']),
    pmod('jb', ['B15', 'A15', 'B17', 'A17', 'B16', 'A16', 'C17', 'B18']),
    pmod('jc', ['T6', 'T5', 'R5', 'T4', 'R7', 'R6', 'P6', 'P5']),
    pmod('jd', ['R4', 'T3', 'N5', 'N4', 'L5', 'M4', 'K4', 'L4']),
  ],
};

const URBANA = {
  id: 'urbana',
  name: 'RealDigital Urbana',
  vendor: 'RealDigital',
  device: { family: 'spartan7', part: 'xc7s50', package: 'csga324', speed: '-2' },
  deviceNotes: 'The Urbana (V2). Its switches, buttons and displays are on bank 35, at 2.5 V (LVCMOS25). Its DDR3, HDMI output, USB host, SD card, audio, microphone, joystick, Bluetooth (BLE) module and servo headers are not resources here.',
  jtagChain: [{ name: 'xc7s50', role: 'fpga' }],
  flash: { type: 'spi', part: 'Quad-SPI flash, 128 Mbit', sizeMbit: 128, xcf: false, verified: false, note: 'The quad-SPI flash the FPGA loads at power-up (J14 on PROM); written by Vivado\'s hardware manager or openFPGALoader.' },
  programmer: RD_PROGRAMMER,
  source: 'RealDigital Urbana XDC (V2I1; JB2 from its schematic)',
  sourceUrl: `${REALDIGITAL}1f07b1146ec59e165634a5b6c782a17d.txt`,
  xdc: { config: { CONFIG_VOLTAGE: '3.3', CFGBVS: 'VCCO', 'BITSTREAM.CONFIG.SPI_BUSWIDTH': '4' } },
  resources: [
    io('clk', '100 MHz oscillator (CLK_100MHZ)', ['N15'], 'in', 'Clock', { period: '10 ns' }),
    io('led', 'LEDs LD0..LD15', ['C13', 'C14', 'D14', 'D15', 'D16', 'F18', 'E17', 'D17', 'C17', 'B18', 'A17', 'B17', 'C18', 'D18', 'E18', 'G17'], 'out', 'LEDs', { activeHigh: true }),
    v25(io('sw', 'Slide switches SW0..SW15', ['G1', 'F2', 'F1', 'E2', 'E1', 'D2', 'D1', 'C2', 'B2', 'A4', 'A5', 'A6', 'C7', 'A7', 'B7', 'A8'], 'in', 'Switches')),
    v25(io('btn', 'Push buttons BTN0..BTN3', ['J2', 'J1', 'G2', 'H2'], 'in', 'Buttons', { activeHigh: true })),
    io('rgb0', 'RGB LED RGB0 (red, green, blue)', ['C9', 'A9', 'A10'], 'out', 'LEDs', { activeHigh: true }),
    io('rgb1', 'RGB LED RGB1 (red, green, blue)', ['A11', 'C10', 'B11'], 'out', 'LEDs', { activeHigh: true }),
    ...displays({ seg: ['E6', 'B4', 'D5', 'C5', 'D7', 'D6', 'C4', 'B5'], an: ['G6', 'H6', 'C3', 'B3'] },
      { seg: ['F3', 'G5', 'J3', 'H4', 'F4', 'H3', 'E5', 'J4'], an: ['E4', 'E3', 'F5', 'H5'] }, v25),
    // (the XDC's and the schematic's UART_TXD and UART_RXD are the FTDI's: its TXD into the FPGA)
    io('uart_rx', 'USB-UART RXD (UART_TXD, into the FPGA)', ['B16'], 'in', 'USB-UART'),
    io('uart_tx', 'USB-UART TXD (UART_RXD, from the FPGA)', ['A16'], 'out', 'USB-UART'),
    pmod('ja', ['F14', 'F15', 'H13', 'H14', 'J13', 'J14', 'E14', 'E15']),
    pmod('jb', ['H18', 'G18', 'K14', 'J15', 'H16', 'H17', 'K16', 'J16']),
    io('jab', 'Pmod+ JAB, the 6 pins between JA and JB (JAB_0..JAB_5)', ['D11', 'C12', 'E16', 'G16', 'C11', 'D10'], 'inout', 'Headers'),
  ],
};

const PYNQ_Z2 = {
  ...PYNQ_Z1,
  id: 'pynq-z2',
  name: 'TUL PYNQ-Z2',
  vendor: 'TUL',
  deviceNotes: PYNQ_Z1.deviceNotes.replace('PYNQ-Z1 (Rev. C)', 'PYNQ-Z2').replace('memory, over JTAG or from an SD card; no DDR,', 'memory or the DDR, over JTAG or from an SD card;'),
  // its DDR3 (#4692) by TUL's board file (Xilinx/XilinxBoardStore c0383f6, Apache-2.0: boards/TUL/pynq-z2/A.0/preset.xml): an MT41J256M16
  // RE-125, 16 bits at 525 MHz, this board's own delays (PYNQ's base design has the Arty Z7's). TUL's schematic and manual name
  // another part, MT41K512M16HA-125, for the same 512 MB. The PYNQ-Z1's is an ISSI IS43TR16256A by its manual, its times not read: none there
  ps: { ...PYNQ_Z1.ps, ddr: { ...ARTY_Z7.ps.ddr, delayNs: [0.279, 0.260], dqsToClkNs: [-0.051, -0.006] } },
  programmer: {
    preferred: 'openFPGALoader',
    tools: { openFPGALoader: { ...PYNQ_Z1.programmer.tools.openFPGALoader, board: 'pynq_z2' } },
  },
  source: 'PYNQ v3.0.1 base.xdc (Pynq-Z2); TUL PYNQ-Z2 Reference Manual v1.1 (the clock, the Raspberry Pi header)',
  sourceUrl: 'https://github.com/Xilinx/PYNQ/blob/v3.0.1/boards/Pynq-Z2/base/vivado/constraints/base.xdc',
  resources: [
    ...PYNQ_Z1.resources,
    // (base.xdc's rpi_gpio 0..19, in its order: the header's pins 24, 21, 19, 23, 32, 33, 8, 10, 36, 11, 12, 35, 38, 40, 15,
    // 16, 18, 22, 37, 13)
    io('rpi_gpio', 'Raspberry Pi header (its 20 pins that are not PMODA\'s)', ['F19', 'V10', 'V8', 'W10', 'B20', 'W8', 'V6', 'Y6', 'B19', 'U7', 'C20', 'Y8', 'A20', 'Y9', 'U8', 'W6', 'Y7', 'F20', 'W9', 'V7'], 'inout', 'Headers'),
  ],
};

// - the Digilent Cora Z7 (Rev. B; -10: XC7Z010-1, -07S: XC7Z007S-1, one ARM core; CLG400; #4692): its pins by its master XDCs, the same of both, its parts by its reference
//   manual (July 2019). It has no LEDs but its two RGB ones, no switches and no flash: a design's others go on its Pmods and
//   its shield header. Its unloaded header J1 is not a resource here: the XDC names its pins user_dio 1..12 and the
//   manual IO2..IO13, neither saying which is which.
const CORA_Z7 = {
  id: 'cora-z7',
  name: 'Digilent Cora Z7',
  vendor: 'Digilent',
  device: { family: 'zynq', part: 'xc7z010', package: 'clg400', speed: '-1' },
  variants: [{ id: '10', label: 'Cora Z7-10 (XC7Z010)', device: { family: 'zynq', part: 'xc7z010', package: 'clg400', speed: '-1' }, default: true },
    { id: '07s', label: 'Cora Z7-07S (XC7Z007S)', device: { family: 'zynq', part: 'xc7z007s', package: 'clg400', speed: '-1' } }],
  deviceNotes: 'The Cora Z7 (Rev. B): its programmable logic, and its processing system set up by Silinx (its PS program, bare-metal C in the on-chip memory or the DDR, over JTAG or from an SD card). Its USB-UART is the PS\'s.',
  jtagChain: [{ name: 'arm_dap', role: 'dap' }, { name: 'xc7z010/xc7z007s', role: 'fpga' }],
  // its processing system, by Digilent's board files (cora-z7-10 and cora-z7-07s, B.0: the same) and its manual: the Arty Z7's clocks, the USB-UART on
  // UART0 (MIO 14 RX, 15 TX, bank 500 at 3.3 V); no PS LEDs or buttons
  // its DDR3 by the same files: an MT41K256M16 RE-125, its delays there the Arty Z7's
  ps: { ...ARTY_Z7.ps, ddr: { ...ARTY_Z7.ps.ddr, memory: 'MT41K256M16' } },
  programmer: {
    preferred: 'openFPGALoader',
    tools: {
      // (openFPGALoader has no board of its name: Digilent's cable, on the board's FT2232HQ)
      openFPGALoader: { cable: 'digilent', usb: 'FT2232H', webusb: 'digilent', onboard: true, verified: false, note: 'The on-board USB-JTAG (FTDI FT2232HQ): the .bit into the PL.' },
    },
  },
  source: 'Digilent Cora-Z7-10-Master.xdc and Cora-Z7-07S-Master.xdc (Rev. B); its reference manual',
  sourceUrl: `${DIGILENT_XDC}Cora-Z7-10-Master.xdc`,
  // (a Zynq's PL: none of an FPGA's configuration properties, server/vivado.js)
  xdc: { config: {} },
  resources: [
    io('clk', '125 MHz clock (sysclk, from the Ethernet PHY)', ['H16'], 'in', 'Clock', { period: '8 ns' }),
    io('led0_rgb', 'RGB LED LD0 (red, green, blue)', ['N15', 'G17', 'L15'], 'out', 'LEDs', { activeHigh: true }),
    io('led1_rgb', 'RGB LED LD1 (red, green, blue)', ['M15', 'L14', 'G14'], 'out', 'LEDs', { activeHigh: true }),
    io('btn', 'Push buttons BTN0..BTN1', ['D20', 'D19'], 'in', 'Buttons', { activeHigh: true }),
    pmod('ja', ['Y18', 'Y19', 'Y16', 'Y17', 'U18', 'U19', 'W18', 'W19']),
    pmod('jb', ['W14', 'Y14', 'T11', 'T10', 'V16', 'W16', 'V12', 'W13']),
    io('ck_io', 'Shield header IO0..IO13 (ck_io0-13)', ['U14', 'V13', 'T14', 'T15', 'V17', 'V18', 'R17', 'R14', 'N18', 'M18', 'U15', 'K18', 'J18', 'G15'], 'inout', 'Headers'),
  ],
};

export const VIVADO_BOARDS = [ARTY_S7, ZYBO_Z7, ARTY_Z7, PYNQ_Z1, PYNQ_Z2, CORA_Z7, BOOLEAN, URBANA];
