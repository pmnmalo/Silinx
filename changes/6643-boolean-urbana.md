In short:

- **RealDigital's Boolean Board and Urbana:** two Spartan-7 (XC7S50) boards made for teaching, in New Project's board
  list: their 16 LEDs and switches, 4 buttons, 2 RGB LEDs, two 4-digit displays, the 100 MHz clock, the USB-UART and their
  Pmods; the examples on them; the Board Emulator's drawings, both displays lit. Built by AMD Vivado (the Silinx
  toolchain has no XC7S50 yet, #6842).

In detail:

- **RealDigital's Boolean Board and Urbana (#6643):** `core/boards-vivado.js` from RealDigital's XDCs: the Boolean
  (XC7S50-1, CSGA324): the 100 MHz clock, LD0..LD15, SW0..SW15, BTN0..BTN3, RGB0 and RGB1, the displays DISP1 (`seg`,
  `dp`, `an`) and DISP2 (`seg_d1`, `dp_d1`, `an_d1`; common anode, all active low), the USB-UART, its Pmods JA..JD from its
  schematic (the XDC has none); the Urbana (XC7S50-2, CSGA324): the same parts, its switches, buttons and displays on bank
  35 at 2.5 V (LVCMOS25), the USB-UART named as its FTDI's (its UART_TXD into the FPGA), its Pmods JA and JB (JB2 K14 /
  J15 as its schematic has it, not its XDC's JA2 pins) and the 6 JAB pins between them; their constraints XDC; programmed
  over their FT2232HQ (openFPGALoader's digilent cable). `VIVADO_TARGETS` has both: every example's ports on their own
  parts, vga on the Pmods (test/boards-realdigital.test.js); test/vivado/examples.test.js builds them with Vivado (no warnings but stopwatch's merged registers, its multipliers then with no DRC advice, and lock's constant LED). The
  Board Emulator draws them (web/js/emulator-boolean.js, emulator-urbana.js, emulator-realdigital.js: black, after their
  photos), and lights a second multiplexed display of its own segments (core/emulate.js: `seg_d1`, `dp_d1`, `an_d1`,
  the digits 4..7, on both engines). The MCP's list_devices, new_project and set_design_properties take them. The
  Spartan-7 in the Silinx toolchain is #6842.
