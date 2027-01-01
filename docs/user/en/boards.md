# Boards and toolchains

[User's guide](README.md)

From the design to the board: synthesis, place and route, the bitstream, and the board programmed. Silinx does it
with its own open toolchain (Yosys for the synthesis, nextpnr for place and route, Silinx's bitstream writer), in the
browser, with nothing installed. This page is the FPGA boards'; an Arduino, a PIC24, a Raspberry Pi Pico, an ESP32 or
another processor board is built and loaded as [processor boards](processor-boards.md) says.

| Blinky on a Nexys2 (Spartan-3E) | Blinky on an iCEBreaker (iCE40) |
|---|---|
| ![The Design Summary of blinky on a Nexys2](../../images/implement-nexys2.webp) | ![The Design Summary of blinky on an iCEBreaker](../../images/implement-icebreaker.webp) |

## The boards

| Family | Boards | Built by |
|---|---|---|
| Spartan-3E | Basys2-100 / 250, Nexys2-500 / 1200, Spartan-3E Starter Kit (gates-fpga only: it has no 7-segment display), Pano Logic G1 (no example builds on it, only designs of your own: below) | the Silinx toolchain |
| Spartan-6 | Pano Logic G2 (XC6SLX150 or XC6SLX100: below), and with added parts | none yet: design and simulation only |
| Spartan-6 | Nexys3, Atlys, Mimas V2 (its display's fourth digit on a header pin), EDGE Spartan 6 | the Silinx toolchain |
| iCE40 | iCEBreaker, iCEstick; UPduino v3 | the Silinx toolchain |
| ECP5 | ULX3S; OrangeCrab r0.2 (a Feather board: the examples on its headers, the ports it has no pin for warned); Colorlight i5 (in its extension board) | the Silinx toolchain |
| MachXO2, MachXO3 | STEP-MXO2 V1.1; Lattice MachXO3LF Starter Kit | the Silinx toolchain |
| CrossLink-NX, Certus-NX | Lattice CrossLink-NX Evaluation Board, Lattice Certus-NX Versa Evaluation Board | the Silinx toolchain |
| Gowin | Tang Nano 9K; Tang Nano 20K; Tang Nano 4K; Tang Nano 1K; Tang Primer 20K; Tang Primer 25K (each its SoM on its Dock) | the Silinx toolchain |
| GateMate | Cologne Chip GateMate FPGA Evaluation Board (not programmed from Silinx) | the Silinx toolchain |
| 7-series (an experimental family) | Basys 3, Nexys A7, Arty A7-35 / 100, Cmod A7-35T / 15T (Artix-7; the Cmod A7, a 48-pin DIP module, sits on a circuit's breadboard; its -15T AMD Vivado's alone); Zybo Z7-20 / 10, Arty Z7-20 / 10, PYNQ-Z1, PYNQ-Z2, Cora Z7-10 / 07S (Zynq-7000: their programmable logic; the Cora Z7 has two RGB LEDs and two buttons, no switches: a design's other LEDs, its switches and its display go on its Pmods and its shield header; their Cortex-A9's bare-metal C program compiled, loaded over JTAG and simulated, see [A bench of several devices](bench-devices.md)) | the Silinx toolchain, or AMD Vivado |
| 7-series (an experimental family) | Arty S7-50 / 25 (the -25 AMD Vivado's alone); RealDigital Boolean Board, Urbana (Spartan-7: their two 4-digit displays, 16 LEDs and switches, 4 buttons and 2 RGB LEDs) | the Silinx toolchain, or AMD Vivado |
| MAX 10, Cyclone IV E, Cyclone V (each an experimental family) | Terasic DE10-Lite; DE0-Nano, DE2-115; DE0-CV, DE1-SoC, DE10-Nano | Intel Quartus Prime Lite, which you install yourself (the local server), or, on the Cyclone V's DE0-CV, DE1-SoC and DE10-Nano, the Silinx toolchain (nextpnr-mistral, [the toolchains](toolchains.md)); programmed with openFPGALoader through the on-board USB-Blaster |
| the other families of Xilinx ISE 14.7 (Spartan-3, Spartan-3A, Virtex-4, Virtex-5, Virtex-6) | the other Digilent, Xilinx and Numato boards, or a device alone; the Papilio One (Spartan-3E, its VQ100 package) and the Cmod S6 (Spartan-6, XC6SLX4) too | none: design and simulation only (Silinx no longer runs ISE's XST) |

The **Pano Logic G1**, a thin client with a Spartan-3E XC3S1600E, is [Martijn Vervoort (Quiddle11)](https://github.com/Quiddle11)'s board, who ran a blinky on a real
one. The Silinx toolchain builds its bitstream.

**None of the FPGA examples builds on it as it is.** Silinx has these pins of the board: a clock, one button, three LEDs, and the VGA's sync and DDC
lines, not its colours. Each example has other ports too (switches, a 7-segment display, more LEDs and buttons, a serial line), so its build stops with
an error that names them; its simulation runs. A design of your own that uses only the pins above builds. If you want to work through the examples, choose
another board.

Two things are still open:

- **The clock pin and its period are not confirmed.** The description has U10 and 10 ns; the clock comes from a programmable chip (an ICS307). Check
  them on your board before you rely on a design's timing.
- **The board has no drawing yet** ([#10667](https://github.com/pmnmalo/Silinx/issues/10667), waiting for photographs): the bench shows the chip alone.

No bitstream of Silinx's has been tried on a real Pano Logic G1 yet.

The **Pano Logic G2**, its successor, is a thin client with a large Spartan-6. Choose its variant by the revision on the label with its MAC
address: **150** for revisions A and B (XC6SLX150), **100** for revision C (XC6SLX100).

**You can design and simulate for it, not build a bitstream yet.** The Silinx toolchain has neither part
([#12100](https://github.com/pmnmalo/Silinx/issues/12100)). In Xilinx's own tools, ISE WebPACK takes neither; the ISE 14.7 for Windows 10 takes both,
and builds a blink on the board's clock, button and LEDs from the sources and constraints Silinx writes.

Silinx has the pins of its clock, its button, its three LEDs (one light, in the button), DVI, micro-HDMI, Ethernet, USB, audio, SPI flash and the two
DDR2 memories. Before you use them:

- **The clock is 25 MHz, or 125 MHz.** It comes from the Ethernet chip: 25 MHz while that chip is in reset, which is so when your design does not use
  `eth_rst_n`; 125 MHz once your design drives `eth_rst_n` high. Silinx's constraints say 25 MHz: change the period if you take it out of reset.
- **The button reads 0 when pressed.**
- **The two video outputs are not plain VGA.** Each is behind a transmitter chip (a CH7301C) that your design sets up over I2C before it shows a picture.

**None of the FPGA examples runs on it as it is**: each needs switches, a 7-segment display, more LEDs and buttons or a serial line. Their simulation runs.

**With parts you add, two examples fit: gates-fpga and vga-fpga.** Choose the board **Pano Logic G2 + parts**. These parts are **not on the real
board**: you take the DVI daughter board off, with its light and its button, and wire the parts to the connector it was on. Nobody has tried it
on a real board yet, and the Silinx toolchain does not build for it, as for the G2 itself.

| Part to add | FPGA pins | Connector pins |
|---|---|---|
| 2 LEDs, each with a resistor to GND | F13, H13 | 12 and 13, outside row |
| 4 push buttons to GND | H12, B16, B18, E16 | 11 and 8 outside, 8 inside, 9 outside |
| 4 switches between GND and 3.3 V | D15, E14, F15, F14 | 9, 11, 12 and 23, inside row |
| VGA connector: red, through resistors | D17, A14, A15 | 3 outside, 3 inside, 4 outside |
| VGA connector: green, through resistors | A16, A17, A18 | 4 inside, 5 outside, 5 inside |
| VGA connector: blue, through resistors | D14, B14 | 7 outside, 7 inside |
| VGA connector: HSYNC, VSYNC | F12, C16 | 20 and 21, inside row |

GND is on pin 1 and 3.3 V on pin 2, in both rows. **Some pins of the connector carry 5 V, 1.8 V and 1.2 V: check each one with a meter before you wire
it.** These FPGA pins take 3.3 V, never 5 V.

No design of Silinx's has run on a real G2 yet. Not confirmed:

- **Revision C's speed grade:** its sources say -2 or -3. Silinx takes -2; a design that meets its timing at -2 meets it at -3.
- **Revision A's pins:** its circuit board is another one. The pins here were found on the later revisions.
- **Its drawing:** there is none yet, so the bench shows the chip alone. Photographs from above are needed.

The pins come from the reverse engineering of [cyrozap](https://github.com/cyrozap/Pano-Logic-Zero-Client-G2-FPGA-Demo) and
[Tom Verbeure](https://github.com/tomverbeure/panologic-g2), and from [LiteX](https://github.com/litex-hub/litex-boards)'s description of the board.
The connector's pins were found by [twj42](https://github.com/twj42/PanoLogicG2_ReverseEngineering).

*Design Properties* chooses the board. A project with no device on its bench has no board: it designs and simulates
only.

## Building

The side panel's *Implementation* tab has the steps, as in ISE, each with its state's mark after its name: *Synthesize*, *Implement
Design* (Translate, Map, Place & Route), *Generate Programming File*. Then:

- the **Design Summary**: the resources used, the timing, the warnings;
- **View RTL Schematic** and **View Technology Schematic**: the design as Yosys read it, and as it maps it;
- **View Implemented Design (FPGA)**: the placed and routed design inside the chip;
- the slowest paths, stage by stage, back to the lines of the source.

![The implemented design inside the chip: blinky on a Basys2](../../images/fpga-view.webp)

For the Spartan-3E and the Spartan-6, the bitstreams the Silinx toolchain writes for the tested designs are byte for
byte the ones ISE writes for the same routing.

## Programming the board

From the browser, over USB (Chrome or Edge on a computer, Chrome on an Android tablet): *Configure Target Device ▸
Program FPGA*. The board's flash (its PROM) too, so that the design starts at power-up. With Silinx running on your
computer, the installed tools also work: Digilent Adept, openFPGALoader, xc3sprog, adepttool, ISE's iMPACT. With two boards
of the same kind connected, they would take the first one they find, so Silinx does not program and says which it sees:
connect only the board to program.

A **logic analyzer**, as ChipScope's, watches the signals inside the FPGA as the design runs on the board.

## AMD Vivado and Intel Quartus Prime

For the boards the Silinx toolchain does not build for, Silinx runs AMD Vivado or Intel Quartus Prime Lite, which you
install yourself, usually in a Docker image. Xilinx ISE 14.7 is no toolchain of Silinx's: it still builds the description
of a Spartan-3E or Spartan-6 device Silinx does not ship, and runs iMPACT. How: [the toolchains](toolchains.md).

Next: [processor boards](processor-boards.md).
