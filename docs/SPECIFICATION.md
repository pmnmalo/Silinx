# The bench: FPGA and microcontroller devices, simulated, tried and on the real boards together

The design of roadmap #4695. Modules on FPGAs and on microcontrollers (an Arduino's AVR, a Raspberry Pi Pico's
RP2040, an ESP32), placed on one bench and cabled to each other, then simulated, emulated and tried on the real boards
together. What is built is below, device by device; what is left is in [Phases](#phases), each phase's issues its own.

The specification's other documents: [PROJECT.md](PROJECT.md) (the project), [DRAWINGS.md](DRAWINGS.md) (the drawing
editors), [CIRCUITS.md](CIRCUITS.md) (circuits) and [UI-GUIDELINES.md](UI-GUIDELINES.md) (the interface's rules).

**What a bench holds** (#5411): devices of every kind, cabled as the design wants (GPIO, UART, SPI, I²C, buses, a
network), any device to any device:

- **FPGA devices**: a board with its FPGA, the project's modules (HDL or drawings) on its pins;
- **co-design devices**: a SoC with a processor beside the logic (a Zynq-7000 board): its inside a hardware/software
  co-design, the CPU's software and the FPGA's hardware designed together (roadmap #5412);
- **CPU-based devices**: a microcontroller or a processor board with no logic of its own (an Arduino, an ESP32, a Pico)
  and its firmware;
- **circuits** assembled by hand in the lab: a breadboard's parts, wired.

**Where it is drawn** (the bench-only design, #6431, #6590): every project has its **bench**, `bench.circ.json`, edited
in the Circuit editor. Its board and instrument parts are its devices (a part's label its device's name and its
folder's), its **cables** drawn with the Cable tool; a part's Properties hold its device's settings and
interfaces, a cable's its wiring pin by pin; the editor's **component view** draws the bench as blocks and cables. Its
processes are Check Bench, Simulate Bench, Implement Bench, Build All and Program All (#7927; its Try it, which runs the
whole bench, and each device's, which runs that device alone, #8051, are their rows' menus' and the toolbar's, no process
row since #8444). Every Try it runs on the bench's own drawing (#8372: the emulator has no view of
its own; what the bench draws is what runs): a device's Try it (its row's menu's, the toolbar's, a link's) opens
the bench and runs that device alone there (a processor board with its bench), on the model it was asked for, the other
devices not run; the bench's own Try it runs every device its Try it Properties tick. The bench's Try it bar holds the
run's controls (#8372 phase 2): Run / Pause, Step, Power cycle (in the Reset's place: from time 0, its devices compiled
again) and the rate against real time; its panel's body, below the bar, the old view's side panel (#8372 phases 3, 4):
each FPGA's box (its model, its engine, its timing's divider, its Watch, oscilloscope and XADC), each micro:bit's box (its
sensors' controls, #8536: the accelerometer's and the compass's sliders with the gesture and the heading, Shake held, the
light and sound levels, the temperature, its speaker's tone and its radio's line, as the old view had them under the
board, each setting the same input as the MCP's `try_it` control of its name), the terminals the drawing
does not show (a processor board's USB serial: the bench's Terminal parts show their own) and the debugger while its
processor is stopped. The first time the panel opens, the bench's drawing is fitted once to the room it leaves, the whole
board in view, unless it was panned or zoomed by hand (#8459, UI-GUIDELINES' Try it). Try it places nothing on the bench by
itself (the maintainer's decision, #8372): no breadboard kits on a board's headers, as the old view drew them; the user
places the bench's own parts (a logic switch, a button, an LED…) and wires them to the header pins the constraints give,
and Try it runs them with the board. A project made from an FPGA example has there from the start the parts the
example uses and its board lacks, placed by New Project, not by Try it (#10324, [PROJECT.md](PROJECT.md)). **Print while Try it runs prints the bench as it runs** (the maintainer's decision
of 2026-12-14, "Imprime o bench", #8372; `web/js/circuit-print-run.js`, a circuit's run alike): the main toolbar's Print
(File ▸ Print…, Ctrl+P) gives one page, fitted to the paper and orientation chosen, with its time (the status line's), the
drawing as it runs (its boards' LEDs, displays and switches as shown) and what Try it's panel shows (its inputs' and
outputs' levels, its FPGAs' boxes, its terminals' text), its commands left out; stopped, Print is the drawing's (its paper,
tiles, SVG and PNG). The System Emulator's view of before is gone (#8372's phase 6): its `sysemu:` document, its boards'
DOM drawings and their zoom, its header pins' menu, its Print and the live sharing of its boards (the `emu` channel: a
shared project's follower, and the MCP's `follow_project`, no longer get it, its "Their Board Emulator…" line and its
`ownerActivity.emu` gone; an older page's left out). The circuits the
bench holds as chips (sub-circuits, at the project's root, in its `src/` or in its Library) may hold boards, chips and
instruments too (#7716, `core/bench-flatten.js`): at any depth, they are devices of the bench as the bench's own are,
their cables its cables; a Library circuit placed several times gives each placement its own devices, named after it
(`U1_uno`, its folder `U1_uno/`; nested, `U1_U3_uno`), one of the project's own is placed once, and a device's circuit
holds none. A circuit with no port is a part (offered by the Parts panel, placed by `edit_circuit`) when it holds a device,
itself or through its sub-circuits at any depth (#7772: a `rack` of two `station` circuits and nothing else), as the
project's circuits are now, not by the header of its generated HDL (its `Devices` line names its own devices alone); one
with no device at any level, or a circuit holding only itself, is none (*it has no port*). The
drawings with no HDL file (#8219), a circuit of circuits or a schematic of schematics, are made in memory level by level, to
any depth, until nothing new appears (#9695, `core/drawing-rounds.js`: the page's and the server's); a cycle or a drawing
with errors is left out, with those that hold it. Each such device carries its placement (`within`: `U1`, `U1/U3`), which the Design pane's row and
`project_info` say: `U1_uno (Arduino Uno, in U1)`. The bench's run (its Try it, the MCP's `try_it` and `simulate`) runs them too (#7852): the bench read with the project's circuits, its circuit device's circuit the flattened bench (`flattenBench`: their device parts and cables on it), so their cables are the bench's. The bench itself is never a module (#7780): no circuit holds it. There is no System
document and no System editor any more (#6678, #7925): an old project's System document (`<name>.sys.json`, the format
of before, read only by that migration) is migrated onto its bench when it opens (#6477). The engine reads the bench
as its devices and cables (`core/bench-doc.js`), in the model that module describes.

There is no kind of project (#7925): Circuit, Single device and Multi-device only choose what a new project starts with.
A project saved with an old kind id (`codesign`, `system`) is read as any other, its bench what it holds.

## Why

No tool we found co-simulates an FPGA with a microcontroller in a browser.

- **Wokwi** simulates one board per simulation: its FAQ says that wiring two boards together is not possible, a
  long-standing request of its users.
- **Tinkercad Circuits** and **Proteus VSM** run several microcontrollers in one circuit, but have no FPGA.
- **Digital, Logisim-evolution and CircuitVerse** have logic and HDL, but no microcontroller.
- **The industry's co-design flows** are desktop tools, commercial and heavy for a class:
  - Vivado IP Integrator with Vitis `hw_emu`: the Zynq's PS in QEMU, the PL in an HDL simulator;
  - Intel Platform Designer with Nios V: Avalon BFMs, the CPU in RTL;
  - LabVIEW FPGA with RT;
  - Simulink with HDL Coder and Embedded Coder.

What the others teach us:

- **Small, explicit contracts.** Pins first: GPIO, UART, SPI and I²C (Wokwi's chip pinouts). A memory-mapped bus as
  the advanced level: AXI on the Zynq's PS, Avalon BFMs, Renode's APB / AXI bridges.
- **One master time with a quantum, and determinism**: SystemC/TLM's quantum keeper, QEMU's remote-port
  `-sync-quantum`, Renode's time framework. Renode's own tests show a UART between devices failing when the quantum is
  too wide. Determinism is what grading, CI and live sharing need.
- **The same binary in the simulation and on the board** (Wokwi, Renode, Proteus): the way to the real board stays
  short.
- **Both sides of a contract generated from it.** Simulink generates both an IP core's AXI-Lite register map and the
  processor's software interface; Silinx's HLS already generates the AXI-Lite slave and its map.
- **Simulations get the channels between domains wrong.** LabVIEW FPGA's simulation handles DMA FIFOs and parallel
  loops badly. So the cables are simulated pin by pin, with decoders on top.
- **Scenario tests** (Wokwi CI, cocotb's triggers): press, set, wait for an edge or a serial text, expect. They fit
  `grade` and the labs.

## The general model

The bench is the general case of Silinx (roadmap #5479): every project has one, and a project is what it holds. This
section is the frame; the sections after it describe what is built of it.

**A graph of typed devices and typed cables.** A project has no kind nor profile (#7925 A3, the profiles of #5440 removed):
it is what its bench holds, any device kind on any bench.

**The device kinds:**

| Device | Base language | Engine | Implementation |
|---|---|---|---|
| FPGA | VHDL, Verilog or SystemVerilog (its drawings generate it) | the compiled engine, the event-driven simulator | a bitstream |
| CPU board: Arduino / AVR | C / C++ (an Arduino sketch) | avr8js | a `.hex` |
| CPU board: ESP32 | MicroPython; or C on the ESP32-C3 (#9232) | MicroPython in WebAssembly, Silinx's `machine`; the C3's C on Silinx's RISC-V emulator, `packages/silinx-riscv` | `.py` files; its C's `.hex` |
| CPU board: Pico (RP2040) | MicroPython or CircuitPython; or C (#9231) | rp2040js with MicroPython's or CircuitPython's firmware, or its C's own | a `.uf2`, `.py` files; its C's `.hex`, its `.uf2` |
| Microcontroller: PIC24 (the Explorer 16/32, PIC24FJ1024GB610) | C with assembly (XC16) | Silinx's PIC24 emulator, `packages/silinx-pic24` (#5480) | a `.hex` |
| Microcontroller: dsPIC33 (the Explorer 16/32 with its dsPIC33EP512MU810 module) | C with assembly (XC16, #11044) | Silinx's dsPIC33 emulator, `packages/silinx-pic24`'s `dspic` (#5506) | a `.hex` |
| Microcontroller: PIC32 (the Explorer 16/32 with its PIC32MX360F512L module) | C (GNU GCC in WebAssembly, `@silinx/mips-gcc`, #11103) | Silinx's PIC32MX emulator, `packages/silinx-pic24`'s `pic32` (#5506) | a `.hex`, its Build's or one made elsewhere (Microchip's XC32's) |
| Microcontroller: PIC16 (the PICDEM 2 Plus, PIC16F877A; the PICDEM 4, PIC16F628A, or a PIC16F627A, PIC16F648A, PIC16F88, PIC16F819, PIC16F818, PIC12F675, PIC12F629, PIC16F676, PIC16F630 or PIC16F684) | C (Silinx's own compiler, #10325) | Silinx's mid-range core, `packages/silinx-pic24`'s `pic16` (#5506) | a `.hex`, its Build's or one made elsewhere (Microchip's XC8's) |
| Microcontroller: STM32 (the Nucleo-F401RE, the Nucleo-F446RE, the Blue Pill, the Black Pill) | C with assembly (arm-none-eabi-gcc on the server, clang in the browser) | Silinx's Cortex-M emulator, `packages/silinx-cortexm` | a `.hex` (its `.elf` kept for the debugger) |
| Microcontroller: RA4M1 (the Arduino Uno R4 Minima and WiFi, #10124) | C with assembly (Silinx's clang) | Silinx's Cortex-M emulator, `packages/silinx-cortexm` | a `.hex` (its `.elf` kept for the debugger) |
| Microcontroller: MSP430 (the G2ET LaunchPad, the FR2433 LaunchPad) | C with assembly (Silinx's msp430-elf-gcc) | Silinx's MSP430 emulator, `packages/silinx-msp430` | a `.hex` (its `.elf` kept for the debugger) |
| CPU board: Arduino Nano 33 BLE Rev2 (nRF52840) | MicroPython | MicroPython in WebAssembly, Silinx's `machine`, its nrf port's (no Cortex-M4 emulated) | `.py` files |
| CPU board: BBC micro:bit v2 | MicroPython | the ESP32's MicroPython in WebAssembly with Silinx's `microbit` module (no Cortex-M4 emulated) | a `.hex`: MicroPython's firmware with its `.py` files |
| SoC: Zynq (FPGA + ARM joined by AXI, #5412) | VHDL / Verilog / SystemVerilog for the PL, C for the PS | the FPGA's engines, the PS's processor engine | a bitstream and an `.elf` |
| Digital circuit | the breadboard's drawing | the circuit's Try it | the parts, wired by hand |
| Analog circuit | the circuit's drawing | behavioural, or ngspice on the local server (#5386, #5387) | the parts, wired by hand |
| Terminal, instrument, network | — | JS models (a serial terminal, an oscilloscope, an MQTT broker) | — |

**The device classes** (#7899; `core/device-classes.js`, the one registry of them). A device is of one class:

| Class | Its sub-classes | Its devices |
|---|---|---|
| FPGA | its families: the Spartan-3E, the iCE40, the ECP5, the Artix-7… | the FPGA boards, an FPGA's own chip |
| Microcontroller | its architectures: AVR, PIC24, dsPIC33, PIC32, PIC16, RP2040, RP2350, ESP32, nRF52, nRF52840, STM32, MSP430 | the processor boards, their chips |
| Co-design device | the Zynq-7000 | the Zybo Z7, the Arty Z7, the PYNQ-Z1, the PYNQ-Z2, the Cora Z7, a Zynq's own chip |

A board or a chip names its sub-class, and so its class; a new family or architecture is a row of the registry. A
microcontroller's chip whose programs are not all its architecture's others' has a row of its own inside its
architecture's (`chips`, #9232): its board takes its languages, sources, builds and programmers from it, and is run and
drawn as its architecture. A
co-design device is on the bench an FPGA device, its fabric, with its processing system beside it (#4686); what its board
gives of it (the PS's UART) is asked of the board's description, never of its name. The DE1-SoC and the DE10-Nano are
FPGAs: Silinx offers nothing for their processor. The bench and the Library hold sources too, but are places, not
classes.

A class has its base languages, the first its default: VHDL and Verilog for an FPGA and a co-design device's fabric; C,
C++ and MicroPython for a microcontroller, of which each architecture takes some (an AVR C or C++; a PIC24, a dsPIC33, a PIC32, a PIC16, an STM32 and
an MSP430 C; an ESP32, an RP2350, an nRF52 and an nRF52840 MicroPython; an RP2040 MicroPython or C).

The registry also has what New Source makes and Import Source takes for each kind of device and each place, and whether
its drawings show their gate-level schematic and their HDL (`core/source-types.js` answers from it).

What makes a device's image and what programs it are the registry's too, by name (a build plan's build and programmer,
`core/bench-plan.js`): an FPGA's bitstream by the Silinx toolchain, over JTAG, or by its board's own USB (an iCE40
board's into its SPI flash, the OrangeCrab's by its DFU bootloader); each architecture's firmware by its own
compilers and assemblers, onto its board by its own programmer (an RP2040's by its program's kind: MicroPython's REPL,
CircuitPython's drive, a C program's .uf2). An FPGA family's row names the Silinx toolchain's back end for it
(`core/tool-descriptors.js`), or none.

An architecture's row has the rest that its boards share: the buses an interface can be added for, the UART behind their
USB serial port, their Board Type in New Project, and what the bench says one with no firmware lacks. What differs from
one board to another is the board's own (`core/boards-mcu.js` MCU_BOARDS): its pins, buses and clock, the names its node
takes, its memories, its USB identities, its examples' suffix and its LED's name, and by its kind an AVR's port pins and
bootloader, an STM32 board's pins in use and what MicroPython's build for an ESP board changes (#11096). Its drawing, its
chip's view and the text about it are in modules of their own; `test/processor-board-rows.test.js` says which boards have
each.

A board is described once, whatever its class (#5496; `core/board-description.js`): its name, its class, its connectors, its
clocks and its pins, each with its I/O standard and its level: a pin's own standard, else that of what it is wired to on the board. A
pin whose standard the board's description does not give, or whose voltage is not known, has no level: none is guessed, and
the check compares nothing with it. The bench's check reads a board's pins there. Its connectors are its drawing's
(`core/circuit-boards.js`), named and numbered as its documents have them, each saying whether it is wired as a Pmod; one
with no name (an Uno's headers) is not listed, one whose numbering no source gives has none.

Which pins of a 3.3 V processor board take 5 V is there too, pin by pin and not by chip, from the chip's data sheet,
named with the condition it gives (`tolerance`): the PIC24's by its table of input levels, as digital inputs; the
dsPIC33EP512MU810's shaded in its data sheet's pin diagram (37 of its 83 port pins) and the PIC32MX360F512L's in its own (63 of its 85), while the board is powered; the Pico
2's GP0 to GP25, while the board is powered; the Blue Pill's, the Black Pill's and the Nucleos' marked FT, their
internal pull-ups and pull-downs off, an F4's not in analog mode (all but the Black Pill's PA0 and PB5 and the
Nucleo-F446RE's PA4 and PA5). The ESP32s', the ESP8266's, the nRF52840's (a Nano 33 BLE's) and the MSP430s' take none.
Where no source has been read (the RP2040, the nRF52833, the FPGAs) it is not known, and the check takes the pin as
one that does not. A 5 V board's pins (an Uno's, a Nano's, a Mega 2560's, a Leonardo's, an Uno R4's, a PICDEM 2
Plus's, a PICDEM 4's) are at 5 V themselves: nothing to say of them there. The least voltage a pin reads high and the least its own
high is (`vih`, `voh`) are there as well, by its chip and its I/O standard, pin by pin where its inputs differ (a
PIC16's), where a data sheet was read; a processor's at its board's voltage, so that one chip on a 5 V board and on a
3.3 V one has the figures of each. An ATmega328P or an ATmega32U4 at 3.3 V takes no 5 V (VCC + 0.5 V at most). What a
board has on it (a button, an LED) is drawn at its own pin's level.

What each pin of a processor board can do is told once too (`core/board-functions.js`): GPIO, ADC, PWM, and the
UARTs', SPIs' and I²Cs' signals, read from the tables the bench's engines run by, each chip's its own, from its
documents, named there: a Mega 2560's PWM pins are the ATmega2560's and a Leonardo's the ATmega32U4's, not an Uno's; a
chip with no table there has none said. A function the chip has and the bench's run does not do is there and says so
(a Pico's CTS and RTS, a PIC24's AN16 to AN23, a dsPIC33's motor control PWM, a PIC32's output compares and I²C, a PIC16F877A's SPI, an MSP430's STE), one it has not is not (a PICDEM
4's PIC16F628A has no ADC, RA0 to RA3 its comparators', and its RA5 is an input only, so that Check Bench refuses it
as a GPIO's output), and an STM32's modules that are not run are named (SPI2, I2C2…). An FPGA board's pins do what its
design gives them.

Every family and architecture, with the boards Silinx has of it, the languages its folder takes (the first its default),
what builds its image and what programs it. A chip with a row of its own in its architecture's (the ESP32-C3, #9232)
follows it, its boards there alone; its programmer is its MicroPython's: nothing writes its C on a board yet. An FPGA's `—` in Built by: the Silinx toolchain implements none of its parts,
nor does a vendor's tool run from Silinx; a microcontroller's: its program runs as it is, nothing built. The MCP's
`list_devices` says each board's and each family's class; with `board`, that board alone (#5496): its clocks, its connectors and
its pins, each with its level, whether it takes 5 V, where it is on them and, a processor board's, what it can do.

<!-- the device classes' table: made by `node scripts/device-classes-table.mjs --write`; do not edit by hand -->

| Class | Family or architecture | Boards | Languages | Built by | Programmed |
|---|---|---|---|---|---|
| FPGA | Spartan-3 | Digilent / Xilinx Spartan-3 Starter Board | VHDL; Verilog | — | over JTAG |
| FPGA | Spartan-3E | Xilinx Spartan-3E Starter Kit (Digilent, rev D); Digilent Basys2; Digilent Nexys2; Pano Logic G1; Gadget Factory Papilio One | VHDL; Verilog | the Silinx toolchain | over JTAG |
| FPGA | Spartan-3A / 3AN | Xilinx Spartan-3A Starter Kit; Numato Elbert V2 | VHDL; Verilog | — | over JTAG |
| FPGA | Spartan-3A DSP | — | VHDL; Verilog | — | over JTAG |
| FPGA | Spartan-6 | Digilent Nexys3; Digilent Atlys; Numato Mimas V2; EDGE Spartan 6 (allaboutfpga.com); Digilent Cmod S6 | VHDL; Verilog | the Silinx toolchain (6 of its 9 parts) | over JTAG |
| FPGA | Virtex-4 | — | VHDL; Verilog | — | over JTAG |
| FPGA | Virtex-5 | — | VHDL; Verilog | — | over JTAG |
| FPGA | Virtex-6 | — | VHDL; Verilog | — | over JTAG |
| FPGA | Artix-7 | Digilent Basys 3; Digilent Nexys A7; Digilent Arty A7; Digilent Cmod A7 | VHDL; Verilog | the Silinx toolchain (2 of its 4 parts); AMD Vivado | over JTAG |
| FPGA | Spartan-7 | Digilent Arty S7; RealDigital Boolean Board; RealDigital Urbana | VHDL; Verilog | the Silinx toolchain (1 of its 6 parts); AMD Vivado | over JTAG |
| FPGA | Kintex-7 | — | VHDL; Verilog | AMD Vivado | over JTAG |
| FPGA | iCE40 | 1BitSquared iCEBreaker; Lattice iCEstick; tinyVision.ai UPduino v3 | VHDL; Verilog | the Silinx toolchain | into its SPI flash, over its USB |
| FPGA | ECP5 | Radiona ULX3S; GsD OrangeCrab; Colorlight i5 | VHDL; Verilog | the Silinx toolchain | over JTAG; GsD OrangeCrab: by its DFU bootloader, over its USB |
| FPGA | Gowin GW1N | Sipeed Tang Nano 9K; Sipeed Tang Nano 20K; Sipeed Tang Primer 20K; Sipeed Tang Primer 25K; Sipeed Tang Nano 4K; Sipeed Tang Nano 1K | VHDL; Verilog | the Silinx toolchain (3 of its 6 parts) | over JTAG |
| FPGA | GateMate | Cologne Chip GateMate FPGA Evaluation Board | VHDL; Verilog | the Silinx toolchain | over JTAG |
| FPGA | MachXO2 | STEP-MXO2 V1.1 | VHDL; Verilog | the Silinx toolchain | over JTAG |
| FPGA | MachXO3 | Lattice MachXO3LF Starter Kit | VHDL; Verilog | the Silinx toolchain | over JTAG |
| FPGA | CrossLink-NX | Lattice CrossLink-NX Evaluation Board | VHDL; Verilog | the Silinx toolchain | over JTAG |
| FPGA | Certus-NX | Lattice Certus-NX Versa Evaluation Board | VHDL; Verilog | the Silinx toolchain | over JTAG |
| FPGA | MAX 10 | Terasic DE10-Lite | VHDL; Verilog | Intel Quartus Prime | over JTAG |
| FPGA | Cyclone IV E | Terasic DE0-Nano; Terasic DE2-115 | VHDL; Verilog | Intel Quartus Prime | over JTAG |
| FPGA | Cyclone V | Terasic DE0-CV; Terasic DE1-SoC; Terasic DE10-Nano | VHDL; Verilog | the Silinx toolchain; Intel Quartus Prime | over JTAG |
| Microcontroller | AVR (Arduino) | Arduino Uno; Arduino Nano; Arduino Pro Mini; Arduino Pro Mini 3.3 V; Arduino Mega 2560; Arduino Leonardo; SparkFun Pro Micro; SparkFun Pro Micro 3.3 V | C; C++ | compiled by Silinx's avr-gcc; compiled by arduino-cli; assembled by Silinx's AVR assembler | by avrdude (arduino-cli upload) |
| Microcontroller | PIC24 | Explorer 16/32 | C | assembled by silinx-pic24's assembler; compiled by XC16 | by its PKOB4 (MPLAB IPE) |
| Microcontroller | dsPIC33 | Explorer 16/32 (dsPIC33EP512MU810) | C | compiled by XC16 | by hand, with MPLAB IPE and its PKOB4 |
| Microcontroller | PIC32 | Explorer 16/32 (PIC32MX360F512L) | C | compiled by Silinx's mipsel-elf-gcc | by hand, with MPLAB IPE and its PKOB4 |
| Microcontroller | PIC16 | PICDEM 2 Plus; PICDEM 4 | C | compiled by Silinx's PIC16 C compiler | by hand, with MPLAB IPE and a PICkit |
| Microcontroller | RP2040 (Pico) | Raspberry Pi Pico; Raspberry Pi Pico W | MicroPython; C | compiled by Silinx's clang | over its raw REPL; onto its CIRCUITPY drive; by its .uf2, copied by hand to its RPI-RP2 drive |
| Microcontroller | ESP32 | ESP32 DevKitC; ESP32 DevKit V1; ESP32-S3-DevKitC-1; XIAO ESP32S3; Arduino Nano ESP32; LOLIN D1 mini; NodeMCU DevKit v1.0 | MicroPython | — | over its raw REPL |
| Microcontroller | ESP32-C3 | ESP32-C3-DevKitM-1; XIAO ESP32C3; ESP32-C3 SuperMini | MicroPython; C | compiled by Silinx's clang | over its raw REPL |
| Microcontroller | RP2350 (Pico 2) | Raspberry Pi Pico 2; Raspberry Pi Pico 2 W | MicroPython | — | over its raw REPL; onto its CIRCUITPY drive |
| Microcontroller | nRF52 (micro:bit) | BBC micro:bit v2 | MicroPython | made of its program and MicroPython's firmware | onto its MICROBIT drive |
| Microcontroller | nRF52840 (Nano 33 BLE) | Arduino Nano 33 BLE Rev2 | MicroPython | — | over its raw REPL |
| Microcontroller | STM32 | Nucleo-F401RE; Nucleo-F446RE; Blue Pill; Black Pill | C | compiled by arm-none-eabi-gcc (in the browser, clang) | by an ST-Link (SWD) |
| Microcontroller | RA4M1 (Arduino Uno R4) | Arduino Uno R4 Minima; Arduino Uno R4 WiFi | C | compiled by Silinx's clang | — |
| Microcontroller | MSP430 (LaunchPad) | MSP-EXP430G2ET; MSP-EXP430FR2433 | C | compiled by Silinx's msp430-elf-gcc | by its eZ-FET (Spy-Bi-Wire) |
| Co-design device | Zynq-7000 | Digilent Zybo Z7; Digilent Arty Z7; Digilent PYNQ-Z1; TUL PYNQ-Z2; Digilent Cora Z7 | VHDL; Verilog | the Silinx toolchain (3 of its 7 parts); AMD Vivado | over JTAG |

<!-- the end of the device classes' table -->

The Spartan-3E parts the Silinx toolchain implements are the XC3S100E and the XC3S250E in the CP132, and the XC3S500E, the
XC3S1200E and the XC3S1600E (the Pano Logic G1's, #10099) in the FG320, at any speed grade. The periods reported are the -4
grade's whatever the part's: on the 12 examples, on each die, within about 4 % of ISE's (`trce`) at -4, longer or shorter; a
-5 part, such as the Pano Logic G1's, was not compared at its own grade. The same die in another package is designed and
simulated only: each process that implements it ends with an error that names the packages whose pads Silinx has.

Each device has its own base language. Languages mix only where the toolchain joins them naturally: C with assembly,
C with C++. A device is a **folder** of the one project, its label the folder's name, never a sub-project, and the Design pane groups the
project's files by device (#5488). A module two devices share lives in the project's **Library**, `lib/` (#7428): each device
lists it among its **Modules** (its bench part's `modules`), an FPGA building its HDL as it is, a microcontroller its
drawing's code made for its own pins; Move to Library and Make Local Copy move a module between a device and the Library
(#7430, docs/PROJECT.md's two scopes), Move to ▸ between the devices, the bench and the Library, both ways (#7603).

A processor board runs its own languages alone (`langs`, `core/boards-mcu.js`): an Arduino C and C++ (#9619), a PIC24, a dsPIC33, a PIC32, a PIC16, an
STM32 and an MSP430 C, an ESP32, a Pico 2 and a micro:bit MicroPython, a Pico and an ESP32-C3 MicroPython or C. Another is refused when
it is given, by its Properties and by `edit_circuit`. A bench that has one already opens as it is, nothing in it changed:
Check Bench gives an error, and its Build and the build plan say which languages its board runs.

A device's language changed, in its Properties or by `edit_circuit`, is refused when a source written by hand in its folder cannot
run in the new one, each named (#7192, `core/bench-layout.js` langChangeRefusal). An FPGA's is never refused (#9670): its VHDL and
Verilog mix, Silinx HLS makes its C in either, and a Zynq's PS program, in `ps/`, is no HDL.

**The cable kinds:**

| Cable | What crosses it | Examples |
|---|---|---|
| Digital pin | events: a level at a time | GPIO, a PWM, an interrupt line |
| Transaction bus | bytes and transactions; adapters turn them into pins where the other end is pins | UART, SPI, I²C, 1-Wire, CAN |
| Memory-mapped bus | a CPU's read or write of the FPGA's registers | AXI-Lite, AXI-Stream |
| Analog signal | a voltage, sampled at the analog/digital boundary | a potentiometer on an ADC, PWM through an RC filter |
| Network | messages | Wi-Fi, MQTT, BLE |

**The analog/digital boundary** (#9268, roadmap #5387; `core/bench-analog.js`). A bench's circuit wired to a device's
analog input also carries that net's voltage. A device's analog inputs are its ADC's pins: an Uno's A0…A5 (a Nano's
and a Pro Mini's A0…A7, a Mega 2560's A0…A15, a Leonardo's A0…A5, D4, D6, D8, D9, D10 and D12, a Pro Micro's A0…A3, D4, D6, D8, D9 and D10), a Pico's GP26…GP28 (a Pico 2's too), an ESP32's ADC pins (its chip's), a micro:bit's P0…P4 and P10, an STM32's
PA0…PA7, PB0, PB1 and PC0…PC5, an MSP430's P1.0…P1.7 (A0…A7), a PIC24's RB0…RB15 (AN0…AN15), a
dsPIC33EP512MU810's RB0…RB15, RC1…RC4, RE8, RE9, RA6, RA7 and RE0…RE7 (AN0…AN31), a PIC32MX360F512L's RB0…RB15 (AN0…AN15), a PIC16F877A's RA0…RA3, RA5 and RE0…RE2 (AN0…AN7), a PIC16F88's RA0…RA4, RB6 and RB7 (AN0…AN6), a PIC16F627A's, PIC16F628A's or
PIC16F648A's RA0…RA3 (its comparators': it has no ADC), a PIC12F675's GP0, GP1, GP2 and GP4 (AN0…AN3), a PIC12F629's
GP0 and GP1 (its comparator's: it has no ADC), a PIC16F818's or PIC16F819's RA0…RA4 (AN0…AN4), a PIC16F676's or PIC16F684's
RA0, RA1, RA2, RA4 and RC0…RC3 (AN0…AN7), a PIC16F630's RA0 and RA1 (its comparator's: it has no ADC), a Nano 33 BLE's
analog pins (its chip's), an ESP8266 board's A0, an Uno R4's A0…A5 with D4 and D5 (the Minima)
or D10 and D13 (the WiFi). On an FPGA board, they are
its analog header's pins, the XADC's VAUXP and VAUXN: the Basys 3's JXADC (XA1 VAUX6, XA2 VAUX14, XA3 VAUX7, XA4 VAUX15).

- **The voltage pin.** Each such pin has a voltage pin of its own, `~<pin>` (`~A0`): an output of the circuit's node and
  an analog input port of the device's (its contract's ports, of kind analog). The plan wires the two (a wire of kind
  analog, `<link>_volts`) beside the pin's digital wires, which carry its level as before.
- **When it is sent.** The circuit's node sends the net's voltage in volts, to the millivolt (null when it floats), at
  the start and whenever it moves by 1 mV or more. It sends it at most once a microsecond (`ANALOG_HZ`, 1 MHz); a move
  within that microsecond goes out with a later sample, at the latest at the window's end.
- **How each device converts it.** A microcontroller's ADC converts its pin's voltage against its reference and in its
  resolution, clamped to its range. An AVR uses AVCC, 10 bits; an RP2040 and an RP2350 3.3 V, 12 bits; an STM32 VDDA,
  its ADC's bits; an Uno R4 5 V, 14 or 12 bits; an MSP430 its ADC's reference; a PIC24 AVDD or VREF+. An ESP32's MicroPython ADC uses its attenuation's
  full scale, and a micro:bit's `read_analog` 3.3 V in 10 bits. With no voltage given (no circuit on the pin, or null
  again) an ADC reads the pin's level, 0 V or its supply, as before. An MSP430's ADC is the exception: it reads 0 V, as
  before.
- **The XADC.** An FPGA's XADC reads each VAUX channel's VAUXP − VAUXN, with a free side at 0 V, held to its unipolar
  range of 0 to 1 V (below 0 V it reads 000h, above 1 V FFFh). This works on either engine.
- **The circuit's channels.** A VAUX input that a cable sets is the circuit's. The Analog inputs box and `try_it`'s
  `xadc` control are refused on it, with "<device>: vaux6 is its circuit's: J3 wired on the bench".

**The device contract** (#5485). The scheduler's `run(t1, inputEvents)` becomes the contract of every device, in the
spirit of SystemC/TLM's loosely-timed models and FMI's co-simulation:

- **typed ports**, each with its direction, its cable kind and its electrical level (3.3 V or 5 V), so that the check
  sees an output on an input of a lower level (5 V on 3.3 V, 3.3 V on 1.8 V) whatever the devices are;
- **an advance to `t1`**, the inputs' events applied at their times, the outputs' events returned with theirs;
- **the cable's lookahead**, its latency, which bounds the window (as today);
- **the state saved and restored**, so that a run is deterministic and can be repeated from any point: grading needs
  it.

Where it is in the code: the typed ports are `core/bench-ports.js` (`port`: a direction, a kind of `PORT_KINDS`, a level
in volts, a width, a bus's protocol and role), the cable kinds `core/bench-links.js` (`LINK_TYPES`: each kind's protocols
and the port kinds it joins, `lookahead`, `endsProblem`), the contract `core/bench-contract.js` (`contractProblems`;
`ContractNode`, an engine behind it, its state its inputs, restored by replaying them on a new engine; `StimulusNode`, a
device's test bench; the fidelity notes, `[{ kind, text }]`, #5499: **Fidelity**, below). Each engine has a factory that puts it
behind the contract, with its notes: `compiledContract`, `eventContract`, `avrContract`, `circuitContract`,
`terminalContract`, the PIC24's `pic24Contract`, the dsPIC33's `dspic33Contract`, the PIC32's `pic32Contract`, the PIC16s' `pic16Contract`, the RP2040's `rp2040Contract` and, for its
program in C, `rp2040CContract`, the RP2350's `rp2350Contract`, the STM32s' `stm32Contract`, the MSP430s' `msp430Contract`,
an ESP32-C3's in C `esp32c3Contract` and a real board's `externalContract`. A bench's run builds every device
through its kind (`core/bench-build.js`, #6189), each kind registered once (`core/bench-kinds.js`, #6183:
`NODE_KIND_LIST`, one kind per device kind or microcontroller architecture, its `create`, what pulls its pins, how its
state is saved: its inputs replayed, its engine's own, or a refusal, the ESP32's and the Zynq PS's engines in Workers of
their own; its engines' `load`, #6197; the bench's Try it's board of each kind, `core/bench-emu.js`); an unknown kind
or board is an error. The devices whose chip is emulated are their factories' (but the AVR's), and a real board's; the others are
`AdapterNode`s, an adapter behind the contract that the scheduler still drives as its adapter, its inputs and controls
(a terminal's typed bytes, a circuit's switches) kept for a replay; a device's views are read through its engine
(`engineOf`). Every device of the bench examples is saved mid-run and restored to the same end but those whose engine
runs in a Worker of its own (or under JSPI), the MicroPython of the ESP32s, the ESP8266 boards, the
micro:bit and the Nano 33 BLE Rev2, a Pico 2's behavioural engine and a Zynq PS's, and a real board, which refuse, said
(`core/bench-kinds.js` ESP32_REFUSAL, `test/system-kinds-examples.test.js`); an ESP32-C3 in C is saved, its inputs
replayed (#9232); the scheduler puts a device of the contract only behind an adapter
(`NodeEngine`), and a device's lookahead bounds its windows as a cable's latency does. One conformance test runs every
engine against it (`test/system-contract-engines.test.js`). The bench's check (`core/bench-check.js`) makes each device's
resolved pins its typed ports, each with its level (a board's I/O voltage, an FPGA bank's standard), and checks each
wire's ends against its cable's kind (`endsProblem`); the MCP's `check_drawing` gives the ports (`ports`), the levels
#5498's 3.3 V / 5 V check reads.

**Alone or together.** A device alone is one device on its bench: a lone FPGA is one already (#5437). A device can be
replaced by a stimulus, its test bench, through the same contract. A device can be its real
board too, in a bench that is simulated (Hardware in the loop, below, #9248), on the real-time boundary below.

**The real-time boundary** (#5501, `core/bench-realtime.js`; a real board's, #9248). A device whose engine is
outside the simulation, a real board on a serial port or a QEMU on the local server, is joined by its UART:

- **The bench is paced to the wall clock** while one is on it (`RealTimeClock`, one for the bench): it waits when it is
  ahead. A stop at a breakpoint and a pause are not counted, and the outside's own time stops with them where it can (a
  QEMU's; a real board's goes on).
- **A bench with a breakpoint set** advances in windows of 1 µs at most, so it may be slower than real time, and say so,
  where the same bench without it is not.
- **A bench slower than real time falls behind.** It catches up on 0.1 s at most; what is over it is lost, never run at
  full speed later. The console warns once 0.1 s is lost, then each time the loss has doubled ("the bench is slower than
  real time: 0.4 s behind the device outside it so far"). The lag is read by a program too (`lag`: now, lost in all, the
  most).
- **Its bytes** (`ExternalNode`) cross as its pins' waveforms at its baud and frame. An outside that sends faster than its
  baud is asked to stop where it can; else its bytes over 256 KiB are lost, with a warning. So are those it does not read.
- **The outside gone** (unplugged, ended) is an error in the console, with its reason; the bench goes on without it.
- **Such a run is not deterministic**: its state is neither saved nor restored, and it is not for grading.

**The neutral model for CPU code: a synchronous reactive model** (in the style of Lustre, Esterel and SCADE, #5486):

- It is made of states, transitions, guards, actions, timers and ports, evaluated on each tick. On an FPGA a tick is a
  clock cycle; on a CPU it is one turn of `loop()` or a timer interrupt.
- The FSM, ASM, Petri net and truth table generate C and MicroPython through it: one generator per language, and a thin
  HAL per target (the Arduino API, MicroPython's `machine` module, the PIC's registers or MCC's).
- The schematic is not supported on a CPU: it is hardware.
- Hand-written code is never translated between languages.

**One model, two views** (as decided in #5200): the logical view (blocks and buses) and the physical view (boards,
wires, the breadboard, sensors, analog parts) are never two documents. They are the bench's two views in the Circuit
editor (#6590): its components and its parts and wires. The System editor, the logical view until #6678, is gone.

**Implementation together** (#5489): a build and programming plan made from the bench.

- Each device has its toolchain and its programmer (`core/bench-plan.js`, below): JTAG for an FPGA; avrdude (STK500) for the
  Arduino; OpenOCD for the STM32; mspdebug or MSP430Flasher for the MSP430; a copy to its drive for CircuitPython and the
  micro:bit; a `.uf2` the user copies for a Pico's C program (#9231); the raw REPL for a MicroPython device (the ESP32, the Pico, the Pico 2, #8945); MPLAB IPE's `ipecmd` over the
  board's PKOB4 for the PIC24 (#8492).
- The order: the FPGAs first, then the microcontrollers one after another, each starting once it is programmed.
- Boards are told apart by their USB id (vendor, product, serial number), each matched to its device.
- **Program All** and a device's own (an FPGA's Configure Target Device, a processor's Program), one line a device in the console (`uno: programmed.`); the MCP's
  `program_board` with `device`.

**Analog** is roadmap #5387: behavioural first (sensor curves, a potentiometer on an ADC, PWM through an RC filter),
real circuits with ngspice (#5386) later.

**OS-based devices** (a Raspberry Pi, the Zynq's Linux) are a real board, or QEMU on the local server, only: no
emulation of an operating system in the browser. The ESP32 runs its real firmware in QEMU so ("An ESP32 in QEMU", below,
#9773); no other device of the bench does yet. The server's part (#5501):

- **The program** is the user's: QEMU, or Espressif's for the ESP32, installed by them and found by the server
  (`server/qemu-find.js`: config.json's `paths["qemu-system-…"]`, Espressif's tools' folder, the usual folders, PATH).
  Silinx ships and downloads neither a QEMU nor an image. An upstream `qemu-system-xtensa` is told from Espressif's by its
  version's text, and refused for an ESP32.
- **The machines** are a fixed table (`server/qemu-machines.js`): the ESP32 (one flash image of 2, 4, 8 or 16 MB) and the
  Zynq-7000 with Linux (a kernel, its device tree, an SD card image). The arguments are the server's own. An image is a
  file of the project or of the user's folder of images (config.json's `qemu.images`), and it is never changed: what the
  machine writes is lost at its end.
- **A run** (`server/qemu-run.js`) starts stopped, its serial port joined, and only then runs, so that its first bytes are
  not lost; its state is read, and it is paused and resumed, over QMP. It ends when it is stopped, when its machine shuts
  down, or with the server however that ends (`server/qemu-guard.js`). At most four run at once. Its refusals and its end
  are said with their reason. It runs on macOS and Linux only for now.
- **What crosses to the bench is its serial port only.** QEMU gives no way to a machine's pins from outside: the
  Raspberry Pi's GPIO has no input lines there, and the Zynq's and the ESP32's GPIO are not modelled.
- **On the bench's scheduler** (`server/qemu-device.js`) it is a device of the contract on the real-time boundary (above),
  its UART at the baud its program sets. A program that sends faster waits, as on a UART that is full; at most 64 KiB are
  kept for one that does not read, the rest lost with a warning. Its end is an error in the console, with its reason.

### The synchronous reactive model

The neutral model a drawing is turned into to run on a CPU (#5486, `core/reactive.js`; the translations:
`core/reactive-from.js`, `core/reactive-asm.js`). A drawing's code on a CPU does, tick by tick, what its HDL does cycle by
cycle: the tests run each translation against the drawing's VHDL and Verilog simulated.

**What it holds:** the inputs, the outputs (combinational, or registered), the variables (an ASM chart's registers, a
synchroniser's flip-flops, a timer), the constants (an ASM chart's generics), the states with the initial one, and the
statements of a tick: those of every tick (`every`), then those of the present state (its arm). A statement sets an
output or a variable, goes to a state, or chooses (an `if`, a `switch`). Each expression carries its widths: Verilog's
width rules, those of the drawings' HDL, are applied when a drawing is turned into it.

**A tick:**

1. The inputs are sampled once; every read of an input in the tick sees that sample.
2. Every read sees the values at the start of the tick: the inputs' sample, and the present values of the variables, of
   the registered outputs and of the state. A combinational output is never read.
3. A combinational output starts at its default. The next value of a variable, of a registered output and of the state
   starts at its present value; a timer's at its present value + 1, held at its maximum (a timer counts ticks).
4. `every` runs, then the present state's arm, in order. A `set` gives a combinational output its value in this tick, and
   a variable or a registered output its next value; a `go` gives the next state. The last one of a tick wins.
5. The tick's outputs are the combinational outputs' values and the registered outputs' present values. Then the next
   values become the present ones.

**Moore and Mealy outputs:** an arm sets its Moore outputs before any choice (they depend on the state alone); a
transition's branch sets its Mealy outputs (they depend on the inputs too). **A guard's priority** is its order: a
state's transitions are an if / else-if chain, the first true guard is taken, the otherwise is the last `else`, and with
none true the state stays. **The reset state** is the initial state, each variable at its initial value and each
registered output at its default; on a CPU it is set by `setup()`, and the drawing's reset input is not an input of the
model (the board's reset button resets the CPU).

**On an FPGA a tick is a clock cycle; on a CPU** it is one turn of `loop()` at a fixed period (`millis()`), or a timer's
interrupt.

| Drawing | Turned into |
|---|---|
| State diagram | its states (in their codes' order); each arm its Moore outputs, then its transitions as an if / else-if chain |
| ASM chart | its registers and registered outputs; its every-cycle blocks `every`; each arm the state's actions, its decision boxes `if`s, its case boxes `switch`es, its conditional outputs where they are reached |
| Petri net | its controller's state machine (one state per reachable marking, `core/petri-fsm.js`, at most 200), then as a state diagram |
| Truth table | combinational: each output in `every`, the expression of its HDL module (its form; a don't care the value that form gives it) |
| Schematic | refused: it is hardware |

A value is at most 32 bits on a CPU (a wider one is refused).

**Its C for the Arduino** (`core/reactive-c.js`) is a sketch as a student writes one, its HAL the Arduino API
(`pinMode`, `digitalRead`, `digitalWrite`, `millis`):

- `stepMachine()` is one tick, run by `loop()` every `TICK_MS` milliseconds (10 by default). It reads the inputs, sets the
  outputs' defaults, runs `switch (state)` with one `case S_<state>:` per state, and writes the outputs;
- `setup()` sets the pins' modes and the reset state;
- the states are named constants (`enum State { S_CARS, … }`), the pins too (`PIN_<port>`, an array for a port of
  several bits, bit 0 first);
- a variable read after it is set in a tick (and a registered output, and a timer) keeps its next value apart
  (`<name>_next`) until the end of the tick; the others are set in place;
- the expressions carry only the masks and casts their widths need, the same on the AVR (an `int` of 16 bits) and on a
  computer.

The ports' pins (`core/reactive-c-pins.js`) are the user's, the others the next free ones: D2 to D13, then A0 to A5; on a
Mega 2560 D2 to D13, A0 to A15, then D22 to D49 (its other serial ports', Wire's and SPI's pins only when given, #10564). D0
and D1 are the USB serial port's, and a port given them is warned about (but on a Leonardo, whose USB is its chip's own). A port named as a word of C or of the Arduino
API (`delay`, `int`) is renamed (`delay_v`) with a warning. The tests compile each drawing's sketch with the computer's
C compiler, as C and as C++, against a mock of the Arduino API (`test/fixtures/arduino-mock`), and run it tick by tick
against the model; on the local server, the device's Build (Implement's, #6542) compiles the sketch to the `.hex` the AVR runs
(#5503, below). With arduino-cli and its AVR core (CI's Linux unit tests have them), `test/reactive-avr.test.js`
compiles every drawing's unit for the Uno, as C and as C++, with no compiler warning, and runs the `.hex` on avr8js tick
by tick against the model; and a device's sketch of two drawings, its ticks timed by `millis()`.

**Several drawings in one device** (#5486): arduino-cli joins all of a sketch folder's `.ino` files into one, so a device has
one sketch. In a device, a drawing is a unit of the device's program (`generateUnit`): its own file, `<module>.c` (`.cpp`
in a C++ device), its every name `static` but its two functions, `<module>_init()` (the pins' modes, the reset state) and
`<module>_tick()` (one tick), its state type its own (`<module>_State`: one definition of a type per program in C++)
and its A pins by their board's numbers (`14 /* A0 */` on an Uno and a Nano, 54 on a Mega 2560, 18 on a Leonardo, #10564: in C an initializer is a constant). The device's program is the user's
(#7197), set as its top (Set as Top Module on it): an `.ino` (a PIC24's `main.c`) that calls each drawing's
`<module>_init()` in `setup()` and its `<module>_tick()` every few milliseconds in `loop()`, the C ones declared
`extern "C"` in a C++ sketch. Silinx makes no sketch from the drawings: a sketch it made before (its first line says
so) is the user's when the project opens, its device's top, its first line its own, the rest as it was, so that it
builds the same. A pin two drawings of a C or C++ device take is warned (#7239, `core/device-units.js` pinClashes: `uno: D5
D6 D7 are timer's secs and waits's phase: give one of them its pins…`; none for a pin both only read) when a drawing's
code is made (the editors, the MCP's `write_file`) and when the firmware is built (the server's Arduino and PIC24, the
browser's Arduino).

**Its MicroPython** (`core/reactive-py.js`, #5487) is a program as a student writes one, the same `.py` on the ESP32 and
on the Pico, its HAL MicroPython's `machine.Pin` and `time.ticks_ms`, with the same ticks as the C:

- `step_machine()` is one tick, run by `main()`'s loop every `TICK_MS` milliseconds (10 by default). It reads the inputs,
  sets the outputs' defaults, runs `if state == S_<state>:` / `elif …` with one branch per state, and writes the outputs;
- `main()` sets the reset state, then loops; the file ends by calling it (on the board, `main.py` is the program, or
  imports it);
- the states are named constants (`S_CARS = 0`), the pins too (`PIN_<port> = Pin(4, Pin.IN)`, a tuple for a port of
  several bits, bit 0 first);
- a variable read after it is set in a tick (and a registered output, and a timer) keeps its next value apart
  (`<name>_next`), as in the C;
- Python's integers have no width: a sum, a difference, a `~`, a `-` and a `<<` are masked to their width, a shift left
  by a variable is 0 from the width on, written so; a logical operand that may be above 1 is compared with 0, so that
  `and` and `or` give 0 or 1.

The ports' pins (`core/reactive-py-pins.js`) are GPIO numbers: on the ESP32 DevKit the user's (GPIO1 and GPIO3, the USB
serial port's, warned about; GPIO6 to GPIO11, the flash's, refused; GPIO34 to GPIO39 inputs only), the others the next
free ones (GPIO4, 13, 14, 16 to 19, 21 to 23, 25 to 27, 32, 33: not the strapping pins; another ESP board's its own, #10564); on the Pico GP2 to GP22, then
GP26 to GP28. A port named as a word of Python, a builtin or a name of the program's (`pass`, `len`, `state`) is renamed
(`pass_v`) with a warning. The tests run each drawing's program on the computer's Python (`py_compile`, its warnings
errors) with a mock of `machine` and `time` (`test/fixtures/micropython-mock/run.py`), tick by tick against the model;
the board's own run comes with the ESP32's and the Pico's devices (#5495, #5494).

**A drawing in a CPU device** (`core/drawing-code.js`, #5486): in a microcontroller device whose base language is C or C++
(its `lang`, #5488), a state diagram's, an ASM chart's, a Petri net's or a truth table's file is its C,
`<node>/<module>.c` (`.cpp` in C++: a unit of the device's program, above), next to it, as an FPGA device's drawing has its
HDL file. It is made when the drawing is made, and made again when the drawing changes (`core/drawing-sync.js`, as for
the HDL: the interface and the MCP's `write_file`, `new_source` and the drawings' tools), the device's sketch with it. A
drawing with errors leaves its C as it was, said. Its code carries a `silinx-sync` line as an HDL file does (#7647: `//`
in C and C++, `#` in MicroPython; `core/hdl-cache.js`): a change by hand is kept in a version and the code made again
from the drawing, with the HDL's warning; a layout change leaves it. Its code deleted stays deleted as the project is
read, its badge marked not made (#7708): the badge clicked makes and opens it, and the check before a flow (Simulate /
the bench's Try it, a device's Build, Check Syntax, the MCP's flows) makes it first, said (`core/drawing-sync.js`; the MCP's
`make_target`). A drawing whose HDL file was made before its device's language was C
gets its C instead, its HDL file removed (and one whose sketch of its own, `<module>.ino`, was made before, #5486's
first form: its unit). The pins of its ports are its
device's GPIO interfaces named as the ports (their pins, bit 0 first), the others the board's next free ones; its ports are
the device contract's typed ports (`core/bench-ports.js`, at the board's level, its `vio`). A schematic, a circuit and a register map
are refused in a CPU device, with their messages. In a MicroPython device (#5487) the drawing's file is its MicroPython
program, `<node>/<module>.py`, in the same way, its ports at 3.3 V, on its own board's GPIOs (`core/reactive-py-pins.js`, #10564:
a Pico's, an ESP32's, each other ESP board's, from the boards' table, its strapping pins, its USB's and its serial port's only
when given); for a micro:bit and a Nano 33 BLE it is not made yet, said so. A device whose language changes from C to MicroPython, or back, gets its drawings' other file, the old one
removed.
On the Design pane (`web/js/design-cpu.js`) such a drawing's row, under its device, is named after its module: its
drawing's badge first (the base), its device's language's last, `[C]` (or `[C++]`, `[Py]`), its code, opened from it; marked when
its C is not made (the drawing has errors: its tip says them) or not made again since. A drawing with no C gets it when
the project is opened, as the MCP's tools give it (`adoptDrawing`); its C has no row of its own, the device's sketch has.

### The RP2040

A Raspberry Pi Pico (`board: 'pico'`, #5494, `core/bench-sim-rp2040.js`) is a microcontroller device in MicroPython:

- **Its engine** is rp2040js (MIT, Wokwi's) running MicroPython's own firmware for the Pico (v1.29.0) and the RP2040's
  bootrom. Its time is rp2040js's simulation clock, so the device runs as the scheduler says. MicroPython boots in about 0.3 s
  of the bench's time: what reaches its UART before is lost, as on the board.
- **Its firmware** (`core/rp2040-firmware.js`) is not in the release's zip: the local server downloads the `.uf2` and the
  bootrom once, from their pinned addresses, checks their SHA-256 and keeps them in `~/.silinx/rp2040/`
  (`server/rp2040-firmware.js`); the page reads them at `/vendor/rp2040/`. MicroPython's two `.uf2` files come from a release of
  Silinx's repository, `micropython-pico-v1.29.0` (`MICROPYTHON_PICO_RELEASE`, #11271), which keeps them as micropython.org
  publishes them, since that site asks automated tools not to fetch them; a new version's are downloaded by hand and put in a
  release of its own. The browser edition's site publishes them with
  its assets (#8581): the Pico's and the Pico 2's MicroPython and CircuitPython `.uf2` (MIT) and the RP2040's bootrom
  (BSD-3-Clause; its float library, mufplib, under the GPL-2.0 its author also gives it), in a folder named by their
  releases, `assets/vendor/rp2040/micropython-v1.29.0-circuitpython-11.0.1/` (`RP2040_FIRMWARE_RELEASE`), the build's copies
  of the local server's (about 5 MB, read only by a Pico's run, never at the page's start), with a `NOTICE.txt` of each
  file's origin and licence, the licences' texts and mufplib's source (pico-bootrom-rp2040's tag `b1`). So a Pico runs in
  the browser edition as with the local server. The page gives the bench's Web Worker the folder's address
  (`core/worker-assets.js` assetBase: the local server's `/vendor/rp2040/` from the page's address; the site's assets
  folder in the browser edition, its layout's `rp2040`), since a Worker started from a Blob resolves no path; given none,
  its run's error says so ("the Raspberry Pi Pico's firmware has no address here").
- **Its program** is a `.py` of its folder (its `firmware`), typed into MicroPython's raw REPL once its USB serial port is up;
  what it prints is its REPL's console, a terminal of its own (`<id>.repl`, in Simulate and Try it). A traceback is its
  error. When the program ends, the friendly REPL (`>>>`) takes what is typed. A soft reset there (`machine.soft_reset()`; Ctrl-D,
  which the bench's terminal, a line at a time, does not send) runs the program again (#9829; the Pico 2 too), as a board does its `main.py`: its folder's files are written as at its start (what the
  program had written on them is lost), its console goes on after `MPY: soft reboot`, and what is typed or sent on its
  network meanwhile waits for the program (typed) or is lost (the network's).
- **Its folder's other files** (#6098, `core/micropython-files.js`: its `.py` modules, `lib/` too, and its `.txt`, `.json`,
  `.csv`, `.toml` data, not its drawings) are written on a file system before the program, at their places, as on the
  board once copied there (mpremote, Thonny): a LittleFS on a block device in its RAM (MicroPython's `vfs.VfsLfs2`), mounted
  at `/`, since its flash has none in the simulation; `import helper` and `open("data.txt")` find them.
- **Its pins** are GP0..GP22, GP25 (the LED; not a Pico W's, whose GPIO25 is its wireless chip's, #9711) and GP26..GP28, at 3.3 V; a pin MicroPython gives a UART is that UART's frames
  (UART0 on GP0/GP1, UART1 on GP4/GP5 by default, the device's interfaces). rp2040js raises a UART's TX interrupt again as soon
  as it is cleared, which hangs MicroPython's interrupt-driven write: the adapter raises it when a byte leaves, as the PL011 does.
- **Its times do not depend on the scheduler's windows** (#9631, in C and CircuitPython too): given the same input changes
  at the same times, its pins change at the same times, to the cycle, whatever the windows it is run in. A byte its UART's RX
  gets is given to the program as its last bit is read (the middle of its stop bit), and a core asleep wakes at its alarm.
- **Its SPI and I²C** (#9095, `core/bench-sim-rp2040-buses.js`) are the interfaces an SPI or I²C cable takes, the Pico the
  master, on MicroPython's default pins (the Pico SDK's `pico.h`): `SPI0` (SCK GP18, MOSI GP19, MISO GP16, SS GP17), `SPI1`
  (SCK GP10, MOSI GP11, MISO GP8, SS GP9), `I2C0` (SCL GP5, SDA GP4), `I2C1` (SCL GP7, SDA GP6); `SPI(0)` and `I2C(0)` with
  no pins reach them. rp2040js's SPI and I²C masters become their
  pins' waveforms, as an AVR's SPI and TWI do: a frame the program writes is SCK's and MOSI's at the SPI's rate
  (clk_peri / (CPSDVSR (1 + SCR))) and mode, MSB first, its 4 to 16 bits; MISO is read at each sampling edge from the
  levels the cable gave it, the frame given back to the program at its end (MicroPython's DMA for a long transfer too).
  Each I²C step (a START, a repeated START, an address, a byte written or read, a STOP) is SCL's and SDA's waveforms at the
  rate of its SCL counts (clk_sys / (HCNT + LCNT)), each line pulled low or released to the cable's pull-up; SDA is read
  in the middle of SCL high. The chip select is the program's own pin (CSn is not driven, as MicroPython and
  CircuitPython leave it). MicroPython's `I2C.scan()` probes with its own bit-banged I²C on the pins as GPIOs, as on
  the board. An I²C cable's pull-ups hold the Pico's SCL and SDA at 1 while nothing drives them (CircuitPython's
  `busio.I2C` refuses a bus with none). The adapter mends three of rp2040js's: its SPI's modes 2 and 3 swapped, its
  master bit read in SSPCR0 (MS is SSPCR1's; a master's lines are driven while it is disabled, as the PL022's output
  enables follow MS alone), and an I²C's abort that leaves TX_EMPTY clear (the Pico SDK waits for it: a NACKed address
  timed out, ETIMEDOUT, where the board says EIO). The masters only, Motorola's SPI format only, one I²C master and no
  clock stretching.
- **Its ADC's inputs** (GP26..GP28) read their circuit's voltage (#9268, the analog/digital boundary), else their pins'
  levels, 0 V or 3.3 V; its temperature
  sensor 27 °C. A floating input reads its pull-up (rp2040js's input stays low otherwise).
- **What it does not model yet:** the second core (`_thread`), SPI's and I²C's peripheral modes, and the file system kept
  between runs.

#### CircuitPython (#5697)

A Pico's **firmware** (`runtime`, its Properties' Firmware, MCP `edit_circuit`'s `set` of its part) is MicroPython (the default, not
written) or `circuitpython`: Adafruit's CircuitPython (11.0.1, MIT), pinned and downloaded as MicroPython's is (its
`.uf2` in `RP2040_FILES`; both followed by the Pins workflow, `PINNED`: their tags and SHA-256).

- **Its program is code.py on its CIRCUITPY drive** (`core/circuitpython-drive.js`, `core/fat-image.js`): Silinx makes the
  FAT12 drive CircuitPython's Pico build mounts from its flash (1 MB at 0x100000, after its 1020 KB of firmware and 4 KB of
  NVM) with the device's program as `code.py` and its folder's other files at their places (`lib/x.py`, `settings.toml`),
  read by `systemInputs`'s `nodeFiles`. It adds what makes the run start at once, as on a board already connected:
  `CIRCUITPY_SAFE_MODE_DELAY = 0` in `settings.toml` (no second's wait for the reset button), the `boot_out.txt` the
  firmware writes (else it waits a second before writing it: `bootOut` in `RP2040_FILES`, its version, board, architecture (`armv6m`, the Pico 2's
  `armv7emsp`: CircuitPython 11's native `.mpy` files, #11271) and the UID rp2040js's flash gives), and a `boot.py` that sets the first run to `silinx_wait.py`, which waits for the USB serial
  port's host and reloads (CircuitPython drops what is printed before its host sets DTR). `code.py` then starts about
  280 ms into the bench's time; where its variables are recorded (Simulate Bench, a bench graded whole), a program that has
  some starts about 50 ms later on the Pico and 30 ms on the Pico 2, the module that records them imported first (#11525).
- **rp2040js for it:** its USB host sets DTR with a request to the CDC interface (TinyUSB takes no class request to the
  device: MicroPython does not wait for DTR, CircuitPython does); the BOOTSEL button reads released (the flash's chip
  select high); a UART's TX pin idles high once the UART is on. The drive's writes are lost (rp2040js models no flash
  writes): a program that writes files is not modelled.
- **Its console** (`<id>.repl`, "CircuitPython REPL (USB)") is its serial output from `code.py output:` on, its status
  bar's escapes taken out; then "Code done running." and, at a key, its REPL. A traceback is its error.
- **Its modules taught** run on the device's pins and cables, each tested against the simulation
  (`test/system-sim-circuitpython.test.js`): `board`, `digitalio` (pulls too), `analogio.AnalogIn` (its circuit's voltage, else 0 V or 3.3 V),
  `pwmio.PWMOut`, `time`, `busio.UART`; `busio.SPI` and `busio.I2C` on its SPI and I²C cables, as MicroPython's (#9095:
  `test/system-rp2040-buses.test.js`; an absent I²C address is ENODEV, "No such device", as CircuitPython says it).
- **A real Pico** (its **Program**, MCP `program_board`, `server/circuitpy-copy.js`): the local server copies the program as
  `code.py` and its folder's other `.py` files to the CIRCUITPY drive mounted (macOS `/Volumes`, Linux's media folders,
  Windows' drives; told by its `boot_out.txt`); CircuitPython runs it again. None mounted, or the browser edition: the
  console says how to copy them by hand.
- **The example `uart-fpga-pico`** is `uart-avr`'s bench with a Pico on CircuitPython in the Arduino's place.

#### C on the Pico (#9231)

A Pico's or a Pico W's program may be C instead of MicroPython (`lang: 'c'`: its Properties' Base language, MCP `edit_circuit`'s
`set` of its part; the language a new Pico takes, Settings ▸ Device Languages' MicroPython boards' one, MCP
`set_device_languages`'s `python: 'c'`). MicroPython stays the default. Its board's `langs` are `micropython` and `c`,
its `firmwares` `py` and `hex`, its `build` `rp2040` (`core/boards-mcu.js`).

- **Its program** is its folder's C (`.c`, `.h`, `.s`, `.S`: `core/source-types.js`), its firmware the Intel HEX its
  Build makes, `<id>/build/<id>.hex` (`nodeRp2040`, `core/bench-plan.js`), or a `.hex` of its folder given. Check Bench
  refuses a `.py` firmware for a C Pico and a `.hex` for a MicroPython one. Its language changed in its Properties takes
  off a firmware of the other language, and its Python firmware with C (`core/bench-node.js`); Change… keeps it on a Pico W
  and refuses the boards that take no C. New Project makes it in C when that is the default (its Python firmware's row
  hidden, as an Arduino has none; the MCP's `runtime` wins). New Project's starter in C (`picoCStarter`,
  `core/processor-starters.js`) blinks its LED (GP25; the Pico W's, on its wireless chip, an LED on GP15) every half second and
  prints a hello on UART0.
- **Its build** (`core/rp2040-compile.js`, `core/rp2040-device-build.js`; the local server's `server/rp2040-device-build.js`,
  the browser's flow worker the same) is clang and lld in WebAssembly (`@silinx/clang-arm`, its `thumb/v6-m/nofp`
  multilib: picolibc, compiler-rt), as an STM32's in the browser (`core/stm32-clang.js`), for the Cortex-M0+
  (`-mcpu=cortex-m0plus`). Silinx gives the files the Pico SDK's runtime would: boot2 (`core/rp2040-boot2.js`: the flash
  read in place by the 03h command, 256 bytes, its last 4 its CRC-32/MPEG-2, which the bootrom checks), the vector table
  after it at 0x10000100, the startup and `SystemInit` (`clk_sys` and `clk_peri` 125 MHz from the 12 MHz crystal by
  PLL_SYS, the timer counting microseconds), the linker script (2 MB of flash, 264 KB of SRAM), `rp2040.h` (the
  registers) and `pico.h` (`core/rp2040-header.js`: the Pico SDK's names for the GPIOs, `sleep_ms`, `time_us_64`, the
  UARTs, `stdio_init_all`, `printf` on UART0 at 115200 baud; `uart_putc` and `uart_puts` send what they are given, `printf`
  a line feed as CR LF, as the SDK's defaults). A `startup.c` or `startup.s` of the program replaces Silinx's,
  a `.ld` its linker script. Its ELF is checked (its segments in the flash, boot2 first with its CRC) and its image made
  a `.uf2` (`core/rp2040-uf2.js`: 256-byte pages, the RP2040's family 0xE48BFF56, no page missing in a 4 KB sector
  before the image's last one, as elf2uf2 writes it) as its RPI-RP2 drive takes it: the Build writes the `.hex`
  alone, and takes away the `.uf2` Program made of the build before. Its
  memory report is the flash's 2 MB and the SRAM, no file system.
- **Its Program** (its row's, Program All, the MCP's `program_board`) gives its `.uf2`; Silinx does not write it on the board.
  The firmware is built first when it is not, or out of date, then its `.hex` is checked as its ELF is (the flash, boot2 and
  its CRC: `rp2040HexUf2`, `core/rp2040-compile.js`) and made a `.uf2`. No board needs to be connected. The local server writes
  it in the folder's `build/`, named as the `.hex` (`<id>/build/<id>.uf2`; of a `pico/mine.hex`, `pico/build/mine.uf2`), never
  beside a `.hex` outside it, whose `.uf2` is the user's (#10453), and the page downloads it; the browser edition makes it in the page and
  downloads it, the project getting no file. The console says how to put it on the board (`uf2Lines`,
  `core/bench-program.js`: BOOTSEL held while the USB cable is plugged in, the file copied to the RPI-RP2 drive) and that it
  takes the place of the board's MicroPython or CircuitPython. Its outcome is `given`, neither programmed nor failed: the
  summary says it is not written on its board, the count line ends with `1 given as a .uf2 (pico)`, and `program_board`
  has it in `data.given` (`device`, `file`).
- **Its run on the bench** (`core/bench-sim-rp2040-c.js`: Try it, Simulate Bench, a bench of several devices, the MCP's
  `try_it` and `simulate`) is rp2040js with its `.hex` in the flash, from boot2, as the bootrom enters it; its firmware is
  built first when it is not, or out of date. Only the bootrom is read, no Python firmware. The `.hex` is checked as
  Program checks it. Its pins, UARTs, SPI and I²C masters and ADC are the MicroPython Pico's; an instruction's cycles are
  `clk_sys`'s as the program sets it (125 MHz by Silinx's `SystemInit`); a
  program that stops `clk_sys` keeps its last frequency here, where the board stops. A UART's TX FIFO fills (32 bytes, 1 without
  FIFOs): a program that waits for room or for the last bit waits as on the board, its TX interrupt is raised at half the
  FIFO, and a byte written with it full is lost, a warning once a UART. It has **no USB serial port**, so no console of its
  own: its `printf` is on UART0 (GP0, GP1, 115200 baud), read by a terminal or a device a cable joins there. A Pico W's
  C has no Wi-Fi: Check Bench and the run refuse its MQTT link, with the reason.
- **Its busy waits** (#10395, `core/bench-sim-rp2040-wait.js`): a loop that only looks at the timer (`sleep_ms`), at a pin,
  at a variable an interrupt changes or at a UART's or the ADC's flag is not run turn by turn, but passed to its end or to
  the next event (an interrupt, an input, a byte that comes or leaves), with the state and the times its turns would give, at any
  `clk_sys`. A delay that divides the time in its loop (`time_us_64() / 1000` compared) is no such wait: its turns are run,
  all of them or most. With source lines to debug, or its variables or registers in the waves, every instruction is run. The
  ESP32-C3's are passed in the same way, by what both share (`packages/silinx-riscv/src/busy-wait.js`).
- **Its debugger** is an STM32's (Debugging, below: `core/stm32-debug.js`, its Build's ELF beside its `.hex`): the
  breakpoint gutter on its `.c`, the steps, Pause, its call stack with the interrupts' handlers, its registers and its
  SRAM; its globals of up to 4 bytes and its registers in the waves; the MCP's `simulate` the same. A line that calls one
  of `pico.h`'s small functions (`gpio_put`, `sleep_ms`) takes a breakpoint of its own. A stop costs the program no time.
- **SysTick** is the Cortex-M0+'s (`core/rp2040-systick.js`, in place of rp2040js's; MicroPython's and CircuitPython's
  engines have it too, #9600): it loads its reload at the clock after its current value is 0, so each interrupt, the first
  one too, comes reload + 1 cycles after the last or after it is enabled; a write to its current value clears it and
  COUNTFLAG with no interrupt; a new reload is taken when it is next loaded, 0 stopping it; disabled, it keeps its value.
  It counts `clk_sys`'s cycles whatever its CLKSOURCE says, where the board's reference is the watchdog's 1 µs tick. It
  wakes a WFI in a C program (rp2040js alone wakes the core for its other interrupts only).
- **Not yet** (#9231's next phases): Try it of one routine of its assembly (the editor of its `.s` has no Try it button, the MCP's `try_it` says so), its `.uf2` written on the RPI-RP2 drive by Silinx, a drawing's C (a drawing or a Library module it lists: "not made yet"), the Pico 2's RP2350 in C, the Pico SDK's other blocks (PWM, ADC, SPI, I²C).

### The ESP32

An ESP32 DevKitC (`board: 'esp32-devkitc'`, #5495, `core/bench-sim-esp32.js`) is a microcontroller device in MicroPython,
**behavioural and said so**: no Xtensa instruction is emulated.

- **Its engine** is MicroPython's WebAssembly port (MIT, npm's `@micropython/micropython-webassembly-pyscript`, its
  `settrace` build), with a `machine` (Pin, UART) and a `time` of Silinx's (`core/esp32-python.js`) put into its
  `sys.modules`. Each line of the program takes 1 µs, charged at its start (`sys.settrace`), and so does each
  line of the device's own modules (#10772), a `while` loop's each check of its condition; a sleep takes its time: the
  device's time is the program's, never the wall clock. MicroPython's own modules and Silinx's take none. Its folder's
  other files (its modules, `lib/` too, its data) are written on its MicroPython's file system before the program, in no
  time (#6098). A breakpoint, a step and a watched variable are the program's, never a module's.
- **One contract, two back ends** (Pedro's decision): the device is in lockstep with the scheduler, `advanceTo(t)` running
  the program until its time reaches t. The **Worker + Atomics** back end is built: the engine (`core/esp32-engine.js`)
  runs in a Worker of its own and blocks on a SharedArrayBuffer (`core/esp32-link.js`) between windows; the device blocks
  until the engine reached t. Each command is taken once, by its number: a wake-up that comes late, on a loaded machine,
  is no new command (#9525). A browser starts a Worker only while its creator is free, so the Workers are made before
  the run (`prepareEsp32`). It needs the page cross-origin isolated (#5648); a page that is not says why in the console.
  In Node (the MCP server, the tests) a `worker_threads` Worker (`server/esp32-spawn.js`). In the browser edition
  (#8559) the bench's Web Worker is a Blob's, whose address resolves no path: the ESP32's Worker is started from its
  embedded text (`SILINX_ESP32_WORKER_SRC`, in the bench worker's bundle; a Zynq PS's the same way,
  `SILINX_ZYNQ_PS_WORKER_SRC`), and its MicroPython (the WebAssembly port's settrace build) is published with the site's
  assets (`assets/vendor/micropython-wasm/<version>/`), the page giving the bench's Worker its address
  (`core/worker-assets.js`); with the local server, its `/vendor/micropython-wasm/`. The **JSPI** back end (#5658,
  `esp32JspiEngine`) runs on the scheduler's own thread (the bench's Web Worker), with no SharedArrayBuffer: Silinx's
  own MicroPython build (`scripts/micropython-wasm/`: v1.29.0's webassembly port with `sys.settrace`, WebAssembly's
  exceptions and JSPI, its module `silinx_jspi`, whose `wait()` suspends the program until the next command), built by
  the workflow `micropython-wasm.yml` and published as the release `micropython-wasm-v1.29.0-2` of Silinx's repository;
  the local server downloads it once, checks its SHA-256 and serves it (`server/micropython-jspi.js`,
  `/vendor/micropython-jspi/`). Its device's `advanceTo` is a promise (`async`), so the scheduler runs such a bench with
  `runAsync` (the same windows, the same run), and so do the bench's Web Worker (`core/bench-host.js`) and the MCP's
  `simulate`. The back end is picked by feature detection (`esp32Backend`: `WebAssembly.Suspending` and `promising`;
  today's Chrome, Edge, Firefox and Safari have them; Node from its V8 with JSPI on), else the Worker; the page's
  address forces one (`?esp32=worker`, `?esp32=jspi`: a diagnosis), and the console says which runs (`ESP32 <id>:
  MicroPython on this thread (JSPI)` or `in a Worker (Atomics)`). A UI test runs one bench on both and compares their
  runs: the same bytes at the same times, the same consoles.
- **Its program** is a `.py` of its folder; what it prints is its console, a terminal of its own (`<id>.repl`); once the
  program ended, a line typed there runs. A traceback is its error, with the program's own lines.
- **Its pins** are the DevKitC's GPIOs at 3.3 V (34 to 39 inputs only); a UART's TX is its frames at the program's baud,
  its RX sampled back into bytes (UART(2) on GPIO17 / GPIO16 by default).
- **A pin is one object** (#10473), as in MicroPython's ports, on every board whose MicroPython is behavioural (the ESP32s,
  the ESP8266s, the Pico 2 and the Nano 33 BLE Rev2): `Pin(5)` gives the same object at each call, by its number, by a name
  of the board or by the pin itself, so `Pin(5) is Pin(5)`; a call with a mode sets it again. Printed, it is as its port
  prints it (v1.29.0: `Pin(5, mode=Pin.OUT)` an ESP32's, `Pin(5)` an ESP8266's, `Pin(GPIO5, mode=OUT)` a Pico 2's,
  `Pin(5, mode=OUT, pull=PULL_DISABLED)` the Nano 33 BLE's), with the mode and the pull the program gave it by `Pin`: what a
  UART, a PWM or a bus makes of a pin, and the pulls an ESP32 has at its reset, are not in it. A class the program makes of
  `Pin` gives an object at each call.
- **Its machine** (#5495) has, besides Pin and UART: **Timer** (periodic or one-shot, `period`, `freq`, `tick_hz`): its
  callback runs between two lines of the program once its time has come, or during a sleep at its time; **PWM** (1 Hz to
  40 MHz, `duty`, `duty_u16`, `duty_ns`): its pin's edges at its period and duty, a new duty from its time; **ADC**
  (its ADC pins, `read_u16`, `read`, `read_uv`, `atten`, `width`): its circuit's voltage as a share of its attenuation's full scale (#9268), else its pin's logic level, 0 or full scale; **SPI** (SPI(1)
  and SPI(2) on their default pins, or SoftSPI on any) and **I2C** (I2C(0) and I2C(1), or SoftI2C), masters: each step
  (an SPI transfer, an I²C START, byte or STOP) becomes its pins' waveforms (`core/esp32-buses.js`), as the AVR's
  (open drain on I²C, pulled up), and the program waits for its end; what it reads (MISO's bits, an ACK, a byte) is read
  by the device from the levels the other end gave at each sampling edge, so an FPGA peripheral answers it as it answers the
  Arduino's (`writeto`, `readfrom`, `readfrom_mem`, `scan`; an address no one acknowledges raises `OSError` ENODEV).
  Its interfaces on the bench are its board's buses (SPI1, SPI2, I2C0, I2C1: **+ SPI** and **+ I²C** add the next one). The
  device asks its engine for nothing while its program sleeps or waits for a bus step past the window, or has ended
  with nothing typed: a fine SPI or I²C window costs no round trip.
- **Its console read by its program:** `input()`, and `sys.stdin` a character or a line at a time (`read`, `readline`),
  with `select.poll`, as the RP2 port's, on every ESP32 board, its MQTT interface there or not (#9643).
- **Its network** (#9038, Pedro's decision on #8961): the DevKitC, the ESP32 DevKit V1, the ESP32-C3, the ESP32-S3, the XIAO ESP32C3, the XIAO ESP32S3, the ESP32-C3 SuperMini, the Arduino Nano ESP32, the D1 mini and the NodeMCU each have a network, as
  the Pico W has: placed on the bench, a board has its MQTT interface, which an MQTT cable joins to the bench's MQTT
  broker. Its MicroPython then gets Silinx's `network` and `umqtt.simple` (the Pico W's, `core/micropython-net.js`) in
  its `sys.modules` before its program; its messages are frames on its console, taken off it onto its cable, the broker's typed back to it.
  The same program runs on the real board with MicroPython's own `network` and `umqtt.simple`. With no MQTT interface
  it has neither module.
- **Its asyncio** (#9743, `core/micropython-asyncio.js`): MicroPython's own (`create_task`, `run`, `sleep`, `sleep_ms`,
  `gather`, `wait_for`, `wait_for_ms`, `Event`, `Lock`, `ThreadSafeFlag`, `Loop`; `uasyncio` too), its loop waiting on the
  node's virtual time, a Timer's callback in it; the loop's own lines take no time. Its streams are not there.
- **Its input-only pins** (#9746): the ESP32's GPIO34 to GPIO39 refuse a mode with an output (`Pin.OUT`,
  `Pin.OPEN_DRAIN`), `ValueError: pin can only be input`, as MicroPython does; the ESP32-C3 and the ESP32-S3 have none.
- **What it does not have says so** (#9745): a documented call that is not simulated raises a `NotImplementedError` with
  its name (`machine.RTC: not simulated in Silinx's behavioural ESP32`): `Pin.irq`; `UART`'s `deinit`, `flush`, `txdone`,
  `sendbreak`, `irq`; `Timer.value`; `machine`'s RTC, WDT, Signal, TouchPad, DAC, I2S, SDCard, sleep and reset-cause
  functions, `time_pulse_us`, `mem32`…; `time`'s `gmtime`, `localtime`, `mktime`; asyncio's streams. The ImportError of a
  module the board's firmware has (`onewire`, `dht`, `neopixel`, `esp32`…: `core/micropython-missing.js`) that ends its
  program is followed by a line that says that the board has it and the node does not; a module of that name in the
  device's folder is imported. The Pico 2 when behavioural and the micro:bit say theirs the same way.
- **Not modelled:** interrupts (Pin.irq), SPI and I²C peripheral modes, Wi-Fi but
  through the bench's network cables (#5500), the real firmware (Espressif's QEMU on the server, phase 5). The
  browser edition runs it too, its Worker and MicroPython's WebAssembly from its own assets (`web/js/esp32-worker.js`,
  `core/worker-assets.js`, #8559).
- **Its drawing** (`web/js/emulator-esp32.js`, #5495): Espressif's DevKitC V4 seen from above, its module and antenna,
  its micro-USB socket, its EN and BOOT buttons, its two headers with each pin's silkscreen name; the bench's Try it
  shows each GPIO's level on it, and the circuit editor draws its part (`esp32-devkitc`) with it.
- **The ESP32-C3 and ESP32-S3** (#6645): Espressif's ESP32-C3-DevKitM-1 (`esp32-c3-devkitm`, RISC-V, its device
  `esp32c3`) and ESP32-S3-DevKitC-1 (`esp32-s3-devkitc`, Xtensa LX7, `esp32s3`) are the same device on another chip. A
  board's `chip` (`core/esp32-chips.js`) is what MicroPython v1.29.0's esp32 port gives a program on it, and the device's
  `machine` checks and defaults as it does: the GPIOs Pin() takes (the C3's 0 to 13, 20 and 21, its GPIO18 and 19 its
  USB Serial/JTAG's; the S3's 0 to 21 and 33 to 48), the ADC's pins (the C3's GPIO0…5, the S3's GPIO1…20), SPI(1) (and
  the S3's SPI(2)), I2C(0) (and the S3's I2C(1)), UART(1) (and the S3's UART(2)) on their default pins, `machine.freq()`
  160 MHz. Their buses on the bench are their chip's defaults (the C3's UART1 on GPIO10 / GPIO9, SPI1, I2C0; the S3's UART2
  on GPIO17 / GPIO16, SPI1, SPI2, I2C0). Their drawings (`web/js/emulator-esp32-devkit.js`) are their dimension
  drawings': J1 and J3 0.9 inch apart, their module (the C3's antenna past its end), their USB sockets (the S3's two),
  BOOT and RST, their RGB LED (a WS2812 on GPIO8 or GPIO38, drawn, not lit: MicroPython's neopixel is not modelled).
  The S3 is modelled with a WROOM-1 of 8 MB flash and no octal PSRAM (N8, N8R2): on an N16R8 its GPIO35…37 are the
  module's. Their examples (#6645) are the DevKitC's six, made by `scripts/esp32-examples.mjs`: the
  S3's on the DevKitC's shield wired to 22 of its GPIOs (blinky-esp32s3 …), the C3's on a smaller shield (blinky-esp32c3
  …): its header has 11 GPIOs free of its UART0's REPL, so its LEDs and its LCD are on two 74HC595s in a chain (SER,
  SRCLK, RCLK), its buttons and switches on the other eight. Each board offers its own examples (`examplesFit`).
- **The ESP32 DevKit V1** (#10123, `esp32-devkit-v1`, its device `devkitv1`): DOIT's board of 30 pins, the DevKitC's
  ESP32-WROOM-32 on two rows of 15, in MicroPython alone, its buses and its clock the DevKitC's.
  - **Its pins**, from DOIT's schematic: VIN, GND, GPIO13, 12, 14, 27, 26, 25, 33, 32, 35, 34, 39, 36 and EN (J1, from pin 1); 3V3,
    GND, GPIO15, 2, 4, 16, 17, 5, 18, 19, 21, 3, 1, 22 and 23 (J2). GPIO0 is on no pin, only on its BOOT button. The schematic's
    title block reads "ESP12E", its template's name, not the board's.
  - **Its names:** the board drawn has its silkscreen's (D23, VP for GPIO36, VN for GPIO39, RX2 for GPIO16, TX2 for GPIO17, RX0 for
    GPIO3, TX0 for GPIO1); a program gives the GPIO's number, as its MicroPython, the generic build, has no names for its pins.
  - **Its LED** is GPIO2's, on at 1, live on the bench, lit blue as the real one; its starter blinks it.
  - **Its size and its parts' places** are measured on a photograph of one board, its maker's drawing not found: 51.3 x 28.1 mm,
    its rows 25.4 mm (1 inch) apart. Some copies have their rows 22.86 mm apart: they are not this one.
  - **Its drawing** (`web/js/emulator-devkit-v1.js`) is loaded when one is first drawn. **Its examples** are on the ESP32-C3's
    small shield (blinky-devkitv1 …), D2 left free.
  - **Show inside** draws its module, each pad wired as the schematic: its headers, its LED, its two buttons, its CP2102, its
    regulator.
  - **Not simulated:** its EN and BOOT buttons and EN, its pull-ups on GPIO5 and TX0 and its pull-down on GPIO2, its power LED,
    its antenna. Its pins are at 3.3 V, none 5 V tolerant, and do what the DevKitC's do, by the same module's tables
    (`core/board-functions.js`, `core/board-description.js`). Not tried on a real board.
- **The XIAO ESP32C3** (#10123, `xiao-esp32c3`, its device `xiaoc3`): Seeed Studio's, an ESP32-C3 on a board of 21 by
  17.8 mm, in MicroPython or C as the ESP32-C3-DevKitM-1.
  - **Its pads**, from Seeed's wiki (its pin map and pinout picture): D0 GPIO2, D1 GPIO3, D2 GPIO4, D3 GPIO5, D4 GPIO6,
    D5 GPIO7, D6 GPIO21, D7 GPIO20, D8 GPIO8, D9 GPIO9, D10 GPIO10, with 5V, GND and 3V3, in two rows 0.6 inch apart. The
    device's pins are the GPIOs; the drawing and the part's details give the board's names too.
  - **A pin by its name** (`micropython` in the board's row, `core/boards-mcu.js`): MicroPython v1.29.0 has a build of its own for the board,
    so its program takes `Pin('D0')`, `Pin.board.D0`, A0 to A2 and BOOT, wherever a pin is given; a name the board has not
    is `ValueError: invalid pin`. The boards with no such build take numbers only, as theirs do.
  - **Its buses' default pins** are that build's, not its chip's: SPI(1) on GPIO8, GPIO10 and GPIO9, I2C(0) on GPIO7 and
    GPIO6. Its console is its USB's, so UART(0), on D6 and D7, is the program's, as UART(1) is.
  - **Its C** (#9232, below) is its chip's, but its console: its USB socket is the chip's own USB, with no bridge to UART0, and
    the C library's `printf` is on UART0, so it goes out on D6 (GPIO21) at 115200 baud and D7 (GPIO20) is read. It has no terminal
    `<id>.usb` (no `cConsole` in its row): its UART0 is an interface, cabled to a Terminal to show it. An exercise in C on it
    is graded on its pins. A pin is its GPIO's number; the board's names are MicroPython's.
  - **Its LED:** it has none of its own, so its starter program, in either language, blinks one wired to D10, as Seeed's
    first example does.
  - **Its drawing** (`web/js/emulator-xiao.js`, loaded when one is first drawn): the board from above, its pads' names,
    printed under the real one, beside them.
  - **Its examples** are the ESP32-C3's six on the same small shield, wired to its 11 pads (blinky-xiaoc3 …).
  - **Its fidelity notes** (`MCU_BOARD_FIDELITY`, `core/bench-kinds.js`) are its chip's and its own: its buttons, its charge
    LED and battery, its antenna and the pads under it are not simulated. Not tried on a real board.
  - **Show inside** draws its bare ESP32-C3FH4 (QFN32), its pins the data sheet's (v2.5, table 2-1), each wired as Seeed's
    schematic v1.3 has it: to its pad, the antenna, the RESET and BOOT buttons, the USB socket, the 3V3. The shield hides the
    chip and no document says how it is turned: it is drawn with its USB pins towards the socket.
  - **Its levels:** its pads are the chip's own pins, at 3.3 V, none 5 V tolerant (an input takes VDD + 0.3 V at most: the
    data sheet's table 5-4), so Check Bench warns of a 5 V output on one.
- **The XIAO ESP32S3** (#10123, `xiao-esp32s3`, its device `xiaos3`): the same board with an ESP32-S3R8, in
  MicroPython alone, as the XIAO ESP32C3 in it but for:
  - **Its pads:** D0 GPIO1, D1 GPIO2, D2 GPIO3, D3 GPIO4, D4 GPIO5, D5 GPIO6, D6 GPIO43, D7 GPIO44, D8 GPIO7, D9 GPIO8,
    D10 GPIO9, from Seeed's wiki and its schematic v1.4.
  - **Its MicroPython**, v1.29.0's build for it: 240 MHz; SPI(1) on GPIO7, GPIO9 and GPIO8, I2C(0) on GPIO6 and GPIO5;
    the names D0 to D19 (D11 to D19 the S3 Plus's pads), A0 to A3, LED and BOOT; GPIO33 to GPIO37, its PSRAM's, no pins.
  - **Its LED**, on GPIO21 and on no pad, lit at 0: its starter program blinks it, and the board drawn shows it live.
  - **Its examples** are on the same small shield (blinky-xiaos3 …).
  - **Not simulated:** its PSRAM and its expansion connector (the Sense board's camera, microphone and microSD card),
    besides what the XIAO ESP32C3's notes say. Not tried on a real board.
  - **Show inside** draws its bare chip (QFN56, Espressif's ESP32-S3 data sheet v2.2, table 2-1), wired as Seeed's
    schematic, its flash and its expansion connector's wires left out. None of its pads is 5 V tolerant (table 5-4).
- **The ESP32-C3 SuperMini** (#10123, `esp32c3-supermini`, its device `supermini`): Nologo Tech's, an ESP32-C3FN4 on a board of
  22.52 by 18 mm, in MicroPython or C as the ESP32-C3-DevKitM-1. Boards sold by the same name by others may differ.
  - **Its pads**, from Nologo's pin map, schematic and dimension drawing: 5, 6, 7, 8, 9, 10, 20 and 21 (its header H1), 5V, G,
    3.3, 4, 3, 2, 1 and 0 (H2), each its GPIO's number, in two rows 0.6 inch apart.
  - **Its MicroPython** is the generic build for its chip, which has no names for its pins; its buses' default pins are the
    ESP32-C3-DevKitM-1's: SPI(1) on GPIO6, GPIO7 and GPIO2, I2C(0) on GPIO9 and GPIO8 (Nologo's pin map prints its SPI on
    GPIO4 to GPIO7: a program gives those pins). The real build's console is on UART0 (GPIO21 and GPIO20) besides its USB.
  - **Its C** is as the XIAO ESP32C3's: its USB socket is the chip's own, its `printf` goes out on GPIO21, no `<id>.usb`.
  - **Its LED** is GPIO8's, from 3.3 V (on at 0, as its schematic has it), live on the bench; its starter blinks it. Its pull-ups on
    GPIO2, GPIO8 and GPIO9 (10 kΩ) are not in the circuit.
  - **Its drawing** (`web/js/emulator-supermini.js`, loaded when one is first drawn), its examples on the ESP32-C3's shield
    (blinky-supermini …, its LED's GPIO8 left free), and Show inside, its ESP32-C3FN4's pins wired as its schematic.
  - **Not simulated:** its BOOT and RST buttons, its power LED, its antenna. Its pads are at 3.3 V, none 5 V tolerant. Not tried
    on a real board.
- **The Arduino Nano ESP32** (#10123, `nano-esp32`, its device `nanoesp32`; Arduino's ABX00083): a u-blox NORA-W106-10B, its
  ESP32-S3, on the Nano's shape and pins, in MicroPython alone. Its Board Type is ESP32's, not Arduino's: Silinx runs no Arduino
  sketch on an ESP32.
  - **Its pins** are its GPIOs in a project's files, as every ESP32's: D0 GPIO44, D1 GPIO43, D2 GPIO5, D3 GPIO6, D4 GPIO7, D5
    GPIO8, D6 GPIO9, D7 GPIO10, D8 GPIO17, D9 GPIO18, D10 GPIO21, D11 GPIO38, D12 GPIO47, D13 GPIO48, A0 to A3 GPIO1 to GPIO4, A4
    to A7 GPIO11 to GPIO14, B0 GPIO46, B1 GPIO0 (its data sheet, sections 12.1 and 12.2, and its schematic V0.3, whose numbering
    of the header JP2 is taken). The board drawn has Arduino's names.
  - **Its two numberings:** in MicroPython a number is the GPIO's, `Pin(5)` is D2; `Pin('D2')` is the same pin. That D2 is 2 is
    the Arduino core's alone.
  - **Its MicroPython**, v1.29.0's build for it: 240 MHz; SPI(1) on D13, D11 and D12, SPI(2) on GPIO18, GPIO10 and GPIO17, I2C(0) on
    A5 and A4, I2C(1) on GPIO8 and GPIO9; its names D0 to D13, D17 to D24, A0 to A7, LED_BUILTIN, LED_RED, LED_GREEN, LED_BLUE and the
    buses'; GPIO33 to GPIO37, its PSRAM's, no pins. Its console is its USB's alone: UART(0), on D1 and D0, is the program's.
  - **Its LED** is D13's (GPIO48, on at 1), live on the bench; its starter blinks it. Its RGB LED (GPIO46, GPIO0 and GPIO45, on at 0)
    is not live.
  - **Its drawing** (`web/js/emulator-nano-esp32.js`, loaded when one is first drawn) has its pins' names beside its pads; the real
    board has them printed underneath. Its size is its data sheet's (43.18 by 17.78 mm, its rows 0.6 inch apart). **Its examples**
    are the Nano 33 BLE's shield's (blinky-nanoesp32 …), D13 left free.
  - **Show inside** draws its module, its pads on the sides nearest what they are wired to, as Arduino's schematic: its headers, its
    LEDs, its reset button, its USB, its crystal and its flash.
  - **Not simulated:** its PSRAM, its reset button and RST, VIN, its antenna. Its pins are at 3.3 V, none 5 V tolerant (its data
    sheet, section 11.2). Not tried on a real board.
- **The ESP8266** (#10123, on the ESP32's node, `port` `esp8266`): in MicroPython alone, behavioural; no C and no Arduino
  sketches. Its maker marks it as not recommended for new designs, which the guide says. Its `machine`
  (`core/esp8266-python.js`) is MicroPython v1.29.0's esp8266 port's:
  - **Pin:** GPIO0 to GPIO5, GPIO9, GPIO10 and GPIO12 to GPIO16; no names, no `PULL_DOWN`; GPIO16 takes no pull.
  - **PWM:** one frequency for every pin, 500 Hz at first, 1 to 1000 Hz (another is the nearest); duty 0 to 1023; not on
    GPIO1, GPIO3, GPIO9, GPIO10 and GPIO16.
  - **ADC(0)** alone, 0 to 1024; `ADC(1)`, the supply's voltage, is not simulated and says so.
  - **UART(0)** on GPIO1 and GPIO3 or GPIO15 and GPIO13; **UART(1)** sends only, on GPIO2. The console is on no pin here (on
    the board it is on TX and RX); `os.dupterm(None, 1)`, which gives it up there, does nothing.
  - **SPI(1)** on GPIO14, GPIO13 and GPIO12; **I2C** in software, on any pins. `freq()`: 80 or 160 MHz.
  - **The pins it starts by:** the chip runs its program only if GPIO0 and GPIO2 are 1 and GPIO15 is 0 as it starts. The
    circuit's check (the bench editor's, the MCP's `edit_circuit`) warns of a circuit that
    holds one the other way, by a rail, a pull-up or pull-down, or a resistor to a rail
    (`core/circuit-check.js`); not of a button, which holds it only while it is pressed.
- **The LOLIN D1 mini** (#10123, `d1-mini`, its device `d1mini`): WEMOS's V4.0.0, its pins named by the GPIO numbers of its
  silkscreen. Its LED, on GPIO2, is lit at 0; its A0 takes 0 to 3.2 V. Its examples' shield has the buttons and switches on
  a 74HC165 too, since it has few pins free. Its RST button and its I²C connector are not simulated. Not tried on a real
  board. From WEMOS's documents of the V4.0.0:
  - **Its size** (the dimension drawing): 34.3 x 25.4 mm, its rows 22.86 mm (0.9 inch) apart.
  - **Its wiring** (the schematic): GPIO2 to the blue LED, whose other end is the 3.3 V supply; A0 through 220 kΩ and 100 kΩ to the
    chip's TOUT; 12 kΩ pull-ups on GPIO0, GPIO2, RST and the chip's enable, a 12 kΩ pull-down on GPIO15.
  - **Show inside** draws its bare ESP8266EX (QFN32, its pins the data sheet's table 2-1), wired as that schematic, with its flash,
    its crystal and its CH340C. No document says which way round the flash and the CH340C lie.
  - **None of its pins is 5 V tolerant:** an input's highest level is 3.6 V (Espressif's ESP8266EX data sheet, table 5-1).
- **The NodeMCU DevKit v1.0** (#10123, `nodemcu-v1`, its device `nodemcu`): the D1 mini's ESP8266, buses, A0 and start. Its
  silkscreen's D0 to D8 are GPIO16, 5, 4, 0, 2, 14, 12, 13 and 15; a program names a pin by its GPIO's number. Its LED is its
  module's, on GPIO2, lit at 0. Its second LED (GPIO16), its buttons, its RST and EN pins and its flash's pins (SD0 to SD3, CMD,
  CLK) are not simulated. Its examples are the D1 mini's, on its own pins' places. Not tried on a real board. From its
  project's schematic of the DevKit v1.0:
  - **Its size** (sheet 8, its layout): 48.1 x 25.4 mm, its rows 0.9 inch apart, each part drawn where that sheet has it.
  - **Its wiring:** its second LED from the 3.3 V supply to GPIO16, so lit at 0 too; the D1 mini's pull-ups, pull-down and divider;
    FLASH on GPIO0 and RST on the reset, through 470 Ω.
  - **Show inside** draws its ESP-12E module (22 pins, numbered as sheet 2), wired as that schematic. The module's own LED is
    inside it, so no wire is drawn to it.
  - **None of its pins is 5 V tolerant**, as the D1 mini's; its project's instruction sheet asks for a level converter too.
- **The ESP32-C3's programs in C** (#9232). An ESP32-C3-DevKitM-1's, a XIAO ESP32C3's or an ESP32-C3 SuperMini's program may be C instead of MicroPython (`lang: 'c'`), chosen as a
  Pico's is (C on the Pico, above); MicroPython stays the default, and the ESP32 and the ESP32-S3 (Xtensa) stay in
  MicroPython. In the devices' registry the chip has a row of its own in its architecture's (`core/device-classes.js`).
  - **Its program** is its folder's `.c`, `.h`, `.s` and `.S`, its firmware the Intel HEX its Build makes,
    `<id>/build/<id>.hex` (`nodeEsp32c3`, `core/bench-plan.js`), or a `.hex` of its folder given. Check Bench refuses the
    firmware of the other language. New Project's starter in C (`core/processor-starters.js`) blinks an LED on GPIO2, the
    board's own being an addressable RGB one, and prints a hello.
  - **Its build** (`core/esp32c3-device-build.js`, the local server and the browser alike) is clang and lld for the RISC-V in
    WebAssembly (`@silinx/clang-riscv`), downloaded by the first build that needs it.
  - **Its run on the bench** (Try it, Simulate Bench, a bench of several devices, the MCP's `try_it` and `simulate`, an
    exercise's grading) is `packages/silinx-riscv` (MIT), instruction by instruction. Its console is UART0's, on the DevKitM-1 its USB
    serial port, the terminal `<id>.usb` (Emulation, below). UART1 is the interface a UART cable takes, on GPIO10 and
    GPIO9: the program gives it those pins, `uart_set_pins(uart1, 10, 9)`. Its C has no Wi-Fi: its MQTT link is refused,
    with the reason.
  - **Its debugger** is an STM32's (Debugging, below), and its functions are tried one at a time from its `.c`'s editor (Try it).
  - **Not yet:** its Program (nothing writes its C on a board), Try it of one routine of its assembly, a drawing's C.
  - **The emulator's core:** RV32IMC as Espressif's Technical Reference Manual gives the
    ESP32-C3's core (its CSRs, its traps, its vectored interrupts), and the standard's RV32IMAC. The cycles of its jumps
    and divisions are assumed (the manual gives none), a misaligned access is done, and the memory protection and the
    triggers are registers with no effect, said in the run's messages.
  - **The chip** (`Esp32c3`), from the same manual: its SRAM and RTC memory; the CPU's and the APB's clocks as the program
    sets them, 20 MHz after a reset; the interrupt matrix; the system timer; GPIO0 to GPIO21 with the GPIO matrix, the
    pulls and the interrupts; UART0 and UART1; the software resets and the watchdogs. A pin's name is the board's
    (`GPIO0`…), its level 0, 1 or floating.
  - **Its watchdogs are on after a reset**, as the chip's ROM leaves them: a program that does not turn them off is reset
    (after about a second, by the super watchdog first), said in the run's messages as an error with the watchdog's name.
  - **Its busy waits** (#10385, `packages/silinx-riscv/src/esp32c3-wait.js`): a loop that only looks at the system timer
    (`sleep_ms`), at a pin or at a UART's flag is not run turn by turn, but passed to its end or to the next event (an
    interrupt, an input, a watchdog), with the state, the times and the messages its turns would give. With a breakpoint,
    a step, or its variables or registers in the waves, every instruction is run.
  - **Behind the node contract** (`core/bench-sim-esp32c3.js`, `esp32c3Contract`): its pins inputs and outputs at 3.3 V, its
    state its inputs replayed, its fidelity notes `ESP32C3_FIDELITY`. A crash (an illegal instruction, an access fault)
    is an error in the run's messages; what is not modelled, a warning, said once.
  - **Not modelled:** the ROM and the flash (a program is in the SRAM), the timer groups' timers, the LED PWM, SPI, I²C, the
    ADC, RMT, the DMA, the chip's own USB serial port (USB Serial/JTAG), Wi-Fi and Bluetooth: their registers read 0.
    Nothing was compared with a real board.
  - **The program's files** (`core/esp32c3-compile.js`, `core/esp32c3-header.js`), written by Silinx: `esp32c3.h` (the registers, by the manual's names),
    `silinx.h` (or `pico.h`, the same) and `silinx.c` (the Pico's names where they fit, with its arguments and behaviour: the GPIOs, `sleep_ms`, `time_us_64`, the UARTs,
    `stdio_init_all`, `printf` on UART0, GPIO21 and GPIO20, at 115200 baud; `gpio_set_function` for a plain pin and for
    UART0's own two, an error at the build for another; `uart_set_pins` gives a UART any two pins, UART1 having none of its own), `system.c` (`SystemInit`: the CPU at 160 MHz), the startup and the
    linker script. The startup turns the watchdogs off before anything else but the stack; a program's own handler takes a trap by its
    name (`Exception_Handler`, `Interrupt1_Handler` to `Interrupt31_Handler`). A `startup.s` or `startup.c` of the program
    replaces Silinx's, a `.ld` its linker script.
  - **The program is all in the SRAM:** 320 KB for its code and data (what they leave is `malloc`'s), the last 64 KB its stack's (the chip's ROM uses
    some of them while it loads). The ROM loads it itself from the flash's start, with no second-stage bootloader: its ELF is checked (its
    segments in that SRAM, none over another by the SRAM's two addresses, its entry in its code) and made an image in
    Espressif's documented format (`core/esp32c3-image.js`: the header, the segments, the checksum, no SHA-256). Not tried
    on a real board, where two things are to be seen first: the ROM's start of an image all in the SRAM, and the PLL used
    without ESP-IDF's calibration of it.

### The Raspberry Pi Pico 2

A Raspberry Pi Pico 2 (`board: 'pico2'`, #6644) is a microcontroller device in MicroPython. Since #7038 its RP2350 is
**emulated** (`core/bench-sim-rp2350-emu.js`) by silinx-cortexm (`packages/silinx-cortexm`, MIT: core 0, its Cortex-M33
at 150 MHz, instruction by instruction; its boot ROM emulated, not run; the GPIO, the UARTs, the timers, the USB) on
**MicroPython's own firmware** for it (`RPI_PICO2` v1.29.0's .uf2, MIT: pinned in `core/rp2040-firmware.js`
`RP2350_FILES`, downloaded once by the local server into `~/.silinx/rp2040/`, as the Pico's, not in the release's zip,
and published with the browser edition's site's assets, #8581), as the
Pico's runs on rp2040js: its REPL is its USB serial port, the program typed into its raw REPL, its console the device's
(`pico2.repl`), its folder's other files and the debugger's hooks written first, its state saved by replay. Its times
are its firmware's (its boot, about 30 ms to its USB, as the Pico's). Its SPI and I²C cables (#9095, phase 2a) are the
Pico's (the same buses on the same pins, `SPI0`, `SPI1`, `I2C0`, `I2C1`), the RP2350's SPI (Arm's PL022) and I²C (DW_apb_i2c)
masters modelled by silinx-cortexm (`src/rp2350-spi.js`, `src/rp2350-i2c.js`) as their pins' waveforms: an SPI frame
SCK's and MOSI's at clk_peri / (CPSDVSR (1 + SCR)) in the program's mode, MISO read at each sampling edge; an I²C
command its START (or repeated START), its address, its byte and its ACK, its STOP, SCL's half period the mean of its
high and low counts, SDA read with SCL high; an address or a byte no one acknowledged aborts the transfer (MicroPython's
EIO, CircuitPython's ENODEV); its I²C pins pulled up by the cable (CircuitPython's `busio.I2C` looks for the pull-ups).
An SPI transfer of 32 bytes or more, which MicroPython and CircuitPython give the DMA, is moved by the RP2350's DMA,
modelled too (#9095, phase 2b, `src/rp2350-dma.js`): its 16 channels, their alias layouts and triggers, CHAIN_TO,
the interrupts, each channel's transfers paced by its DREQ (the SPIs', I²Cs' and UARTs' FIFOs, or none), each when
its DREQ is up, with no time of its own; a UART's (#9133) as the PL011's UARTDMACR asks, its receive request held by
DMAONERR while an error interrupt is raised. Its PWM (#9138, `src/rp2350-pwm.js`: MicroPython's `machine.PWM`,
CircuitPython's `pwmio`) drives the pins of its slices' A and B outputs, each slice's counter free-running or
phase-correct at clk_sys / DIV, or counting B's edges or gated by its level; CC and TOP written while it runs take effect
at its wrap, and each wrap is an interrupt and a DREQ of the DMA. Its ADC (#9139, `src/rp2350-adc.js`: MicroPython's
`machine.ADC`, CircuitPython's `analogio` and `analogbufio`) converts GP26–GP29 and the temperature sensor in 96
cycles of clk_adc, one at a time or by START_MANY (its sampling period DIV, round robin) into its FIFO, whose level is
its interrupt and the DMA's DREQ; on the bench an ADC pin's voltage is its circuit's (#9268), else its level, 0 V or 3.3 V, and the sensor reads
27 °C. Its QMI's direct mode (#11271, `src/rp2350-qmi.js`), in which a firmware sends the flash its own commands,
answers the Pico SDK's start-up (the flash's status registers, its JEDEC ID); another command, an erase or a program sent
this way too, is said and changes nothing: the boot ROM's functions, which MicroPython and CircuitPython call, write the flash. The DMA's four pacing timers (#9144) pace a channel at X / Y of clk_sys's rate, as CircuitPython's
`audiopwmio` moves its samples to the PWM. Its double-precision coprocessor (#11444, `src/rp2350-dcp.js`) runs every
instruction the datasheet lists, a cycle each: the Pico SDK's sequences give IEEE 754's results to nearest even, denormals
flushed to 0 (CircuitPython's `2**0.5` uses it; MicroPython 1.29.0 only starts it); an encoding it has not is said, a UsageFault. PIO, the DMA's other DREQs (PIO's, HSTX's…) and the second core are not
modelled yet: a program that reaches one is told so (a warning).

Its Python firmware is the Pico's choice (`runtime`, New Project's and its Properties' **Python Firmware**, the MCP's
`new_project` `runtime`): MicroPython, its default, or **CircuitPython** (#7038, phase 5: Adafruit's 11.0.1 for the
Pico 2, MIT, pinned and downloaded as MicroPython's), run as the Pico's: its program `code.py` on its CIRCUITPY drive
(1 MiB from 1 MiB into its flash, as the Pico's, with its folder's other files, `lib/`), its console its serial output
from `code.py output:` on, a traceback its error; its starter `code.py` blinks its LED with `digitalio`. CircuitPython
for the RP2350 waits by polling its timer in its start's first quarter of a second and in `input()` (its `time.sleep` sleeps),
which run slower than real time here; a read of the timer's raw count (TIMERAWH, TIMERAWL) is worked out alone, the other
peripherals not told the time (#11873).
A CircuitPython device whose firmware cannot be read is an error, as the Pico's.

Where MicroPython's firmware cannot be read (the static site: no local server), the device is **behavioural**, as it was before
(#6644, `core/bench-sim-rp2350.js`), and each run says so (a warning): its program runs on the ESP32's engine
(MicroPython's WebAssembly port, each line 1 µs, a sleep its time) with the RP2 port's `machine`
(`core/esp32-python.js`'s `rp2` flavour), as below:

- **Its pins** are the Pico's, GP0 to GP22, the LED's GP25 (not a Pico 2 W's, #9711) and GP26 to GP28, at 3.3 V; `Pin` takes a number, `"GP<n>"`
  or `"LED"` (GP25) and has `toggle()`; a number past GP29 is refused as on the board (`ValueError: invalid pin`).
- **Its buses** on MicroPython's default pins for the Pico 2 (the Pico SDK's `pico2.h`; its chip's entry, `rp2350`, in
  `core/esp32-chips.js`, the ESP32s' table, #6645): UART(0) on GP0 / GP1, UART(1)
  on GP4 / GP5, SPI(0) on GP18 / GP19 / GP16, SPI(1) on GP10 / GP11 / GP8, I2C(0) on GP5 / GP4 (`I2C()` too), I2C(1) on
  GP7 / GP6; its interfaces on the bench are these (**+ SPI**, **+ I²C**). Its **ADC** reads channels 0 to 3 (GP26 to GP29) at
  their circuit's voltages (#9268), else as their logic levels, and channel 4, its temperature sensor, as 27 °C; `machine.freq()` is 150 MHz.
- **Its project**: New Project's Board Type Raspberry Pi Pico has the Pico, the Pico W and the Pico 2; a new project
  with a Pico 2 starts with a `main.py` that blinks its LED, and the Pico's examples (`blinky-pico`…`uart-pico`) are made on it
  as on the Pico W (New Project's board, the MCP's `new_project_from_example` `board`), its bench's part `pico2`. Its
  firmware's file system is MicroPython's 3 MiB (of its 4 MiB flash), its RAM the RP2350's 520 KiB.
- **Programming**: as a MicroPython Pico's, over its raw REPL (#8945, below: Program All): its program and its folder's
  files written on a Pico 2 running MicroPython, which is put on it once by its UF2 (BOOTSEL held, the board's RP2350
  drive, MicroPython's `RPI_PICO2` .uf2 copied there).
- **Not modelled when behavioural:** interrupts (Pin.irq), the PIO state machines, the second core. Its `asyncio` is the
  ESP32's (above, #9743).
- **Its drawing** (`web/js/emulator-pico.js`): the Pico's board, its RP2350, its 4 MiB flash (W25Q32), its buck-boost
  regulator (RT6154) and its inductor, its silkscreen "Raspberry Pi Pico 2", its note "MicroPython (its firmware on
  silinx-cortexm)"; the bench's Try it lights its LED by GP25.

### The Raspberry Pi Pico 2 W

A Raspberry Pi Pico 2 W (`board: 'pico2-w'`, #7038) is the Pico 2 with a network, as the Pico W is the Pico's: its device
the Pico 2's emulated one (its RP2350 on MicroPython's own firmware, behavioural where it cannot be read), MicroPython
alone (no Python firmware to choose), its MQTT interface a client of the bench's broker (see the MQTT broker below:
Silinx's `network` and `umqtt.simple` over its USB serial port, no CYW43439 emulated). New Project's Board Type
Raspberry Pi Pico has it after the Pico 2; its starter `main.py` blinks its LED, `Pin("LED")`, which on the board is its
wireless chip's, none of its pins (the bench's Try it shows none: no live LED on its drawing, the Pico W's alike, #8515). Its drawing (`web/js/emulator-pico.js`) is the Pico
W's with the Pico 2's RP2350 and 4 MiB flash, its silkscreen "Raspberry Pi Pico 2 W"; its bench's part `pico2-w`, the
Pico's pinout.

### The Arduino Nano 33 BLE Rev2

An Arduino Nano 33 BLE Rev2 (#10124, `board: 'nano-33-ble'`, its device `nano33ble`) is a microcontroller device in
MicroPython alone, **behavioural and said so**: its device kind is `mcu:nrf52840`, its Board Type Arduino's (`type: 'avr'`).
It takes no Arduino sketch and no C: the Uno's and the Nano's programs and examples are not offered on it, nor its own on them.

- **Its engine** is the ESP32's, with the `machine` of MicroPython's nrf port (v1.29.0, `core/esp32-python.js`'s `nrf`):
  `Pin` (no open drain, no `toggle()`), `UART(0)`, `SPI(0)` to `SPI(3)`, `I2C(0)` and `I2C(1)`, `ADC` (8 bits), four `PWM`
  devices (a duty in percent), `Timer(1)` to `Timer(4)` (a period in µs, run by `start()`; `Timer(0)` is Bluetooth's). Its
  errors are the port's. `Pin.irq`, `Temp`, `RTCounter` and the sleep modes are refused, said by name.
- **Its pins** are the chip's, `P0` to `P47` (P1.n is `P<32 + n>`); a program also names them as the board does:
  `Pin('D2')`, `Pin('A0')`, `Pin('LED_BUILTIN')`. They are at 3.3 V and never take 5 V: the circuit's check says it.
  Each pin, its LED's and its sensors' are as Arduino's schematic (ABX00071, V6.3) and full pinout have them; its data sheet
  (section 1) says that it is not 5 V tolerant.
- **Its size** is its data sheet's (section 5.1): 43.18 x 17.78 mm, its rows 15.24 mm (0.6 inch) apart.
- **Its 5V pin** (`VUSB` in a circuit) is not connected, as the board is made: its VUSB pads have to be soldered first.
  Its 3V3 and GND power the breadboard.
- **Its LED** is D13's, lit at 1. Its power LED, its RGB LED, its motion sensors (BMI270, BMM150), its reset button and
  its radio are not simulated.
- **MicroPython's firmware**: the project names none for the Rev2; the closest is the Nano 33 BLE Sense's, whose drivers are for
  that board's sensors.
- **Its drawing** has its pins' names beside its pads; the real board has them printed underneath. It is loaded on first
  use.
- **Show inside** draws its NINA-B306 module's 55 pins (u-blox's NINA-B3 data sheet, R15, table 8 and figure 4), wired as Arduino's
  schematic: its headers, its LEDs (the power LED is on P1.09), its sensors, its reset button and its USB. The pins of the
  module's inner rows are drawn on its nearest side. Its test pads and its open solder jumpers are not drawn.
- **Its examples** are the ESP32-C3's shield's, its inputs on pins of their own (`blinky-nano33ble` … `uart-nano33ble`).

Not tried on a real board.

### The micro:bit

A BBC micro:bit v2 (`board: 'microbit-v2'`, #6646, `core/bench-sim-nrf52.js`) is a microcontroller device in
MicroPython, **behavioural and said so**, as the ESP32 is: no Cortex-M4 instruction is emulated. Its device kind is
`mcu:nrf52` (its nRF52833).

- **Its engine** is the ESP32's (above): MicroPython's WebAssembly port, guarded (#6323), on the Worker + Atomics or the
  JSPI back end, each line 1 µs, a sleep its time, its debugger the same. Only its modules differ (no `asyncio`: the board's
  firmware has none, #9743): the micro:bit port's
  `microbit` of Silinx's own (`core/microbit-python.js`) after the ESP32's `time`, so `from microbit import *` runs as on
  the board. Its board names its pins' prefix (`pinPrefix: 'P'`) and its port (`port: 'microbit'`), as the Pico 2's does. The
  console says `BBC micro:bit v2 <id>: MicroPython …`.
- **Its pins** are its edge connector's, `P0`…`P16`, `P19`, `P20` (17 and 18 are its 3V), at 3.3 V: `pin0`…`pin20`'s
  `write_digital`, `read_digital` (pulled down, but P0, P1, P2 and the pins the board pulls up, below), `read_analog` (P0…P4 and P10: its
  circuit's voltage of 3.3 V in 10 bits, #9268, else 0 or 1023), `write_analog` (its pin's PWM, `set_analog_period`), `set_pull`, `get_mode`, `is_touched` (P0, P1, P2: the pin
  to GND).
- **The pins the board pulls up** (#9845, `BOARD_PULL_UPS`): the buttons' P5 and P11 (10 kΩ) and the external I²C bus's P19
  and P20 (4.7 kΩ), as micro:bit's edge connector page gives them. With nothing wired the program reads 1 there, its own
  `set_pull(PULL_DOWN)` too: the chip's pull-down (about 12 kΩ) is the weaker. A switch, a circuit or a cable that
  drives the pin decides, as on any other.
- **Its buttons** A and B are P5 and P11, as on the board (pulled up by it, 0 while pressed): `is_pressed`,
  `was_pressed` and `get_presses` (each press counted between two reads, its falling edges).
- **Its display**'s 25 LEDs are the device's outputs `LED00`…`LED44` (`LED<x><y>`, display.set_pixel's x and y), 1 while
  lit, their brightness (0 to 9) kept by the device; `display.show` (an image, a character, a number, a list or a text, each
  frame `delay` ms, `wait=False` by a timer while the program goes on, `loop`, `clear`), `scroll` (the micro:bit's own
  5×5 font, its columns one a frame), `set_pixel`, `get_pixel`, `clear`, `on`, `off`, `is_on`. Its columns share P3, P4,
  P6, P7 and P10: such a pin used while the display is on is a ValueError (`display.off()` frees them). **Image**: its 64
  built-in images (HEART, HAPPY, ARROW_N…, ALL_CLOCKS, ALL_ARROWS, read only), a string (`"09090:…"`), a size or a
  buffer; `set_pixel`, `get_pixel`, `shift_*`, `crop`, `invert`, `copy`, `fill`, `blit`, `+` and `*`. Also `sleep`,
  `running_time`, `temperature` (20 °C), `scale` (an integer when both numbers of `to` are, as the board's, #9744), `panic`, `reset`.
- **Its sensors** (#6646's phase 2, `core/microbit-sense.js`) are values set from outside, as the Explorer 16/32's
  potentiometer is: `ACCEL_X`, `ACCEL_Y`, `ACCEL_Z` (mg, ±2048; at rest 0, 0, −1024: flat, face up), `SHAKE` and `LOGO`
  (held or not), `LIGHT` (0 to 255), `TEMP` (°C). The program reads them through `accelerometer` (`get_x`, `get_y`,
  `get_z`, `get_values`, `get_strength`, `set_range`; `current_gesture`, `is_gesture`, `was_gesture`, `get_gestures`),
  `pin_logo.is_touched()`, `display.read_light_level()` and `temperature()`. The gesture is the micro:bit DAL's: a shake,
  a free fall (under 400 mg), 3g, 6g or 8g, else a tilt past 800 mg (left, right, up, down), else face up or face down;
  its device keeps the gestures made since the program's last reads (`was_gesture`'s, `get_gestures`').
- **Its compass** (#7097): the magnetic field's `MAG_X`, `MAG_Y`, `MAG_Z` (nT, ±100000, on the accelerometer's axes: x to
  the right, y to the logo, z out of the display; at rest 0, 27000, −35000, a field of 44 µT dipping 52°, about Lisbon's,
  the logo to the north) are sensors set from outside too. The program reads them through `compass` (`get_x`, `get_y`,
  `get_z`, `get_field_strength`, `heading`). The heading is tilt-compensated with the accelerometer, as the board's: the
  field's horizontal part against the logo's direction, in degrees clockwise from the north (0 to 359; 0 with no
  horizontal field). `calibrate()` calibrates at once, with no game on the display; `heading()` calibrates first as on
  the board; `is_calibrated`, `clear_calibration`. The field is not turned with the accelerometer: tilting the board
  in Try it moves only the accelerometer's values, so set both to model a turned board.
- **Its touch logo** (#8536) is a part of its drawing on the bench: held, touched (`LOGO` 1), as the real board's touch
  part is; drawn lit while touched.
- **A new project with it** (New Project's Board Type micro:bit; the MCP's `new_project` `board: microbit-v2`) starts with a
  `main.py` whose heart beats on its display, or from one of its examples (below, #6646's phase 5).
- **Its drawing** (`web/js/emulator-microbit-art.js`, #5636) is the board's front from the micro:bit's assembly drawing,
  51.6 × 42 mm: its black PCB and light grey flashes, the A and B triangles, the gold touch logo, the microphone's hole
  and LED, the 5 × 5 red LEDs 4 mm apart, buttons A and B, the edge connector's five rings, its strips 1.27 mm apart and
  the notches under the rings; its colours the theme's variables (`--mb-…`). The bench's Try it (#8366, #8536) lights
  each LED of its drawing at its brightness, holds buttons A and B (their pins at 0) and the touch logo by a press on the
  drawing, and has in its box of the Try it panel its sensors' controls: the accelerometer's three sliders and the
  gesture they make, Shake held, the compass's three sliders and its heading, the light, the sound and the temperature
  (the old view's, under its board, before #8372 phase 6). The circuit editor's part `microbit-v2` plugs the board into an edge
  connector's breakout, its pins a row 0.1 inch apart under it. The MCP's `try_it` sets the sensors by its `controls`
  (`{ node, control: 'ACCEL_X', value: -1000 }`) and says the board's display, pins, sensors, gesture and heading on its line.
- **Its input and output** (#6646's phase 3, `core/microbit-python-io.js`):
  - **`uart`**: USB, its console, by default (written to it, a line typed there read back); on pins with
    `uart.init(9600, tx=pin1, rx=pin2)` (both or neither), its frames on them as the ESP32's UART's. Its
    interface on the bench, `UART`, is P1 (TX) and P2 (RX), P0 being music's. Its RX floats when no cable drives it (`rxFloats`), because
    nothing on the board drives P2. As on the board, `print` and `input` (the REPL) move with it to the pins, and
    `uart.init()` with no pins brings them back to USB (#7096).
  - **`i2c`** (P19 SCL, P20 SDA by default; `scan`, `read`, `write`, `repeat`; a device that does not answer an
    `OSError` ENODEV) and **`spi`** (after `spi.init`: P13 SCLK, P15 MOSI, P14 MISO; `write`, `read`, `write_readinto`)
    run on the ESP32's buses (their waveforms on the pins; their interfaces on the bench `I2C` and `SPI`, SS the program's pin).
  - **`music`**: modmusic.c's notes, octaves, lengths, tempo (120 bpm, 4 ticks a beat) and 10 ms articulation, and its
    21 built-in tunes. `play` and `pitch` (`wait=False` by a timer, `loop`), `stop`, `set_tempo`, `get_tempo`, `reset`.
    The default pin, `pin0`, gets a PWM 12.5 % high at the note's frequency; the speaker gets the note too, as on the
    board (`speaker.off()` silences it; `pin=None`: the speaker alone). Try it and the MCP say the speaker's tone; no
    sound is played.
  - **The microphone**: its level is the board's sensor `SOUND` (0 to 255). Its events, LOUD past 150 and QUIET under
    75 (Silinx's thresholds), are `current_event`, `is_event`, `was_event` and `get_events`; `set_threshold` sets them.
    The CLAP event is named but never made.
  - **`radio`** between the micro:bit devices of a bench (`core/microbit-radio.js`): its `config` (length, queue, channel,
    power, address, group, data_rate; drv_radio.h's defaults, modradio.c's ranges and errors), `on`, `off`, `send`,
    `send_bytes`, `receive`, `receive_bytes`, `receive_bytes_into`, `receive_full`. A packet reaches the micro:bits on
    its channel, group, address and rate after its airtime, its sender's packets one after another. A receiver keeps
    its queue's worth (3) and drops the rest. Its RSSI is the sender's power less 45 dBm, and no distance is modelled.
  - **`audio`** (#7098, `core/microbit-audio.js`): `audio.play` of a built-in sound (`Sound.GIGGLE`, `HAPPY`, `HELLO`,
    `MYSTERIOUS`, `SAD`, `SLIDE`, `SOARING`, `SPRING`, `TWINKLE`, `YAWN`: CODAL's sound expressions, copied from
    codal-microbit-v2, `core/microbit-sounds.js`), of an `audio.SoundEffect` (its fields, defaults and constants as
    MicroPython's, `copy`) or of a list of them; `wait=False` by a timer, `is_playing`, `stop`; `pin` as music's
    (pin0 by default, `None` the speaker alone). An effect plays as CODAL's synthesizer plays it (#7187, its algorithms
    ported from codal-microbit-v2): its shape's interpolation (linear, curve, exponential rising and falling,
    logarithmic, or an arpeggio up or down CODAL's major, minor, diminished, chromatic or whole-tone progression) sets its
    frequency at each of its steps, at the sample (44.1 kHz) CODAL starts it, and its volume ramps in 36 steps. The
    speaker's model being a tone at a time, in whole ms, a step's frequency is its samples' (past 22.05 kHz folded back,
    as sampled: `TWINKLE`'s and `HAPPY`'s high notes), silent where its volume is 0; not modelled: the randomness, the
    waveform and the fx. Try it says the sound playing with its tone,
    the MCP's `try_it` the sound playing and how many were played on the board's line. An `AudioFrame` is refused
    with its reason.
  - **Try it's panel** has, in the micro:bit's box (#8536, `web/js/microbit-sensors.js`), the sound level's slider and
    the speaker's tone, and the radio's channel, group and packets sent and received. The MCP's `try_it` says them on the board's line (`controls`: `SOUND`).
- **Its `.hex` for its USB drive** (#6646's phase 4):
  - **Build** (Implement's, the MCP's `run_process firmware`; Build All too) checks its program as any MicroPython
    device's. It then makes `<id>/build/<id>.hex` (`core/microbit-build.js`, `core/microbit-hex.js`).
  - **What the .hex holds:** the micro:bit Foundation's MicroPython firmware, with the device's program written into its
    file system as `main.py` and its folder's other files under their names, as the micro:bit's own editors write them
    (microbit-fs's format: 128-byte chunks from the file system's start, its place read from the firmware's
    flash-regions table, 0x6D000 to 0x73000).
  - **What is refused:** a file in a subfolder (the micro:bit's file system has no folders), and files that leave no
    room.
  - **Its memory report** counts its files against the file system's 20 KiB.
  - **Program** (the MCP's `program_board`) copies the .hex onto the micro:bit's MICROBIT drive
    (`server/microbit-drive.js`: the drive whose DETAILS.TXT is DAPLink's, as CIRCUITPY's is found; `SILINX_MICROBIT`
    names a folder instead). The micro:bit's interface chip writes it into its flash and the micro:bit starts the
    program. With none mounted, the error says how to copy it by hand; the browser edition says so too. Program is off
    until the .hex is built.
  - **The firmware** is `micropython-microbit-v2.1.2.hex` (MicroPython v1.18 on CODAL, MIT; Nordic's SoftDevice and
    MBR in it, under Nordic's 5-Clause licence, for its nRF52833 alone). Silinx does not ship it: the local server
    downloads it on its first use from its pinned address, checks its SHA-256 and keeps it in `~/.silinx/microbit/`
    (`server/microbit-firmware.js`, `/vendor/microbit/<file>` for the page). Its tag and download are followed by the
    monthly Pins workflow (`core/microbit-firmware.js` PINNED).

### The STM32 boards

A Nucleo-F401RE (`board: 'nucleo-f401re'`), a Nucleo-F446RE (`board: 'nucleo-f446re'`, #10122: the same Nucleo-64 board, ST's MB1136, with an
STM32F446RE; what is said here of the Nucleo is of both), a Blue Pill (`board: 'bluepill'`) or a Black Pill (`board: 'blackpill'`,
#10122: WeAct Studio's MiniSTM32F4x1 V3.1, its STM32F411CE) is a microcontroller device whose program is C (#6647). Its device kind is `mcu:stm32`.

- **Its engine** is silinx-cortexm (`packages/silinx-cortexm`, `core/bench-sim-stm32.js`): the Cortex-M4F or the
  Cortex-M3 instruction by instruction, and the part's RCC, GPIO, EXTI, USARTs, timers, ADC, SPI1 and I2C1. The board gives
  the part its external clock: the Nucleo's 8 MHz from its ST-Link (bypassed), the Blue Pill's 8 MHz crystal, the
  Black Pill's 25 MHz. The STM32F411's own (RM0383): 100 MHz, its buses' limits (50 MHz on APB1), its flash's wait states
  (its table 5: 30, 64, 90 and 100 MHz), its PLL's VCO from 100 MHz, 128 KB of SRAM, USART1 on PA15 and PB3 too, and its
  SPI5 (its registers and interrupt in `stm32.h`, not simulated: they read 0, said). The STM32F446's own (RM0390): 180 MHz,
  its buses' limits (45 MHz on APB1, 90 on APB2), its flash's wait states (its table 5: one more each 30 MHz, 5 at 180), its PLL's
  VCO from 100 MHz and its R output as the system clock too, 128 KB of SRAM, and TIM8, TIM12 to TIM14, USART3, UART4 and
  UART5 with its data sheet's pins (USART6 on PC6 and PC7 only); not simulated, they read 0, said: SPI2 to SPI4, I2C2, I2C3, FMPI2C1, ADC2, ADC3, TIM6,
  TIM7, the DAC, DMA, CAN, SAI, SPDIF-Rx, HDMI-CEC, SDIO, USB, DCMI, FMC and QUADSPI.
- **The regulator's voltage scale** (PWR's CR: VOS) limits HCLK on the STM32F411 (100 MHz with scale 1, 84 with scale 2, its reset's, 64
  with scale 3) and on the STM32F446 (168, 144 and 120 MHz; 180, 168 and 120 with its over-drive, CR's ODEN then ODSWEN, their
  ready flags in CSR): an HCLK past it is said once, as too few wait states are, and the program goes on.
  They follow RM0008 and RM0368 (#9293), among others in:
  - a USART receiving with parity: DR's most significant bit is the received parity bit (bit 7, or bit 8 with M);
  - the ADC's scan mode: EOC and its interrupt at the end of the sequence, or after each conversion with the F4's EOCS
    (the overrun, OVR, is not modelled);
  - a timer whose ARR is lowered below its count with no preload (ARPE 0): it counts on to its maximum and wraps to 0
    with no update event, then overflows at ARR; an ARR of 0 blocks it.
- **Its buses** are its boards' SPI1 and I2C1 (the interfaces an SPI or I²C cable takes; the Nucleo's on its Arduino
  header's D13-D10 and D15-D14, the Blue Pill's and the Black Pill's on PA5-PA7 and PA4, PB6 and PB7).
  - **SPI1** is simulated as a master (#9039, `packages/silinx-cortexm/src/stm32-spi.js`), as RM0008 and RM0368 give it:
    a frame written to DR becomes SCK's and MOSI's levels on the pins at PCLK2 / 2^(BR+1), in the mode CR1's CPOL and
    CPHA set, MSB or LSB first, 8 or 16 bits (DFF); MISO is read at each sampling edge, the frame given to DR at its end
    (RXNE; OVR when the last was not read); frames written while one is shifted follow it with no gap. NSS is SSI's
    with SSM, else its pin's, low a mode fault (MODF: SPE and MSTR cleared, said); SSOE drives the NSS pin low. The pins
    are SPI1's as the program maps them: the F1's PA4-PA7, or PA15 and PB3-PB5 with AFIO's SPI1_REMAP; the F4's AF5.
    SS on the board is the program's own pin (the Nucleo's PB6, the Pills' PA4). The slave mode, CRC, the
    bidirectional and receive-only modes, I²S and DMA are not modelled, each said once when the program sets it; the
    other SPIs read 0 and ignore writes, said. Its board part's **+ SPI** adds SPI1.
  - **I2C1** is simulated as a master (#9039, `packages/silinx-cortexm/src/stm32-i2c.js`), as RM0008 and RM0368 give it:
    its SCL and SDA open drain (the part pulls a line low or releases it, the cable's pull-up its 1, its own 0 against
    a peripheral's released line no short circuit), SCL's low and high phases from CCR at PCLK1 (standard mode CCR
    each; fast mode 2·CCR and CCR, or with DUTY 16·CCR and 9·CCR), the high phase counted from SCL's rise (a
    peripheral's clock stretching heard). The master's sequence: START (SB, MSL, BUSY; a repeated one after a byte); the
    address written to DR, ADDR when acknowledged (TRA its R/W bit's 0), AF when not, SCL held low until ADDR is
    cleared (SR1 read, then SR2); a transmitter's bytes from DR (TXE, BTF when none waits, AF on a NACK); a receiver's
    bytes from ADDR's clearing on, each acknowledged as CR1's ACK is at its ninth clock (with POS, as it is when the
    byte begins), RXNE, BTF and SCL held low while DR is unread; STOP after the byte under way, or at once while SCL is
    held; a 1 it sends read back as 0, arbitration lost (ARLO, said, its lines released); the event and error
    interrupts. So ST's sequences (one byte, two with POS, more with BTF) read what a peripheral sends. The pins are
    I2C1's as the program maps them: the F1's PB6 and PB7, or PB8 and PB9 with AFIO's I2C1_REMAP; the F4's AF4 (PB6-PB9).
    The slave mode is not modelled (its own address is never answered); 10-bit addresses, SMBus, PEC and DMA are not,
    each said once. Its board part's **+ I²C** adds I2C1.
- **Its pins** are its headers' port pins, at 3.3 V:
  - the Nucleo's morpho connectors CN7 and CN10 hold every pin of its STM32F401RE or STM32F446RE (their LQFP64 has no PB11), except its
    SWD pins (PA13, PA14) and its clocks' (PC14, PC15, PH0, PH1);
  - the Nucleo's PA2 and PA3 stay wireable on CN10 (the maintainer's decision, #9774), with a warning once a pin, in Check
    Circuit, Check Bench and the MCP server: on the board as shipped they reach only its ST-LINK's serial port (UM1724, 7.10);
    SB62 and SB63 are to be closed, SB13 and SB14 opened, for them to reach the header; none when only its serial port uses them;
  - the Blue Pill's two rows hold every pin of its STM32F103C8 except its SWD pins and PB2 (BOOT1);
  - the Black Pill's rows P1 and P2 (its schematic's names) hold every pin of its STM32F411CE (its UFQFPN48 has no PB11) except
    its SWD pins and its 25 MHz crystal's (PH0, PH1). Not drawn into the circuit: the board's pull-down on PB2 (10 kΩ) and its
    32.768 kHz crystal on PC14 and PC15.
- **Its LED and its button**: the Nucleo's LD2 is PA5 and B1 is PC13 (pulled up by the board, 0 while pressed); the Blue
  Pill's LED is PC13, on at 0 (off while the program does not drive it, #9843), and it has no button. The Black Pill's LED is
  PC13 too, on at 0, and its KEY is PA0 (0 while pressed; the board has no pull-up on it, so a program turns the pin's on:
  without it, released, the pin floats).
  The MCP's `try_it` presses B1 or KEY with its `controls` (`server/mcp-try-it.js`).
- **Its resets** (#10223, `packages/silinx-cortexm/src/stm32.js`), as RM0008 and RM0368 give them: a program that resets
  itself (`NVIC_SystemReset`, AIRCR's SYSRESETREQ) finds its peripherals, clocks and pins at their reset values. Kept:
  RCC_CSR's reset flags, with the software reset's (SFTRSTF) and the pin's (PINRSTF: an internal reset is output on NRST)
  set until RMVF; the Backup domain (RCC_BDCR, the F401's PWR_CSR BRE); DBGMCU_CR; and the SRAM. A probe's reset by AIRCR
  is the same, one by NRST sets PINRSTF alone. AIRCR's VECTRESET resets the core alone. A program loaded starts from a
  power-on. The watchdogs are not simulated, so none resets the part.
- **Its build** (`core/bench-plan.js` nodeStm32): its folder's C, headers, assembly and linker script are compiled with Silinx's
  `stm32.h` into its ELF, written as `<id>/build/<id>.hex` (the device's firmware) and kept for its debugger. The local server
  uses this computer's arm-none-eabi-gcc (`server/stm32-device-build.js`), else (none, or the project not trusted) clang-arm
  in WebAssembly, as the browser edition does (`core/stm32-device-build.js`), with picolibc and compiler-rt for the part's core (#7037: floating point,
  `<math.h>`, `snprintf`; `printf` writes nothing, as gcc's build with nosys, unless the program gives its own `stdout`).
  Check Bench warns while its .hex is not built yet.
- **A drawing's C** (#7842, `core/reactive-c-stm32.js`): a state diagram, an ASM chart, a Petri net or a truth table in
  the device's folder is a unit of its program, `<module>.c` beside it, as a PIC24's is (the synchronous reactive model's
  generator, `core/reactive-c.js`), on the part's GPIO registers by `stm32.h`: its ports' clocks turned on (the F4's
  `RCC->AHB1ENR`, the F1's `RCC->APB2ENR`), each pin's mode set (the F4's `MODER`: an input, an output; the F1's `CRL` /
  `CRH`: a floating input, a push-pull output), its inputs read from `IDR` and its outputs written through `BSRR`, once a
  tick. Its pins are the device's GPIO interfaces named as its ports; else on the Nucleo its inputs go on B1 (PC13, 0
  pressed), its outputs on LD2 (PA5), then on its Arduino header's D2–D12 and A0–A5, then its morpho connectors' other
  pins; on the Blue Pill its outputs on its LED (PC13, lit by a 0), then its pins in their order, its JTAG port's PA15,
  PB3 and PB4 last (a unit that takes one turns the JTAG port off, SWD kept: `AFIO->MAPR`); on the Black Pill the same, PA0
  (its KEY's) and PB2 last. The pins the board uses
  otherwise (the Nucleo's USART2, PA2 and PA3; the Pills' USART1, USB and 32 kHz crystal) are given only by the
  device, warned of. A name of `stm32.h`'s (its peripherals, `RCC`, `GPIOA`…, a capitalized name with an underscore) is
  renamed, said. The device's program, its `main.c`, calls each unit's `<module>_init()`, then its `<module>_tick()` at
  every tick (SysTick's, say). Its language is C, not C++. A drawing of the Library the device lists (its Modules) is made
  for its pins in its build, beside its sources. The tests build each drawing with a `main.c` of SysTick's ticks by
  clang-arm and check it on silinx-cortexm against the model tick by tick, on both boards.
- **clang-arm on the local server** (#7817, `server/clang-arm.js`): `@silinx/clang-arm` is a development dependency, not
  in a release's zip; a local server without it downloads it from npm's registry on its first STM32 build (about 30 MB,
  once), at package-lock.json's version and SHA-512, and keeps its `gen/` in `~/.silinx/clang-arm/clang-arm-<version>`
  (`SILINX_CLANG_ARM_DIR` elsewhere) with the SHA-256 of its files, checked by every process that uses it (a file
  changed: downloaded again), as avr-gcc's and msp430-gcc's (`server/pinned-package.js`). Its console lines:
  `clang-arm: downloading @silinx/clang-arm 23.1.8-1 (about 30 MB, once: clang and lld for the STM32s' C programs) from
  npm's registry…`, then `… kept in <folder>.`; offline the first time, the build says so (connect to the Internet once).
- **A new project with it** (New Project's Board Type STM32; the MCP's `new_project` with `board: nucleo-f401re`, `nucleo-f446re`,
  `bluepill` or `blackpill`) starts with a `main.c` that blinks the board's LED every half second, timed by SysTick.
- **Its drawing** (`web/js/emulator-stm32.js`, #5636) is the board seen from above:
  - the Nucleo-64: its white PCB, its ST-Link/V2-1 part above the break line, its STM32F401RET6, its morpho connectors
    and Arduino headers, B1 (blue) and B2 (black), LD2 and LD3;
  - the Blue Pill, turned on its side with its USB socket on the left: its blue PCB, its rows with their silkscreen
    names, its STM32F103C8T6, its crystal, its BOOT0 and BOOT1 jumpers, its reset button, its LEDs and its SWD header;
  - the Black Pill (`web/js/emulator-blackpill.js`, loaded on first use), its USB-C socket on the left, from WeAct's board shape: its
    black PCB (52.81 x 20.78 mm), its rows with their silkscreen names, its STM32F411CEU6 turned by 45°, its NRST, BOOT0 and
    KEY buttons, its two crystals, its LEDs C13 (blue) and PWR and its SWD header.

  The circuit editor's parts are `nucleo-f401re` and `nucleo-f446re` (their morpho pins), `bluepill` and `blackpill` (their rows).
  The Black Pill's USB, its reset button and the footprint of the flash memory under it are not simulated. It was not tried on a
  real board. Nor was the Nucleo-F446RE, drawn as the Nucleo-F401RE with its own name and its chip's.
- **Programming** (its Program, Program All, the MCP's `program_board` with `device`):
  - on the local server: this computer's OpenOCD over the board's ST-Link (`core/stm32-openocd.js`, `program … verify
    reset exit`), found by its USB id (the Nucleo's ST-Link/V2-1, a Pill's ST-Link V2 dongle) and picked by its
    serial number; a Blue Pill's part's IDCODE not checked (its clones answer another). OpenOCD's lines are the run's;
  - from the browser (the browser edition, or when the local server does not see the board or has no OpenOCD): the
    ST-Link over WebUSB (`core/stlink.js`, `core/stm32-program.js`: the part halted, identified, erased, programmed,
    verified, reset), or a Pill's serial bootloader over Web Serial at 8E1 (`core/stm32-uart-boot.js`: a USB-serial
    adapter on PA9 and PA10, the Blue Pill's BOOT0 jumper at 1 and its reset pressed, the Black Pill's NRST pressed while its BOOT0 is held), the way chosen in a dialog before its device.

### The Arduino Uno R4 Minima

An Arduino Uno R4 Minima (`board: 'uno-r4-minima'`, #10124) is a microcontroller device whose program is C, on its
Renesas RA4M1. Its device kind is `mcu:ra4m1`; in New Project it is an Arduino (its Board Type), its examples its own.

- **Its engine** is silinx-cortexm (`core/bench-sim-ra4m1.js`): the Cortex-M4F instruction by instruction, and the
  RA4M1's clocks, ports, interrupt links (ICU), AGT timers, GPT timers, 14-bit ADC, SPI0 and SPI1, IIC0 and IIC1, and SCI0, SCI1, SCI2 and SCI9 as UARTs. Its program starts
  at 0x4000, as after Arduino's bootloader, which is not run. Not simulated yet, each said when the program uses it: the
  DAC, CAN, the USB, the RTC, the watchdogs, DMA.
- **Its PWM** is its GPT timers' (GPT0 to GPT7, by the RA4M1's hardware manual, section 22), on every header pin but A0 to A3: saw
  waves up and down, one-shot pulses, the three triangle waves, their buffers, the 0 % and 100 % duties, their interrupts, several
  timers started, stopped or cleared at once. An output set at the cycle's start and cleared by GTCCRA is high for GTCCRA + 1
  counts of GTPR + 1 (the manual's table 22.5, note 2; not confirmed on a real board). Not simulated, each said once: the input capture, the dead time, the output disable, a start, a stop,
  a clear or a count by a pin or an event.
- **Its ADC** is its RA4M1's ADC140 (the manual's section 35), on A0 to A5 and on D4 and D5 (the Minima) or D10 and D13 (the
  WiFi): a scan of the channels chosen, once or for ever, started by the program; 14 or 12 bits of 5 V (AVCC0's and VREFH0's on
  both boards), to the nearest step, with no noise and no error; sums, means, the self-diagnosis, the temperature sensor (at
  25 °C), the internal reference, the scan's end as an interrupt. A conversion takes the manual's time (table 35.10), and its
  voltage is the one at its sampling's end. A clock, a sampling time, a setting or a pin the manual forbids is said once. Not
  simulated, each said once: the triggers, the group scan, the double trigger, the windows' comparison, the disconnection
  detection; nor a voltage on AREF.
- **Its SPI** (**+ SPI**) is on D13 (SCK), D11 (MOSI), D12 (MISO) and D10 (SS): the Minima's SPI1, the WiFi's SPI0 (the manual's
  section 31). A master or a slave, with its slave selects or without them; the four modes; 8 to 16, 20, 24 or 32 bits, the most or
  the least significant first; the parity, the loopbacks, the clock's auto-stop, its errors and its interrupts. A frame's rate, its
  delays and its edges are the manual's (tables 31.3 and 31.8 to 31.10); a master drives its pins while MSTR is 1, its SPE 0 too
  (table 31.5). A frame lost, a setting changed while the SPI is on and one the manual prohibits are said once. A slave with CPHA 0
  takes one frame at each assertion of its select (31.3.10 (2)). Not simulated: the DTC and the DMAC. Not confirmed on a real board.
- **Its I²C** (**+ I²C**) is its IIC1, on A5 (SCL) and A4 (SDA) of both boards (the manual's section 29). A master or a slave: start,
  restart and stop conditions, the acknowledge, the automatic low-holds (RDRFS's and WAIT's too), three slave addresses of 7 or 10
  bits, the general call, the device ID and SMBus's host address, the timeout, the extra clock, its interrupts. It follows its
  lines' levels: a slave that stretches the clock is waited for, and an arbitration can be lost (in a circuit; a cable's SCL goes from its
  master only, and the cable pulls both lines up). The rate is that of the manual's
  expressions (29.2.16) with no rise nor fall time: on a real board SCL is slower by both. A line released with no pull-up, a byte
  lost and a setting the manual prohibits are said once. Not simulated: the wakeup, the noise filter's rejection of a glitch, the
  DTC and the DMAC. IIC0 is on no pin of the header (the WiFi's Qwiic connector is not simulated). Not confirmed on a real board.
- **Its pins** are its header's, D0 to D13 and A0 to A5 (SCL is A5, SDA A4), at 5 V, the supply of its RA4M1: Check Bench
  warns of one that drives a 3.3 V input over a cable, as an Uno's. Its part's pins have pull-ups and no pull-downs.
- **Its LEDs**: L is on D13; TX and RX are on P012 and P013, pins of its part on no header, on at 0 (each LED from 5 V
  through 330 Ω: its schematic) and off while the program does not drive them.
- **Its serial port** is SCI2, D1 its TX and D0 its RX: its terminal, `<id>.usb`, is a USB-serial adapter's there, as a Blue
  Pill's. The board's own USB port is its RA4M1's, which is not simulated.
- **Its build** (`core/bench-plan.js` nodeRa4m1, `core/ra4m1-device-build.js`): its folder's C, headers, assembly and linker
  script compiled with Silinx's `ra4m1.h` by clang-arm in WebAssembly, on the local server and in the browser alike
  (never this computer's arm-none-eabi-gcc), into `<id>/build/<id>.hex`, its ELF kept for its debugger. Its memory report
  counts the 240 KB of flash after the bootloader's 16 and the 32 KB of SRAM. Its C is C, not C++; no Arduino sketch, and no
  C made of a drawing yet, said.
- **Try it** calls a C function or an assembly routine of its program, and its debugger stops at its lines, as an STM32's.
- **A new project with it** starts with a `main.c` that blinks L every half second, timed by SysTick at 48 MHz.
- **Its drawing** (`web/js/emulator-arduino.js`) has its outline, holes, headers, connectors, RA4M1 and LEDs where Arduino's full
  pinout of the ABX00080 has them, the board seen from above with its USB on the left. The headers' second halves are 0.04 inch
  to the right, on the breadboard's grid, as the Uno's.
- **Change…** does not offer it for an Uno or a Nano, nor them for it: a program in C or C++ is kept only on a board of the same
  architecture (`core/device-change-mcu.js`).
- **Programming** it is not made yet: Program says so and names its `.hex`. An Uno's shield part (#6321) is not placed on it yet.

### The Arduino Uno R4 WiFi

An Arduino Uno R4 WiFi (`board: 'uno-r4-wifi'`, #10124) is the Minima's RA4M1 on another board, with an ESP32-S3 and a matrix of
96 LEDs. What is said of the Minima above holds, its engine, its build, its memory, its levels and its language, but for:

- **Its pins** have the header's same names, ten of them on other pins of the part (`core/uno-r4-pins.js`, its schematic's,
  ABX00087): L, on D13, is P102; D11 and D12 are P411 and P410, not the debugger's.
- **Its serial port** is its USB's: the UART SCI9 on P109 (TX) and P110 (RX), pins on no header, which its ESP32-S3 passes on to the
  USB. On the bench the ESP32-S3 is taken as a plain wire between them, and said so; its terminal is `<id>.usb`. A cable from
  SCI9 to another device is refused by Check Bench: no such wire can be made on the board. D1 and D0 are the UART
  SCI2's, a second port, free for a cable.
- **Its TX and RX LEDs** are on at 0: TX on P109, RX on what the USB sends to P110 (off with no terminal there).
- **Its LED matrix**, 8 rows of 12 red LEDs, is live. Its LEDs are between eleven pins of the part (P003, P004, P011, P012, P013,
  P015, P204, P205, P206, P212, P213, on no header), each from one pin to another, on while the first is at 1 and the second
  at 0; the program scans them (`core/uno-r4-matrix.js`). Each LED is drawn as bright as its share of the last 50 ms against 1/96,
  that of an LED scanned alone: that much or more is fully lit, less is dimmer. No threshold makes a dimmed matrix look full.
  It costs only while its pins are driven: a program that leaves them alone runs as fast as without a matrix.
- **Change…** offers it for a Minima, and a Minima for it, their part being the same. The program is kept as it is: ten of the header's pins
  are others of the part, so one that drives D13 as P111 is to be changed by hand.
- **Not simulated, and said** in its fidelity notes: the ESP32-S3 (its Wi-Fi, its Bluetooth, its own program: nothing answers on
  SCI1), the Qwiic connector, the battery pin (VRTC) and OFF. They are drawn. The Qwiic connector and the
  ESP32-S3's header are at 3.3 V on the board; neither is a pin of its part on the bench.
- **Its drawing** (`web/js/emulator-arduino-r4-wifi.js`) has its parts where Arduino's full pinout of the ABX00087 has them.

**Show inside** draws both boards' RA4M1 in its LQFP64 (its data sheet's pins, R01DS0355), wired to the header, the LEDs and, on
the WiFi, the matrix's eleven lines and the ESP32-S3's UART. The boards' documents do not say how the chip is turned on them: it is drawn
as its wires are the shortest.

### The MSP430 LaunchPads

An MSP-EXP430G2ET (`board: 'msp-exp430g2et'`) or an MSP-EXP430FR2433 (`board: 'msp-exp430fr2433'`) is a microcontroller
device whose program is C or assembly (#6648). Its device kind is `mcu:msp430`.

- **Its engine** is silinx-msp430 (`packages/silinx-msp430`, `core/bench-sim-msp430.js`): the MSP430G2553's MSP430 CPU or
  the MSP430FR2433's CPUXv2 instruction by instruction, with TI's cycle tables, and the device's clocks, watchdog, ports,
  Timer_A, UARTs, ADC, (the G2553's) Comparator_A+ (#7361: its inputs a pin's voltage on a bench, its circuit's, #9268, else 0 V, against
  its references), (the FR2433's) RTC counter and MPY32, and its SPI and I²C masters (#7360). Both boards'
  32 kHz crystals are fitted but not connected (their resistors are moved to connect them): the G2553's ACLK from LFXT1
  then has no clock (its program uses the VLO), the FR2433 takes its REFO.
- **Its pins** are its BoosterPack headers' port pins, J1 and J2, at 3.3 V, named as Energia names them: `P1_0` is the
  device's P1.0 (a bench's references are `node.pin`, so a pin's name has no dot; the drawings' silkscreen says P1.0).
  The G2ET's headers hold P1.0-P1.7 and P2.0-P2.7; the FR2433's every port pin but P2.3 (its S1) and P3.0.
- **Its SPI and I²C** (#7360) are its BoosterPack's, the interfaces an SPI or I²C cable takes (the LaunchPad the master,
  its program's): the G2ET's USCI_B0, `UCB0`, for both (SPI's UCB0CLK P1_5, UCB0SIMO P1_7, UCB0SOMI P1_6, its chip
  select P2_5, J2.13's, the program's pin; I²C's SCL P1_6, SDA P1_7); the FR2433's eUSCI_A1, `UCA1`, for SPI (UCA1CLK
  P2_4, UCA1SIMO P2_6, UCA1SOMI P2_5, its chip select P3_1) and eUSCI_B0, `UCB0`, for I²C (SCL P1_3, SDA P1_2). SPI's
  four modes, MSB or LSB first; I²C's 7-bit addresses, repeated STARTs, the eUSCI's automatic STOP; not their slave
  modes.
- **Its LEDs and buttons**:
  - the G2ET's D1 green on P1.0 and D2 red on P1.6, its RGB D3 on P2.1, P2.3 and P2.5, and S1 on P1.3, pulled up by the
    board (0 while pressed);
  - the FR2433's LED1 red on P1.0 and LED2 green on P1.1, and S1 on P2.3 and S2 on P2.7, which the board does not pull
    up: the program sets their pull-ups (PxREN, PxOUT), and a button released floats.

  The MCP's `try_it` presses one with its `controls` (`S1`) and says which LEDs are lit.
- **Its build** (`core/bench-plan.js` nodeMsp430): its folder's C, headers and assembly are compiled by TI's
  msp430-elf-gcc 9.3.1 in WebAssembly (@silinx/msp430-gcc, the version `core/msp430-gcc-pin.js` pins, downloaded from
  npm's registry by its first build and kept: `server/msp430-gcc.js` on the local server, `web/js/msp430-gcc-worker.js`
  in the browser's Cache Storage) into its ELF, written as `<id>/build/<id>.hex` (the device's firmware) and kept for its
  debugger (`core/msp430-device-build.js`, the same on both). Nothing native runs. Check Bench warns while its .hex is not
  built yet.
- **A drawing's C** (#7842, `core/reactive-c-msp430.js`): a state diagram, an ASM chart, a Petri net or a truth table in
  the device's folder is a unit of its program, `<module>.c` beside it, as a PIC24's is, on the device's port registers by
  TI's `msp430.h`: `PxDIR` each pin's direction (the G2553's P2.6 and P2.7, XIN and XOUT at the reset, port pins by their
  `P2SEL` bits), its inputs read from `PxIN` and its outputs written to `PxOUT`, once a tick; a button the board does not
  pull up (the FR2433's S1 and S2) pulled up by `PxREN` and `PxOUT`; the FR2433's pins' settings turned on once they are
  made (`PM5CTL0`'s `LOCKLPM5` cleared). Its pins are the device's GPIO interfaces named as its ports; else its inputs go
  on its buttons (the G2ET's S1; the FR2433's S1, S2), its outputs on its LEDs (the G2ET's D1, D2 and the RGB D3; the
  FR2433's LED1, LED2), then on its headers' other pins, but the eZ-FET's backchannel UART's (the G2ET's P1.1 and P1.2,
  the FR2433's P1.4 and P1.5), given only by the device, warned of. A name of `msp430.h`'s (a port's register, `P1IN`, a
  bit, `BIT0`, `C`, a module's register, `WDTCTL`, `TA0CTL`, a capitalized name with an underscore) is renamed, said. The
  device's program, its `main.c`, stops the watchdog, calls each unit's `<module>_init()`, then its `<module>_tick()` at
  every tick (Timer_A's, say). Its language is C, not C++. A drawing of the Library the device lists (its Modules) is made
  for its pins in its build, beside its sources. The tests build each drawing with a `main.c` of Timer_A's ticks by
  msp430-elf-gcc and check it on silinx-msp430 against the model tick by tick, on both LaunchPads.
- **Its debugger** (#7071): its breakpoints, steps and call stack (`core/msp430-debug.js`: CALL, CALLA and the interrupts'
  frames), its variables and registers (R4..R15, SP, SR) in a Simulate run's waves, as an STM32's. A Simulate run reads
  its Build's ELF when its loaded bytes are the .hex's (`msp430HexDebug`): a C program's lines, functions and globals; an
  assembly program's lines (as runs with `-g`) and labels, its data's in the RAM (each up to the next label) and its
  routines'. The editor of its `.c` and `.s` / `.S` has the breakpoint gutter; the MCP's `simulate` stops and steps
  (`debug`).
- **A new project with it** (New Project's Board Type MSP430 LaunchPad; the MCP's `new_project` with `board:
  msp-exp430g2et` or `msp-exp430fr2433`) starts with a `main.c` that blinks the board's LED about every half second, the
  watchdog an interval timer waking the CPU from LPM0.
- **Its drawing** (`web/js/emulator-msp430.js`, #5636) is the board seen from above, by TI's photographs: its red PCB,
  its eZ-FET above J101's dashed line (its USB socket, its MSP430, its reset button, J101's jumpers), J1 and J2 with
  their silkscreen names, J3's 5V and GND; the G2ET's MSP430G2553 in its DIP-20 socket, S1 on its left edge, its crystal,
  D1 with J6, the RGB D3 with J8, D2 with J7; the FR2433's MSP430FR2433, S1 and S2 on its edges, its crystal, LED1, LED2
  and the supercapacitor's place. The circuit editor's parts are `msp-exp430g2et` and `msp-exp430fr2433` (J1, J2, J3).
- **Programming** (#6648, `core/msp430-program.js`, `server/msp430-program.js`): Program All and the device's **Program** program
  its .hex over the board's eZ-FET by the local server's mspdebug (its `tilib` driver: TI's MSP430 library, which
  mspdebug needs beside it) or else TI's MSP430Flasher, written and verified; `config.json`'s `paths.mspdebug` or
  `paths.msp430flasher` name one, else the PATH's is used; Silinx installs neither. Both LaunchPads have the eZ-FET's
  USB id (2047:0013), and neither tool picks a board by its serial number: the first one found is programmed (a NOTE
  says so), so with more than one LaunchPad connected none is programmed, whatever serial numbers the devices have (#9287,
  below). A `.hex` that is damaged is not written. A browser does not reach the eZ-FET: the browser edition's Program, and the local server's with neither
  tool, offer the device's .hex to load with UniFlash. MCP: `program_board` with `device`; `toolchain_info` says which tool
  is there.
- **Its examples** (`blinky-g2et` … `uart-g2et`, `blinky-fr2433` … `uart-fr2433`): the STM32 boards' programs in C on
  a shield of LEDs, buttons, switches and an LCD, the LEDs and the LCD on two 74HC595s (the processor boards' examples,
  below).

### Network cables and the MQTT broker

A bench's devices talk over a network (#5500, `core/bench-mqtt.js`, `core/micropython-net.js`):

- **An MQTT cable** (`kind: 'mqtt'`) joins a client's MQTT interface to a broker's. Its messages are values of two of the
  scheduler's wires (`<link>_up`, `<link>_down`), each delivered after the network's latency, 1 ms: exact and
  deterministic, whatever the quantum.
- **A broker device** (`kind: 'broker'`, one MQTT interface that every client's cable joins) is a JS model of an MQTT 3.1.1
  broker: connect, subscribe and unsubscribe with `+` and `#`, publish to every client subscribed to a matching filter (the
  publisher too), retained messages, QoS 0. Its traffic is its view in Simulate and Try it (a terminal's, a line a message);
  a line typed there (`topic message`) is published by the broker itself, as `you`. A filter nobody published to so far
  is said in the run's report (the MCP's text); a client's message before its connect, a wildcard in a published topic, a filter that is none,
  each a warning.
- **A Pico W** (`board: 'pico-w'`, the Pico's engine) is a client. Its MicroPython gets Silinx's `network` (a WLAN that
  connects at once) and `umqtt.simple` (MicroPython's MQTT client's API), put into its `sys.modules` before its program
  runs. A message goes out as a frame on its USB serial port (RS, JSON, LF), which
  its adapter takes off its console and puts on its cable; the broker's come back as frames read from `sys.stdin`. The same
  program runs on a real Pico W or ESP32 with MicroPython's own modules. With no broker cabled, `connect` raises
  `MQTTException: no broker answered`. A frame that is no message is a warning (`its network: a frame that is no
  message: …`).
- **A Pico 2 W** (`board: 'pico2-w'`, #7038, the Pico 2's emulated device) is a client the same way: MicroPython's
  RPI_PICO2 firmware (v1.29.0, emulated) with Silinx's `network` and `umqtt.simple`, its frames on its USB serial port;
  no CYW43439 is emulated. A real Pico 2 W runs MicroPython's RPI_PICO2_W firmware (v1.25.0 or later, its own
  `network`), its file system 2.5 MiB of its 4 MiB flash.
- **An ESP32** (the DevKitC, the ESP32 DevKit V1, the ESP32-C3, the ESP32-S3, the XIAO ESP32C3 and ESP32S3, the ESP32-C3 SuperMini, the Arduino Nano ESP32, the D1 mini, the NodeMCU: #9038, its behavioural MicroPython) is a client the same way:
  the same `network` and `umqtt.simple`, its frames on its console (its ESP32 device above).
- **The check:** an MQTT cable joins a client and a broker; an MQTT interface is a board with a network's (a Pico W's,
  a Pico 2 W's or an ESP32's).

### The page cross-origin isolated

An ESP32 device's Worker + Atomics back end (#5495) needs a SharedArrayBuffer, so the page is cross-origin isolated
(#5648, `core/cross-origin.js`): the local server sends `Cross-Origin-Opener-Policy: same-origin` and
`Cross-Origin-Embedder-Policy: require-corp` with every response; the browser edition's service worker adds them to the
page it serves (GitHub Pages sends none): isolated from its second load on (a first load is not reloaded under the
user's work; the message asks for a reload). What the app loads
from other origins is CORS `fetch`, WebSockets or WebRTC, which these headers allow. A page that is not isolated (the
downloaded Silinx.html, opened from a file) says why.

### The PIC24

The PIC24 comes first (#5479's phase 1): a course uses the Explorer 16/32 with the PIC24FJ1024GB610 next semester, and
it needs the emulation.

- **The emulator: Silinx's own** (#5480, decided): `packages/silinx-pic24`, in JS, as avr8js is for the AVR
  (`core/bench-sim-pic24.js`). gpsim and picsim are 8-bit only and PICSimLab has no 16-bit core; LabWired (MIT, Rust, a
  dsPIC33FJ32MC204 model) was weighed and is not used.
- **The core:** the PIC24F's 24-bit instructions, W0–W15, the addressing modes, the interrupts.
- **The Explorer 16/32's peripherals** (#5481): GPIO (the LEDs, the buttons), the Timers, UART, SPI, I²C, the ADC (the
  potentiometer, the temperature sensor), the character LCD through the PMP (blank, said, where the program has not made RS, R/W and E the port's
  and set a direction and an enable, active high, #11228), PPS. A UART's PERR and FERR are those of
  the character at the top of its receive buffer, each read of UxRXREG bringing the next one's; either error raises the
  UART's error interrupt (#9294). A UART turned off loses its UTXEN and UTXBRK too: on again, it sends once the program sets
  UTXEN (#11029). An SPI has a transmit buffer beside its shift register: a word written while one shifts waits (SPITBF) and goes out
  right after it, one more is lost and said; SRMT when none is left (#11030).
- **Its page registers**: DSRPAG and DSWPAG are 0 after every reset (#11028): a program that reads or writes above 0x7FFF
  before it sets them takes an address error trap, as on the chip. The dsPIC33E's are 1.
- **A trap or a reset the program repeats** (the PIC24 and the dsPIC33): a line in the console the first time, then at the 10th, the 100th,
  the 1000th…, with its count; two different ones are counted apart. A trap for a page register at 0 says what to set it to.
  The PIC16s', the PIC18's and the PIC32's emulators say such a line once in a run (#11038).
- **XC16**: Silinx's, Microchip's XC16 in WebAssembly (#7813), by default, on the local server, through the MCP and in
  the browser edition; or Microchip's, installed by the user like ISE, on the local server or in its Docker image on the
  ISE machine (#5482: compiling a PIC24 device's firmware, below).
- **MPLAB X's simulator is the oracle** (#5483): the same `.hex` in both, compared trace by trace, as ISE is the open
  toolchain's. Its traces of Silinx's own programs are kept for every PIC emulator but the PIC32's, with what is known to
  differ, each difference with its reason (`known.txt`, #10878); any other one fails.
- **Programming** (#8492, `core/pic24-program.js`, `server/pic24-program.js`): Program All and Program program the
  device's `.hex` over the board's on-board debugger, its PKOB4 (PICkit On Board 4), by the user's MPLAB IPE, its command
  line `ipecmd`: `-TPPKOB4 -TS<serial> -P24FJ1024GB610 -M -F<hex> -Y -OL` (its PKOB4 picked by its USB serial number;
  the whole device programmed, verified, released from reset to run); a PKOB4 with no serial number, the first ipecmd
  finds (a NOTE says so). `config.json`'s `paths.ipecmd` names it, else the PATH's `ipecmd.sh` / `ipecmd`, else the newest
  of MPLAB X's install folders (`/Applications/microchip/mplabx/<version>/`, `/opt/microchip/mplabx/…`,
  `C:\Program Files\Microchip\MPLABX\…`: in its `mplab_platform/mplab_ipe/` or `mplab_platform/bin/`, #10951); Silinx never installs it. Its lines in the console, its errors said with
  what to do (`… (no PKOB4 found: is the board connected, and not used by another program, MPLAB X or MPLAB IPE?)`,
  `… (the PKOB4 found no PIC24: is the board powered and its PIM in place?)`, a verify that fails). With no ipecmd the
  local server's Program says why and offers the `.hex` to load with MPLAB IPE (**Program the PIC24 Board**). A browser
  does not reach the PKOB4: its protocol is Microchip's own and not published (its CMSIS-DAP mode serves AVR and SAM
  parts, not a PIC24's ICSP), so the browser edition's Program refuses it (`the browser edition reaches no PKOB4 (its
  protocol is Microchip's own): load its … with MPLAB IPE, or program it from the local server`) and offers its `.hex`.
  MCP: `program_board` with `device`, its Identify (`identify`); `toolchain_info` says whether ipecmd is there.
- **Its device** (#5484): the Explorer 16/32 is a microcontroller's board of the bench (`explorer-1632`, `core/boards-mcu.js`
  MCU_BOARDS: the PIC24FJ1024GB610, its 84 port pins RA0–RG15 at 3.3 V, its UART the USB-UART's pins, TX RF5 and RX
  RF4, whichever UART module the program maps there through PPS). Its engine (`core/bench-sim-pic24.js`) is
  silinx-pic24's `Pic24Node` with the board around it (`Explorer1632`: the buttons' pull-ups, the potentiometer, the
  temperature sensor, the LCD, the EEPROM), behind the device contract (`pic24Contract`, its fidelity notes); its firmware
  is a `.hex` (no `.elf`). Its board is matched by its PKOB4's USB id (Microchip's vendor 04d8, any product but the
  MCP2221A's 00dd, its USB-UART, #8492). The Parts panel's **Explorer 16/32** places one on the bench; the check warns of a 5 V output on its 3.3 V
  inputs as on an FPGA's, but on those that take 5 V as digital inputs (#5496); a bench's UART cable takes the USB-UART's
  place (a terminal device is the computer on its USB).
  Its SPI and I²C cables (#6074) are the PIC24 the master, as the Arduino's: an SPI interface is one of its mikroBUS
  sockets' (`mikroBUS_A`: SCK RG6, MOSI RG8, MISO RG7, SS RG9; `mikroBUS_B`: SCK RB0, MOSI RF8, MISO RD2, SS RB2),
  where the program maps an SPI module through PPS (SS its own pin); its I²C interface `I2C1` is I2C1's pins (SCL
  RA14, SDA RA15, both sockets'). silinx-pic24 puts the modules' words and events on the pins as waveforms.
  A drawing in its folder is a unit of its C program on the device's registers (#5552: compiling a PIC24 device's
  firmware, below). The bench's Try it draws the
  board (Silinx's own drawing, `web/js/emulator-explorer.js`; `core/bench-emu-explorer.js`): its LCD's two rows, its
  LEDs D3 to D10 (RA0 to RA7), its buttons S3 to S6 held down while pressed (their pins the device's inputs; a button
  whose pin a cable drives is not one), its potentiometer R6 and its temperature sensor set on the board's model; the
  MCP's `try_it` with `controls` sets them (`S3` on, `R6` a value from 0 to 1, `TC1047A` in °C) and says what the
  board shows. The static editions bundle silinx-pic24 in the bench's worker. The board is a circuit's part
  too (#5484, `core/circuit-boards.js`): its I/O pin access headers J46 and J48, each hole a PIM's pin and so a device's
  (P17 RA0), drawn as the emulator draws it; a pin its board or its port pulls up a weak level in the circuit (its
  engine's `pulled()`). The **uart-fpga-pic24** example is its bench for the course
  (below, Example benches for a course).
- **XC16 in WebAssembly, the default** (#5491, its experiment done; #7813). XC16 is GCC 4.5.1 with Microchip's pic30
  back end and binutils, whose GPL source Microchip publishes ("MPLAB XC16 C-Compiler Source"). Silinx builds `cc1`,
  `as` and `ld` from it with Emscripten, chained by a driver of its own (as the Yosys WASM is driven), the same C
  compiled by Microchip's XC16 and by this build checked to give the same `.hex`; it is the default compiler, on the
  local server, through the MCP and in the browser edition, Microchip's XC16 only when config.json's `xc16.mode` asks
  for it (`server/xc16-compile.js`, `core/xc16-open-build.js`). Its package, `@silinx/xc16` (#7812), builds on Silinx's runtime: its helpers (#7810) give XC16's own libraries'
  results, `x != NaN` false as XC16 says (Pedro, 2026-12-08); its C library is picolibc 1.8.12 (#7816), `stdout`,
  `stderr` and `stdin` on UART1, XC16's smart IO off; its results XC16's libraries', `%g`'s too: its style chosen by
  the exponent before rounding, XC16's (`0.0001f` prints `1e-04`, C's `0.0001`; Pedro, 2026-12-08). Its runtime has
  XC16's `<libpic30.h>` delays (`__delay32`, `__delay_ms`, `__delay_us`: the same cycles, #5938), `#pragma config` by
  XC16's names and values from Silinx's own table of the configuration words (the same words as XC16's), and a crt0
  that starts a program with no initialised data (#7881) and writes each variable above 0x7FFF through its own page, DSWPAG set
  from its record (#11034, since 0.2.0); the drawings' C (the reactive model's) builds to XC16's own
  `.hex`. Its devices' database is XC16's trimmed to the board's device (#7811: 19.6 KB of 12.9 MB), the same `.hex` and
  messages, a small program's build in about a tenth of the time.
- **Where Silinx's emulator lives** (decided, Pedro, 2026-11-24): a monorepo package
  of its own, `packages/silinx-pic24`, as `silinx-fpga` is (its own changelog and npm releases, importing nothing from
  `core/` or `web/`), under the MIT licence (the rest of Silinx stays AGPL-3.0-only).

### The 8-bit PICs

Other Microchip families follow the PIC24 (#5506), on cores of Silinx's own in the same package (MIT): the mid-range first,
the PIC16F877A its first chip, then the enhanced mid-range, the PIC18, the dsPIC33 (the PIC24's core with the DSP engine)
and the PIC32. picsim and gpsim were weighed and are not used: their GPL and LGPL code cannot be in an MIT package. The
PIC16F877A is a device of the bench, on the PICDEM 2 Plus (`picdem2plus`), and the PIC16F628A, on the PICDEM 4 (`picdem4`),
whose sockets take a PIC16F627A, a PIC16F648A, a PIC16F88, a PIC16F819, a PIC16F818, a PIC12F675, a PIC12F629, a PIC16F676, a PIC16F630 or a PIC16F684 too.

- **The mid-range core** (`silinx-pic24/pic16`): the 35 instructions with their cycles, the four banks, the 8-level stack,
  the interrupts, Sleep, the resets, the configuration word, a `.hex` read. A program that overflows the stack, returns
  with it empty, runs into erased memory or holds an opcode the family has not is warned of, each once, and goes on as
  the device would (the opcode as a NOP). A `.hex` with no configuration word takes the erased one, said.
- **The PIC16F877A's ports, timers and watchdog** (`Pic16f877a`, the same entry): a port read is its pins' levels and a
  write its latch, so a read-modify-write can lose a bit as on the device; an analog pin reads as 0; an input that nothing
  drives reads as 0, or 1 with PORTB's pull-ups. Timer0, Timer1 and Timer2 count the instruction clock, Timer0 and Timer1
  a pin's edges too. The watchdog's time-out is the typical 18 ms. Warned of, each once: a pin the program drives that
  low-voltage programming (RB3) or the in-circuit debugger (RB6, RB7) takes, the Parallel Slave Port turned on (not
  emulated), a reset by the watchdog. Not emulated yet: the CCP modules' capture and
  compare modes, the USART's synchronous modes, the MSSP's SPI and I²C slave modes, the program memory's access by EECON1, the comparators.
- **Its A/D converter** gives a pin's voltage as 10 bits between its references, VDD and VSS or RA3 and RA2, after 12 TAD
  of its clock, the RC one in Sleep too. A pin the device drives converts as the level driven; one with no voltage given, as
  its level. Warned of, each once: a conversion started with the converter off, one less than 10 µs after its channel was
  selected, a TAD under 1.6 µs, a reference under 2 V; the result is given all the same.
- **Its CCP modules as PWMs**, CCP1 on RC2 and CCP2 on RC1: Timer2's period, a duty cycle of 10 bits taken at each period's
  start, its edges to the quarter of an instruction cycle. Warned of, each once: the pin an input in TRISC when the PWM
  runs, a capture or compare mode turned on (not emulated, the pin stays a port).
- **Its MSSP as an I²C master** is its pins: SCL (RC3) and SDA (RC4), open drain, SCL's period SSPADD + 1 instruction cycles,
  each start, repeated start, byte, acknowledge and stop as waveforms, a slave that holds SCL low waited for. The lines need
  pull-ups from outside: without them a start is a bus collision (BCLIF), said. Warned of too, each once: SSPBUF or SSPCON2's
  events written before the last event ended (not taken, as on the device), a byte lost with the last one unread, RC3 or RC4
  an output in TRISC, a mode not emulated turned on.
- **Its data EEPROM**, 256 bytes, starts with the `.hex`'s; a write takes the typical 4 ms, a reset in it leaves WRERR and the byte
  as it was. Warned of, each once: a write without WREN or without the sequence of 55h and AAh right before it, the program
  memory's access by EECON1 (not emulated).
- **Its USART**, asynchronous, is its pins: a frame sent is RC6's bits, one received RC7's, each read once at its middle.
  Warned of, each once: TXREG written before its last word was taken, a word lost to an overrun (nothing more is received
  until CREN is cleared), a synchronous mode turned on.
- **Behind the device contract** (`core/bench-sim-pic16.js`, `pic16Contract`): its 33 port pins, each an input and an
  output, and its 8 analog pins' voltages, at its supply (5 V when not given), its firmware a `.hex`, its fidelity
  notes. A firmware that is not read stops the device at once, said. A pin only pulled up, by PORTB or its board, is a weak 1. It is the bench's
  kind `mcu:pic16`, always on its board.
- **The PICDEM 2 Plus** (`Picdem2Plus`, the same entry; `pic16Contract`'s `board`), its first board, the older version,
  from its user's guide's edition of 2004 (DS51275B, whose schematic is that board's): the LEDs D2 to D5 on RB0 to RB3
  lit by a 1, S2 on RA4 and S3 on RB0 at 1 till pressed, S1 a reset, a 4 MHz oscillator, a 32.768 kHz crystal that
  clocks Timer1 when T1OSCEN is set. Its 16x2 LCD is always powered, with four data lines, RD0 to RD3, E on RA1, R/W on
  RA2 and RS on RA3; a write to it while it is busy is ignored and warned of, once. RA1 to RA3 are analog inputs after a
  reset: they drive the LCD once TRISA makes them outputs, but read as 0, so a `BSF` or `BCF` of PORTA clears the other
  lines' latches until ADCON1 makes them digital (0x06, or 0x0E with RA0 left analog for the potentiometer). How to tell
  the version: the older has "©2002" on its silkscreen and a header for each port (RA to RE); the newer has the
  connectors J3 and J4 instead, and its LCD's RS, R/W and E on RD4 to RD6, its power by RD7 (`PICDEM_2_PLUS.newerLcd`,
  in the package only; a write with the power off is ignored and warned of, once). Its potentiometer R16 is
  RA0's voltage, 0 to 5 V; its buzzer is said as the frequency on RC2; on RC3 and RC4, pulled up, are a 24LC256 at 0x50
  (erased at the start; a write takes 5 ms, not acknowledging meanwhile) and a TC74 at 0x4D, its temperature 25 °C until
  it is set (`core/bench-picdem-i2c.js`).
- **The PIC16F62XA and the PICDEM 4** (#10068): the PIC16F627A, PIC16F628A and PIC16F648A run by the same core, each a row of
  data (`src/pic16/device.js`), from their data sheet (DS40044G): their ports as the configuration word leaves them, the
  timers, CCP1's PWM, the USART's asynchronous mode, the comparators and their reference, the data EEPROM, the internal
  oscillator at 4 MHz and 48 kHz. `Picdem4` is Microchip's board around one, from its user's guide (DS51337B): its LEDs,
  buttons, potentiometers, clocks and jumpers, not its LCD (the messages its second PIC takes are not in the guide) nor its
  RS-232 port. The chip is the board's choice, the PIC16F628A its first (`pic16Contract`'s `chip` and `board`).
- **The PIC16F88** (#10068): a row of the same core, from its data sheet (DS30487D). Its seven analog pins by ANSEL, its A/D converter with the references of VCFG, CCP1 on RB0 or RB3
  (CCPMX), the USART on RB5 and RB2, the comparators, the data EEPROM, its internal oscillator from 31.25 kHz, a reset's, to
  8 MHz (OSCCON), its watchdog's periods (WDTCON), its second configuration word. Each said once and not emulated: the SSP,
  OSCTUNE, Timer1's oscillator as the device's clock, the program memory's access.
- **The PIC12F629 and PIC12F675** (#10068): the same core with one port of six pins, GPIO, from their data sheet (DS41190G).
  Pull-ups and the change interrupt a pin each (WPU, IOC), Timer1's gate, one comparator, the
  PIC12F675's A/D converter, 64 bytes of RAM in both banks. The program memory's last word is the factory's calibration (0x80 unless
  the `.hex` has one); the internal oscillator is 4 MHz whatever OSCCAL is, said when a program writes another value than that word's.
- **The PIC16F630 and PIC16F676** (#10068): the PIC12F629 and PIC12F675 with their port as PORTA and PORTC's six pins more, from
  their data sheet (DS40039F); the PIC16F676's A/D converter has eight channels. OSCCAL as theirs.
- **The PIC16F818 and PIC16F819** (#10068): two more rows, from their data sheet (DS39598F): the A/D
  converter's five channels on RA0 to RA4, CCP1 on RB2 or RB3 (CCPMX), the data EEPROM, the internal oscillator from 31.25 kHz to 8 MHz
  (OSCCON), no USART nor comparators. Said and not emulated: the SSP, OSCTUNE, the program memory's access.
- **The PIC16F684** (#10068): the PIC16F676's pins, from its data sheet (DS41202F): two comparators, Timer1's
  gate by T1G or comparator C2, Timer2, the enhanced CCP's PWM on RC5 alone, OSCCON (4 MHz after a reset), WDTCON. Said and not emulated:
  the PWM's other outputs and its shutdown, OSCTUNE, the ultra low-power wake-up, C2SYNC.
- **The PICDEM 2 Plus on the bench** (`core/bench-emu-picdem.js`): its part has the ports' headers (`RA PORT` to
  `RE PORT`, numbered from 0 as its silkscreen), a hole for each of the 33 port pins at 5 V, and the prototype area's
  nearest +5V and GND, in no connector, which power the breadboard. Drawn as the red board of
  2002, its LEDs, buttons, LCD, potentiometer, thermal sensor and buzzer are live in Try it; the MCP's `try_it` sets
  S1 to S3, `R16` (0 to 1) and `TC74` (°C) by `controls` and says what the board shows. Its cables are the USART's
  UART, to the RS-232 connector's pins, and the MSSP's I²C as the master.
- **The PICDEM 4 on the bench** (`core/bench-emu-picdem4.js`, #10068): its part has the prototype area's column J15, a hole for
  each of the PIC16F628A's 16 pins at 5 V (OSC2 its RA6, OSC1 its RA7), and the +5V and GND, which power the breadboard,
  numbered 1 to 18 from RB0 as its schematic has them.
  Drawn as the dark blue board of 2003, the device in its socket of 18 pins, the other sockets empty and the parts it comes
  without as their holes; Microchip's logo and name are left out. Its eight LEDs, S1 to S3 and its four potentiometers are
  live in Try it; the MCP's `try_it` sets `S1` to `S3`, `R33`, `R34`, `R15` and `R12` (0 to 1) by `controls`. Its LCD's
  glass stays blank and its RS-232 port is not joined: neither is simulated, and the LCD's tip and the guide say so. Its
  cable is the USART's UART, on RB2 and RB1, which are not its RS-232 connector's pins; the device has no I²C.
- **The chip in the PICDEM 4's socket** (`mcu` of its node, #10068): the PIC16F628A, a PIC16F627A, a PIC16F648A, a PIC16F88, a PIC16F819,
  a PIC16F818, a PIC12F675, a PIC12F629, a PIC16F676, a PIC16F630 or a PIC16F684
  (`mcus` of its row in `core/boards-mcu.js`), chosen by the device's Properties' **Chip** or the MCP's `edit_circuit`
  (`mcu`; `list_devices` gives a board's). It is written in the document when it is not the PIC16F628A, which a document with
  none has; a value the board does not take is refused as the document is read, with those it takes. New Project makes
  the PIC16F628A. The emulator, the C compiler, Check Syntax, the memory report, the analog pins, the fidelity's notes
  and the name on the drawn device follow it, and so do its pins' functions and levels (a PIC16F88 reads a high at 2 V on
  RA0 to RA3, a PIC16F628A at 4 V; a PIC12F675 at 2 V on GP0 and at 4 V on GP2, by its own pin and not the line it is on),
  Check Bench's warnings by them; so does the UART's cable, on a PIC16F88's RB5 and RB2, the RS-232
  connector's pins, whose port stays not joined. Changing it rewrites no program: Silinx's `.hex` for another chip is out of
  date (its record has the chip), so Build, Simulate and Try it make it again, and the compiler says on its line what the
  new chip has not; a `.hex` made elsewhere stays, and the run says what of it the chip does not hold. A change of the
  board takes its chip away. The grading keeps the PIC16F628A: an exercise is not made of another chip, and a submission
  with one is refused, said (IE).
- **An 8-pin chip on the PICDEM 4** (the PIC12F675 and the PIC12F629, #10068), drawn in the upper pins of the socket U5, U7 empty. Its
  pins are on the lines the board's schematic takes there (figure A-7): GP0, GP1 and GP2 on RA0's, RA1's and RA2's, GP3 on RA5's,
  GP4 on OSC2's and GP5 on OSC1's. The guide's table A-1 gives it S1 and RS-232 lines too: the schematic is followed, and no real
  board has settled it. So it has the LEDs D9, D11 and D13, S2 and the potentiometers R33, R34 and R15; the other
  parts stay at rest, their tips saying that they are on none of its pins. J15 keeps its 18 holes: those six are the chip's
  pins, by its names, and a wire in another is a warning of Check Bench. It has no USART, so no UART's cable. The row's `lines`
  in `core/boards-mcu.js` says it (`core/bench-circuit.js` reads it).
- **A 14-pin chip there** (the PIC16F676, the PIC16F630 and the PIC16F684, #10068), in the whole of U5, the same way: RA0 to RA5 on the lines of
  GP0 to GP5 above, RC0 to RC5 on RB0's to RB5's. So the LEDs D9, D11, D13, D8 and D10, S2 and S3, and the same three potentiometers.
- **A C compiler of Silinx's own** (`silinx-pic24/pic16-cc`, #10325; decided, Pedro, 2026-12-24: MIT, as the package): C to a
  `.hex` in JavaScript, for the PIC16F877A, PIC16F627A, PIC16F628A, PIC16F648A, PIC16F88, PIC12F629, PIC12F675, PIC16F630, PIC16F676, PIC16F818, PIC16F819 and PIC16F684, with no assembler or linker apart. The IDE,
  the MCP server and the grading build with it, in the browser and on the local server alike: nothing to install, download or
  trust. What it does not take is an
  error on its line, never other code: `float`, recursion, pointers to functions, assembly. Its `printf` and `sprintf` take whole numbers
  and text, their format read as it compiles; `printf` sends its characters by the program's `putch`, and a program without one is an
  error. It is made from
  the data sheets, Microchip's public guide and the C standard, with nothing of XC8 or SDCC in it, and is not a copy of XC8. Its
  results are compared with avr-gcc's by random programs run on both chips' emulators; the package's README says what
  it takes and what it warns of.
- **Their program** is C, every `.c` file of the device's folder (`core/pic16-device-build.js`), or a given `.hex`. Its Build
  makes `<id>/build/<id>.hex`, or the `.hex` the device's Firmware names, when Silinx makes it; the console has each error and warning on its file and
  line, and the memory used: the program words, and the RAM with the functions' own variables in it. Try it, Simulate and the
  MCP's build it first when it has changed. **A `.hex` made elsewhere** (XC8's), with C beside
  it, is never written over, as any microcontroller's (#10453, below: a firmware made outside Silinx). A new project has a starter `main.c`
  that XC8 reads too. Check Syntax warns of a header the compiler does not have. Its drawings make no code yet, and the
  debugger does not show its C's lines nor its variables yet. Silinx does not program the real
  board: Program says to load the `.hex` with MPLAB IPE and a PICkit on its ICD connector.
- Its reference is the PIC16F87XA's data sheet (DS39582C); MPLAB X's simulator is its oracle, as the PIC24's
  (`test/fixtures/pic16-mplab/`, and the PIC16F628A's in `test/fixtures/pic16f628a-mplab/`, #10878).

**The PIC18** (#5506), the PIC18F452 its first chip, has its core and its peripherals (`silinx-pic24/pic18`, MIT), and is no
device of the bench yet.

- **The core**: the 75 instructions of the plain 16-bit set with their cycles (a skip over a two-word instruction takes 3),
  the hardware multiplier, the 1536 bytes of data memory by bank or by the access bank, the three FSRs' five ways in, the
  31-level stack and the fast register stack, the table reads (the program memory, the ID locations, the configuration, the
  device ID) and the table writes' holding registers, the interrupts' two priorities or the one of the mid-range's, Sleep,
  the resets by their causes, the configuration registers, a `.hex` read. The extended instruction set is not the
  PIC18F452's: its opcodes are none.
- **The peripherals**: the ports with their latches (a write of PORT or LAT the latch, PORT read the pins, LAT read the
  latch), INT0 to INT2 and the PORTB change interrupt, whose mismatch ends when an instruction reads PORTB, the writing
  ones too but `MOVFF`; Timer0 to Timer3, a 16-bit one's low byte written with the high byte that the program put in
  TMRxH, by any instruction that only writes; the two CCP modules on Timer1 or Timer3 (CCP2 on RC1 or RB3, by the
  configuration); the USART (its TXIF valid from the second cycle after TXREG's write, not at once as the mid-range's,
  #11031), the A/D converter and the MSSP as an I2C master, the mid-range's; the data EEPROM and the
  program memory written by the program, which halts 2 ms; the watchdog with its postscaler. The clock is the board's,
  four times it with the PLL, up to 40 MHz, or Timer1's crystal by OSCCON. Not emulated, said when a program turns it on:
  the MSSP's SPI and slave modes, the Parallel Slave Port, the low-voltage detect, the configuration written by the
  program.
- **What it warns of**, each once, and goes on as the device would: the stack full or empty (a reset with STVREN, else an
  address lost or a return to 0), erased memory run or an address past the memory, an opcode the family has not (a NOP),
  a two-word instruction with no second word, `MOVFF` to PCL or to the top of the stack, which the instruction may not
  write (nothing is written), or to an interrupt control register while the interrupts are enabled, which the data sheet
  says not to do. A `.hex` with no configuration bytes takes the unprogrammed ones, said.
- **Its reference** is the PIC18FXX2's data sheet (DS39564C); MPLAB X's simulator is its oracle
  (`test/fixtures/pic18-mplab/`, #10878).

### The dsPIC33

The dsPIC33 (#5506) runs on the PIC24's core grown by the DSP engine, in the same package (`silinx-pic24/dspic`, MIT), in three
phases: the core, the chip around it, its board on the bench. All three are there: its board is the Explorer 16/32 below.

- **The core:** the PIC24's instructions, and the DSP engine's: two 40-bit accumulators, the products with their prefetches
  and write-back, MUL.xx to an accumulator, the saturation, rounding, fractional and integer modes, DO in hardware (four loops deep), modulo and
  bit-reversed addressing, the arithmetic error traps. A fifth DO in four is a software trap and enters no loop. An X
  prefetch in the Y data space, or a Y one outside it, reads 0 and is said once.
- **The dsPIC33E's own CPU:** CALL.L, GOTO.L, CPBxx, MOVPAG, MULW, REPEAT's 15 bits and its whole Wn; its own words for the
  computed RCALL, GOTO and BRA and for CPSxx; the Stack Frame Active bit through LNK, ULNK, calls, exceptions and returns;
  its cycles: 4 for a change of the PC, 5 for a CPBxx taken and a table read, 6 for a return (5 with an exception pending), 4
  more for a program word read as data, 1 more for a read of a register outside the CPU's. An exception's entry takes 13 cycles, or 9
  with CORCON's VAR set (9 to 13 on the device, DS70000600), and clears that bit, which no manual read says.
- **The dsPIC33EP512MU810's memory map:** 175,104 flash words, registers to 0x0FFF, 52 Kbytes of RAM from 0x1000 (the Y data space
  from 0x9000), the interrupt controller at 0x0800; an address with no memory reads 0. W15, and W14 while its frame is
  active, never go through a page. A pointer pre- or post-modified out of its page turns DSRPAG (a read's) or
  DSWPAG (a write's) by one and goes on at the next page's other end, as the data sheet's table 4-73 has it (#10958): past 0x1FF
  and 0x3FF, below page 1 and below 0x200 the page stays and the address is the base data space's. A register offset, modulo
  and bit-reversed addressing wrap in the page; a table instruction's address and a prefetch's turn none.
  The assembler places a program's data from 0x1000 to 0x7FFF at most and its stack after it, to the end of the RAM
  (`__SPLIM_init` 0xDFF0), as XC16's linker does for this device.
- **The dsPIC33EP512MU810 around the core** (`createMu810`): its configuration words at 0xF80004 (an absent one erased: the FRC
  over FRCDIV, the watchdog and the JTAG port on); its oscillator, the FRC at 7.37 MHz with OSCTUN, the PLL of PLLPRE, PLLDIV and
  PLLPOST, whose input, VCO and output out of the data sheet's ranges are said; the clock's registers kept through any reset but
  a power-on's; no direct switch between the two PLL sources, said and not done; its ports A to G (RG2 and RG3 inputs only)
  with the change notification on either edge; its pin select; Timer1 to Timer9 and the four 32-bit pairs, a flag one cycle after the count reaches PRx,
  none with a PRx of 0 (nor on the PIC24); UART1 to UART4; INT0
  to INT4; ADC1 and ADC2 on channel 0, by the program, INT0, Timer3, Timer5 or auto-convert, with the scan, ALTS and BUFM (channels 1 to 3, the
  PWM's triggers and the DMA are said; ADC2's scan register is taken at ADC1's offset, 0x0370, where the data sheet prints 0x0270);
  output compare 1 to 16 and input capture 1 to 16, all their pins through the pin select, their period by SYNCSEL from Timer1 to Timer5 or
  OC1 to OC9 (the other sources are said; an output compare's 11111 is its own period, OCxRS, as the family's manual, DS70358, has it, where the data
  sheet says no source); SPI1 to SPI4 as masters, 8 or 16 bits, SPI2 on its own pins (the framed modes and the enhanced buffer are said), no word received after an overflow until SPIROV is cleared; I2C1 and I2C2 as
  masters, on the pins FPOR's ALTI2Cx chooses (I2C1's standard ones are not in the package: said; the bit rate Fcy / (I2CxBRG + 2), the
  pins' delay of 110 to 130 ns not counted); the parallel port in its master modes, a read of PMDIN1 giving the cycle before's; the Explorer 16/32's LCD, its R/W on PMRD and its E on PMWR, only in
  Master Mode 1 with both enabled and active high: set otherwise, it takes nothing, as on the board, and the console says so; its watchdog and window, on 32 kHz as the data sheet counts its periods. Not modelled: the oscillators' start-up and
  the PLL's lock times, the fail-safe clock monitor, two-speed start-up, ROI, a timer's external clock pin, the Peripheral Module
  Disable registers.
- **Its node and its board, in the package:** `DspicNode` runs a program's HEX file as the PIC24's node does, and `DspicExplorer1632` is the
  Explorer 16/32 with this chip's PIM (MA330025-1) and its jumpers for a program without USB: the LEDs, buttons, potentiometer, thermometer, LCD and
  USB-UART on the same port pins as the PIC24's, the EEPROM's CS on RD12, its data on SPI2's own pins. As on the board, a program first clears
  ANSELD for S3 and S6 and ANSELE for the LCD, and turns the JTAG port off for D3, D4, D7 and D8.
- **What it does not emulate yet is said:** a program that turns on CAN, USB, DMA, the PWM, an encoder, the DCI, the CRC, the clock-calendar, a comparator, the auxiliary PLL or
  the reference clock is told once; their registers are memory. A flash write ends at once and changes nothing.
- **The PIC24 is not changed by it:** the DSP instructions are illegal on it, as on the device, and it loads none of them.
- Its reference is the Programmer's Reference Manual (DS70000157) and its worked examples, its registers and addressing the
  dsPIC33EP512MU810's data sheet (DS70616); its encodings are checked against xc16-as; MPLAB X's simulator is its oracle
  (`test/fixtures/dspic33-mplab/`, #10949).
- **Its board on the bench** (`explorer-1632-dspic33`, `core/bench-sim-dspic33.js`): the Explorer 16/32 with the
  dsPIC33EP512MU810's plug-in module (MA330025-1), named "Explorer 16/32 (dsPIC33EP512MU810)": each plug-in module is a board of
  its own (decided, Pedro, 2026-12-25), one table telling them apart (`core/explorer-boards.js`); the PIC24's board stays as it is.
  It has the chip's 83 port pins at 3.3 V, RG2 and RG3 inputs only (its USB's pins), the USB-UART on RF5 (TX) and RF4 (RX).
  Its LCD, LEDs, buttons, potentiometer, temperature sensor and EEPROM are the PIC24's board's, by this module's pins, and so are
  its drawing, its headers J46 and J48 (P25 RB0, P17 RA0) and the MCP's `controls`.
- **Two buses the board has not with this module**, each an error of Check Bench that says why (decided, 2026-12-25): the mikroBUS
  sockets' I²C (their SCL and SDA are on RG2 and RG3, inputs only) and socket B's SPI (its MISO is on VBUS, no port). Its one SPI is
  `mikroBUS_A` (SCK RG6, MOSI RG8, MISO RG7, SS RG9).
- **Its program** (#11044) is C, with assembly (`.s`) beside it, built by XC16 as the PIC24's: Silinx's by default,
  on the local server, through the MCP and in the browser edition; Microchip's when config.json asks for it, where it has the dsPIC33E's support (else the Build is refused, saying so). Or it is a given `.hex`. A new project has a starter
  `main.c` (its LED D3 blinked at the FRC's 3.685 MHz), its firmware `dspic/build/dspic.hex` built when it first runs. Try it calls its
  C functions, Simulate stops at its lines and shows its global variables, and it is graded, all as the PIC24's.
- **Its stack ends at 0x7FF0** with Silinx's XC16, where Microchip's linker lets it grow to the RAM's end: above 0x7FFF a plain
  pointer to a local variable would read another page. The variables, the heap and the stack share about 28 KB, and a deeper stack
  is a Stack error; a large array goes in the other 24 KB, with `__eds__` and `space(eds)`.
- **Its assembly** (`.s`) is built by XC16 too, a program all in assembly as well (its `_main` called by the start-up code):
  silinx-pic24's assembler builds the PIC24's alone.
- **A drawing's C** (#11169, `core/reactive-c-pic24.js`): a state diagram, an ASM chart, a Petri net or a truth table in the device's
  folder, or a Library one it lists, is a unit of its program as the PIC24's is (compiling a PIC24 device's firmware, below), made
  from the moment the drawing is, on this chip's registers: `ANSELx` where the PIC24's is `ANSx`. Its ports' pins are the device's GPIO interfaces named
  as the ports, else the buttons, the LEDs and the pins this module leaves free: RG0 is one, and RD12, the EEPROM's CS here, is not
  (a port given it is warned of); an output given RG2 or RG3 is an error; RB0, RB1, RB6 and RB7 are taken only when given. The
  tests build each kind of drawing with Silinx's XC16, no warning, and run it against the same drawing on the PIC24 and against its model.
- **The real board** is not programmed by Silinx: Program says to load the `.hex` with MPLAB IPE, by the board's own debugger (PKOB4).
- **37 of its port pins take 5 V** while the board is powered, as its data sheet's pin diagram marks them (RA0 to RA5, RD0 to RD5, RF0 to
  RF5…); the pins that are analog inputs, among them all of RB and RE, do not.
- Its reference is its data sheet (DS70616G) and the family's manuals; of its peripherals, Timer1 alone is compared with MPLAB X's simulator.

### The PIC32

The PIC32MX runs on a MIPS32 core of Silinx's own, in the same package (#5506), not on QEMU: in the browser, with nothing
to install. The PIC32MZ is not decided; the Cortex-M ones (PIC32CM, PIC32CX) are for `silinx-cortexm`. Its first chip is the
PIC32MX360F512L, on the Explorer 16/32 by its plug-in module.

- **The core** (`silinx-pic24/pic32`): MIPS32 release 2's integer instructions with their delay slots, MIPS16e, coprocessor
  0, the exceptions and the external interrupt controller's vectors, the shadow register set, the fixed mapping of the
  addresses, WAIT, a `.hex` read with its configuration words.
- **Warned of**, each once: an exception that the program did not ask for, with its reason (an address misaligned or with no
  memory, an instruction the core has not, floating point), a division by zero, a jump in another's delay slot, a coprocessor 0
  register that is not there or not emulated, an access to an address with nothing there whose bus error BMXCON turns off
  (no exception, 0 read, #10985), Status's reversed bytes, a `.hex` with no configuration words, no program at the
  reset's address or bytes outside the chip. A handler that raises an exception at its first instruction stops the run, said.
- **The PIC32MX360F512L's peripherals:** the interrupt controller, the ports with their SET, CLR and INV registers and their
  change notification, the clocks (the PLL, the configuration words' choice, a change of clock by the program, the lock of
  SYSKEY), the five timers, the two UARTs and the two SPI modules, bit by bit on their pins, the A/D converter, the parallel
  master port with its strobes, its waits and its multiplexed addresses on the pins, the watchdog
  and the resets, Idle and Sleep. The memories' and the flash's timing registers are kept, with no effect (of BMXCON, the bus errors' enables have theirs). **Not emulated**, said
  when the program touches one of their registers (it reads 0 and ignores writes): the I2C modules, the input captures and the
  output compares, the parallel port as a slave, the DMA, the comparators and their reference, the real-time clock, the flash's
  programming, the CRC; of those emulated, the UARTs' infrared, measure of the bauds, simplex RTS and automatic addresses, and
  the SPI's framed mode.
- **Said too**, each once: a clock outside the data sheet's limits (the PLL's input, 80 MHz, the converter's 65 ns), an oscillator
  with no crystal, a change of clock that the chip refuses, a write with the system locked, a character or a word lost by a
  write to a full buffer, a port's pin that JTAG holds, a reset or a wake by the watchdog.
- **Behind the device contract** (`core/bench-sim-pic32.js`, `pic32Contract`): its 85 port pins, each an input and an
  output at 3.3 V, and the voltages of its 16 analog ones (RB0 to RB15), its firmware a `.hex`, its fidelity notes. An
  input changes at its own cycle of the system clock, and the time follows the clock as the program changes it. A pin only
  pulled up is a weak 1; a port's open drain at 0 shorts nothing. A firmware that is not read stops the device at once,
  said. A program whose exception handler fails goes no further, but the peripherals run on, so its watchdog's reset starts
  it again.
- **Its board on the bench** (`explorer-1632-pic32`): the Explorer 16/32 with the PIC32MX360F512L's plug-in module, named
  "Explorer 16/32 (PIC32MX360F512L)", a board of its own as the dsPIC33's (`core/explorer-boards.js`). It has the chip's 85 port pins at
  3.3 V, the USB-UART on RF5 (TX) and RF4 (RX), and an SPI bus on each mikroBUS socket: `mikroBUS_A` (SPI2: SCK RG6, MOSI RG8,
  MISO RG7, SS RG9) and `mikroBUS_B` (SPI1: SCK RF6, MOSI RF8, MISO RF7, SS RB2). Its LCD, LEDs, buttons, potentiometer,
  temperature sensor and EEPROM are the PIC24's board's, by this module's pins (each its chip's pin of the same number,
  DS61147B), and so are its drawing, its headers (P25 RB0, P17 RA0) and the MCP's `controls`.
- **Its LCD is on the pins:** it takes RS and R/W as E rises and a write's data as E falls, whether the parallel port moves them or
  the program does. The EEPROM hears SPI2's words while its CS (RD12) is low; one of 16 or 32 bits is its bytes, the highest first.
- **No I²C yet:** the sockets' SCL and SDA are on RG2 and RG3 (I2C1), which work on the real board, but the emulator has no I²C
  module: an I²C interface is an error of Check Bench that says so.
- **LEDs D3, D4, D7 and D8** are on the JTAG port's pins (RA0, RA1, RA4, RA5): the program clears DDPCON's JTAGEN first, or
  a warning says that the port does not drive them. The starter does.
- **63 of its port pins take 5 V** while the board is powered, as its data sheet's pin diagram marks them; RB0 to RB15, RA9,
  RA10 and RC12 to RC15 do not.
- **Its program** is C (`.c`, `.h`) in its folder, or a given `.hex`. **Build** compiles it by the GNU Project's GCC 16.2.0 and
  binutils 2.45 in WebAssembly, the package `@silinx/mips-gcc` (#11103, `core/pic32-device-build.js`), in the browser and on the
  local server alike, and gives the same `.hex`. A new project has a starter `main.c` (its LED D3 blinked, by the core's timer at
  the FRC's 8 MHz), its firmware `pic32/build/pic32.hex`, which its first Build makes; Build All, Program, Try it and Simulate
  build it when it is not up to date. A `.hex` made elsewhere (XC32's) is left as it is, as every device's (#10453).
  - Each `.c` of the folder is compiled (`-Os`, `-g`) and linked with Silinx's runtime: its start-up code, its linker script, its
    `<xc.h>`, `<sys/attribs.h>` and `<p32mx360f512l.h>` (the registers and their bits by the data sheet's names, `#pragma config`,
    interrupt functions by `__ISR`), and picolibc, the C library. No file of Microchip's is in it: a program that needs XC32's own
    libraries (`<plib.h>`, Harmony) is XC32's.
  - The compiler's errors and warnings are the console's lines, by the project's file and line, as are a name that no file
    defines and a setting of `#pragma config` that the chip has not.
  - Its package is pinned (`core/mips-gcc-pin.js`), never shipped nor a dependency: its tarball (10 MB) is downloaded from npm's
    registry by the first build, its SHA-512 checked, and kept (the local server's in `~/.silinx/mips-gcc/`, the browser's in Cache
    Storage). When it is not kept and cannot be downloaded, Build fails with an ERROR line that says so, and the next build tries
    again.
  - Its program is graded, on its pins and its USB-UART's text.
  - Its examples are the dsPIC33's five, on this chip's registers: `blinky-pic32`, `traffic-pic32`, `stopwatch-pic32`,
    `clock-pic32` and `lock-pic32`.
  - **Not yet**: its drawings make no code, an assembly file is not built, the debugger shows no line nor variable of its C, and Try
    it calls none of its functions alone.
- **Programmed by hand:** Program says to load the `.hex` with MPLAB IPE, by the board's own debugger (PKOB4).
- **Checked against** Microchip's documents: coprocessor 0, the modes and a reset's values (DS61113E), the interrupts' vectors and
  register sets (DS61108E), the memories, the instructions' names and effects and the divider's latencies (DS61143H; the manual's
  figures for a division differ, and the data sheet's, the chip's own, are used). MIPS32's encodings agree with
  the tests of LLVM's assembler (`llvm/test/MC/Mips`, `llvmorg-23.1.8`). EXT, MOVZ, MOVN, RDPGPR, WRPGPR and MIPS16e
  have no bytes there and none in Microchip's documents: MPLAB X's simulator checks them. It is the whole chip's oracle
  (`test/fixtures/pic32-mplab/`, #10976), but for the known differences listed there. **Not checked** with a device.
  The peripherals: each against its section of the family's manual, and the data sheet's register map, pins and limits, which win
  where the two differ.

### The general model's risks

- **Licences:** Microchip's XC16 and MPLAB X are proprietary, installed by the user and never shipped; Silinx's
  `@silinx/xc16`, built from XC16's GPL source, is not shipped either but downloaded from npm on first use
  (`core/xc16-pin.js`); a clang in WebAssembly is
  heavy.
- **Fidelity** is said per device (#5499): what its engine models, approximates and leaves out. One source: the engine's
  own notes, its `…_FIDELITY` list, by kind of device in `core/bench-kinds.js` (`fidelity`: one list an engine, a Pico's
  MicroPython, CircuitPython and C apart, an ESP32-C3's MicroPython and C; an ESP32 and an ESP32-S3 have MicroPython's
  alone). They reach the user in three places:
  - **short, when the bench runs:** Simulate Bench, Simulate Device and Try it say in the console what is not simulated, one
    line for the devices that share an engine (`uno, nano: not simulated: …`), once a project while the page is open, not
    at every run (`core/bench-fidelity.js`); the MCP's `check_drawing` of a bench, `simulate` and `try_it` say the same
    lines, their texts in their data (`notSimulated`). A device whose engine leaves nothing out has no line, nor has a real
    board on the bench (#9248), which nothing emulates; an ESP32 in QEMU (#9773) has its own;
  - **whole, in the device's Part Info:** its section Simulation, every note of every engine it can run on, a Zynq board's
    processing system and an ESP32's real firmware in QEMU too, and which of a Zynq board's own parts the bench has or not (its LEDs and buttons, its HDMI, its
    audio: `PS_BOARD_FIDELITY`, an entry for each board with a processing system, asked of a new one by the notes'
    test), and a processor board's own notes, beside its engine's (`MCU_BOARD_FIDELITY`: the ESP32 DevKit V1's, the XIAOs', the ESP32-C3 SuperMini's, the Arduino Nano ESP32's, the ESP8266 boards' and the Nano 33 BLE Rev2's); the MCP's
    `part_info` the same;
  - **when a program uses it:** a warning, once a run, that names what the program uses and what happens instead (an
    Arduino's SPI as a peripheral, a Pico's second core, an MQTT client's QoS 1, an FPGA's second clock), never a silent
    wrong result.
  Every note and warning has its Portuguese, and so has all that an Arduino's (#10192), the STM32's, the RP2350's, the
  PICs', the MSP430's and the ESP32-C3's (in C, #9232) engines say of a running program, its faults and resets too (#9830) (`web/js/i18n-fidelity.js`;
  `test/i18n-fidelity.test.js` and `test/i18n-engine-warnings.test.js` read them from the code, `test/i18n-avr-warnings.test.js`
  from an Arduino's runs).
- **Electrical consistency:** 3.3 V against 5 V is checked on every port, whatever the device kinds.
- **One board database:** each board's pins, peripherals, voltages, clocks and connectors, in one place for the
  editors, the check, the emulator and the circuit.
- **Joint debugging:** one logic analyzer for the whole bench; a CPU's breakpoint stops the whole bench's time.
- **An RTOS** is not covered by the tick model.
- **Performance:** a Worker per device where one Worker is not enough.
- **MCP parity** (#2674) for every new device kind: its tools ship with it.

## The bench, its parts and its cables

Every project has a **bench**, `bench.circ.json`, a circuit of the project edited in the Circuit editor (the bench-only
design, #6431; #6590), and is what its bench holds (#7925: no kind of project). New Project's Start with only chooses what
it begins with (#5041): Circuit, Single device (one board), or Multi-device, an empty bench (#6328) or a bench example
(`uart-avr`, #4702). There is no System document and no System editor any more (#6678). What the bench is made of:

- **the devices are the bench's board and instrument parts** (#6433): an FPGA board, an Arduino Uno, Nano, Pro Mini (5 V or 3.3 V), Mega 2560, Leonardo or Uno R4
  Minima, a SparkFun Pro Micro (5 V or 3.3 V), the Explorer 16/32, the PICDEM 2 Plus, the PICDEM 4, a Raspberry Pi Pico, Pico W, Pico 2 or Pico 2 W, an ESP32 DevKitC, DevKit V1, ESP32-C3 or ESP32-S3, a XIAO ESP32C3 or ESP32S3, an ESP32-C3 SuperMini, an Arduino Nano ESP32, a D1 mini, a NodeMCU, an Arduino Nano 33 BLE Rev2, a BBC micro:bit v2,
  a Nucleo-F401RE or -F446RE, a Blue Pill or a Black Pill (STM32), an MSP430 LaunchPad (G2ET, FR2433) (`core/boards-mcu.js` MCU_BOARDS), a Zynq
  board, the Terminal and the MQTT broker. A
  part's **label names its device** (`uno`, `fpga`, `term`), and is its folder's name; its device's settings (an FPGA's top
  module, variant, speed grade (`speed`, when not its device's first, #7892), constraints file (the first and the last not in its Properties since #7594), a Zynq's PS program, a microcontroller's firmware, language and runtime, a board's
  USB id) and its interfaces are the part's properties, edited in its Properties panel (`core/bench-node.js`, the MCP's
  `edit_circuit` `set` and `interface`);
- **the cables** (#6328): a cable joins an interface of one part to one of the same kind on another, drawn with the
  Cable tool (below);
- **the bench's own circuit** (the engine's circuit device `bench`): the other parts on it (a breadboard, LEDs,
  switches, a level shifter, a sensor) and their wires to the boards' pins;
- **an MQTT broker** joins the boards that name it, a network with no cable.

`core/bench-doc.js` `benchModelOf` reads the bench as the engine's model: one device per board and instrument part, in
the bench's order, the bench's circuit after them, the cables; it is the model `core/bench-doc.js` describes (`{ name,
nodes, links }`, the engine's names, #7926), which the check, the simulation, Try it, the build and programming plan and
the MCP read. Nothing of it is stored apart from the bench: the bench is the one source of truth, and its `system` field
keeps the bench's name. A System document of before (`<name>.sys.json`, #4697) is read only to migrate its project
onto its bench (#6477, below).

Every project is read so (#5437, #5416's phase 3, `core/project-bench-model.js`, read only), from its bench and its
`silinx.json` with nothing written (format 6, #7925: its boards, devices and tops read from its bench): a lone FPGA is
one device (its board, device, top module and constraints) and no cable, a device like any other (#7200), named by its
folder (`basys2`), where its files are. The MCP's `project_info` gives it, and `core/project-device-info.js` gives any
project's devices (#5414, #5416's phase 2).

- **Its canvas is the bench**, in the Circuit editor: the Parts panel places the boards and the instruments, the Cable
  tool joins their interfaces, and a part's Properties edit its device's settings and interfaces; each edit is one of
  `core/bench-edit.js` (`core/bench-node.js`), with the same checks and words as the MCP's `edit_circuit`'s.
- **Each device of a kind with sources** (an FPGA, a design, a microcontroller) has its **base language** (`lang`,
  #5488): VHDL or Verilog for an FPGA or a design device (Verilog in SystemVerilog with its `verilogStandard: 'sv'`, #8034),
  C, C++ or MicroPython for a microcontroller. An FPGA with none of its own follows the project's Preferred Language and
  VHDL standard (#7629: its language list's (default), first;
  `core/preferred-language.js` deviceLanguage, its badge and `project_info`'s `langDefault` saying which, `edit_circuit`
  `set` `lang: ''` clearing it); a drawing's or a new source's HDL in an FPGA's folder follows its device's language and
  VHDL standard, VHDL-93 too (#7710, #7727: pathDeviceLanguage, the interface and the MCP's `new_source` alike). The
  design checks (Check Syntax, the check as one types, the labs, the grading) take each VHDL file in its standard (its
  own, its drawing's, its device's, else the project's: `core/preferred-language.js` withStandards): an `out` port read,
  by a statement, by a process's or a wait's sensitivity list that names it (#11591) or by an instance's input it is connected
  to (#11584), is an error in VHDL-93 (`Object <q> of mode OUT can not be read.`, at the line that names it: for a process,
  its list's and the first of its statements') and legal in VHDL-2008 (#9742), as a condition of a `std_logic` is (#9697, PROJECT.md: the types of VHDL's expressions).
  What nothing assigns of a signal or an output port whose rest is assigned is a warning, in VHDL and in Verilog, with XST's
  words (#11592, `core/lint-undriven.js`): one for each range of a vector's bits (`Signal <s<1:0>> is used but never
  assigned…`, Xst:653; `Output <n<1:0>> is never assigned.`, Xst:1306 the top's, 1305 an inner unit's), for each element of an
  array (`s<3>`, a part of it `s<3><1:0>`; elements side by side in one, `s<1:2>`, Xst:1781) and each field of a record (`s.y`,
  `s.y<0>`), with the value they keep: the initial one, a port's default, else 0. Nothing is said of what nothing reads, of
  what is deeper than an array's or a record's vectors, nor where the bits written are not known: a Verilog loop's variable or
  `initial` block, a changing index into an array, a procedure or a task. A
  microcontroller with none is C. Its folder is named by its id (`core/bench-layout.js`: the device's paths, the traversals
  refused, what mixes in a device: VHDL with Verilog, C with C++ and assembly).
- **A device is a folder** (#5488): its files (an FPGA device's modules, a microcontroller's firmware) in `<id>/`, the
  bench `bench.circ.json` at the project's root (`core/bench-doc.js`; an example's `bench/bench.circ.json` moved there when
  the project opens, `core/project-open.js`); the edits refuse a firmware outside its device's folder. A device renamed (its part's label, in its
  Properties or by the MCP's `edit_circuit`) renames its folder, its files' entries, the drawings' cables and its cables'
  ends following (#6683; once, whatever the saves of its bench asked meanwhile, made one after the other, #10857), and what the project's settings keep by its name (#9826, `core/project-entries.js`
  renameDeviceSettings): its tick and its model in the Try it Properties, its tick, its real board, its triggers and its
  breakpoints in the Simulation Properties; and the project's stimulus files, which name it (#10016,
  `core/bench-stimulus-rename.js`): their steps' devices and terminals, a board's own too (`uno.usb`), the rest of each file as it
  was written, one that is no stimulus file this version reads left as it is; a change of board that renames it, the same; a part removed keeps its folder on the disk and in the Files view, its sources out of the
  project (#7570, the maintainer's decision: a question naming them first, one Undo; Add to Project, or a device of the
  folder's name placed again, brings them back, its top its folder's one root; `core/device-remove.js`; a lone device's
  the same, its top and test bench unset with them, #7588); the MCP's
  `delete_folders` moves the folder to the workspace's `.trash` instead. The cables and MQTT links of a device deleted or cut go with it, named in the
  question, in the console and in the MCP's answer, the same Undo bringing them back (#11685; `core/circuit-edit.js` deleteItem); the paste of
  a device cut, that device again under its name, puts them back where both ends are there and on no other cable, and says those put back and those
  that are not (`core/circuit-cut.js`). A bench
  saved with a cable of a device it has not is opened as it is: Check Bench names the cable, and the Circuit editor's Properties, with nothing
  selected, list it with a Delete (`core/circuit-cables.js` strayCables). A device changed for another board (#7604, its
  Change…, the MCP's `change_device`, `core/device-change.js`; a chip's speed grade not given its default, alone or beside other devices, #11644): its part replaced in place, its interfaces on the same
  connectors (else the first free Pmod, else removed with their cables), its wires on the pins of the same names (to or from
  a board whose supply is called VCC, a Pro Mini's: its pins' own supply on the other's, an Uno's 5V on its VCC, else one of the same voltage, else
  removed, an Uno's 3V3 on a Pro Mini at 5 V, #10121), its
  constraints remapped by its pins' names and Auto-assign, in the new format, its `led` on the new board's own LEDs first where a new project's is (#10451); its top's clock and levels, the defaults of its
  generics, the new board's, in a project of one device or of several (#3710, #9804), a warning
  for a value the user wrote that it overwrites (not the old board's) and for one it keeps (no literal); a name that is the old board's default
  following the new one, its folder with it. Changed for its own chip (board none: a part, a package): on another
  package than its device's of before, one whose pins Silinx knows, its constraints' pins chosen by Silinx among the
  package's free I/O pins as New Project chooses them on a bare chip ([PROJECT.md](PROJECT.md), #8049; `core/chip-bench.js`
  chosenPins, the same function, #8078), written in the device's format with their I/O standards (but one the chip's family does not have, #10539) and clocks kept, its
  header saying so, and the console's line saying how many and to change them in I/O Pin Planning (a port with no pin a
  warning); on the same package, or one Silinx knows not, its constraints kept and the warning to check its pins. A change that fails halfway is taken back, the project as it was,
  said, with no Undo step left ([PROJECT.md](PROJECT.md), #9369). A processor board changed for one with another chip (an
  Uno for a Mega 2560, #10121) takes the firmware its Build made with it no further: its `.hex` goes to the trash and the
  next build makes the new chip's; a `.hex` the user gave is kept, with a warning to build it again. A folder is a path's, in every store (git's and a zip's too): a new device has none
  until its first file. An FPGA device is built from its folder alone (`build/nodes/<id>/`).
  In a workspace folder of the browser edition a build first removes the outputs of the one before, and says in a WARNING line
  one that cannot be removed (#10853).
- **The Design pane** (#5488, #6537, the one tree of [PROJECT.md](PROJECT.md), #7429): the project's row on top, which
  is the bench's (#7642, #7593: its `[Circuit]` badge opening `bench.circ.json`, no file named, its path the row's tip;
  no Bench row under it), and under it one branch per board with its folder's rows: an FPGA device's module and its
  hierarchy, its folder's other modules, drawings and packages (its constraints file on the Implementation
  tab, above its processes, #6316, #8388); a microcontroller's drawings, their last badge its base language's (`[C]`, no schematic: hardware), its
  firmware, then its folder's sources; each module's row as anywhere (its drawing's badge first, its HDL's last). The
  project's row's menu: Open, **Check Bench**, **Try it**, and the processes no task's tree shows (#6423:
  Implement Bench). Add Source puts a source at the place of the `[Add Source]` tag clicked (the project's row, each
  device's, the Library's: #7593), else of the selected row, else the default, in that place's language, never asked
  (#7592, #7615; PROJECT.md's two scopes); the MCP's `new_source` its `node` or `location`. A device's sub-folders (a Zynq's PL and PS,
  #4679) will be rows of its branch.
- **A project has no `board` of its own.** Each FPGA device's top is a module of the project (HDL or a drawing), on its
  own board part, has its pins in its own constraints file (#5581), and is built with the flow of that board's family.

| Device | Holds | Board |
|---|---|---|
| FPGA | a module of the project (HDL or a drawing) as the device's top | a Silinx board and its pins |
| Microcontroller | its program: C, C++, an Arduino sketch or assembly built by its toolchain (Build), MicroPython or CircuitPython (`.py`), or a given `.hex` / `.elf` / `.uf2` | Arduino Uno / Nano / Pro Mini (ATmega328P; the Pro Mini #10121, the one at 3.3 V #10430), Mega 2560 (ATmega2560, #10121), Leonardo and SparkFun Pro Micro (ATmega32U4, #10121; the one at 3.3 V #10430), Arduino Uno R4 Minima and WiFi (RA4M1, #10124), the Explorer 16/32 (PIC24FJ1024GB610, #5484; with its dsPIC33EP512MU810 or its PIC32MX360F512L module, #5506), the PICDEM 2 Plus (PIC16F877A, #5506) and PICDEM 4 (PIC16F628A, #10068), Raspberry Pi Pico, Pico W, Pico 2 and Pico 2 W, ESP32 DevKitC, DevKit V1, ESP32-C3 and ESP32-S3, XIAO ESP32C3 and ESP32S3, ESP32-C3 SuperMini, Arduino Nano ESP32, LOLIN D1 mini, NodeMCU DevKit v1.0, Arduino Nano 33 BLE Rev2, BBC micro:bit v2, Nucleo-F401RE, Nucleo-F446RE, Blue Pill and Black Pill (STM32), MSP-EXP430G2ET and MSP-EXP430FR2433 (`core/bench-doc.js` MCU_BOARDS) |
| Circuit | a `.circ.json` (breadboards, 74xx, an Arduino on a breadboard) | — |
| Instrument | a serial terminal, an MQTT broker (a potentiometer, a sensor, an OLED or a servo is a part of the bench's circuit) | — |
| Zynq (with its roadmap) | the PS's program and the PL's module | Zybo Z7, Arty Z7, PYNQ-Z1, PYNQ-Z2, Cora Z7 |

**A firmware file that is damaged is refused, never run in part** (#9288), with what is wrong: a `.hex` with no
end-of-file record (`no end-of-file record: the file is cut short`), with a line that is not an Intel HEX record, or with
a record whose length or checksum is wrong; a `.uf2` with blocks missing, by the numbers and the total its blocks carry
(`a UF2 file with 3 of its 1302 blocks missing (the first, block 17): the file is cut short or damaged`). A UF2's blocks may
be in any order, and a file may hold several programs, each numbered on its own.

**A cable joins an interface of one device to one of another, and has a kind:**

| Cable | Signals | Its parameters | Checked |
|---|---|---|---|
| GPIO | 1..n wires | direction | one driver per wire, directions, **an output on an input of a lower level**, 5 V on 3.3 V, and one of a higher level that may not read its high (warnings) |
| UART | TX → RX, RX ← TX | baud, frame (8N1…) | the same baud and frame at both ends, TX crossed with RX |
| SPI | SCLK, MOSI, MISO, CS | mode, frequency | one master, the same mode and rate |
| I²C | SDA, SCL (open-drain) | frequency | one master, the same rate |
| Network (MQTT) | topics | broker | a client and a broker (a topic nobody published to is in the run's report) |

A Zynq's PS and PL are one device: their AXI-Lite register map is its `psMap`, no cable.

**SPI** (#5214): an Arduino is the master on its board's SPI (SCK D13, MOSI D11, MISO D12; SS D10 its program's own
pin), an FPGA device the peripheral on four ports of its module (`{ name, kind: 'spi', sck, mosi, miso, ss, hz, mode }`).
The AVR device draws SCK and MOSI from the byte its program writes to SPDR, at its clock divider and mode
(`core/bench-sim-avr-spi.js`), and reads MISO at each sampling edge from the levels it got. Each of the cable's four
wires has a fixed latency of a sixteenth of the interface's SCK period, so that MISO's answer is back before the next
edge; SS floating reads high (the cable's `pull`). The decoder (`decodeSpi`) gives each transfer's MOSI and MISO bytes,
and warns when the program's SCK is faster than the interface says. A board part's **+ SPI** in its Properties adds either end (an
FPGA device's ports found by their names), and the **spi-avr** example shows it: an Arduino's count every 47 ms, the FPGA's
LEDs, its answer on the Arduino's D2..D7.

**The AVR engine reads its chip and its board from one table** (#10121, `core/avr-chips.js`): a chip's memories, its return
address, the port pin of each peripheral and avr8js's configuration of it; a board's chip, the port pin of each of its header's
pins and its bootloader's cycles. `core/bench-sim-avr.js` and its modules name no chip and no pin of their own, so another AVR
board is a description there, plus what its chip has that the ATmega328P has not. The boards it has: the Uno, the Nano, the
Pro Mini, the Mega 2560, the Leonardo and the Pro Micro.

**The Arduino Mega 2560** (#10121, `arduino-mega`) runs its ATmega2560's program as the Uno's, from its data sheet (DS40002211A)
and the board's schematic (A000067):

- its header pins D0…D53 and A0…A15; `Serial` on D1 and D0 (the USB's), `Serial1` on D18 and D19, `Serial2` on D16 and D17,
  `Serial3` on D14 and D15 (TX, RX); its SPI on D52 (SCK), D51 (MOSI), D50 (MISO) and D53 (SS); its `Wire` on D21 (SCL) and
  D20 (SDA), which the board pulls up (10 kΩ): with nothing wired they read 1, and a circuit there needs no pull-up of its own.
  The Uno, the Nano and the Pro Mini have none;
- 256 KB of flash, reached whole: a 22-bit program counter, its return addresses three bytes on the stack, `EIND` for an
  indirect call past 128 KB, `RAMPZ` and `elpm` for a table past 64 KB; 8 KB of RAM from 0x200, 4 KB of EEPROM;
- timers 0 to 5 on their PWM pins (D2…D13, D44…D46); the input capture of timer 4 on D49 and of timer 5 on D48, timer 1's and
  3's on no header pin; the ADC's 16 channels, their differences with a gain of 1, 10 or 200, and its two internal references
  (1.1 V, 2.56 V);
- INT0 to INT3 (D21, D20, D19, D18) wake it from a deep sleep on an edge, INT4 to INT7 (INT4 and INT5 are D2 and D3) only on a
  low level, as the data sheet has it; the pin changes of ports B, J (and PE0) and K;
- its bootloader (Arduino's `stk500boot_v2_mega2560`) runs before the program after a watchdog reset: 13,421,797 cycles, 0.84 s,
  counted on Arduino's file; it clears MCUSR and turns the watchdog off, as Optiboot. At power-on the run's time 0 is the program's
  start;
- not simulated, and said when a program uses it: the external memory interface (XMCRA's SRE), and what the ATmega328P's
  engine leaves out.

A real Mega is programmed by arduino-cli on the local server. The browser's Web Serial programming speaks the bootloaders of the
Uno, the Nano and the Pro Mini, not the Mega's, and says so.

**The Arduino Leonardo** (#10121, `arduino-leonardo`) runs its ATmega32U4's program as the Uno's, from its data sheet
(Atmel-7766J) and the board's schematic (A000057):

- its header pins D0…D13 and A0…A5, and its ICSP header's MISO, SCK and MOSI, the only place its SPI is (SS D10); `Serial1` on D1
  and D0; its `Wire` on D3 (SCL) and D2 (SDA), with no pull-ups on the board; its LED L on PC7 (D13);
- **its `Serial` is its chip's own USB** (`core/bench-sim-avr-usb.js`): the controller's registers, its seven endpoints of one
  or two banks in 832 bytes, its two interrupts, a frame every millisecond. The computer at the other end is the Pico 2's
  (`silinx-cortexm`'s `UsbCdcHost`): it is there from the start, resets the bus, reads the descriptors, opens the CDC serial port (DTR
  and RTS) and keeps it open. Its terminal is `<id>.usb` ("leo · Serial (USB)"), with no baud, whatever else is on the bench;
  what is typed there reaches the program. A program restarted by its watchdog is found again. Said once each: a USB clock that is
  not 48 MHz, a refused request, a device with no CDC serial port. Not simulated: the suspend and the resume, isochronous endpoints,
  what a keyboard or a mouse reports;
- timers 0, 1 and 3 on D3, D5, D9, D10 and D11, and **timer 4** (`core/bench-sim-avr-timer4.js`), its fast one, on D13, D5, D10, D9, D6
  and D12: from the CPU's clock or its PLL's (up to 96 MHz, 64 on a 5 V board), its enhanced mode (half a clock finer), its
  phase correct mode, its complementary outputs with their dead times, its six-output mode, its fault input on INT0 (D3; not
  the analog comparator's); there is no timer 2;
- the ADC's 12 channels (A0…A5, and D4, D6, D8, D9, D10 and D12, `A6` to `A11`), their differences with a gain, its 2.56 V reference
  and its temperature sensor;
- INT0 to INT3 (D3, D2, D0, D1) wake it from a deep sleep on an edge, INT6 (D7) only on a low level;
- its bootloader (Arduino's Caterina) starts the program with no wait after a watchdog reset: 1744 cycles, counted on Arduino's file.

A real Leonardo is programmed by arduino-cli on the local server; Web Serial says so.

**An AVR's clock** (#10430) is its board's row's (`clockHz`, `core/boards-mcu.js`). Its instructions, timers, USART, SPI, TWI and ADC
count its cycles; its watchdog (128 kHz) and its EEPROM (3.6 ms to erase and write a byte, 1.8 ms to do one of the two) keep their
own times whatever the clock, as the chip times them by oscillators of their own.

**The Arduino Pro Mini** (#10121, `arduino-pro-mini`) is the one at 5 V and 16 MHz, from SparkFun's schematic (v14) and pin data
sheet (DEV-11113) of it. It runs the ATmega328P's program as the Nano. What is its own:

- its pins: two rows of twelve, 0.6 inch apart, across a breadboard's channel, by its silkscreen's names (TXO is D1, RXI D0); A4, A5, A6 and
  A7 are holes inside the board, off a breadboard's: a wire goes to each, no hole does. Its VCC, 5 V, and GND power the breadboard; RAW
  and RST are not simulated; it has no 3.3 V. Its serial header is drawn, not a part's pins: its signals are D0's, D1's, VCC's, GND's
  and RST's;
- **its bootloader leaves MCUSR and the watchdog as the reset made them** (Arduino's `ATmegaBOOT_168_atmega328.hex`, which never
  touches either): a program reads why it started (PORF at power-on), and a watchdog reset leaves the watchdog on at 16 ms, less than
  the 1.39 s (22,209,788 cycles, counted on Arduino's file) the bootloader takes, so it resets again and again and the program does
  not start until the power is cut. The bench does the same, and says it once, with what to do: `the watchdog reset the program (no wdr
  within N ms): the board's bootloader leaves the watchdog on at 16 ms, which resets it again before the program starts, until its power is
  cut; wdt_disable() does not help, the program never reaches it: on the real board, cut its power, then load a program that keeps to its
  watchdog`. The test has a program of ours as long as that count in the bootloader's place, not Arduino's file;
- **it has no USB**: its serial port's terminal is the adapter's on its serial header. Where its programming is offered, a `NOTE` says
  it: `the Arduino Pro Mini has no USB: its programs go in through a USB-serial adapter on its serial header, the adapter's DTR joined to its
  DTR; an adapter does not say which board is on it: it is taken for the project's`. The adapters known are an FT232R (0403:6001) and a
  CH340 (1a86:7523). No message says that a Pro Mini was found, or is missing: what is found is `a USB-serial adapter`, what is missing `no
  USB-serial adapter connected for it`;
- **the board at 3.3 V and 8 MHz is another board** (`arduino-pro-mini-3v3`, below), not this one with a choice, for nobody to wire one as
  the other;
- a real one is programmed by arduino-cli on the local server (`arduino:avr:pro:cpu=16MHzatmega328`) or over Web Serial (STK500 at 57600 baud,
  as the Nano's old bootloader). Neither was tried on a real board;
- the Uno's six examples are made on it (New Project's board, the MCP's `new_project_from_example` `board`), as on the Nano, their
  wires on its pins of the same names, the Uno's 5V on its VCC.

**The Arduino Pro Mini 3.3 V** (#10430, `arduino-pro-mini-3v3`) is the same board at 3.3 V and 8 MHz (SparkFun's DEV-11114): its pins, its
drawing, its chip, its adapter and its messages are the one's above, its name its own. What differs:

- its VCC is 3.3 V, and so are its pins, which take no 5 V: the chip's limit is VCC + 0.5 V (DS40002061B, 29.1), an input reads 1 from 0.6 VCC,
  1.98 V (table 30-1). A cable from a 5 V pin gets the bench's voltage warning;
- its clock is 8 MHz, within the 10 MHz the chip is given from 2.7 V (29.3): its instructions, timers, serial ports and ADC at that clock, its
  watchdog and EEPROM at their own;
- its bootloader is another file (`ATmegaBOOT_168_atmega328_pro_8MHz.hex`), as long (11,109,791 cycles, 1.39 s), at 57600 baud too, and leaves the
  watchdog on as well;
- **its Arduino core is compiled on its first build**: @silinx/avr-gcc's own archives are for 16 MHz, so its driver builds the core, Wire and
  SPI for 8 MHz from the package's sources (about two seconds), and keeps them while the toolchain is loaded. arduino-cli's name of it is
  `arduino:avr:pro:cpu=8MHzatmega328`.

**The SparkFun Pro Micro** (#10121, `pro-micro`) is the one at 5 V and 16 MHz, from SparkFun's schematic (v1.3) and pin data sheet
(DEV-12640) of it. It runs the ATmega32U4's program as the Leonardo, its `Serial` its chip's own USB. The board at 3.3 V and 8 MHz
is another board (`pro-micro-3v3`, below), as the Pro Mini's. What is its own:

- its pins: two rows of twelve, 0.6 inch apart, across a breadboard's channel, by its silkscreen's names (TXO is D1, RXI D0): D0…D10, D14
  (MISO), D15 (SCK), D16 (MOSI), A0…A3. The Leonardo's D11, D12, D13, A4 and A5 are on no pin of it. Its VCC, 5 V, and GND
  power the breadboard; RAW and RST are not simulated; it has no 3.3 V;
- **its LED is not D13's**: it has none there, so `LED_BUILTIN` lights nothing. The one its program lights is its RX LED, D17 (PB0),
  on no header, lit at 0; its starter blinks it. Arduino's USB code lights it too when bytes come. Its TX LED (PD5) is not shown;
- **it is built as a Leonardo**: Arduino's core has no Pro Micro, SparkFun's own package is not used, and the Leonardo's has the same chip,
  numbers of the pins and levels of the LEDs (`arduino:avr:leonardo`, with Silinx's avr-gcc and with arduino-cli alike). Its bootloader
  after a watchdog reset is taken as the Leonardo's, Arduino's Caterina; SparkFun's own was not read;
- the Uno's examples are not made on it: they are wired to D11, D12, D13 and A4;
- a real one is programmed by arduino-cli on the local server, as a Leonardo; its USB ids are 1b4f:9205 (its bootloader's), 1b4f:9206 (its
  sketch's) and 2341:8036 (a sketch built as a Leonardo's). Web Serial says that it is not for it. Not tried on a real board.

**The SparkFun Pro Micro 3.3 V** (#10430, `pro-micro-3v3`) is the same board at 3.3 V and 8 MHz (DEV-12587): its pins, its drawing, its chip and
its RX LED are the other's. What is its own:

- its VCC and its pins are at 3.3 V: a 5 V output on one is warned of by Check Bench;
- its clock is 8 MHz, the ATmega32U4's highest at 2.7 V (Atmel-7766's features);
- **it is built as a Leonardo at 8 MHz**: by Silinx's avr-gcc, which compiles the Arduino core for that clock on its first build, and by
  arduino-cli, told `build.f_cpu=8000000L` with `arduino:avr:leonardo`, whose own clock is 16 MHz;
- a program built for the other Pro Micro sets the USB's clock wrong, so the computer does not see the board: the console says it, on
  either board;
- its bootloader after a watchdog reset is taken as Arduino's Caterina, as the other's;
- its USB ids are 1b4f:9203 (its bootloader's), 1b4f:9204 (its sketch's), SparkFun's `boards.txt`'s, and 2341:8036.

**The ATmega328P's timers, sleep, watchdog and register names** (#9299, #9393) are its datasheet's, over avr8js, whose own differ
(`core/bench-sim-avr-timer.js`, `core/bench-sim-avr-sleep.js`, `core/bench-sim-avr-watchdog.js`):

- **Timers**: a compare match acts one timer clock after the count equals OCRnx, so a fast PWM output is high OCRnx + 1
  clocks of its period (one with OCRnx 0, always with OCRnx at TOP). In CTC, a TOP written below the count is missed: the
  count goes on to MAX, wraps, and sets TOVn. A write to TCNTn blocks the next clock's match, and a flag written 1 is
  cleared alone. Timer 1's input capture (ICP1, D8) copies the count to ICR1 at the edge ICES1 selects and sets ICF1,
  its noise canceler too; with ICR1 as TOP the pin is disconnected.
- **Sleep**: `sleep` with SMCR's SE set stops the program until an enabled interrupt wakes it, for ever with the
  interrupts off. Idle stops the CPU only. The other modes stop the I/O clock: the timers, USART, SPI and TWI stand
  still, and what wakes it is a low level on INT0 or INT1 (an edge does not, and a warning says so once; an ATmega2560's: above), a pin change,
  the ADC and the EEPROM in ADC noise reduction, and timer 2 in power-save and extended standby. A wake-up takes four
  cycles, and the board's crystal's start-up from power-down and power-save (16K cycles, about 1 ms). The watchdog
  runs in every mode, and its interrupt wakes the CPU.
- **Watchdog** (#9393, `core/bench-sim-avr-watchdog.js`): it counts its own 128 kHz oscillator, taken as exact (the chip's
  is within 76 to 180 kHz), its time-out 2K cycles (16 ms) doubled by each step of WDP3..0, to 1024K (8.192 s; the
  reserved codes as the longest). With WDIE it interrupts at each time-out; with WDE it resets the chip; with both it
  interrupts first, the routine's call clearing WDIE, and resets at the next time-out, as it does when the interrupt was
  not taken by then. Clearing WDE or changing WDP takes the timed sequence: WDCE and WDE written 1 together, then the
  new values within four cycles, with WDCE 0; written otherwise they stay. Setting WDE or WDIE takes none. Only `wdr`
  restarts the count, so a time-out made shorter expires at its next multiple.
- **The watchdog's reset** puts the I/O registers and the peripherals back to their initial values at the time-out's
  cycle: the pins become inputs, and a byte being sent is cut. The registers r0 to r31, the SRAM and the EEPROM are kept.
  The program starts again 65 ms later, the delay of the Uno's and the Nano's fuses, while the other devices of the bench
  go on. A warning says the reset once a run, however many follow, and how the program finds the watchdog.
- **On a board, as its bootloader leaves it** (the maintainer's decision: an Uno is the real Uno). After any reset, power-on
  included, the Uno and the Nano run their bootloader before the program: Optiboot 4.4, the one Arduino's core ships for
  both. Unless the reset is the RESET pin's, it clears MCUSR, turns the watchdog off and jumps to the program. So a program
  reads MCUSR as 0 and never sees WDRF, and one that does not touch the watchdog is not reset again. Modelled: MCUSR and
  WDTCSR at 0, and after a watchdog reset its 26 cycles (counted on Arduino's `optiboot_atmega328.hex`), added to the 65 ms.
  At power-on the run's time 0 is the program's start. Not modelled: the rest it leaves (r1, r24, r30 and r31 at 0, r25 at
  0x18, the stack pointer at 0x08FD, four bytes at the SRAM's end written), its code in the flash, and its wait for an
  upload after a reset by the RESET pin, which the bench does not simulate. This Optiboot leaves no copy of MCUSR; newer
  versions, not Arduino's, leave it in r2. Nor is a Nano's old bootloader modelled (the IDE's "ATmega328P (Old
  Bootloader)"): it leaves MCUSR and the watchdog as they are and waits for an upload, so on such a board a watchdog reset
  is followed by others, as on a Pro Mini, whose bootloader it is (above).
- **A chip on its own** (`chip:atmega328p-pdip28`) has no bootloader: MCUSR says PORF at power-on, WDRF is set by a
  watchdog reset, and while it is set WDE stays set: the watchdog is on at 16 ms until the program clears WDRF and turns it
  off.
- **The assembler's register names** (`core/avr-m328p.js`) are the I/O address for a register of the I/O space (`in`,
  `out`, `sbi`) and the data address for the others (`lds`, `sts`), as avrasm2's.

**I²C** (#5214): an Arduino is the master on its board's `Wire` (SCL A5, SDA A4; a Mega 2560's D21, D20; a Leonardo's D3, D2; a header's SCL and SDA are those
same pins and no others, each board's from its row, #10917: a Leonardo's A4 and A5 are not on them), an FPGA device the peripheral on two
ports of its module (`{ name, kind: 'i2c', scl, sda, hz }`), its SDA an `inout` port (driven low or released, read
back: the compiled engine's pads, #4709). The AVR device draws SCL and SDA from each step its program asks the TWI for (a
START, an address, a byte written or read, a STOP: `core/bench-sim-avr-twi.js`), at TWBR's rate, each line pulled low
or released, and reads SDA at the middle of each SCL high (the peripheral's ACK, the bytes it sends). The cable is three
wires: SCL to the peripheral, and SDA each way, what each end drives on it (0, or released: the pull-up's 1), at a
sixteenth of SCL's period; each end reads the other's, and its own where it pulls the line low. The decoder
(`decodeI2c`, SDA the bus's: low while either end pulls it) gives each transfer's address, read or write, its bytes and
their ACKs, and warns when SCL is faster than the interface says or an address is not acknowledged. One master, no
arbitration, no clock stretching (the peripheral answers in time). A board part's **+ I²C** in its Properties adds either end, and
the **i2c-avr** example shows it: an Arduino writes a count every 47 ms to the FPGA at the address 0x42 (its LEDs),
then reads its switches back, shown on the Arduino's D2..D7.

**How an interface is declared.** It is declared once, on its board's part (its Properties' `+ UART`, `+ GPIO`, `+ SPI`,
`+ I²C`):

- on an FPGA board, as a set of its top module's ports, or of its board's connector pins where its constraints put
  those ports (`JA2`: a migrated bench's interfaces are written so, #6477);
- on a microcontroller, as a peripheral and its board's pins (`Serial` on D0 / D1, `SPI` on D10–D13, `Wire` on A4 / A5).

**Check Bench** (`core/bench-check.js`, `web/js/bench-open.js` `checkBench`, the MCP's `check_drawing` on the bench)
checks the bench as a circuit and the bench made from it, as it is edited, when Check Bench runs and when it is built,
its messages in the console as every check's: a device's or a cable's id, kind, board, module or firmware unknown; an
interface's baud, frame, pins and direction; an FPGA device's port not of its module, of the wrong direction (a TX that is
an input: TX and RX crossed), with no pin or a pin not on its board; the baud and the frame equal at both ends; a wire
driven twice or by nothing (a warning); a pin used by two cables; a board's pin a cable drives that the bench's circuit
wires too (two drivers), while one the cable takes from the board, an output, the circuit may read as well (an
oscilloscope's probe on a UART's TX, #8806: the run's scheduler gives that output a link to each), and a net of the
circuit whose other parts are all meters and probes (an oscilloscope, a voltmeter, a logic probe) only reads its board's
pin, whichever way it goes (a probe on a UART's RX, #8844: it is fed what drives the pin, the cable's other end, or the
processor's pin itself, and drives nothing); an overvoltage, an output on an input of a lower level, and a high its input may
not read (below, warnings);
a device that joins nothing (a warning): a board of the bench no cable, wire nor part reaches
(#9258), but the bench's only device. In the interface it saves the open documents first (#9259: what the editors show is
checked; one that cannot be saved stops it), and its errors and warnings stay in the Errors and Warnings tabs until it runs
again (#9260), beside the bench editor's own live ones: a device both say joins nothing is listed once, the editor's. The live ones and
Check Circuit's name a device (a board, a chip, an instrument) as the Design pane and the drawing do, not by its part's id (#11303,
`core/part-names.js`), and so do Check Bench's, what stops the bench's Try it and simulation, and a run's own (a short it came to, an
oscillation), one fault one name:
`second (Digilent Basys2) joins nothing`; a part that is no device by its id. The MCP's description before its messages (#9169)
counts the bench's devices and cables, the bench's own circuit not one of its devices, and says each device's language its
program's: a microcontroller's firmware built from an assembly program (`uno/i2c.asm`, `.S`) in assembly, whatever its base
language (C, which joins assembly).

**An overvoltage is a warning** (the maintainer's decision, #5498): an output whose level is above that of the input it
drives, 5 V on 3.3 V, 3.3 V on 1.8 V and every other pair, does not stop the simulation; the check says that the real board
may be damaged, and to use a level shifter or a divider. It is checked on a cable's wires and on the nets of the bench's
circuit with a board's input on them, once a net. There a processor's pin goes the way its device's interfaces say, as on
the cables (a UART's TX and RX, an SPI bus's lines, a GPIO's direction), or its board (an ESP32's GPIO34, an input only);
where nothing says it, the warning has the condition (`if A1 D2 drives it, the real board may be damaged`), and a pin known
to drive the net is said before one that may. An IC's output is at the level of the supply its VCC is on, and a supply's
rail at its own; an open-collector output, an IC of two supplies (a level shifter), a switch and a module have no level
known. On a processor's pin whose data sheet says it takes 5 V (#5496) the check says nothing (the maintainer's decision):
the condition it gives is in the pin's tip, on the bench's drawing and in a cable's Wiring (`takes 5 V only while its board
is powered`). A level not known is not compared; a 5 V tolerance not known is taken as none.

**A high that may not be read is a warning too** (#5498): an output of a lower supply than the input it drives, 3.3 V
on 5 V, whose high is under what the input needs to read a 1: `the input may not read it high (at least 2.9 V, it
needs 3 V); use a level shifter`. The two levels are the data sheets' (`core/board-description.js` HIGHS, each with
its document and table): the least high the output gives (VOH) and the least the input reads high (VIH), known for the
Spartan-3E's I/O standards, the chips of the 5 V boards, the ESP32-C3, the ESP32-S3, the ESP8266, the nRF52840, the
STM32F411CE and the STM32F446RE, each its own: at 5 V the ATmega328P (an Uno, a Nano) and the ATmega2560 need 3 V, the
ATmega32U4 (a Leonardo) 1.9 V, so it reads a Basys2's high; on a board at 3.3 V the ATmega328P needs 1.98 V (0.6 VCC)
and the ATmega32U4 1.56 V (0.2 VCC + 0.9 V); a PICDEM 2 Plus's PIC16F877A 2 V on RB0 to RB7 and on RA0 to RA3 and RA5
(its TTL inputs), 3.5 V on RC3 and RC4, 4 V on its others (its Schmitt triggers), a PICDEM 4's PIC16F628A 2 V on RB0
to RB7 and 4 V on RA0 to RA7, so that a 3.3 V board's high is warned of there; an Arduino Uno R4's RA4M1 (the Minima's, the WiFi's) needs
4 V on every pin (0.8 VCC) and gives 4.2 V, so every 3.3 V board's high is warned of there: the data sheet's guarantee,
not a measurement (#10124); an ESP32-C3, an ESP32-S3 and an ESP8266
give 2.64 V at least at 3.3 V, an Uno's input not surely read high; a Black Pill's and a Nucleo-F446RE's pins need
2.31 V and give 2.9 V, but for PC13 to PC15, whose high no table gives at the little they drive; an IC's inputs need
what its family does at its supply (74LS 2 V, 4000 70 % of it). An output whose VOH is not known gives its own supply
at most, so it is said only when even that is too low (`at most 3.3 V`: a Pico on a 4000 at 5 V, not on an Uno). An
input whose VIH is not known says nothing. It is checked where an overvoltage is, once a net on the circuit, but on a
net a resistor pulls up to a supply; an Arduino's analog pin (A0) no interface makes digital is not taken to read a 1.
The low is not compared (the ATmega328P's VOL is given at 20 mA at 5 V and at 10 mA at 3 V alone); an ATmega's VOH,
given at such loads alone, is taken as not known at either voltage.

**A cable may go through a level shifter** (the maintainer's decision, #5498): its Properties' **Level shifter**, kept in the
bench's circuit as the cable's `shifter: true` (`core/circuit-cables.js` setCableShifter; the MCP's `edit_circuit` `set`).
The check then compares no levels on its wires, and says of the cable `through a level shifter`; the simulation is the
same. The Arduino examples (`uart-avr`, `spi-avr`, `i2c-avr`, `regs-avr`) have theirs marked, so they check clean; their
firmware's first lines say why.

The bench, as `uart-avr`'s holds it (a circuit's format, `silinx-circuit`; its other parts and wires as any circuit's):

```json
{ "format": "silinx-circuit", "version": 1, "name": "bench", "lang": "vhdl", "system": "uart_avr",
  "parts": [
    { "id": "M1", "type": "arduino-uno", "x": 0, "y": 0, "label": "uno", "firmware": "uno/hello.hex", "lang": "c",
      "interfaces": [{ "name": "Serial", "kind": "uart", "baud": 9600, "frame": "8N1" }] },
    { "id": "F1", "type": "fpga-basys2", "x": 40, "y": 0, "label": "fpga", "module": "uart", "variant": "250",
      "constraints": "fpga/uart.ucf", "lang": "vhdl",
      "interfaces": [{ "name": "uart", "kind": "uart", "tx": "JA2", "rx": "JA3", "baud": 9600, "frame": "8N1" }] } ],
  "wires": [],
  "cables": [{ "id": "serial", "a": "uno.Serial", "b": "fpga.uart" }] }
```

A cable's ends are `<device>.<interface>`, its kind and settings its interfaces'. A microcontroller's interfaces name its
board's pins, its UART the board's (`Serial`: TX D1, RX D0). A UART cable joins a's TX to b's RX and b's TX to a's RX; a
GPIO cable its ends' pins in order. A System document of before is read only by the migration. The format (version 2):
`{ "format": "silinx-system", "version": 2, "name", "nodes", "links" }`, each node a device with its settings and
interfaces as its part's above and its `x`, `y` on the old canvas, each link a cable; one of version 1 (its files in
`src/` and `firmware/`) is not read at all: no backward compatibility (roadmap #5479), its project's opening says so.

**An FPGA device's pins are in its constraints file** (#5581's part 2, `core/bench-constraints.js`), as a lone FPGA's
are:

- The file is in the device's folder, in its board's family's format: `fpga/constraints/uart.ucf`, a 7-series' `.xdc`, an iCE40's
  `.pcf`. The device's `constraints` names it; without one (a second device placed on a bench names none), it is the
  constraints file of its folder (its top's if there, `<id>/<module><ext>`, where a bench of before #8302 has it, or
  `<id>/constraints/<module><ext>`; else `<id>/constraints/top<ext>`, else the first; none: `<id>/constraints/<module><ext>`, to be
  made, #11660; a file that is there is never moved, nor a second one made for its top), recorded as its `constraints` once its I/O Pin Planning saves it (#8301:
  `core/bench-constraints.js` constraintsNodeOf, nodeConstraintsIn). A bench may have several FPGA devices, each with its
  own file; its top may be a Library module (#8228).
- Its **I/O Pin Planning** edits it: from its row in the Design pane, its device's menu, and the Implementation
  tab's tree, always opened on the Design page (#8085); never the project's (its top being the bench), a device with no top
  module said (`fpga: an FPGA with no module`). The MCP's `pin_planning` with `node` does the same (#8301); with
  none on a bench of several devices, it asks for one.
  - Its Table and Board views show its module's ports on its board, and write the file.
  - Its Board view draws the board as the bench draws it (#8372: its SVG drawing, `drawBoard` of
    `web/js/circuit-draw-board.js`, one drawing of every board), its name under it and the ports at its parts and its
    connectors' pins as the bench writes them; a port dragged from its Ports panel onto a part (an LED, a switch, a
    button, a digit: a box over it, ringed when a bit is on it, its tip the pin and the bit) is placed there, and a
    part's right-click menu takes the bit off its pin (`web/js/pinplanner-board.js`). What the drawing has no part for
    is dropped on Board Resources' rows. With no board, or on a board the bench has no drawing of (the Pano Logic G1,
    #10667), the view's button is disabled, its tip saying why; the Table and Text views are as on any board.
  - Board Resources lists the board's pins by group. The LEDs a board has of its own are under "LEDs"; those the examples
    expect on a header or a Pmod, which the board does not have, are under their own heading, "LEDs on J5 (a breadboard)"
    (#8770, the same words on every board: `groupTitle` of `core/pin-board.js`, the resource's `place`).
  - Two of a board's resources may be on the same pins (#8770, a resource's `shares`): on the Tang Nano 20K the display's
    anodes AN0..AN3 are on J5's 42, 41, 56 and 54, where a breadboard's LD2..LD5 are too. An example's `led` is on the board's
    own LED0..LED5 then on J5's 51 and 48, so its display and its LEDs share no pin. A top without `LED_LOW` has its eight
    LEDs on J5: with a display too, Auto-assign puts its anodes where they were before #8770 (the resource's `before`: 18,
    19, 20, 17, the lines of LED3, LED4, LED5 and LED2, which light with the digits). A design has one port per pin: two on
    one are an error, as on any pin.
    The same on the Tang Nano 1K, P5's 31, 30 and 29 (its display's AN0..AN2, a breadboard's LD0..LD2; `before`: 9, 11 and 10, the RGB
    LED's), and on the Tang Nano 4K, P6's 30 (its display's point, a breadboard's LD0; `before`: 10, the LED's), #9792.
  - A board's own LED is listed under "LEDs" too where a header has its pin (#10299): the Tang Nano 4K's LED on pin 10, active high
    (`led_board`), its + VGA board's green there, sharing that pin; the Tang Nano 1K's RGB LED on pins 9, 11 and 10, active low
    (`rgb_n`: red, green, blue). On the bench it lights by what the pin carries, a port of any name: the 4K's point or the 1K's
    AN0..AN2 in a project made before #9792, which keeps its pins and whose display shows the same.
  - A part that is on another part's pins only while the design leaves them free (#10932, a board's `spare`) is listed after the board's
    others, under a heading that says so: "Switches 4 to 7, only if the design does not use the LEDs on these pins" (the Tang
    Nano 1K's and 4K's), "… the LEDs and buttons on these pins" (the STEP-MXO2's), "Serial port, only if the design does not use the
    switches on these pins" (the Tang Nano 1K's); the iCEBreaker's LEDs 5 to 7, the OrangeCrab's serial port, buttons 2 and 3, LEDs 3 to 7 and
    switches 4 to 7, the OrangeCrab + VGA's switches 1 to 3 (#10934) in the same way. Its rows are the bits it has, `sw<4>` to `sw<7>`. The table's list of pins has them too, and
    the MCP's `list_devices` says both parts of such a pin, the second with its condition. A pin is the board's own part's unless its port is
    named after the other one; where both are of one kind, the OrangeCrab's LD0 and LD4 on its pin 0, the port's bit says which.
  - A project made before keeps its constraints: its anodes on those pins of `before` are still its display's (Try it, the
    MCP's `try_it`, Check Constraints, Change…).
  - Its Text view is the file as text; with no file yet, the table's text, the file made when it is saved.
  - Its Check button checks the file against its module and its board (Check Constraints).
  - The FPGA board part on the bench names the file (its `constraints`; not in its Properties since #7594).
- The bench's check, Simulate, Try it, Implement and Build All read each device's pins from its file. A device with no
  file is warned: `fpga: no constraints file fpga/uart.ucf yet: its module's ports are on no pin of its board (its I/O
  Pin Planning)`.
- An FPGA device with no pin assigned runs its own processes, and its toolchain says what it says of a device alone (#11281): a Xilinx
  board's ports each need a pin (an error naming them), another family's are placed anywhere, each warned. Build All and Program All,
  whose bitstreams go to the real boards, leave it out: **not buildable**, its ports on no pin of its board.
- Implement uses the file as it is. It is one of the device's folder's sources, so a change to it puts the device out of
  date.
- A System document or a bench of before, with its FPGA devices' `pins` in it and no constraints file named, has them moved
  into the files when its project opens, a device alone on its bench too (#10178). The console says so: `bench.circ.json: fpga: its pins written to its
  constraints file fpga/uart.ucf (…)`. The bench opened, or changed, while the project is still opening follows it: its
  edits not saved yet and its Undo kept, its next save written (#10155).
- Pins left on the part of a device that names its constraints file are not its pins: the file's are, never written over.
  They are taken off as the project opens, and the console names those that are not the file's, and those of a port with no
  pin in the file: `bench.circ.json: fpga: its pins are its constraints file fpga/uart.ucf's; the older ones left on its
  part taken off (tx A3, the file's P4; led<0> M5, none in the file).` A file named and missing is written with them; one
  that cannot be read leaves both as they are (#10178).
- The MCP's `check_constraints` with a device's file checks it against that device's module and board (`edit_system`, which
  set a device's `pins`, is removed, #6590, #7925: #6700).

**A register map** is the advanced interface. The student declares the registers once: name, address, width,
read / write. Silinx generates both sides:

- the slave in VHDL and Verilog (SPI, or AXI-Lite through `core/c-axi-lite.js`);
- the program's side: a C header (`.h`), or a Python module (`.py`) where the microcontroller runs MicroPython or CircuitPython.

The map is a document of the project, `<name>.regs.json` (#5288, `core/regmap.js`): its bus (`spi`, or `i2c` with its
7-bit address) and its registers, each `{ name, addr, width, access: 'rw' | 'ro' | 'wo', reset, strobe }`. A register
takes `ceil(width / 8)` byte addresses, the least significant byte first. `rw` is an output of the module, the value the
program wrote, read back; `ro` an input, read; `wo` an output, read as 0; `strobe` a one-cycle `<name>_wr` when its last
byte is written. The protocol: on SPI (mode 0, MSB first, SS low) a command byte, `R << 7 | address`, then the data
bytes, the address incremented after each, a read's bytes on MISO from the second byte; on I²C a write
`[address+W, register, data…]`, a read `[address+W, register]`, a repeated START and `[address+R, data…]`. Generated:
the module `<name>` in VHDL and in Verilog (`core/regmap-hdl.js`: its lines sampled with `clk`, I²C's SDA an `inout`
port pulled low or released), the Arduino's header `<name>.h` (`core/regmap-c.js`: its addresses, its read and write
functions through `SPI` or `Wire`) or its Python module `<name>.py` (below), and the accesses a cable's transfers make (`core/regmap-decode.js`: `write duty =
0xa5`, `read count → 0x0123`). On **AXI4-Lite** (`bus: 'axi'`, #4688, part 1), a Zynq's PL registers are seen by its PS's program: the map has a `base`
(a 4 KB window in M_AXI_GP0's 0x40000000–0x7FFFFFFF, 0x43C00000 by default as Vivado's), each register a 32-bit word at
a word's offset (0x000–0xffc). Its slave (`core/regmap-axi.js`, VHDL and Verilog) has `s_axi_aclk`, `s_axi_aresetn` and
the AXI4-Lite channels (`s_axi_aw*`, `w*`, `b*`, `ar*`, `r*`, a 12-bit address), as Xilinx's slave template: a write
taken when its address and data are both valid, byte by byte as WSTRB says, every response OKAY. Its header is the
PS's (`core/regmap-c.js`: `volatile uint32_t` words at `<NAME>_BASE` + their offsets, a read and a write for each),
which the editor's Header writes into the Zynq device's `ps/`.

An AXI4-Lite map may have **one interrupt** (#4692), `irq`: the name of an output of the student's module, 1 bit, high while it asks
for the program's attention. Its editor has it in its Properties (**Interrupt**, then **Its port**); a map without one, and all that is
made from it, is as before. The name is checked: a port's, and no register's, strobe's nor `clk`. It is no port of the slave.
- One line, IRQ_F2P[0]: the shared interrupt 61 of the PS's interrupt controller (UG585), a high level. The PL's top wires the
  port to the PS7's `IRQF2P[0]`, the other 19 low; it adds no synchronizer. A module with no such output refuses the build.
- The header adds `<name>_irq_enable()` (the interrupt 61 a high level, to CPU 0, on; the controller and the CPU's interrupts on)
  and `<name>_irq_disable()` (61 off), and declares `void <name>_irq(void)`, which the program defines.
- Silinx's startup code (`core/zynq-ps-compile.js` `psProgramIrq`) then has a handler of the IRQ, with a 4 KB stack of its own and the vectors'
  address in VBAR: it acknowledges the interrupt (ICCIAR), calls `<name>_irq` for 61 and ends it (ICCEOIR). The function
  makes the module lower its request, by a register of the map; else it is called again. A program without the function does not
  link, said by its name; one with its own `startup.S` handles the IRQ itself.
- A compiled program is out of date once that function changes (the interrupt given, taken off, the map renamed): neither run nor loaded, said.
- Simulate Bench and Try it run it on the instruction engine (`psEngine: 'arm'`), with the interrupt controller's registers of the
  interrupt 61 (`core/zynq-ps-gic.js`; an access to another, or 61 made a FIQ, stops the run, said). The C interpreter has no
  modes nor vectors: a device whose map has an interrupt is refused there, the message naming the setting to change.
- The bench's wires take 1 µs each way, which on the chip are some clocks. So the line is not looked at from a write of the PL made with the interrupt off or in its
  handler until that write's answer is back (two wires and two clocks of the module): a request answered calls the function once, one never answered over and over.
  The interrupt is taken at the same clock whether the program's waits are passed or run turn by turn, and whatever the windows it is run in.
- Built by the Silinx toolchain (its line routed to the PS7), its handler run on Silinx's Cortex-A9 emulator; not tried on a board.

**Its Python module** (#10769, `core/regmap-py.js`) takes the header's place for a microcontroller in MicroPython or CircuitPython.
It has the header's names: a constant for each address (`PWM_REGS_DUTY`), `<name>_read(addr, n)`, `<name>_write(addr, v, n)`, and
`<name>_read_<register>()` and `<name>_write_<register>(v)`, none that the register's access refuses. The program writes
`from <name> import *`, makes its bus and its SS pin and gives them to `<name>_init(spi, ss)` or `<name>_init(i2c)`; the module's
first lines say how, for its board and the interface it has on that bus (its first with none). It is made for the device's
Python: MicroPython's `machine` (an ESP8266's I²C `SoftI2C`), CircuitPython's `busio`, a micro:bit's `microbit`; after a change of
language or runtime, Header is pressed again. On SPI it holds SS high for 1 µs after each transaction in MicroPython, so that the FPGA sees it
whatever runs the module (Silinx's engine at 1 µs a line, #10772, or a board's real firmware at its own speed). A map whose name is a word of Python, a module of the
boards' own Python (`random`, `machine`), `main`, `code` or `boot`, or the device's program itself has no module: said, nothing
written. On AXI4-Lite the program is a Zynq PS's, in C: always a header. So is a map with an interrupt, which AXI4-Lite alone has (#4692): no
Python module has one. A header or a module written for the first time has its
row in the Design pane at once.

The Zynq device's **PL top** (#4688, part 2, `core/zynq-pl-top.js`) is written by Silinx, as Vivado's processing_system7
wrapper and a block design would, with no block design. It holds:
- the PS7, its fixed IO (`FIXED_IO_mio`, `FIXED_IO_ps_*`, `DDR_*`) brought out through BIBUFs, and FCLK_CLK0 through a
  BUFG, with FCLK_RESET0_N as the PL's reset;
- M_AXI_GP0 (AXI3) bridged to AXI4-Lite: the A9's word accesses are single beats, each ID is given back with its response,
  and RLAST is high;
- the map's slave;
- the student's module: its ports named as the registers are wired to them (an rw or wo register, or a strobe, to an
  input of its width; an ro register from an output), its `clk` gets FCLK_CLK0 unless it is on a board's pin, and its
  other ports are the board's;
- the PS's GPIO lines over EMIO given to the generator (#9245, `emio`: a line 0–63 and its direction), each a port of the top,
  `emio_<line>`: an output is EMIOGPIOO's bit; an input is EMIOGPIOI's, the lines with no input low, an output's too; a
  pin both ways is driven while EMIOGPIOTN's bit is high, and read back. With EMIO lines the register map may be
  missing: the top then has no bridge and no slave (but a function's, below);
- the registers of a function of the PS's program moved into the PL, given to the generator (#9246, `fn`,
  `core/zynq-pl-slaves.js`): the module Silinx HLS makes of it, clocked by FCLK_CLK0, on M_AXI_GP0's AXI4-Lite. With no
  register map it is the only slave. Beside a map's, the address tells them apart: the function has a 4 KB window of its
  own (0x43C10000), and every other address is the map's, as with no function. A write is one slave's from its address
  to its response and a read to its data, the next one waiting. A window that is the map's, or a module of the function's
  with the name of the device's module or of the map, is said. The device's PL function (below) gives it.
A register the module has no port for, or the wrong direction or width, is said. It is compiled, elaborated and
simulated against stand-ins of the PS7. Vivado's build with the real PS7 is #5985.

**A function of the PS's program in the PL** (#9246, `core/zynq-partition.js`, `core/zynq-pl-move.js`):
- It is moved by a command on the function, never by a mark in the C: in the text editor's right-click menu, on a line of
  the function, **Move Function to the PL** in a C file of a Zynq device's `ps/`; **Move Function Back to the PS** on its
  driver there, or anywhere in its HLS source. The MCP's `move_function` does the same.
- To the PL, the command writes the HLS source `<device>/<function>.c`, the driver in the program and the device's
  `psFn` (below), then opens the source. Back, the program has the function again, `psFn` is cleared and the source goes to the trash.
- It is one step: a refusal changes no file, a failure halfway is taken back, and Undo undoes it whole. A version of the
  project is kept first ("before a function moved to the PL or back").
- What was done, each refusal with its file and line, and Silinx HLS's warnings on the function are said in the console.
- One function a device, for now. Refused too: a second one, an HLS source or a module of the function's names
  (`<function>`, `<function>_core`) the project already has, and what Silinx HLS cannot compile.
- **Compare Function in the PS and the PL** (`core/zynq-pl-compare.js`), in the same menu, and the MCP's `compare_function`,
  give both versions' figures side by side in the console, wherever the function is now. Nothing is written.
  - The program runs alone on the simulated PS, for 20 ms or its first 1000 calls. Each call's arguments then go to the function's
    hardware, and the results are compared: another result is a warning. The hardware's simulation takes at most 5 s: the calls
    done by then are compared, and the first line says so; with none done, the comparison is refused with the cycles waited.
  - In the PS, the steps a call takes: steps of Silinx's C interpreter, not Cortex-A9 cycles. In the PL, its cycles of FCLK0 from
    `ap_start` to `ap_done`, counted as the co-simulation counts a latency, without the driver's register accesses.
  - Of the hardware, Silinx HLS's report: its latency, states, register bits and multiplier blocks. Its LUTs are the build's.
  - Each figure says what it is, and no speed-up ratio is given: the two are not of one unit.
- The function's C is then only in its Silinx HLS source. The program keeps its signature, with a generated driver as its
  body: the arguments written, `ap_start` set, `ap_done` waited for, the result read. Moved back, the function is the HLS
  source's, its edits included.
- Its arguments are integers of 8 to 64 bits (or `bool`) by value, and its result one such integer or `void`. It may
  declare arrays of its own. The rest is refused, with the reason and the line: pointers, the program's variables and
  registers, a static variable, a call to another function, floating point, structs, and the types that are not the same
  on the Cortex-A9 and in Silinx HLS (`long`, `size_t`, plain `char`, an enum's type; an enum's constants may be used).
- Its registers are `s_axilite`'s, at Vitis HLS's offsets.
- It is one piece of hardware, with one set of registers: a function that an interrupt's handler also calls must not be
  moved. The handler's call would write over the arguments of the call it interrupted. Silinx does not check this.
- Where C does not define the result, the two may differ: a division by zero or a shift by the width or more stops the
  simulated program, said, and gives some value in the PL.

A device's **PL function** (#9246, `core/zynq-ps-map.js`) is its `psFn`: the function's HLS source, a `.c` of the device's
folder outside `ps/`, named as its function (`zybo/gcd.c`: `gcd`), one a device. The move above sets it; it is also chosen in the device's Properties
(the MCP's `edit_circuit` `set` of its part `psFn`; empty: none). That edit and the bench's Check refuse it on a board with
no PS, out of the folder, in `ps/` or not a `.c` with a function's name; Check also says one the project has not, and one
with no PS program to call it. Silinx HLS makes its hardware when the bench runs and when the device is built
(`core/zynq-pl-fn.js`), the same in both: in the device's language, scheduled for FCLK0's period and the device's family. A source
that does not define the function, or whose arguments and result are not all on `s_axilite`, refuses both. Implement writes
the function's HDL, `<function>_hls.vhd` or `.v`, beside the top in the build folder, never in the project. Silinx HLS's warnings on a
loop's pipelining are its report's (View C Synthesis Report), not the run's nor the build's. The build plan calls the device out
of date once the setting, or the source, changes.

A Zynq device uses the top when it has a **PS–PL register map** (#4688, part 2b, `core/zynq-ps-map.js`), a PL function (above) or EMIO lines (below). Its `psMap` is
an AXI4-Lite `.regs.json` of its folder, chosen in the device's Properties (the MCP's `edit_circuit` `set` of its part
`psMap`). The bench's Check refuses it on a board with no PS, out of the device's folder, missing, or on another bus.
The device's Implement (`core/zynq-pl-build.js`, both editions') writes the top, `<module>_zynq`, into its build folder
(`build/nodes/<id>/<id>/`, never the project) for the Silinx toolchain (no fixed IO), and builds that in place of the
module; its bitstream is `<module>_zynq.bit`, the one the build plan looks for (#9668). A module whose ports do not meet the
map's registers refuses the build, the port named. The **regs-zynq** example (#4688, part 4) shows it.

A Zynq device's **EMIO lines** (#9245, `core/zynq-ps-map.js`) put its PS's GPIO banks 2 and 3 on its board's pins. Its
`psEmio` is `{ "<line>": "<pin>" }`, a line from 0 to 63 and one of the board's pins by its name in the board's
description: `{ "0": "led[0]", "1": "sw[0]", "33": "je[0]" }` (the index left out where the part has one pin). The device's
Properties show each as an **EMIO line**, its number, its pin (chosen among the board's, its clocks left out) and its ✕; **+ EMIO
Line** adds the lowest free line on the board's first free pin; a number another line has swaps the two. The pin
gives the direction: an LED's an output, a switch's or a button's an input, a header's both ways (driven while the program
sets DIRM and OEN). The MCP's `edit_circuit` `set` of the device's part sets it: the lines given are merged, one null or
empty removed, null removes them all. The bench's Check, that edit and Implement refuse a line that is not 0 to 63, a name that
is no pin of the board, a clock's pin, two lines on one pin and a board with no PS; Check and Implement refuse a line on a pin
one of the module's ports is on. Implement adds the lines' pins, each with its board's I/O standard, to the build
folder's copy of the constraints file: the project's is not changed. The module may then have no pin of its own on the
board. The build plan calls the device out of date once its register map's path or its EMIO lines change.
A Zynq device needs **no module of its own** (#9657, `core/project-devices.js` `psAlone`) when it has a
PS program and EMIO lines: its PL is Silinx's top alone, `<device>_zynq` (`__` made `_` and a last `_` dropped, which VHDL
refuses: `cpu_` gives `cpu_zynq`): the PS7, the lines and its PL function, if any. Check Bench calls it complete, Simulate,
Try it and Implement run it, and the Implementation tab has its processes. Its build's constraints are its lines' alone: a
constraints file left of a module it had is not read. With a register map it needs a module, whose ports are the map's
registers; with neither a module nor EMIO lines it is an FPGA with no module, as any other.

A Zynq device **alone on its project's bench**, no terminal nor other device, is checked, built, simulated and tried the same
(#9683, `core/zynq-pl-build.js` `loneBuild`, both editions'). Its register map, its PL function and its lines are its part's, read into the
project as `psMap`, `psFn` and `psEmio` and never written from it. Its bench's Check Circuit says its PS's problems (its program, clocks,
register map, PL function, lines) as Check Bench does. Its Implement is the project's own: the top, the function's HDL, and with EMIO lines the copy of the constraints
file, are written in `build/zynq/`, the bitstream and the reports are `build/<module>_zynq…`, synthesized at every run, and the
pages and the MCP's tools read them by that name. The Silinx toolchain alone builds it: a project that chose AMD Vivado is
built by the Silinx toolchain, its Toolchain list locked, and Vivado asked for by name is refused. A simulation model
(Post-Synthesis…) stays the module's own, which its test bench tests. With no map, function nor line, its module is its top, built as
any other device alone. With no module of its own (above) its build is `build/<device>_zynq…`; the Implementation tab has its
processes but those of a module's source, ports and models (Check Syntax, RTL Schematic, I/O Pin Planning, the simulation models,
the logic analyzer), and its project has no top module.

Silinx has no **AXI GPIO** (#9245, the maintainer's decision). Xilinx's AXI GPIO is a peripheral of the PL that gives a program
registers whose bits are pins; the PS–PL register map already gives it registers of its own on the same bus, with the
names, widths and accesses the design needs, joined to the module, and the EMIO lines give it single pins with no logic. A third way would add
a block to learn and nothing a design could not do.

**Two versions of a map merged** (#10555, `core/regmap-merge.js`): by its registers, never as text, in every merge (Pull
from GitHub, Merge Branch…, Merge Contribution…, their MCP tools). What one side changed, added or removed is taken. A
register both sides changed differently, or its bus, its base or its I²C address, is a conflict: Mine or Theirs. The
addresses, a register's every byte counted (on AXI4-Lite its word):

- a register they added where one is here (added here too, moved or widened here): theirs moves to the next free address after
  it that holds all of it, from the map's start again at its end. The console warns, one line for each (the MCP's result
  too, with `moved`): `zybo/cnt_regs.regs.json: rui: 0x10 → 0x14: its address was taken here; a program that uses it by
  its number has to follow.` A register of mine never moves. The header (`<name>.h`) is written again by its button;
- an old register moved or widened by one side onto one that the other side added, moved or widened: a conflict of the
  old register;
- no free address left for one: the merge is refused with an error that names it, and nothing is written;
- the bus changed on one side: the other side's registers are put on that bus's addresses first (on AXI4-Lite, a word each);
- a register moved by a merge stays where it is in the next ones; its later changes there are taken at its address here.
  Merge Contribution… of the same copy says the move again, as that copy still has the old address.

The merged map is checked as its Check checks it (`checkRegmap`): choices that leave two registers at one address are
refused. A map with two registers of one name is not merged by registers: the whole list is one choice.
An Undo in a project shared live that would put a register back where another one is now is refused, as any conflict.

The map is a drawing of the project (#5288, step 2): New Source ▸ Register Map; its HDL file always
generated from it (`core/view-hdl.js`), its row in the Design pane (its **Registers** badge first); its editor a table
(`web/js/regmap-editor.js`), its bus (its protocol, an I²C address, an AXI4-Lite base address) in its Properties panel,
never its toolbar (#8604), its Check (the MCP's `check_drawing`), its Header button (the MCP's `related_view` header, written in the same place with the same
message, `core/regmap-header.js`, #8948: the bench's first microcontroller's folder, `<id>/<name>.h`, `<id>/<name>.py` where it runs Python, else
`firmware/<name>.h`; an AXI4-Lite map's its Zynq device's `ps/`, a single device's `ps/<name>.h`); the
MCP edits it through `write_file`, as its editor saves it; Simulate Bench says a cable's accesses when its FPGA end is
a module made from a map or one that instances its slave (the device's hierarchy, `hierModules`), its lines in the
console when a run stops. **Its Try it** (#8654, `core/regmap-try.js`) runs the map with no HDL, a bench's map too (which
has no HDL file, #8645): the slave as the generated module answers, stepped by transactions. Its registers shown and
written: an rw or wo register the module's output, at its reset first; an ro register its input, the module's logic's
value, set by the one trying it (0 first). A transaction is a write (a register and its value, or a burst of bytes from
an address, the address incremented after each, 7 bits), a read (a register's bytes, or a count of them from an
address), or a set of an ro register's input; on AXI4-Lite a word at a time, a write's bytes as its WSTRB says. Each step
says its accesses as Simulate Bench says a cable's (`core/regmap-decode.js`), its bytes on the bus (`SPI: MOSI 0x00 0xa5`,
a read's `MISO -- …` from its second byte; `I²C: START 0x84 0x00 START 0x85 ← 0xa5 STOP`; `AXI4-Lite: AW …; W … WSTRB
1111; B OKAY`) and the strobes it pulsed (`go_wr pulsed`, the transaction that wrote the register's last byte); a byte at
no register's address is a warning (`<map>: a write at the address 0x05, no register's`, a read of it 0x00), and so is a
write of an ro register (`<map>: count is read only: its byte written is not kept`); a map in error is not tried, its
errors said. Its reads and outputs are those of the generated module simulated with a master driving the same bytes
(VHDL and Verilog, SPI and I²C). The editor's **Try it** opens its panel below the table (docs/UI-GUIDELINES.md "Try it"):
the registers and their values (an ro register's an input), a transaction (Write or Read, a register, a value) and
**Step** (Enter in the value), the outputs; Reset puts every register back to its reset; each step's line, and its
warnings, in the console (`Try it: pwm_regs: write duty = 0xa5; SPI: MOSI 0x00 0xa5`); an edit of the map ends it. The
MCP's `try_it` with the map's `file` and `transactions` (`{ op: 'write', reg | addr, value | bytes, wstrb }`, `{ op:
'read', reg | addr, count }`, `{ op: 'set', reg, value }`) steps it from its reset, each transaction's line and the
outputs after it (`server/mcp-try-regmap.js`). The **regs-avr** example (step 3) shows it: the Arduino writes `clear`, then `duty`, and reads
`count`, the FPGA's `pwm_top` the map's slave, a PWM and a millisecond counter.

## A Boolean algebra tried in its editor

A truth table's or a Boolean algebra's editor has its own **Try it** (#9243, `web/js/tt-try.js`, `core/table-try.js`; its
Schematic badge's read-only drawing keeps its own): the inputs, 0 at first, set by their buttons, the outputs those of the
table's own model, the one its virtual chip runs (`core/logic.js` `madeColumns`: each output as its HDL and its schematic
make it, so a don't care is the 0 or 1 its form gives it, the output named as a don't care), and the number of the row
they come from, that row marked in the table. It is combinational: no clock, no step; Reset puts every input back to 0.
The table is edited while it is tried, its outputs following, an input that keeps its name keeping its value; a table with
errors is not tried (`Try it: <table>: it cannot be tried: correct its errors first (…)`), and one whose change leaves it
with errors ends it. A follower of a shared project sees the owner's (docs/UI-GUIDELINES.md "Try it").

The MCP's `try_it` (`server/mcp-try-model.js`, #9243) tries the same files through the same functions, its `cycles` the
inputs of each step: a truth table or a Boolean algebra (its row, its outputs, the don't cares of that row), a Petri net's
clock steps from its initial marking (the transitions fired, its marking, its outputs, a deadlock) and an HDL source, whose
module is stepped as its RTL schematic (its `module`, else the one named as the file, else the file's last). One with
errors, a package and a test bench are refused, saying why.

## Simulating everything together

**Simulate Bench** (#4701) runs the bench in a document of its own (`syssim:`, #5581; a panel of the System editor
before #6678): the page compiles each FPGA device's module (Yosys) and reads the firmware (`core/bench-run.js` systemInputs), a Web Worker builds and runs the bench (`core/bench-host.js`,
`core/bench-build.js`: an FPGA device at its board's clock (a combinational top, no clock input, run by its board's
clock's steps, #7808: systemPlan, `fpgaClock`'s virtual clock; an input named clk on a
button's or a switch's pin, not a clock's, a manual clock, never driven, one edge per press, its board saying so, #347,
#8135; the bench's Try it, a device's
Try it and the MCP's `try_it` alike; an FPGA with no top module is not run, its error saying what to do,
"<device>: no top module (Set as Top Module on one of its modules)": the user sets one, a board placed on an empty bench
too (the maintainer's decision, #7925)), its UART's RX idle at 1 when no cable drives it (a UART cable takes 1 when its source
floats, #5561: an AVR's TX until its USART is enabled, a sketch's core starting before `Serial.begin`); each wire with
a fixed latency, a sixteenth of its bit), and the view shows the run: its time, a terminal for each terminal device, the
link inspector (each wire's decoded bytes) and the waves in the waveform viewer. The worker sends each slice of the
run what is new since the last (each wire's bytes decoded since, each terminal's text added, #6247:
`core/bench-report-delta.js`), and the page keeps each wire's last 200 bytes and each terminal's last 20 000
characters, so a long run (the bench's Try it has no end) costs the same at each frame.

**The side panel's Simulation and Implementation tabs draw the Design pane's rows** (#6537; the Simulate and Implement tasks' until #8545 and #8388): the project, its **Bench** (its
circuit's file beside it), its boards under it, the other devices under the project, in the bench's order; a processor
board alone on its bench its Bench (or its board) under the project, with no row of its shield. One description makes them all (`core/project-device-info.js` `benchTree`, the MCP's `project_info`'s
`tree` too; its `deviceDetails`, each device with its files and folder, and its `benchModel`, the model the engine reads the
bench as, #7926; no `nodes` nor `system`, their old keys, #10767. The answer of `new_project` and `new_project_from_example` for a
processor board has the same `devices`, and `bench`, its bench's document, as `set_top`'s has when the bench is the top; their old names, `node` and
`system`, are beside them for one release, #10872). Each puts its own runs under those rows; a device with none there (a terminal, a circuit on the Implementation tab)
keeps its row, disabled, its tip why. One device alone on its bench keeps under its top only Simulation Properties…,
Build Plan and Connected Boards: its board's own Try it, Simulate Device, Build and Program run the whole project with its
bench.

**Try it an HDL module** (#9243, #7785, `core/hdl-try.js`, `web/js/try-hdl.js`): the code editor of a VHDL or Verilog
source has **Try it**, which saves the sources and opens a module's RTL schematic with Try it on, as **View RTL
Schematic** then its Try it. The module is the one the cursor is in, else the one named as the file, else the file's last.
One that cannot be tried says why in the console, and nothing opens for a file with no module (`Try it: <file> has no
module to try: a package, or a file with errors (Check Syntax says them)`) or for a test bench (`Try it: <module> is a test
bench: it is run by Simulate`); a module whose schematic is drawn but cannot be simulated stays open, its errors in the
console.

**Try it a processor's routine** (#6577, #6541's phase 3a, `core/try-routine.js`, `web/js/try-routine-ui.js`): the code
editor of an Arduino's `.asm` or a PIC24's `.s` / `.asm` has **Try it**, the green Try it panel under the code: a routine
(the program's code labels), its input registers (an AVR's r0..r31, a PIC24's W0..W14), **Call**. The program is
assembled as it is in the editor and the routine called on the emulated CPU as a CALL from the harness's (its return
address a branch to itself past the program; an AVR's stack at the RAM's end, a PIC24's at 0x7000), run until it returns
there or for 1 000 000 cycles: its cycles (the RET's or RETURN's in), the registers it changed, its flags, the data
memory it changed (its stack's left out; by its `.dseg` / `.bss` label), the board's pins it changed. The MCP's
`try_it` (the core set, #7785; `try_routine` before, in the `verify` set) does the same.

**A device's Try it** (#7785, `web/js/device-try.js`): a device's row's Try it (its menu; a row of a bench's device's
Processes, an FPGA's models under it, before #8444: the maintainer's, no Try it in any process tree; an FPGA's model is
Try it Properties') runs the device on its board: the bench's run with the device alone (a processor
board's with its bench, `withShield`), titled Try it, on the one engine of every Try it (below, Emulation, #8051); a
lone device the same, one device on its bench (#8051's phase 4: its bench, `bench.circ.json`, its board's part the
device, in the bench's Try it, titled "Try it (<top>)"). The MCP's `try_it` with `device` runs it the same (`server/mcp-try-it.js`: the bench's
emulation with that device alone, `controls` set at their times; a lone device's the same, with what its bench holds, #11629, or its
board alone when its project has no bench file), `bench` the whole bench. A device with no board, its own chip on the bench (#8049), is tried as its chip there: its Try it, from
its row, the bench's toolbar or the MCP's `try_it` (`device`, `bench` or the bench's file) alike, is the bench's Try it
(below), the chip running its top with the circuit around it (`tryChipBench` in `web/js/circuit-try-bench.js`; on a bench of
several devices, a chip device's Try it the bench's, `tryBench`); a bench that holds no chip of it refuses it with one
message, the interface's and the MCP's (`bareChipRefusal`, `core/project-bench-model.js`). What follows (`nodeTry`) is a
circuit device's Try it now.

**The bench's Try it** (#7785, phase 3, `web/js/circuit-try-bench.js`): Try it on a project's bench drawing (its
toolbar's and the Bench's menu's Try it, `tryBench`; its Processes' too before #8444) runs the whole bench on that drawing (#8051): the same run (`prepareBenchRun` in `web/js/bench-emu-open.js`: built first, the Try it Properties' devices and models)
in the bench's Try it's worker, its view mounted headless (`mountSystemEmulator` with `headless`, `name: 'Try it:
bench'`, `onFrame`), its pace and load; the circuit editor draws from it as from its own simulation (`benchFace`: the
bench's circuit device's lamps and displays, each board part's LEDs, digits and L LED, `drawBoard`'s `live`), its inputs
and the boards' switches and buttons (`data-input="bd-sw|bd-btn"`) set in the run, an FPGA board's button let go held
down, drawn pressed, until the design has run with it (as the Board Emulator's: 100 ms of the user's time at the set rate,
a click while paused taken on Run, #8457). What a part senses (a potentiometer's position, an LDR's light, a
thermistor's or a sensor's temperature, a humidity, a distance, a generator's duty cycle) steps by its − and + from the
value last set in the run, paused too, and the part shows it; a new run (Power cycle, the design changed) and Try it
stopped have the saved one again, none of it saved (#9270, `core/bench-sensed.js`). Its oscilloscopes are recorded by the run (#8799): the bench's circuit
device's (`core/bench-sim-circuit.js`) samples its probes' voltages and sends what is new with each state (its `scopes`,
`onState`), the page's recorder draws their screens, and their front panels' keys change the run's view alone, at once,
as a circuit's Try it's (the part's settings kept; `try_it`'s `scopes` does the same, its line their measurements at the
end). An Explorer 16/32 on the bench (#8362,
`web/js/circuit-draw-explorer.js`) has its own parts drawn where the board has them (`EXPLORER_PLACES`): its LEDs D3–D10 (D10's tip says
that it is on S5's pin, whose pull-up shows it lit while the pin is an input, the real one almost dark, #5506),
its buttons S3, S6, S5, S4, its LCD's glass, R6's knob, the TC1047A; on the run its LEDs lit, its LCD's rows, a button
pressed while held (by its name, `bd-btn`; let go, held until the PIC24 has had it for a real press, the System
Emulator's, #5618), R6 and the temperature a step down or up by their − and + (`bd-nudge`: a twentieth of R6's travel,
a degree). Every board's LEDs, switches, buttons and digits are drawn on the bench, checked against its description
(`test/board-drawn-parts.test.js`; a resource on a breadboard kit or a Pmod module is the module's); the gaps it lists
are known, each its issue (#8368). The processor boards' own LEDs and buttons are drawn and live there too (#8366,
`web/js/circuit-draw-mcu.js`): the micro:bit's display, its 25 LEDs lit at their brightness, and its buttons A and B (low
while pressed, on a pin no wire uses; floating once let go), the MSP430 LaunchPads' LEDs (the G2ET's D1, D2 and RGB D3, its
three colours side by side; the FR2433's LED1 and LED2) and buttons (S1; S1 and S2), the Nucleos' B1, the Arduino Uno R4 Minima's and WiFi's TX and RX LEDs (on at 0, #10124) and the WiFi's LED matrix (96 LEDs, each as bright as it is lit), each button
pressed while held and held for its processor as the Explorer's (`bd-btn`, by its name). Each of these parts has its tip, its name and
its pin, as the old Try it view's (#8517, `web/js/circuit-draw-tips.js`): the Explorer's "LED D3 (RA0)", "Button S3
(RD6)", its LCD's (its PMP's pins), R6's and the TC1047A's; a LaunchPad's "D1 (P1.0)", "S1 (P1.3, 0 while pressed)"; the
Nucleo's "B1 USER (PC13, 0 while pressed)"; the micro:bit's "Button A (P5)"; a board's own LED, "LED L (D13)", "LED (GP25)",
"LD2 (PA5)", and its power LED, "Power"; in Portuguese too. A board's header pins show their
levels while it runs (#8514, the old Try it view's): each pin drawn high or low as its program drives it (an ESP32's GPIO2
set high, its UART's TX idle high), with no level when nothing drives it, by the pin's name (GPIO2, GP0, D13), as the circuit's
own pins are. A board's RGB LEDs are places of its board too (#8363: red, green and
blue, numbered after its LEDs), drawn and lit on the bench as its other LEDs. A board's WS2812 (#8368: the Tang Nano 20K's,
its `rgb_led`, marked `extra.ws2812`) is no LED lit by its pin's level but a serial LED: its pin's changes recorded by the
compiled engine (`watch.ws2812`) and decoded as the Worldsemi WS2812B datasheet times them (`core/ws2812.js`, its
published values, not checked against a copy of it: a 0's high 0.4 µs, a 1's 0.8 µs, each ±150 ns; a bit 1.25 µs ±600 ns;
24 bits, green, red, blue, most significant first; a low of 50 µs or more a reset showing them, the bits after 24 another
LED's, not shown), read as tolerantly as the LED reads them (a high under the midpoint, 0.6 µs, a 0, from it a 1), its lens
drawn in the colour shown (its hue at its brightest, as bright as its brightest channel), dark before its first frame and
once the board is off and on; a bit whose whole time is out of 1.25 µs ±600 ns not read, the colour then kept until the
next reset, and said once in the console as a warning. A
circuit that is not the bench, or
a bench with no device on it, keeps its own Try it. The MCP's `try_it` with the bench's file runs the bench (`bench`).
A lone FPGA's bench (its board on it, or its device's own chip, #8049) runs the same, read as any bench
(`singleBenchSystem`, `core/project-bench-model.js`: the board's or the chip's part the device, its top module,
device, variant and constraints; the bench's circuit device; a board with no bench part has its chip on its bench, tried
on its board, #8174, and so does an iCEstick bench made before the iCEstick had its part, #8365), its pins read from its constraints file (a chip's in its
device's format, `nodeDevice` in `core/bench-fpga-project.js`); a chip's package pins wired on the bench are its device's pins,
each its top's port its constraints place there, as a board's header pins are (`circuitNodePins`,
`core/bench-circuit.js`; a chip is built as a board's FPGA is, #11630). The MCP's `try_it` with `bench` or the bench's file runs it so too.
A Terminal on the bench shows its text's last lines on its screen (`drawNodePart`'s `live`); a click on it opens a line
over it (`web/js/circuit-try-terminal.js`), each line sent with its newline (`benchFace.type`, the view's `send`), as the
bench's Try it's terminal panel's. A circuit that is not the bench says its boards run on the bench's Try it
(`boardsNote`).
A processor board's LED is lit in the real one's colour where its maker's documents give it (`LED_COLOURS`,
`web/js/circuit-draw-mcu.js`, #10541), and in red where none read does: the Arduino Uno's, Nano's, Mega 2560's
and Leonardo's L yellow and power LED green (Arduino's schematics A000066 Rev3e, A000005 V3.3, A000067 and A000057 Rev3d), the Arduino Pro Minis'
green and the SparkFun Pro Micros' RX yellow, their power LEDs red (SparkFun's graphical data sheets ProMini16MHzv2, ProMini8MHzv2,
ProMicro16MHzv2 and ProMicro8MHzv2), the Uno R4 Minima's and WiFi's L, TX and RX yellow and ON green (Arduino's schematics
ABX00080 V1.2 and ABX00087), the Black Pill's blue (WeAct's schematic V3.1), the LOLIN D1 mini's blue (WEMOS's V4.0.0),
the ESP32 DevKit V1's blue (DOIT's), the ESP32-C3 SuperMini's blue (Nologo Tech's product page), the XIAO ESP32S3's orange (Seeed
Studio's getting started page), the Arduino Nano ESP32's L yellow and its power LED green (its schematic V0.3; its data sheet, section 2), the Nano 33 BLE Rev2's
L yellow (its schematic), the Nucleos' LD2 green and LD3 red (ST's UM1724), the MSP430 LaunchPads' as their table has them
(TI's user's guides). Red, no document read for this giving theirs: the Picos', the
NodeMCU's (its module's), the Blue Pill's, the Explorer 16/32's, the PICDEMs' and
the Uno R4 WiFi's matrix.

**Try it a device from the bench** (#6651, #6541's "On the bench", `core/device-try.js`): a device's Try it is its row's
menu's (`web/js/device-try.js`), the device run on its board on the bench's drawing (#7785, #8372); no process tree has a
Try it row, neither the Design pane's Processes nor the Simulation tab's device rows (#8444, #8966, the maintainer's: they
had one, which opened the file below; its board part's Properties no Try it button since #7594). `nodeTry` picks the file
(a microcontroller's chip opened under Show inside, #8225, opens it): a processor's
program (its firmware's .py, else main.py, code.py, the first .py; its assembly program as its build picks it; its
sketch's main .ino; a PIC24's assembly, else its C), opened with the code editor's Try it panel; an FPGA or design device's
top module's drawing (core/design-link.js tryDrawing among its folder's drawings) or a circuit device's circuit, opened with
its live simulation (`web/js/try-drawing-open.js`, a design link's view=try's). An HDL top is refused, said. (The MCP's `try_routine` took `node` before #7785; `try_it` takes the program's `file`.)
A design link's view=try of a design with no top module, a project of circuits only (its bench chips and breadboards, no
device), opens its bench, `bench.circ.json`, with its live simulation (#8053, `core/design-link.js` tryBench: an
example's at `bench/bench.circ.json` till it opens); with no bench either, the link is refused (the design has no top
module).

**Try it a C function of an Arduino's sketch** (#6592, #6541's phase 3b, `core/try-c.js`, `core/try-c-build.js`): the
editor of a sketch's `.ino`, `.c` or `.cpp` offers its file's functions of scalar parameters and result, their arguments
(`200, 100`). The sketch is built by Silinx's avr-gcc as its Build builds it (in the page's worker, or the local server's
for the MCP), its objects' `setup` and `loop` renamed (objcopy) and a generated caller in their place, which calls the
function after the core's `init()`; the ELF's symbols give the function's address and the globals'. The program runs on
the board's emulated chip (an Uno's ATmega328P, a Mega 2560's ATmega2560, a Leonardo's ATmega32U4) to the function's entry, then to its return (its return address from the stack): its result
(avr-gcc's registers: r24, r25:r24, r25..r22; a float's), the globals it changed by their names, the pins, its cycles from
entry to return. `try_it` with a C file and `arguments` does the same (a trusted project's).

**Try it a C function of a PIC24 or a dsPIC33** (#6652, #6541's phase 3, #11044, `core/try-c-pic24.js`, `server/xc16-try.js`): the editor of a
device's `.c` offers its functions the same way. On the local server the program is built by the XC16 its Build
finds (Silinx's by default, or Microchip's: this computer's, or its image in Docker or on the ISE machine), a trusted
project's only, in `build/nodes/<id>/try/` (its firmware's build folder left as it is), from the file as the editor has
it; in the browser edition (#7897, `core/xc16-open-build.js` buildPic24Try) by Silinx's XC16 in the page's worker, as its
Build, with the same steps, results and cycles. Each of the
device's C and assembly units is compiled with its `main` renamed (`-Dmain=__silinx_user_main`: compiled, not run), a
generated caller's `main()` calls the function, and they are linked as Build links them (the device's linker script,
`-O1`); XC16's start-up code runs as on the board. The program runs on its emulated chip (silinx-pic24) to the
function's entry, then to its return (the CALL's return address from the stack): its result (XC16's registers: W0, W1:W0;
a float's), the globals it changed by their C names (the ELF's objects in a section the program writes, wherever it is placed, #11074), the pins, its cycles from entry to
return, and XC16's warnings. The page calls `POST /api/projects/<name>/try-c` (the browser edition builds and runs it
itself); `try_it` with a PIC24's `.c` and
`arguments` does the same.

**Try it a C function of an STM32** (#7081, #6576 for the STM32 boards, `core/try-c-stm32.js`, `server/stm32-try.js`): the
editor of a Nucleo's, a Blue Pill's or a Black Pill's `.c` offers its functions the same way (an `int` 32 bits, a `double` 64). The
program is built as its Build builds it in the browser, by clang and lld in WebAssembly (@silinx/clang-arm: in the page's
worker, from the file as the editor has it; in Node for the MCP, from the saved files; clang runs in its sandbox, so no
trust is asked): each of the device's C units compiled with its `main` renamed (`-Dmain=__silinx_user_main`), a generated
caller's `main()` calling the function, Silinx's start-up code run as on the board. The program runs on the emulated STM32
(silinx-cortexm) to the function's entry, then to its return (LR's address at its entry): its result (AAPCS with soft
float: r0; a double's r1:r0), the globals it changed by their C names (the ELF's objects in the SRAM), the pins, its
cycles from entry to return, and clang's warnings. `try_it` with an STM32's `.c` (or its `node`) and `arguments`
does the same.

**Try it a C function of a Raspberry Pi Pico** (#9231, `core/try-c-rp2040.js`, `server/rp2040-try.js`): the editor of a
Pico's or a Pico W's `.c` offers its functions as an STM32's, built the same way by clang (every unit's `main` renamed, a
caller's in its place, nothing written in the project), its `SystemInit` run as on the board. The program runs on the
bench's RP2040 (rp2040js) to the function's entry, then to its return: the same results, its cycles `clk_sys`'s, those the
core sleeps (`wfi`) and those `sleep_ms` waits counted, up to 5 000 000 (40 ms at 125 MHz), then said not to have
returned. `try_it` with a Pico's `.c`, its `routine` and `arguments` does the same.

**Try it a C function of an ESP32-C3** (#9232, `core/try-c-esp32c3.js`, `server/esp32c3-try.js`): the same from the editor of its
`.c`, built by clang for the RISC-V and run on Silinx's emulator to the function's entry, then to its return (RA's address): its
result by the RISC-V's calling convention, the globals and the pins it changed. Its cycles are the emulator's, approximate
(Espressif gives none), 5 000 000 at most.

**Try it an STM32's assembly routine** (#7288, `core/try-asm-stm32.js`): the editor of an STM32 device's `.s` or `.S` (clang's
preprocessed assembly) offers its routines, its code's labels, and takes its input registers r0..r12 (`r0=5 r1=0x1F`).
The device's program is built as its Build builds it, by clang and lld as above, every section kept (a routine no C calls is
in it too); it runs from its reset to its `main` (the start-up code's `.data`, `.bss` and clock done), then the routine is
called as a `BL` calls it (LR `main`'s address, its stack `main`'s) until it returns to LR: its registers, xPSR's flags
(N, Z, C, V), the SRAM it changed by its labels (its stack left out), the pins, its cycles. `try_it` with an STM32's
`.s` and `registers` does the same.

**Try it an MSP430's C function or assembly routine** (#7082, #6576 for the MSP430 LaunchPads, `core/try-c-msp430.js`,
`core/try-asm-msp430.js`, `server/msp430-try.js`): the editor of an MSP-EXP430G2ET's or an MSP-EXP430FR2433's `.c` offers
its functions the same way (an `int` 16 bits, a `long` 32, a `double` 64). Its program is built by TI's msp430-elf-gcc in
WebAssembly (@silinx/msp430-gcc: in the page's worker, from the file as the editor has it; in Node for the MCP, from the
saved files; no trust is asked), its C compiled with its `main` renamed and a generated caller's `main()` stopping the
watchdog and calling the function; it runs on the emulated MSP430 (silinx-msp430) to the function's entry, then to its
return: its result (R12; a `long`'s R13:R12, a `double`'s R15..R12), the globals it changed by their C names, the pins,
its cycles, the compiler's warnings. The editor of its `.s` or `.S` (#7432: preprocessed by msp430-elf-gcc, `#include
<msp430.h>`'s register names and its `#define`s; an Arduino's `.S`, avr-gcc's, has no Try it, #6769) offers its routines
(the labels of its code, from its text: its preprocessor's lines, the names it `#define`s, its comments and its macros'
bodies left out) and its input registers R4..R15 (`R12=5 R13=0x1F`): the device's program is built as its Build builds it (as's assembly with
its C), run from its reset to its `main` (the start-up code's `.data` and `.bss` done), then the routine called as a CALL
calls it, until its RET: its registers and SR's flags (V, N, Z, C), the RAM it changed by its labels, the pins, its cycles.
The device's Try it is its `main.c`, else its first `.c`, else its assembly. `try_it` with an MSP430's `.c` (with
`arguments`), its `.s` or `.S` (with `registers`) or its `node` does the same.

**Try it a MicroPython function** (#6603, #6541's phase 3c, `core/try-python.js`): the editor of a Pico's, an ESP32's or a
micro:bit's `.py` offers its file's top-level `def`s (their parameters and defaults), their arguments typed as Python's (`3, [1, 2]`).
The program run is the file's top level but its `while` loops, its `if __name__ == "__main__":` and its bare calls of its
own functions, then the call between two markers it prints with their times (`time.ticks_us`, CircuitPython's
`monotonic_ns`), its globals' reprs compared. It runs on its device alone, as Simulate runs it (an ESP32's MicroPython, a
Pico's rp2040js, a micro:bit's the ESP32's engine with its `microbit` module, #6576; its folder's other files on its file system), its pins recorded: its result (repr) or its exception, what
it printed, the globals and the pins it changed (its waves' levels at the two markers), its time. The page runs it in the
bench's worker (`web/js/bench-remote.js`), the MCP's `try_it` with a `.py` and its `arguments` (numbers or Python's
texts; `max_ms`, 50 by default) in the server.

**The Simulation tab** of a bench of several devices (#5581's part 3, the Simulate task's until #8545, `web/js/bench-simulate-ui.js`) shows the bench's tree in
place of the test benches:

- the Bench's row, its `[Add]` and its menu's New Test Bench… a test bench of the bench's own, in the root's `sim/` (#11282):
  **Simulation Properties…** and **Simulate Bench**;
- each device's row: an FPGA device's test benches (its folder's `sim/`), one under the other, each naming the module it
  tests (`tb_uart : uart`) with its unit under test under it, then **Simulate Device**; no Try it row (#8966, the
  maintainer's: no process tree has one, #8444; a device's Try it is its row's menu's, the bench's its toolbar's and its
  menu's);
- the bench's own test benches (the root's `sim/`), at the devices' step, then the Library's under its row (#11282).

A single device's tab is the same tree (#11282, the maintainer's decision, 2026-12-27): the project's row with its
`[Add]`, the device's row with its menu (New Test Bench…, Import Test Bench…, then the device's items, its Try it among
them), its test benches and **Simulate Device** (an FPGA alone on the bench too), then the bench's own and the Library's. A
test bench's row there is simulated by one click (#1378), in a bench of several devices by a double-click, as its other rows.

With a test bench simulated the tree stays: the simulated one's row, in its place, opens into its instances and
processes, SSim's, the Objects under the tree; another test bench's row simulates it, or brings its
simulation to the front when it is open; the devices and the bench are simulated from their rows meanwhile.

**Every test bench's row has its badges** (#11737, the maintainer's decision, 2026-12-30), whatever its place, selected or not,
simulated or not, after its state's mark: `[Waveform]`, which brings its simulation to the front, or simulates it when it is
not open, as its row does; then its HDL's (`[VHDL-93]`, `[Verilog]`…), which opens the file, its own place's when several have a
test bench of that name. A right click on either opens the row's menu (#11775).

**Each test bench's row shows its last run's state** (#11307, the maintainer's decision, 2026-12-27; `core/sim-status.js`,
`web/js/sim-status.js`), right after its name, as the Implementation tab's processes do; **Simulate Device** and **Simulate
Bench** too, a device's own row none:

- **Each its own**: a state for each place and test bench, so two devices may each have a `tb`. The behavioural model's run
  sets it, not a netlist's.
- **Running** while it runs. **Done** or **failed** is the run's own result, by the regression's judgement (The verification
  plan and the regression); one that does not compile, or does not start, has failed. A run that reached its time with no
  error is done though the test bench has not ended: the mark's tip says which (`Done: finished at 160 ns, no errors`, `Done:
  no errors up to 1 us, not finished`). Simulate Device and Simulate Bench fail by the run's errors, its stimulus file's
  assertions that did not hold among them.
- **A run the user stops** (Break, Pause, a breakpoint or a step, Restart, its window closed) leaves the mark that was there before,
  unless it had already reported an error: failed.
- **Out of date** when a file it uses has changed since, its tip naming the file: its hierarchy's sources, those they
  include, the data files it read, the C its DPI calls; a device's, its module's hierarchy, its folder's other files (its
  constraints, its program), the bench's file, its chips' modules when every device runs, and its stimulus file. Of the
  bench's file what the simulation reads counts, its parts, their settings and what is connected (`circuitReads`), not where things are
  drawn: a part moved or turned, a wire or a cable rerouted, a colour or a description changes nothing. A file it does not use
  changes nothing either, and a change undone is up to date again.
- **Kept** in `build/simulation.json`, so the marks are there when the project is opened again. The MCP's `simulate` writes the
  same file, and the page shows its runs; `project_info` tells each state (`done`, `failed`, `out of date`): `simulationTree`'s
  `state` and `simulations`, of the rows the tab has now. `try_it` and Try it mark nothing. A project with no run yet has no such
  file: the server answers that there is none, and no request is refused (#11496).
- **A device renamed** starts with no marks: its test benches' and its Simulate Device's are gone until their next run, as a
  test bench's own when it is renamed or moved to another place; Simulate Bench's is out of date, the bench changed. A device
  taken off the bench has no row, and `project_info` does not tell its runs.

Simulate Bench and Simulate Device open
the bench's simulation view in a document of its own, `syssim:<file>`, in the document area (`web/js/bench-sim-open.js`):
its tab says which (`Simulate (uart_avr: fpga)`), its status line its time. The run goes on for the run's time.
Simulated again, the time of the run before is gone at once; Run or `Run 100 ms` clicked before the bench is ready is the
same run, the longer of the two; Restart clicked before it leaves the bench at its time 0, not run (#10201).
Pause takes effect when the slice being run has landed: until then it is still running, its button Pause, a second click on it
nothing more, and a run asked meanwhile (**Run 100 ms**, a line typed in a terminal) is the same run, on from there; once
it is said paused, nothing it shows changes (#10668).

- **The Simulation Properties** are the project's (`silinx.json`'s `system.simulate`, `core/bench-alone.js`):
  - the devices Simulate Bench runs, cut as Try it's are, each open end said (`WARNING: Simulate Device fpga: link serial:
    …`);
  - the run's time, 100 ms by default (the view's `Run 100 ms`): more than 0 and at most 10000 ms (10 s), and at least
    one device chosen; the Simulation and Try it Properties, the project's settings and the MCP's `simulate` refuse the
    rest with the same check and words (#6257, `core/bench-alone.js` runTimeRefusal, runRefusal): the MCP's
    `set_process_properties` refuses `simulation.nodes: []` and `try_nodes: []` as the dialogs refuse no device ticked
    (`no device of <bench> is chosen to run`, #8617), `null` running every device (the choice kept removed), a field left
    out leaving the choice as it was;
  - a device whose firmware is still starting when the run reaches its time (booting, its program not run yet: a Pico's
    CircuitPython boots in about 270 ms, past the 100 ms by default, #8606) is said in the console, an information line
    with its firmware's boot time, measured on its engine, and a length to run that sees it started, its boot time and
    100 ms more in hundreds of ms (`Simulate Bench: pico was still starting when the run ended at 100 ms (its
    CircuitPython firmware boots in about 270 ms): run it for 400 ms or more`; `core/bench-run.js` startingText, an
    engine's `starting()`); the MCP's `simulate` says the same line and gives `starting: [{ node, firmware, boot_ms }]`. The
    run's time by default stays 100 ms;
  - its stimulus file.
- **The stimulus file** (`<name>.stim.json`, `core/bench-stimulus.js`) makes a run repeatable:
  `{ "format": "silinx-stimulus", "version": 1, "controls": [{ "node", "control", "on" | "value", "at_ns" }], "type": [{
  "terminal", "text", "at_ns" }], "expect": [{ "node", "pin", "value", "at_ns" } | { "terminal", "text", "at_ns" }] }`. A step's `node` is a device's
  id on the bench (`basys2`, `uno`): the file's key stays `node`, as the examples' files and the reader have it, where the
  MCP's parameters say `device` (#8940). It follows a device or a terminal renamed (#10016).
  - Its controls are the MCP try_it's: a board's switch or button, a circuit's part, an Explorer 16/32's button or R6
    (`core/bench-controls.js`), a processor board's free header pin (0, 1 or `"z"`).
  - Its typed text goes into a terminal at its time.
  - **Its assertions** (`expect`, #6555, `core/bench-expect.js`) are checked at their times, after the controls and the
    text of the same time: a pin's level on the board (0, 1 or `"z"`: what its device drives, a UART's RX its program takes as an output
    too (#9642), else what reaches it, as its wave shows it), or the text a terminal has received by then. One that holds is a line of the console
    (`Simulate Device uno: stimulus: expect[0]: uno.D13 is 1 at 500 µs, as expected`); one that does not, an ERROR with
    what it was (`… uno.D13 is 1 at 600 µs, not 0`). The MCP's simulate says the same lines and gives `assertions: {
    passed, failed }`. One naming no device, pin or terminal is refused; one after the run's end is not checked (the MCP's
    simulate warns).
  - The run sets each step as it reaches it (`runSteps`, in the worker's host too).
  - Simulation Properties… makes a new one (`New: <name>.stim.json`) and opens it.
- **The MCP:** `simulate` of a bench (no `controls`: they are `try_it`'s, #7785) runs its Simulation Properties: the devices (unless `#a,b`), the
  time (unless `time_ns`) and the stimulus file. `set_process_properties` takes `simulation: { nodes, ms, stimulus }`.

**One co-simulation scheduler** (`core/bench-sim.js`, #4696). It is isomorphic and runs in one Web Worker; it needs no
`SharedArrayBuffer`, so no cross-origin isolation, which GitHub Pages cannot set (but an ESP32 device's Worker + Atomics
back end, above).

- **The global time is in ps.**
- **Each engine runs in batches** behind one contract: `run(t1, inputEvents)` runs it to `t1`, with its inputs set
  at their exact times, and returns its outputs' changes with their times.
  - An FPGA device runs `cycle(n)` between its input events and records its watched outputs' changes with their
    cycles inside the batch. The compiled engine's `watch.uart` already does this for one pin; it is generalised to
    every pin of a cable.
  - Lockstep cycle by cycle is not needed, and it would be slow: a `cycle(1)` call costs about 75 ns, so it caps a
    50 MHz device at about 0.27× real time.
- **The synchronisation is a window bounded by the cables' lookahead.**
  - In each window, the devices run one after the other, in the bench's order (its bench's parts'), each with its inputs at
    their exact times (an FPGA's at their exact cycles). Their outputs reach the other devices at the window's end, so
    they arrive at most one window late.
  - The window follows the fastest cable: a sixteenth of a UART bit (`UART_DIV`), a sixteenth of an SPI or I²C
    clock period, 1 µs for a GPIO (`FINE`; `core/bench-links.js` `lookahead`). The
    user does not see it.
  - A circuit's wires answer in 1 µs, or in a sixteenth of an SPI clock's period (`spiHz`; 3.125 MHz by default: 20 ns) when
    an SPI clock is wired on it, so that the answer is back before the clock's next edge (`circuitLatency`, #5384, #10759). An
    SPI clock is a pin named SCK or SCLK, of an SPI part (a Pmod AD1 or DA2, an SD card), whatever pin of the device drives
    it, or of a board (a Leonardo's ICSP header, an OrangeCrab's SCK). With nothing on the pin, or only a probe or a meter, it
    does not count: a board by itself keeps the 1 µs. Two devices whose SPI is wired by pins with other names (an Uno's
    D13) keep it too: their SPI cable, or the bench's SPI clock, gives them the shorter one.
  - The measured limit: a UART at 9600 baud gives the right result up to a 10 µs window and goes wrong at 100 µs.
  - **A device with nothing to do sleeps** (#10395): a circuit settled, a terminal nobody types at, a broker with nothing to
    send. The windows go on at the same edges for the other devices alone, for up to 100 µs at a time (`WIDE`), and end early
    at the first change of a pin, a pull turned on or off, a change to deliver, an event, or the sleeping device's own next
    time; it then catches up, before anything reaches it. The run is the same, with the same changes and messages at the
    same times in the same order: only its cost is not.
  - An engine says until when it does nothing (`quietUntil()`), and gives a number that changes whenever a pin of its begins
    or ceases to be only pulled (`pinsStamp()`), a weak level that a circuit reads itself.
  - Every device stays awake in every window where that could not be the same: with a cable whose lag its windows set, a
    real board or a Zynq's processors on the bench, a breakpoint set, a step, or a trigger.
- **A short over a cable** (#10305) is said by the scheduler, the same for every board and an FPGA: `nb: PB4 driven to 0
  while na's PA0 drives it to 1 over the cable c1: a short circuit`, a warning, once a wire, on the end that should listen,
  at the time it began. It asks each engine what its part drives by itself (`strong(pin)`): an input, a pull (a pull-up, a
  pull-down), an open drain (its 0 too: an I²C line's, a pin set so), a `'Z'` and a level heard from the other end are no drive.
  - It counts once both ends have driven the wire to 0 and 1 at once for 1 ms in all (`SHORT`) without either letting it go,
    by their changes' own times: a square wave against a level held is one, its halves summed.
  - Why 1 ms: a line changes hands in less, one end taking it while the other's program still lets it go (1 µs over a GPIO
    cable, a sixteenth of a bit over a UART's, then the program's own instructions, some hundreds of microseconds in MicroPython),
    and a real short lasts as long as the programs do. Each time an end lets the wire go the count starts again, and a
    difference of less than 1 µs, two outputs as both change, is not counted.
  - Not said: a run shorter than 1 ms; an inout an FPGA's event-driven engine simulates with a single driver, whose own
    drive cannot be told from the outside's.
- **The cables are pin by pin on the FPGA's side and in the logic analyzer.**
  - The emulators' peripherals are transactions, not pins:
    - avr8js's USART: `onByteTransmit`, `writeByte`; its SPI: `onByte`, `completeTransfer`, master only; its TWI:
      master only;
    - rp2040js's UART, SPI and I²C: master only for SPI and I²C.
    - silinx-cortexm's (the STM32's) are not: its USARTs, SPI1 and I2C1 drive their pins at their times.
  - So each cable's adapter turns a byte into its pins' waveform at the exact times (start, data and stop bits at the
    baud), and decodes the FPGA's pins back into bytes at the microcontroller's own settings (`core/uart.js`
    `UartDecoder`). A wrong baud still gives garbage, as on a real board.
  - The microcontrollers' GPIO pins are pins in both emulators (their ports' listeners).
  - A microcontroller is therefore the master of an SPI or I²C cable and the FPGA its peripheral (`core/bench-check.js`),
    on the buses its board lists: the AVR's, the PIC24's, the ESP32s', the micro:bit's, the STM32s', the MSP430s' and the
    Picos' (`core/boards-mcu.js` MCU_BOARDS `spis`, `i2cs`). The Pico's and the Pico W's are rp2040js's SPI and I²C
    masters as their pins' waveforms (#9095, the RP2040 device above); the Pico 2's and the Pico 2 W's, on their
    emulated firmware, silinx-cortexm's RP2350 SPI and I²C masters and its DMA (#9095, its Pico 2 device above), and
    its behavioural engine's (Silinx's `machine`) where MicroPython's firmware cannot be read.
  - Decoders on top give the UART bytes, the SPI and I²C transactions, and the MQTT messages.
- **Runs are deterministic**: the same bench and inputs give the same run.

The engines:

| Device | Engine | Licence | Notes |
|---|---|---|---|
| FPGA | Silinx's compiled engine (`core/compiled-sim.js`, `inout` ports too: #4709), or the event-driven simulator for full waves | Silinx's | both are already driven from outside; the compiled one runs in a Worker |
| AVR | [avr8js](https://github.com/wokwi/avr8js) | MIT | GPIO, timers and sleep modes (corrected to the datasheet, #9299), USART, ADC (the board's analog pins at their circuit's voltages, #9268, else their pins' levels, #6258), EEPROM; SPI and TWI as a master only; the watchdog and its reset (Silinx's own, #9393), a board's bootloader as it leaves MCUSR and the watchdog |
| RP2040 | [rp2040js](https://github.com/wokwi/rp2040js) | MIT | runs MicroPython's own firmware (UF2, downloaded once) and the student's `.py` through its REPL over the emulated USB; it needs the RP2040's bootrom (Raspberry Pi's, BSD-3) |
| RP2350 | Silinx's Cortex-M33 emulator (`silinx-cortexm`), running MicroPython's or CircuitPython's own firmware; without it, the ESP32's engine below | MIT | the latter behavioural, said |
| STM32 | Silinx's Cortex-M4 and M3 emulator (`silinx-cortexm`) | MIT | its program a `.hex` |
| PIC24, PIC16 | Silinx's emulators (`silinx-pic24`) | MIT | their programs a `.hex` |
| MSP430 | Silinx's emulator (`silinx-msp430`) | MIT | its program a `.hex` |
| ESP32-C3, in C | Silinx's RISC-V emulator (`silinx-riscv`) | MIT | its program a `.hex` (#9232) |
| ESP32 | MicroPython's [WebAssembly port](https://github.com/micropython/micropython/tree/master/ports/webassembly) with a `machine` module of Silinx's (Pin, UART, SPI, I2C, PWM, ADC, a simulated `network`) | MIT and Silinx's | behavioural, and it says so: it is not the chip (no real interrupts); its time is virtual, a time per line through `sys.settrace`. The same `.py` runs on the real board. It runs under JSPI where the browser has it, else in a Worker with Atomics (a cross-origin isolated page): see the ESP32 device above. The ESP8266 boards, the micro:bit and the Nano 33 BLE run on it too, each its own port's machine |
| ESP32, real firmware (later, optional) | [Espressif's QEMU](https://github.com/espressif/qemu) on the local server, in real time, joined by its serial port only (#5501; the ESP32 DevKitC's, #9773) | GPL-2.0 | a separate program the user installs; GPL-2.0 is not combined with Silinx's AGPL-3.0 code. There is no Xtensa QEMU in WebAssembly |
| Circuit | the circuit's Try it (`core/circuit-sim.js`) | Silinx's | already event-driven in ns |
| Peripherals | JS models, shared with #3902 | Silinx's | — |

Wokwi's ESP32 engine and its service are not used: they are proprietary. Only Wokwi's MIT libraries are.

**Speed, measured** in Node, wall clock, by a throwaway prototype (2026-11-19):

| Run | Speed |
|---|---|
| avr8js alone (ATmega328P at 16 MHz) | 9× real time |
| the compiled engine, the `uart-fpga` example at 50 MHz, in a batch | 2.2× real time |
| the event-driven engine, the same design | 184,000 cycles a second, about 0.004× real time |
| **an AVR and the `uart-fpga` example's FPGA**, cabled by UART at 9600 baud, echoing bytes in a closed loop | 0.5× to 0.9× real time (window 1 to 10 µs), every byte right |
| the same at 115,200 baud | 0.45× to 0.5× real time (window 0.5 to 1 µs) |
| rp2040js running MicroPython's real Pico firmware | about 0.8× real time; boot to the REPL in about 60 ms |
| MicroPython in WebAssembly (Chrome) | 300,000 loop iterations in 15 ms; 5 million line events a second with `sys.settrace` |

- **The bench's waves come from the compiled engine.** It records the cables' pins and the microcontrollers' pins
  in its batches, almost for free.
- **The event-driven engine is for short windows only.** It gives a design's internal signals; a UART byte at 9600
  baud takes about 0.3 s with it.
- **The FPGA devices' UART and clock generics** are scaled as a lone board's Try it scales them (`autoTimeScale`), per
  FPGA, in its RTL (#8051): each FPGA of the bench has its own divider, Try it's panel's timing divider and the MCP's
  `try_it` `timing` (`core/bench-engines.js`).

## Wave configurations

What the wave window of a behavioural simulation shows is kept in a **wave configuration**, a `.wcfg` file of the project
in ISim's format (`core/wcfg.js`, `web/js/isim-wcfg.js`, `web/js/sim-wcfg.js`). The simulated module's own one,
`<module>.wcfg` beside its source, is saved at each change and opened with the simulation:
[PROJECT.md](PROJECT.md) has its rules. The rules of any of them:

- **What it keeps:** the signals shown, in their order, each by its path (`/tb_clock/uut/sec`) with its radix (binary,
  hexadecimal, octal, unsigned, two's complement, ASCII) and whether a bus is expanded; the dividers; the groups, open or
  closed; the markers' times, to the picosecond, written in ISim's femtoseconds ([PROJECT.md](PROJECT.md), *A marker's time*).
  It keeps no value, no zoom and no cursor.
- **One's complement**, a radix ISim lacks, is kept too, in a property of Silinx's own, which ISim keeps:
  [PROJECT.md](PROJECT.md), *A radix ISim lacks*.
- **When a change is saved:** 0.3 s after the last one, so a marker dragged is written once, and at once when the window
  closes. A save that fails is an `ERROR` line; the next change saves again.
- **Save Wave Configuration…** and **Load Wave Configuration…** are in the simulator's `⋮` menu. Save asks for a file name in
  the project, the module's own first offered, then the one saved or loaded last. `.wcfg` is added when it is missing. A name
  with anything but letters, digits, `_`, `.`, `-` and folders is refused; a file that exists is asked about, but the module's
  own.
- **Load** lists the project's `.wcfg` files, the module's own first. What it loads replaces all the rows and markers. With
  no such file, the console says so and no dialog opens.
- **A signal the design no longer has** is left out, each with its line (`WARNING: /tb/x is not a signal of this design: not
  shown`); the rest is shown. The paths are compared with their case.
- **A file of ISim's** loads too: its references to a database and the properties Silinx does not have are ignored. The wave
  window has one level of groups: a group inside a group gives its signals to the outer one.
- **What is not a wave configuration**, or is malformed XML, is refused, and the window stays as it was (`ERROR: the wave
  configuration was not loaded: …`).
- **The MCP's** `save_wave_config` and `load_wave_config` do the same on the test bench's design, without a window: the rows
  and markers are given to the first, returned by the second. In place of the question, a file that exists is replaced only
  with `overwrite`, but the top's own; a row whose signal is not in the design is refused.

## Coverage of a test bench's simulation

A test bench's behavioural simulation (#8661, the verification roadmap's phase 1, #8659) says how much of the design it
exercised, per instance of the hierarchy, as an industry simulator's coverage says it:

- **Statements and branches** (`packages/silinx-hdl/src/sim-coverage.js`): each statement of a process, and of the tasks,
  procedures and functions it calls (one folded at elaboration is none), counted each time it runs; each arm of an `if`
  chain (its `if`, its `elsif`s, its `else`: the implicit one when it has none, taken when no condition is true) and of a
  `case` (its items, its others / default: the implicit one when its choices leave values out, never in VHDL, whose case is
  complete). The interpreter counts them beside the debugger's check (`sim.cov`; no collector, no count). Port
  connections, the primitives' models and the declarations' initial values are none of the design's. A conditional or
  selected signal assignment is one statement (its choices are not branches yet).
- **Toggles**: each port bit of every instance, its rises (0 to 1) and falls (1 to 0) between known values (a change from or
  to X or Z is neither).
- **State machines** (`core/coverage-fsm.js`): a signal a `case` chooses on by named constants (a VHDL enumeration's literals
  or constants, Verilog's localparams or parameters), one of whose items at least assigns it (or the signal it is loaded
  from, `state_reg <= state_next`) another of them. Its states are the enumeration's literals (VHDL) or those constants,
  in their codes' order; its transitions those assignments, from the item's state to the constant's. A transition is a
  change of state: a state staying in itself is not one (the maintainer's decision, #8661), and the state at the start of
  the run counts as reached once. A state diagram's or an ASM chart's generated HDL (`state_reg`, `S_<name>`) gives the
  drawing's states and transitions their counts by name (`drawingCoverage`; a self-loop none).
- **Cover points**: a comment `-- @cover <name>` / `// @cover <name>` at the end of a statement's line, in the test bench or
  the design, ignored by every other tool; covered each time the last statement of its line runs (`if count = 9 then null;
  -- @cover wrap`). One on a line with no statement is not counted: `cover point <name> (<file> line <n>) is on no
  statement: it is not counted`.

The report (`core/coverage.js` `coverageReport`) lists the instances in the hierarchy's order, the test bench (the top when
it has no ports and instances inside it) marked and left out of the totals (its cover points counted). Its summary line,
`Coverage of <top>: statements 8/10 (80%), branches …, toggles …, states …, transitions …, cover points …, covergroup bins …` (a part only
when there is one to cover; percentages rounded down), and its warnings: `cover point <name> (<file> line <n>) was never
reached in <instance>`, `state <s> of <signal> in <instance> never reached` (`states <a>, <b> …`), `covergroup <g> in <scope>: bin <p>.<b> never hit`
(`bins …`; SystemVerilog's covergroups, #8829, below). A restart of the run
counts again from none.

The MCP's `simulate` returns it when asked (`coverage`: `off`, the default, keeping its answer short; `summary`; `full`), of
the behavioural model only: the summary line and its warnings (`WARNING: …`) after the run's lines and in its messages,
and `data.coverage` (`coverageData`): `{ summary, warnings, totals, units }`, each unit's hits and totals and what it
left uncovered (`lines` as `file:line`, `branches` as `file:line kind`, `toggles` as `port[bit] rise|fall`, `states` as
`signal=state`, `transitions` as `signal: a > b`, `points`; at most 50 of each) with `summary`, every item with `full`.

In the interface (`web/js/coverage-ui.js`, `web/js/coverage-view.js`), every behavioural simulation counts its coverage from
its start; its first run's summary line is said in the console, after that run's own lines (written in its SSim's
console, which the console copies in order, #9181). The Simulation tab's **Coverage Report** (a process
under SSim Simulator, the MCP's `simulate` with `coverage`) opens the report of the module's simulation, run first when
none is open, as a document (`coverage:<module>`, its tab `Coverage (<module>)`; of several devices' test benches of one
name, each its own, `coverage:<device>/<module>`, #11308): its toolbar's Refresh; a table of the
instances (its name and module, indented by its depth), each part `hit/total (n%)` (– when there is nothing to cover), the
test bench's row muted, the totals' row `Design under test`; below it, what the instance chosen (a click; the first of the
design's at first) left uncovered (Lines never run, Branches never taken, Toggles never seen, States never reached,
Transitions never taken, Cover points never reached, or Everything covered), a line or a branch a link to its source; its
status line the totals (`Statements 61%` …). It is made again after each run of its SSim and by Refresh, each time its
summary and its warnings said in the console. Left open, it is always of the test bench's last simulation: simulated again, of the
new one; one refused for its errors leaves the last one's. SSim's Restart counts again from time 0, and the report is made again
after the next run. While it is open, the lines no instance ran are marked in their HDL
editors (`xl-uncovered-line`, its tip "Never run in the simulation (its Coverage report)"), and a state diagram's states
never reached and transitions never taken, and an ASM chart's states never reached, drawn dashed (`uncovered`), an
editor opened meanwhile too; closed, the marks are taken off.

## Constrained-random values

Random values under constraints (#8689, the verification roadmap's phase 2, #8659) have SystemVerilog's meaning (IEEE 1800
§18), so that its `randomize()` and `constraint` blocks (#8664) run on the same engine (`packages/silinx-hdl/src/rand.js`, moved there from `core/`, #8821):

- **Variables** have a width and a sign; `rand` ones take any value their constraints allow, `randc` (cyclic, 16 bits at
  most) every such value once, in a random order, before any repeats.
- **Constraints** are written in SystemVerilog's syntax (`packages/silinx-hdl/src/rand-parse.js`): relations and arithmetic, `inside {…}`,
  `dist { v := w, [a:b] :/ w }` (`:=` the weight of each value, `:/` the range's weight shared among its values), `->`,
  `if … else`, `solve … before …`, sized numbers (`8'hFF`; no x or z). A `dist` is a constraint of its own (not inside
  `if` or `->`). Arithmetic is on unbounded integers: `a + b == 300` holds for 8-bit `a = 200, b = 100` (SystemVerilog's
  sized arithmetic, where it wraps, is not modelled).
- **Solving** (`packages/silinx-hdl/src/rand-solve.js`): the variables a constraint ties together are solved as a group. A group of 2^20
  combinations at most is solved exactly: every solution as likely as any other, or as its `dist` weights say. A larger
  group is searched, each variable drawn in turn within the bounds its relations give (solved for it, linear through `+`
  and `-`), near uniform; a variable `inside` a set of numbers is drawn from the set, each value as likely (#8827). `solve a before b` draws `a`'s values as if alone (each as likely, or by `a`'s own `dist`, #8825),
  then `b`'s.
- **The seed**: the same seed gives the same values, so a failure replays; each group draws from a stream of its own, so a
  constraint added on one input does not change another's values.
- **Messages**: constraints that cannot all be met are named (each source once), the fewest that conflict
  (`constraint: a, b: "a > b;", "b > a;" cannot all be met`); an unknown name, a syntax error (its line and column), a
  `randc` too wide are errors too.

**The Test Bench Wizard's constrained-random stimulus** (`core/testbench-random.js`; the wizard's Input Vectors page,
*Constrained random*, `web/js/tbwizard-random.js`; the MCP's `test_bench_wizard` with `stimulus: constrained`) draws the inputs' values on this engine, each input a variable of its width (a `signed`
port signed; the clock and the reset left out; a bidirectional port refused):

- **Constraints** on the inputs, in the syntax above, hold for every vector; **sequences** are phases one after another,
  each with its name, its count and constraints of its own (none: one phase, `random`, of the count). 4096 vectors at
  most, as every stimulus. Each phase draws from a seed of its own (the bench's seed and its place), so a change to one
  phase leaves the others' vectors as they were.
- **The vectors are written into the bench's tables**, as every stimulus of the wizard: the bench is plain VHDL-93 or
  Verilog-2001, it replays exactly and runs in any simulator. Its header says the seed, the constraints and each
  sequence's vectors.
- **The scoreboard**: the first mismatch is reported in full, with its vector, its clock cycle (the falling edge it
  was checked at, counted from the first; none in a combinational test) and the seed
  (`first mismatch: vector 7 (cycle 9, seed 42): op=10 a=00001001 b=11111101 -> expected 00001000, got 00001001`),
  the others counted; the bench runs to its end and says `TEST PASSED: 16 vector(s) (seed 42)` or
  `TEST FAILED: 2 of 16 vector(s) wrong (seed 42)`.
- **Cover points** (#8661's): one for each bin of an input, each range or value of constant bounds its `inside` or
  `dist` names (`a_0_to_15`, `a_255`; a negative bound `m5`), and one for each sequence when there are two or more
  (`sequence_<name>`); the Coverage report counts them, and warns of a bin the seed never reached.

**A reference model** (`core/refmodel.js`; the wizard's Vectors and Expected Outputs page, *Reference model*, its function,
its latency and *Fill Expected from Reference Model*, `web/js/tbwizard-model.js`; the MCP's `test_bench_wizard` with
`expected: model`, `model`, `model_function`, `latency`) gives the vectors' expected values at the transaction level: a function called once per
vector, in order, its state kept from one call to the next (C's statics, Python's globals) and fresh at each run:

- **in C** (a `.c` file, run by Silinx HLS's interpreter): `void model(uint8_t op, uint8_t a, uint8_t b, uint8_t *y)`,
  the inputs by value and the outputs by pointer, each named as its port (VHDL's names whatever their case); or one
  output as the value it returns;
- **in Python** (a `.py` file, run by MicroPython): `def model(t)`, `t` the inputs by name as integers (a `signed`
  port's negative), returning a dict of the outputs, integers, cut to each port's width;
- **a latency** of L cycles: vector k's outputs are compared with the model's for vector k − L, the first L unchecked.

A model's error is the wizard's, the vector it was at named (`model: vector 0: ZeroDivisionError: divide by zero`). A
seed's vectors are kept as a **directed test** (`directed: true`): the same vectors and expected values, no seed, no
generator and no cover points, named `tb_<module>_seed<S>` by default, so a failure found at random stays a test.

On the wizard's Input Vectors page, *Constrained random* shows the constraints (a text of them), the sequences (one per
line: a name, a count, then `:` and their own constraints, `small 8: b < 4;`; none: one sequence of the number of
vectors), the number of vectors and the seed, *New Seed* (another seed, at random) and *Keep as a directed test*; *Next*
draws the vectors (an error of the constraints or of a sequence's line stays on the page), which the next page shows and
lets edit as any. Its Summary lists the seed, each sequence's vectors and the cover points; the Console says the seed.
The vectors page lists the project's C and Python files as reference models: *Fill Expected from Reference Model* fills
the expected values in (the model's error beside the buttons, as the design's simulation's).

**A handshake** (#8696; `core/testbench-handshake.js`; the wizard's Clock and Reset page, *Handshake*,
`web/js/tbwizard-handshake.js`; the MCP's `test_bench_wizard` with `handshake`) makes the bench one at the transaction
level, for a module that takes as many clock cycles as it needs behind a block-level handshake: Silinx HLS's (a C
function made into hardware: `ap_start`, `ap_done`, `ap_idle`, `ap_ready`, an output's `<name>_ap_vld`):

- **Guessed** from the ports: a module with an input `ap_start` and an output `ap_done` has one, ticked on the page (with a
  clock; none without one) and the MCP's default; unticked (`handshake: false`), one vector per clock cycle as before. The
  MCP takes another too: `{start, done, valid: {output: its valid port}, ignore: [outputs], timeout_cycles}`.
- **Each vector a transaction**: its driver sets the inputs and raises the start at a falling edge of the clock, and
  holds it while the transactions follow one another (dropped at the end); its monitor waits for the done, at most the
  timeout's cycles (1000 by default, 1 to 1000000), and reads the outputs at the falling edge the done is high, an output
  with a valid port when that port is high (the last such value; never valid: `X`, a mismatch).
- **The data alone are checked**: the start is the bench's, the done, the valid ports, `ap_idle` and `ap_ready` are left
  out of the vectors' columns, so a reference model's outputs are the data's (a C function's return value its
  `ap_return`): Silinx HLS's C function is its own model (`ap_uint<4> isqrt(ap_uint<8> n, ap_uint<5> *remainder)`; a
  model's types may be templates).
- **The scoreboard** as above; a mismatch's cycle the falling edge the done was read at; a transaction that never ends is
  reported (`vector 1: no ap_done within 50 cycle(s)`), counted and ends the test (`TEST FAILED: 1 of 3 vector(s) wrong`).
- **The header** says it: `Handshake: each vector a transaction: its inputs set and ap_start raised, then ap_done waited for
  (at most 1000 cycle(s)), the outputs read at the falling edge ap_done is high (remainder when remainder_ap_vld is);
  ap_idle, ap_ready not checked.`; the Summary `Handshake: ap_start raised, ap_done waited for (at most 1000 cycle(s)),
  the outputs read then`. The driver's and the monitor's code are kept apart, as UVM's agents (#8665) will take them.
- **isqrt-fpga's** `sim/tb_isqrt_random.vhd` is one, the wizard's (the MCP's `test_bench_wizard`: module `isqrt`, seed 1,
  64 vectors, `n dist {0 := 1, [1:254] :/ 6, 255 := 1};`, expected from `src/isqrt.c`'s `isqrt`): the C function's
  hardware tested alone at random, its transactions checked against the C itself; the display's `tb_isqrt` stays the
  example's simulation top.

A simulation has a seed too: `$random`, `$urandom` and `$urandom_range` without a seed variable draw from it (the
Simulator's `seed`; without one, the same values as before), again from the start on a restart. It is the project's
**Simulation Properties' seed** (silinx.json's `system.simulate.seed`, a whole number from 1 to 2^32 − 1, none by
default, #8695): set by a test bench's *Simulation Properties…* (the Simulation tab's menus: a test bench's, the tree's
empty space's, SSim's; its *Random seed*, *New Seed*; empty: none) and by the MCP's `set_process_properties` (`simulation: { seed }`, null: none); Simulate Behavioral Model and the MCP's
`simulate` run with it, their first line `Random seed: N`. VHDL's `uniform` keeps its own seed variables.

**Run All** (SSim's) stops where nothing is left to run: at the last event's time (#9338), the same in every run and on
every computer (the run goes in chunks whose length follows the computer's speed; their ends are no event's). What was
scheduled and will do nothing is no event (#9492): a transaction a later assignment of its driver deleted (a clock
stopped by its enable, a net's pending change), the timeout of a `wait … for` another event ended, the delay of a thread
ended by `disable fork`; **Step** does not stop at its time either. Its line
`Simulation stopped: no more events scheduled (time …)`, the cursor and the waves' end say that time. **Run for** goes on
for the time it is given, events or not.

A simulation has **plusargs** too (#9118, IEEE 1800-2017 21.6), as a simulator's command line gives them:
`$test$plusargs("s")` is 1 when one begins with `s` (without its `+`), else 0; `$value$plusargs("NAME=%d", v)` is 1 when
one begins with the format's text before its `%`, its rest read into `v` as `$sscanf` reads it (`%d`, `%b`, `%o`, `%h`,
`%x`, `%c`; `%s` all of it), the first that matches; else 0, `v` as it was. None by default: both 0. They are the
project's **Simulation Properties' plusargs** (silinx.json's `system.simulate.plusargs`, a text such as
`+UVM_TESTNAME=my_test +UVM_VERBOSITY=UVM_HIGH`, its spaces made one; each word begins with `+` and a name, else
refused, "plusargs: each begins with + and a name (w)"; none: left out): set by the same *Simulation Properties…*
(its *Plusargs*; empty: none) and by `set_process_properties` (`simulation: { plusargs }`, `''` or null: none);
Simulate Behavioral Model and `simulate` run with them, their line `Plusargs: …` after the seed's. The regression does
not take them (a plan's item is its own run). UVM's command line, `uvm_cmdline_processor`, reads them too (#9140:
through its C's `uvm_dpi_get_next_arg_c`, the simulator's own, each with its `+`), so every option of UVM's runs as with
any simulator, saying what UVM says: `+UVM_TESTNAME` (the test it names runs, not `run_test`'s argument),
`+UVM_VERBOSITY` (a wrong one UVM's warning `ILLVERB`, its default `UVM_MEDIUM` kept), `+UVM_TIMEOUT` (`TIMOUTSET`,
then `PH_TIMEOUT` when it is reached), `+UVM_MAX_QUIT_COUNT` (`MAXQUITSET`), `+uvm_set_verbosity`, `+uvm_set_action`,
`+uvm_set_severity`, `+uvm_set_config_int` and `+uvm_set_config_string` (`UVM_CMDLINE_PROC`), the factory's
`+uvm_set_type_override` and `+uvm_set_inst_override`, `+UVM_DUMP_CMDLINE_ARGS` (`DUMPARGS`: each with its index), and
the others UVM reads.

## SystemVerilog's test benches

A test bench in SystemVerilog may use the language's verification part (IEEE 1800, #8664), taken in phases: its dynamic
data types (#8782) first, then classes, processes and channels, randomization, functional coverage, and virtual
interfaces. What is taken is simulated (the simulator, Check Syntax, the MCP's `simulate`) and refused by synthesis
("… cannot be synthesized: it belongs to a test bench"); what is not yet taken, Check Syntax refuses at its line.

A Verilog or SystemVerilog file's `` `include ``d text is that file's (#8884): the preprocessor's and the parser's
messages about it name the included file, its project path (or its name as written when it is found otherwise), at
its own line and column, and so do the locations of what it declares and the modules and packages it defines; the
including file's messages name the including file.

- **`string`** (IEEE 1800 6.16) is text of any length, empty by default. It is assigned a literal, another string or an
  integral value (its bytes as characters, the zero bytes dropped: `16'h4142` is `"AB"`); compared as text (`==`, `!=`,
  `<`, `<=`, `>`, `>=`, a literal on either side); concatenated and replicated (`{s, "!"}`, `{3{s}}`); indexed (`s[i]`, the
  byte at `i` from 0, 0 out of range); held in arrays; passed to and returned by functions and tasks; written by
  `$sformatf` and printed by `%s`; a `case` on a string compares its items' text, as `==` (#9155). Its methods: `len`, `getc`, `putc`, `toupper`, `tolower`, `compare`, `icompare`,
  `substr`, `atoi`, `atohex`, `atooct`, `atobin`, `atoreal`, and those that replace it, `itoa`, `hextoa`, `octtoa`,
  `bintoa`, `realtoa`, statements. An index or a range outside the string changes nothing (`putc`) or gives `""`
  (`substr`), as the standard says. A `parameter string` or `localparam string`, `localparam string P = "+V=";`, is
  text too (`P.len()` 3, #9052). A Verilog-2001 design may still name a net `string`.
- **Dynamic arrays and queues** (IEEE 1800 7.5, 7.10): `T d[]` and `T q[$]`, bounded `T q[$:max]`, empty at first. An
  element is read and written by index, `$` the last one (`q[$]`, `q[$-1]`); a read outside gives the element's default,
  a write outside changes nothing, but a queue's just after its last one, `q[$+1] = x`, `q[q.size()] = x`, which appends `x`
  (7.10.1, within its bound, #10527). A part of an element is written as a fixed array's: a struct's member, `q[0].n = 9`, `q[i].n++`, a vector's bits (#10467);
  with two indices or more too, `m[1][0].n = 9` (#10528). `q[a:b]` is a slice; `{}`, `{q, x}` and `{x, q}` build a queue; `new[n]` and
  `new[n] (d)` size a dynamic array (its first elements kept, the rest the default; a negative size a run-time error).
  A dynamic array's methods are `size` and `delete()`; a queue's also `delete(i)`, `push_back`, `push_front`,
  `insert(i, x)`, `pop_front` and `pop_back` (a pop of an empty queue gives the default; alone, a statement, it drops
  the element). A bounded queue keeps its first `max + 1` elements. `foreach` runs over them, and `$size`, `$left`
  (0), `$right` (the last index), `$low`, `$high` and `$increment` (-1) answer for them as they run.
- **Associative arrays** (IEEE 1800 7.8, 7.9): `T m[K]`, keyed by a string (`[string]`), an integral type (`[int]`,
  `[int unsigned]`, #8665, `[byte]`, a typedef), any integral value (`[*]`), a class's handle (`bit succ[node]`) or a
  process (`bit pend[process]`, #8665), empty at first. `m[k]` reads an element (the default for a key it
  has not) and `m[k] = v` writes one, adding its key. The methods are `num()` and `size()`, `exists(k)`, `delete()`,
  `delete(k)`, and `first(k)`, `last(k)`, `next(k)` and `prev(k)`, which write the key found into `k` and give 1, or
  give 0 and leave `k` as it was. The keys are in order: integral ones by value (signed by the key's type, `[*]`'s as
  written), strings by their characters, handles in the order their objects were made (null first). A class's
  property may be one: `h.succ[k] = 1`, `foreach (h.m[k])`. `foreach (m[k])` runs over the keys in that order. An associative array's
  elements may be associative arrays, queues or structs (#9032): `m[a][b] = v` writes through its keys (adding them),
  `m[a][b]` reads (the default where a key is missing, none added), and an element's methods and fields are its own,
  `m[a][b].exists(k)`, `m[a].delete(k)`, `w[a].push_back(x)` of `int w[string][$]`, `s[k].state`. A write to a part of one, `s[k].state = 1`, `m[k][3:0] = 9`, adds a
  key it has not, the element's other parts the default's (#10467). Synthesis refuses them.
- **Assignment patterns** (#8665, IEEE 1800 10.9, 7.9.11): `'{…}`, typed by what it is assigned to (a variable, an
  argument, a function's value: `return '{…};` its return type's, as a queue's `return {a, b};`, #9157): a queue's or a dynamic array's elements in order, `'{1, 2, 3}` (`'{}` empty); an
  associative array's entries, `'{k: v, …}`, and `default: v`, the value it reads for a key it has not (kept by its
  copies, its writes and `delete()`); a packed struct's fields, one each in order or by name, `'{hi: 5, default: 0}`;
  a fixed array's elements from the left, one each, or by index with `default:`. Errors: a count that is not the
  struct's or the array's, keys and positions mixed, keys for a queue, positions for an associative array, a field the
  struct has not, two defaults, a target of no such type (a vector, `$display`'s argument). In a `.v` file Check
  Syntax warns that it is SystemVerilog.
- **A real printed** (#10558, IEEE 1800 21.2.1): with no format of its own, in every radix's task, and with `%p` it is
  written as `%g`; `%g`, `%f` and `%e` write what C's do (six digits when none are said, a value just between two to the
  even one); `%d` writes the nearest integer, a half away from 0.
- **An associative array printed whole** (#10563), by `$display`, `%p` or `$sformatf`, is its pattern, `'{1:5, 3:7}`, in its
  keys' order, strings quoted.
- **The array methods** (IEEE 1800 7.12), of queues, dynamic arrays, fixed arrays (low index first) and associative
  arrays (in their keys' order, `item.index` the key): the locators `find`, `find_index`, `find_first(_index)`,
  `find_last(_index)` (each with `with (…)`), `min`, `max`, `unique` and `unique_index`, which give a queue; the
  reductions `sum`, `product`, `and`, `or` and `xor`, at the element's type (with `with`, at its expression's); and the
  ordering statements `reverse`, `sort`, `rsort` and `shuffle` (`shuffle` from the run's random seed), but on an
  associative array. `with (e)` reads each element as `item`, or as the name given (`q.find(x) with (x > 2)`), and
  its index as `item.index`; `sort` keeps tied elements in their order, `rsort` is its reverse. A method without arguments may be called without its parentheses
  (`q.sum`, `a.sort;`). Synthesis refuses them.
- **In the waves** (#8782): a test bench's strings, queues, dynamic and associative arrays are recorded as they change
  (a write of the same value no change) and shown as text, in SSim (its Objects panel, its waves, `show value`), in the
  MCP's `simulate` (their `changes`, `width` null) and in the VCD (a `string` variable, white space and backslashes
  written `\xNN`): a string quoted (`"hi"`), a queue or a dynamic array `'{3, 4}`, an associative array
  `'{"a":1, "b":2}` in its keys' order, numbers in decimal. A fixed array is still not recorded.
- **Classes** (#8804, IEEE 1800 8), declared in a module or before the modules: `class C; … endclass [: C]`, its
  properties variables of any type (a handle to a class too, its own), each with its initial value, and its methods
  functions and tasks, automatic, a task's waits taken. `C h;` is a handle, `null` at first; `h = new;` or
  `h = new(args)` makes an object, its properties at their initial values (with none, 0 for a 2-state type, `int`, and x for a 4-state one, `logic`, as in a module), then
  its constructor `function new(…)` run; a class with none takes no arguments. `h.x` reads and writes a property,
  `h.m(…)` calls a method (`h.m`: a function with no arguments), in a method `x`, `this.x` and `m(…)` those of the object
  it runs on. Handles are compared with `==` and `!=` (another of the class, or `null`), are true in a condition when they
  hold an object, are kept in queues and arrays, passed to tasks and functions, returned by them. Two handles of one
  object share it: a property written through one is read through the other. Reading or writing a property through
  `null` stops the run with an error at its process ("null handle: its property 'x' read"). A handle is shown, in
  `$display` (any format) and the waves, as its class and its object's number, `C#2` (numbered from 1 in each run), or
  `null`; a property's change is not a change of the handle. Errors: a member the class lacks, a handle assigned a value or
  a handle of another class, a value assigned a handle, `<` and the other comparisons of handles, `new` where no handle
  is expected, arguments to a class with no constructor, a name declared twice; every method of a class is checked when
  its module is, called or not;
  its `rand` and `randc` properties and its constraints are below (randomization, #8664 phase 4, #8821). Synthesis refuses a class
  ("SystemVerilog's class 'C' cannot be synthesized: it belongs to a test bench").
- **Inheritance** (#8804, IEEE 1800 8.13–8.21): `class D extends B;` (or `extends B(args)`, the arguments of B's
  constructor) has B's properties and methods, then its own; a property of the same name is D's own, B's read as
  `super.x`. D's constructor calls B's first: `super.new(…)` as its first statement, else it is added (with `extends
  B(args)`'s arguments, or none); a class with no constructor of its own has one that calls its base's. A handle of D is
  a handle of B (assigned, compared, passed), not the reverse: `$cast(d, b)` does it, as a function 1 with d assigned
  when b's object is a D (or b is null), else 0 and d as it was; as a statement an error at run time ("$cast failed: an
  object of class 'B' is not a 'D'"). A method is called as the handle's class has it, but a `virtual` one (virtual in
  B, its overrides too) as the object's class has it, when it runs, through any handle and in B's own methods;
  `super.m()` calls B's. A `virtual class` makes no object (`new` refused); its `pure virtual` methods are prototypes,
  which each class that extends it and is not virtual implements, else an error at that class. Errors: a base that is no
  class, a handle of B assigned to one of D (`$cast` named), handles of unrelated classes compared or cast (in a
  library's file, UVM's, such a `$cast` fails when it runs instead: a branch its specializations never take, #8665),
  `$cast` of values but to an enumeration (below), a pure virtual method in a class that is not virtual or called through `super`, a base's constructor's
  missing arguments.
- **A class's qualifiers** (#8804, IEEE 1800 8.9–8.12, 8.18, 8.24, 8.27): a `static` property is one for its class and
  the classes that extend it, at its initial value when each run starts (a constant; or any expression, a static
  method's call, `static bit done = register();`, worked out before time 0 with the module's and the package's other
  variables' initializers, once the classes it reads are declared, and for a parameterized class's specialization when
  it is first used, not for the one its defaults make to be checked, #8665), read and written as `C::x`, by its
  name in the class's methods or through any handle of the class; a `static` method has no object (`this`), called as
  `C::f(…)`, by its name or through a handle, and uses no property that is not static. A `local` member is used only in
  its class's methods, a `protected` one in those of the classes that extend it too. The qualifiers come in any order,
  `virtual protected function`, `static local function` (#8665). A `const` property is assigned by
  its declaration or, with none, by its class's constructor (its own object's), never again; a `static const` one by
  its declaration only. An `extern` method is a prototype in its class, its body `function C::f(…) … endfunction`
  after the class (the same kind and number of arguments; a constructor's `function C::new(…)`, with no return type;
  in a package too, the body after the class, #8665), automatic as the class's methods are (its variables'
  initializers run at each call, #8665). `typedef class C;` names a class defined later, so that
  classes may hold handles of each other; in a package, its functions may call C's methods, a class may extend C, and C
  may be a typedef of a specialization, `typedef box #(int) C;`, all before C is written (UVM's globals call
  `uvm_root`'s methods): what uses C is bound again at the package's end, and its classes' static initializers run
  then (#8665). Outside a package, in the compilation unit or in a module, a typedef of a class or of a specialization
  (`typedef box #(int) bi;`), or of such a typedef, is bound after the class it names, in its place among the classes,
  as in a package (#9107). A property's initializer is worked out as the object is made, before the constructor's body, in the
  order the properties are declared, `this` the new object: it may read the properties before it and call a method,
  `int c = twice(b) + a;`, `helper h = new(nm);` (#8665). A class's `localparam` and `parameter`, `localparam string
  prefix = "+V=";`, are constants of its scope, `C::prefix` outside it (#8665). `new h` makes a copy of h's object: its properties' values, a handle among
  them the same object (a shallow copy). Errors: a local or protected member used outside, a const property assigned,
  a static method that uses a property, a static constructor or virtual method, an extern method with no body or not
  as its prototype, a typedef class not defined, `new` of a value; at run time a copy of null.
- **Default argument values** (#8665, IEEE 1800 13.5.3): a function's or a task's argument, a constructor's and a
  method's too, may have a default, `function int f(int a, int b = 10);`; a call that leaves it out, `f(1)`, or empty,
  `f(1, , "y")`, takes it. Errors: an argument with no default left out or empty ("missing argument 'a' in call to
  'f'"), one argument too many.
- **`ref` arguments, `chandle`, end labels** (#8665, IEEE 1800 13.5.2, 6.14, 13.4): a `ref` argument is read and
  written as an `inout`'s (copied in, and back when the call ends), a `const ref` one as an `input`'s. A `chandle` is a
  handle C gives through the DPI: null until then, compared with null and with another chandle, kept in queues and
  arrays, a class's parameter (`C #(string, chandle)`, #9140); it has no methods and no `new` ("a chandle is made by C
  (a DPI function), not by new"); passing one to or from the project's C is not supported yet (the DPI, below). An end keyword's label, `endfunction : f`, `endtask`, `endclass`,
  `endpackage`, `endmodule`, `endprogram`, is the name it ends (an extern body's, `C::f`, by `f`): another name is an
  error ("the end label 'g' is not the name 'f' it ends").
- **The process class** (#8665, IEEE 1800-2017 9.7): `process p = process::self();` names the running thread (an
  `initial` or `always`, a fork's branch); `p.status()` is `process::FINISHED`, `RUNNING`, `WAITING`, `SUSPENDED` or
  `KILLED`; `p.kill()` ends it and the threads its forks started (a fork's branch so ended counts as done for its
  `join`), the thread itself when it kills itself; `p.await()` waits for it to end; `p.srandom(seed)`,
  `p.get_randstate()` and `p.set_randstate(s)` keep its own random state (`$urandom`'s stream stays the simulation's).
  Errors: `new` ("a process is not made by new: process::self() gives the running one"), `suspend()` and `resume()`
  ("not supported yet"), `await()` of itself at run time ("a process awaits itself: it would wait forever"). `event e;`
  may be a block's or a function's declaration; waiting on a block's local variable is #8895's.
- **Streaming concatenations** (#8665, IEEE 1800-2017 11.4.14): `{>> {a, b}}` and `{<< s {a, b}}`, `s` a number of
  bits or a type's (`byte`, `int`, a typedef's), 1 if none. The parts make one stream of bits, left to right: a vector's
  bits, a string's characters (8 bits each), a fixed or dynamic array's or a queue's elements from the first; `>>` keeps
  it, `<<` takes it in slices of `s` bits from its right end and puts them in the opposite order (`{<< 8 {32'h11223344}}`
  is `32'h44332211`, `{<< 4 {6'b11_0101}}` `6'b0101_11`). As a value it fills its target: a vector from its left, 0s
  after; a queue or a dynamic array as many elements as it holds, the last one's bits after the stream 0; a string its
  characters; with no target (an operand), a vector of its own width. As a target, `{>> {a, b}} = e` shares `e`'s
  stream (`<<`'s reversed first) out from its left: each vector its bits, the first queue, dynamic array or string all
  the whole elements the vectors after it leave, the bits left over ignored. A stream inside another, or cast to a queue
  type (`bit_q_t'({<< {p}})`), is a queue of bits. Errors: a part that is a real, an associative array or a class handle
  ("a streaming concatenation {<< …} holds vectors, strings and arrays of them, not a real"), a slice size that is not a
  positive constant or a type of fixed width, a stream wider than its vector target ("… 16 bits do not fit its 8-bit
  target"; at run time when its size is set as it runs), a source shorter than its targets ("… source has 8 bits: its
  targets take 16"), `<=` to a stream, and a stream of a size set as it runs with no target.
- **real'(e), typed for loops** (#8665, IEEE 1800-2017 6.24.1, 12.7.1): `real'(e)` (`realtime'`, `shortreal'`) makes
  an integral value a real (`real'(3) / 2` is 1.5), a real as it is. A for loop's variable may be of any type,
  `for (int unsigned i = 0; …)`, `for (byte b = 250; …)` (it wraps as its type does), and its steps may be several,
  separated by commas, `i++, n--`, run in turn. `C::m[k] = v` at a block's start writes a class's static array's element
  (it was read as a declaration of the type `C::m`).
- **Time literals** (#8665, IEEE 1800-2017 5.8): a number and its unit written next to it, `10ns`, `1.5us`, `2s` (`s`,
  `ms`, `us`, `ns`, `ps`, `fs`), is a `realtime` value in the module's time unit, rounded to its precision (`1fs` is 0
  under `` `timescale 1ns/1ps ``), as a value (`t = 10ns`, `$time == 6ns`) and as a delay (`#5ns`, `#(1.25ns)`).
- **return f(x); in a block** (#9031): `return g(x);` inside a `begin … end` is a statement (it was read as a module
  `g`'s instance, "expected 'end' but found 'return'").
- **do … while** (#8665, IEEE 1800-2017 12.7.5): `do s while (c);` runs `s`, then again while `c` holds; `c` is not
  evaluated before the first time. `do` is still a Verilog-2001 name where a statement does not start with it.
- **break and continue** (#8665, IEEE 1800-2017 12.8): in a `for`, `foreach`, `while`, `do … while`, `repeat` or
  `forever` loop, `break;` leaves the innermost loop and `continue;` goes on with its next iteration (a `for`'s step
  run). A Verilog file's warning: "SystemVerilog construct 'break' in a Verilog file: rename it .sv".
- **Enumerations' methods** (#8665, IEEE 1800-2017 6.19.5): of a variable `e` of an enumeration (a property's too):
  `e.first()`, `e.last()`, `e.num()`, `e.name()` (the value's name, `""` for a value that is none of them),
  `e.next(N)` and `e.prev(N)` (the Nth name after or before, wrapping round; N 1 when left out; from a value that is
  none of them, the type's default). `$cast(e, v)` of an integral value: as a function 1 and `e` assigned when `v` is
  one of the enumeration's values, else 0 and `e` as it was; as a statement an error at run time ("$cast failed: the
  value 5 is not one of the enumeration's").
- **A VHDL alias with a subtype of its own** (#10265): `alias z : std_logic_vector(3 downto 0) is x;` has the bounds and the
  direction it says, its leftmost element `x`'s, read and written, of a signal, a port, a variable, a parameter, a constant or
  a slice; with no range, its object's. One of another length is refused ("alias 'z' has 4 elements, and the object it
  names has 8"), and so is an array of vectors against its object's direction.
- **An array port's bounds** (#10268): a port of an array of vectors has the bounds and the direction it says, its elements
  those of what is connected to it, left to right: `n : in words(0 to 1)` given `m : words(4 to 5)` has `m(4)` in `n(0)`; one
  of the other direction too (`words(1 downto 0)`: `m(4)` in `n(1)`), its elements copied one by one; XST reads both the
  same way. An `inout` port of the other direction is refused ("inout port 'n' of 'u' goes against the direction of its actual: not supported for an array of
  vectors"). The same for SystemVerilog's unpacked arrays (`[0:1]`, `[1:0]`).
- **VHDL's `&` of arrays that are not of bits** (#10396): arrays of one type and elements of it, the left operand's elements first: with `q : words(0 to 3)`,
  `q <= d & q(0 to 2)` is a shift register of vectors. It is simulated wherever an array's value is taken; the synthesis takes it assigned to an array or
  to a slice of one, a constant's and an initial value's too, and refuses it elsewhere, as any array used whole. An operand that is neither is an error at its line. An
  array copied over itself, `v(1 to 3) := v(0 to 2)`, is built as simulated: all of it read before any of it is written (#10456).
- **A part of a SystemVerilog vector of several packed dimensions** (#11133) takes consecutive elements of its first dimension: `x[2:1]`, `x[i+:2]` and `x[i-:2]` of a `logic [3:0][7:0]` are 16 bits, read and written, in the
  simulation, the synthesis and the C model. A part outside the elements is a warning, and one against their order an error.
- **The default of a Verilog parameter with a range or a type** (#11137) is computed as wide as the parameter: `3'd4 + 3'd5` in a `[3:0]` is 9. So is what an instance or a `defparam` gives it (the maintainer's decision),
  with a warning at its line where the expression's own width gives another value: it says both, since ISE builds the other one (1 here). The standard does not
  settle it for a parameter with a range alone: Icarus Verilog gives 9, Verilator, Yosys and ISE 1. One with neither has the width of its value.
- **A Verilog `parameter`** (#11166) may use, in its value and its range, what the module declares before it: a `localparam`, a type, a function. What is declared after it is not declared yet, an error.
- **A Verilog `specparam`** (#11232) may take the value of a parameter or of another specparam, and be used in the module, `#delay`. The value of a `parameter` or a `localparam` cannot use one: an error, said once for each specparam it names, in Check Syntax, the simulation and the synthesis.
- **A SystemVerilog cast** (#11165) to a type or a size computes its expression as wide as the cast when that is wider: `4'(a + b)` of 3-bit `a` and `b` keeps the carry. `signed'` and `unsigned'` keep the expression's width. The size is a constant expression, a number or a
  parameter's name, `P'(a)`, or in brackets, `(P+1)'(a)`, and a type may be its package's, `pk::t'(a)` (#11173). A cast to a 2-state type (`int'`, `bit'`)
  makes x and z 0 (#11174).
- **SystemVerilog's concatenation assigned to an unpacked array** (#10462), `q <= {x, q[0:2]}`, is the array of its parts' elements, left to right, each sized as one assigned is.
  A number of elements other than the array's, or an unpacked array in a concatenation of bits, is an error at its line.
- **An overloaded VHDL subprogram given an aggregate** (#10468) is the one whose parameter the aggregate fits: its elements' types, their number, a record's fields.
- **An overloaded VHDL subprogram given an expression** (#10477), `f(x and y)`, `f(not x)`, `f(x & y)` or a function's result, is the one of the operands' type (`std_logic_vector`, `bit_vector`, `unsigned`, `signed`), or of the function's declared one.
- **VHDL-2008's logical operators of a vector and a single `std_logic`** (#11964; IEEE 1076-2008, 9.2.2), `v and en`, `en xor v`: each element of the vector with the single one, in the simulation and the circuit, for
  `and`, `or`, `xor`, `nand`, `nor` and `xnor` of a `std_logic_vector`, an `unsigned`, a `signed` or a `bit_vector` (with a `bit`). The result is of the vector's type and length. In VHDL-93 they do not exist: an error, which says that VHDL-2008 has them.
- **A design's function with a name of IEEE's packages** (#11989), `to_integer`, `to_unsigned`, `to_signed`, `resize`, `shift_left`, `shift_right`,
  `rotate_left`, `rotate_right`, `std_match`, `to_01`, `to_x01`, `to_bit`…, `conv_integer`…, `ext`, `sxt`, stands beside the package's: a call whose arguments are not of the
  types of any of the design's is the package's. So `function to_integer(x : std_logic_vector) return integer` may call `to_integer(unsigned(x))` inside itself,
  and `to_integer(s)` of a `signed` is numeric_std's. What the front end cannot tell apart is an error (PROJECT.md, the types of VHDL's expressions).
- **A VHDL subtype of an enumeration, of boolean or of character** (#10472) keeps its range: the value its signals and variables start with (its left bound), its attributes,
  the loops over it and the arrays it indexes.
- **A literal that two VHDL enumeration types have** (#11944; IEEE 1076-1993, 3.1.1 and 10.5), `idle` of two state machines, is the one of the type that its place asks for: a first value, an assignment,
  either side of a comparison, a `case`'s choices, an aggregate's elements and an array's indexes, a range's bounds, `'pos` and `'image`, a qualified expression, a subprogram's argument (its overload too) and result,
  a generic or a port. The types may be of a package or of an outer declaration. A constant, a signal or a variable of that name declared inside hides them all. Where nothing says which, `idle > run` of two types that both
  have them or `for i in idle to run`, it is an error that names the types and the way to write it, `state'(idle)`.
- **The initial values of a subprogram's variables and constants** (#10460) may read its parameters and what is declared before them, and are evaluated at each call.
  Bounds that depend on a parameter's value are refused ("expression is not constant"); its attributes (`w'range`) are taken.
- **The start values of arrays and records** (#10465) are built as simulated: the declared ones, a process's or a subprogram's variables' too, and with none declared
  the first value of each element's type (5 for `integer range 5 to 12`), as a single signal's. Elements that start unknown (`std_logic_vector`'s) have none.
- **An aggregate where an unconstrained array is taken** (#10459), by a subprogram's parameter, a function's result or a qualified expression (`words'(a, b)`), is an
  array of that type: positional, its bounds go from the index subtype's left one; named, they are its choices'. The synthesis takes it when it is constant.
- **An aggregate with named choices where a vector with no range is taken** (#11617), by a VHDL subprogram's parameter (`f((3 => a, 2 => b))`) or a qualified
  expression (`std_logic_vector'(3 => a, 2 => b)`), has the bounds of its choices, the least on the left: `2 to 3`. An index between them with no element, `others` and
  a mix of positional and named elements are errors.
  So the standard has it, and GHDL; ISE's XST numbers a qualified one anew, from 0 (`0 to 1`), and for the Spartan-3E one given to a parameter too, so a
  function that reads `x'left` of it may give another value with ISE.
- **A record or an array in an aggregate** is copied: after `i <= (e, i(0), i(1))`, a write to a field of `e` leaves `i` as it was (#10458).
- **An array of integers** is built with words as wide as the integers' range needs, signed only where it has a negative value, as a single integer is:
  8 bits with no sign for `integer range 0 to 255` (#10457).
- **A procedure's signal parameter** (#10272) has the bounds and the direction its subtype gives, its elements its actual's left to right: with
  `signal s : out std_logic_vector(0 to 3)` and an actual `3 downto 0`, `s(0)` is the actual's bit 3. Simulated and synthesized. An array of vectors against its
  actual's direction, or of another length, is refused.
- **An array taken whole by one of the opposite direction** (#10271): its elements correspond left to right, as an array port's do and as
  XST reads them: with `w : words(4 to 5)` and `s : words(1 downto 0)`, `s <= w` gives `s(1)` the value of `w(4)`. The same for a variable, an
  initial value, a slice, a subprogram's parameter (in, out or inout) and result, a generic, a conditional or a selected assignment, and for `=` and
  `/=`; for SystemVerilog's unpacked arrays (`[0:1]`, `[1:0]`; arrays of arrays, each range on its own), its classes' and, in a test bench, its
  dynamic arrays and queues. The synthesis takes the copies between signals and variables, a constant, a slice, and a procedure's
  out and inout parameters; elsewhere it refuses an array used whole, whatever its direction ("array w used as a whole value").
- **$bits and $typename** (#8665, IEEE 1800-2017 20.6): their argument a value or a type, `$bits(byte)` (8),
  `$bits(logic [5:0])` (6); `$typename(x)` is the type's name: a class's (its specialization's, `c#(int)`), an integral
  keyword's (`int`, `integer`, `byte`, `shortint`, `longint`), else its packed form, `bit [3:0]`, `logic signed [7:0]`,
  `logic`, and `string`, `real`.
- **A module that contains itself** (#10244), in VHDL and in Verilog: a recursion that a generate ends (a tree, its width
  halved at each level) elaborates, up to 64 levels. A module that contains itself, directly or through others, with no
  generate on the way, never ends: it is refused with one error, at its first instance ("module 't' contains itself
  (instance 'u')", "module 'a' contains itself, through 'b' (instance 'k')"). Names being compared without case, a module
  named as the Xilinx primitive it instantiates is one of these, and is told so ("module 'bufg' contains itself: instance 'g' is
  this module, not the primitive BUFG (rename the module)"). One in a generate that does not end it is refused once, at
  the limit ("module 'g' contains itself more than 64 levels deep: no generate ends it").
- **The files a Verilog source includes** (#10643): at most 32 768 ("`include 'a.vh': more than 32768 files included"),
  16 777 216 characters in all ("`include 'a.vh': the files included exceed 16777216 characters"), 17 levels deep: a file
  that includes itself is refused once ("`include nested too deeply").
- **A design's instances** (#10643), in VHDL and in Verilog: at most 131 072, and 16 more for each instance its source
  writes, so a netlist, which writes each of its cells, has no limit of its own; the one past it is refused with one error
  ("more than 131600 instances in the design's hierarchy, at t.a.b").
- **A built-in function called without an argument it needs** (#11414), `to_unsigned(3)`, `$clog2()`, one given as `open`, an attribute's (`integer'image`) too, is an
  error at the call: "missing argument 2 in call to 'to_unsigned'". A Verilog number wider than 16 777 216 bits
  (`1000000000'd1`) is an error at the number, a port declared in a SystemVerilog package one at the port ("a package has no
  ports: they are declared in a module"), and a character that is no std_logic value in a constant, `(others => '2')`, is
  said so ("'2' is not a std_logic value"). In VHDL a function's `return;` with no value is an error ("a return of function 'f'
  has no value"), and a procedure's with one ("procedure 'p' returns no value"). A mistake in a function's body is told
  whether it is called with constants, with signals or with both. A power is worked out at its result's width.
- **Calls and constants** (#9055, #8665): a call whose function is pure (it reads and writes no signal, delays and
  waits for nothing, and calls no system task, no class's operation and no impure function) and whose arguments are
  constants is worked out once, at elaboration; any other runs each time it is called. A Verilog subprogram's body is
  bound where it is first called, up to 16 calls deep; past that, once its outermost caller's is (UVM's calls nest 51
  levels deep). Calls nest at most 64 levels deep in Verilog, 32 in VHDL: the call past the limit is an error at it ("calls nested more than 64 levels deep (a function calling another, that calls
  another…)").
- **A C or C++ source's brackets** (#10641): Silinx HLS matches them before it reads a C++ source, or a C one with a struct,
  a union or a class. One that matches none is the source's one error, at its place: "'{' is never closed: '}' expected
  before the end of the file", "'}' closes no '{'", "')' expected, to close the '(' of line 3, not '}'"; in C++ a template's
  or a library type's `<` too ("'<' is never closed: '>' expected"). Any other C source keeps the parser's own errors,
  each at its place.
- **A VHDL entity's ports in its architecture's declarations** (#10259): a constant, a subtype or a type may read a
  port's attributes (`constant N : integer := x'length;`, `subtype word is std_logic_vector(x'range);`); one that reads
  its value is refused ("expression is not constant"). A port of an unconstrained array type (`x : in std_logic_vector`,
  #10263) has the bounds of its actual (the next item), or of its default when it is
  open. A port associated bit by bit (`x(1) => a`) gives none and is refused ("port 'x' of 'u' has no bounds of its own, and its
  actual gives none: connect it to a signal or a slice"). Checked on its own, with nothing connected, it counts as one bit.
- **The bounds of a VHDL expression's value** (#11339, IEEE 1076-1993 7.2.4 and 7.3.2), which a parameter, a
  port, a generic, a constant and a function's result with no range (`x : std_logic_vector`) take, are the standard's, in the
  simulation, the synthesis and the translation to Verilog:
  - a signal's, a variable's, a constant's or a slice's: its own; so a type conversion's of one (`std_logic_vector(u)`);
  - a literal's, a concatenation's (`a & b`, whatever its operands') and a positional aggregate's: 0 to n - 1;
  - a logic operator's (`not a`, `a and b`) of `std_logic_vector`: its left operand's own, those of a signal, a slice or a parameter,
    and n - 1 downto 0 where that is a literal, a concatenation or an aggregate, as XST for the Spartan-6 has them. XST for the
    Spartan-3E differs for a literal alone: `not "0011"` is 0 to 3 there, and `"0011" and z` has z's own bounds. GHDL's
    `std_logic_1164` gives 1 to n, so a slice `x(1 downto 0)` of a parameter given `not s`, s (3 downto 0), runs here and in ISE and is
    refused by GHDL;
  - `numeric_std`'s operators and functions: n - 1 downto 0; `std_logic_unsigned`'s `v + 1`: v's, a literal's and a concatenation's
    (from 0 up) too, as XST for the Spartan-6 and GHDL have them; XST for the Spartan-3E gives n - 1 downto 0 for a concatenation and
    for a v whose range ascends;
  - a function's result: the returned value's. Where a function's `return`s have different bounds, n - 1 downto 0.

  XST numbers a literal, a concatenation and an aggregate n - 1 downto 0 on the Spartan-3E and the standard's way on the Spartan-6;
  Silinx follows the standard on every device, an exception to the rule that the Spartan-3E's XST is the reference. So a function that numbers its parameter's bits from the right gives it a range of its own first (`alias a :
  std_logic_vector(x'length - 1 downto 0) is x;`), as `numeric_std` does.
  A slice against the direction that the parameter was given ("slice 3 downto 0 of 'v' against its direction (0 to 3)") is an error where
  it is reached: it stops the simulation and refuses the synthesis, as XST for the Spartan-6 does (HDLCompiler:787; for the Spartan-3E it takes it); one in a branch that a constant condition (`v'ascending`) never
  takes says nothing. The translation to Verilog refuses a function that reads its parameter's bounds when its calls give it different ones.
- **What UVM's run needs** (#8665, IEEE 1800-2017 21.3, 7.8, 9.3.2, 15.5, 6.19): `$sscanf(s, fmt, v, …)` reads `s` by
  `fmt`'s conversions, `%d` (its sign too), `%b`, `%o`, `%h` / `%x` (an x or z digit kept), `%s` (a word, up to white
  space) and `%c`, into the variables in turn, white space in `fmt` skipping any; its value the number of variables
  assigned, -1 when `s` ends before the first. `$test$plusargs` and `$value$plusargs` read the
  run's plusargs (#9118: the Simulation Properties', below). `foreach (m[k, i])` runs over an associative array's keys and each element's indexes, its array reached
  through a path too (`foreach (h.f().m[k])`); `foreach (s[i])` over a string's characters. `{n{s}}` repeats a string a
  number of times known as it runs (none when 0). A class's `event` property is triggered (`->h.e`), waited on
  (`@(h.e)`, `wait (h.e.triggered)`) and assigned (`a.e = b.e`: one event then, both handles'). A wait on a class's
  property, its queue's size or a static property (`wait (q.size() != 0)`, `@(h.n)`) wakes when it is written. A
  package's class that calls its virtual methods calls the overrides of the module's classes that extend it, a pure
  virtual one too. An associative array passed to a function or a task by value, or returned, is a copy. A struct with
  a member that is not integral (a string) is kept member by member, its pattern's integral members fitted to theirs.
  `e_t'({<< bit {arr}})` casts a stream to an enumeration. `v <= x` to a variable writes it in the NBA region, after
  `#0` (UVM's `uvm_wait_for_nba_region`). `%m` in a package's subprogram is `p::f`. A fork's variables, `fork automatic
  int j = k; … join_none`, are made each time it starts, their initializers run then, by the process that starts it,
  before its threads, which share them (#9062). A variable of a 2-state type (`bit`, `byte`, `shortint`, `int`, `longint`, or a
  packed struct whose members are all 2-state) starts at 0, an x or a z written to it is a 0, and a register of it starts at 0
  in synthesis too; `logic`, `reg` and `integer` start at x (#8805). A struct's 2-state members beside 4-state ones (#10529; IEEE 1800-2017 6.8,
  7.2): an unpacked struct's members each start at their own type's default, at any depth; a packed one starts at x, its
  2-state members read as 0; an x or z written to a 2-state member is 0. A synthesized register's start value is the
  same, a packed struct's 2-state members 0. An enumeration with no base type has `int`'s, 2-state: its variables
  are 0 before any write (#9063). No warning for a package's function that writes a package's variable (its variables
  are static variables), nor for `wait (0)` (it waits for ever, on purpose).
- **What a UVM test bench needs** (#9087, #8665's part 4; IEEE 1800-2017 26.3, 8.25, 6.21, 9.7, 23.3.2): a package's
  class extends a class its package imports from another package, or one it names, `extends p1::base`, whatever the
  packages' order (a package makes the other packages' scopes when it first reads them; a module makes them all, so an
  unused package's errors are still said, #9088). A virtual interface is a class's type parameter, `C #(virtual
  bus_if)` (`uvm_config_db#(virtual bus_if)::set(…)` and `::get(…)`, #9089), the same specialization when it is given
  through another class's type parameter (#9092). A module's interface port is connected by its position as any port,
  `add1 u(bus)`, `add2 u(8'd3, bus.dut, o)`: the connections of such an instance are then each its port's by name
  (#9090). A string with an interface instance's name is a string (`"vif"`, #9091). A `static` variable of an
  automatic subprogram (a class's method, a `function automatic`) keeps its value from one call to the next, one per
  declaration, its initial value a constant's (UVM's registries' `static this_type m_inst;`, #9093); `<=` to it, or to a
  class's static property, writes it in the NBA region, as to a variable. A process's
  `kill()` of another thread ends it at once, from a function too (#9094). For the factory's overrides and the field
  macros (part 4c): `c ? a : b` between two unpacked structs or arrays is the one
  chosen, as it is, whatever its members (#9100, #9730), and with an unknown condition the two combined element by element: one
  that is the same in both is kept, its type's default taken where they differ; a string literal given to an argument that is not a string (`byte sep = "."` given `"-"`)
  is the vector of its characters in a call that is a statement too, as in one that is an expression (#9101);
  `c ? "literal" : s` with `s` a string is a string, as a concatenation with one is (#9102); `===` and `!==` compare two
  unpacked arrays, queues or dynamic arrays element by element, as `==` and `!=` do (#9103); a class's type parameter
  may be one of the keywords that are types, `C #(real)`, `C #(logic [7:0])`, `C #(integer)`, `C #(time)` (#9106).
- **Arguments by name** (#8665, IEEE 1800-2017 13.5.4): a call to a function, a task, a class's method, a static method
  or `new` may give its arguments by name, `f(.b(5), .a(1))`, after the positional ones, `f(7, .s("q"))`; `.b()` is
  `b`'s default. Errors: a name the subroutine has not ("'f' has no parameter 'c'"), an argument given twice ("parameter
  'a' of 'f' is given twice"), a positional argument after a named one ("the positional ones come first"), and one with
  no default left out ("missing argument 'a' in call to 'f'").
- **A method of a call's result, a specialization's static members** (#8665, IEEE 1800-2017 8.13, 8.25.1): a method
  may be called on what a call returns, `f().g()` and `f().g().h()`, as a value or a statement, when it returns a class's
  object ("g() is called on a call's result, which is not a class's object" otherwise); `C #(T)::m` and `C #(T)::f(…)`
  name a static member of a parameterized class's specialization, in an expression or as a statement (`C #(T)::f();`,
  neither a declaration nor an instance), through its typedefs too, `C #(T)::type_id::create()` (UVM's factory), and
  its fields and methods, `C #(T)::inst.q.push_back(x)`. A `` `define ``'s parameter's default may hold parentheses and strings of its
  own, `` `define B(S, RO=get()) ``.
- **A class's typedefs, `++` and `--` in expressions** (#8665, IEEE 1800 8.4, 11.4.2): a class may declare types,
  `typedef T tab_t[string];`, its own and its derived classes' (`C::t` outside it, as a static property); in a
  parameterized class `C`, `C #(…)` names another specialization (`typedef C #(T) this_type;`), and a typedef of a
  specialization names its static members, `sp::get()`. `++i` and `--i` are a loop's step too, as `i++` and `i--` are.
- **Parameterized classes and classes in packages** (#8804, IEEE 1800 8.25, 26): `class C #(int N = 4, type T = int);`
  has value and type parameters (a name alone after a type parameter is one too, `#(type S = c, V = v #(S))`, #8665), given in order by `C #(8, string)` (the others their defaults; `C` alone all of them); a built-in class is a type
  there, alone or with its `#(…)` (`C #(string, chandle)`, `C #(mailbox #(int))`, #9140).
  Each list of values and types makes a class of its own, named `C#(8, string)` in messages: two handles of one are
  assigned and compared, of two different ones not; its static properties are its own. A class may extend a
  specialization, `extends C #(2, T)`, its own parameters among the values. A class's methods and members see its own
  names, then its base classes' (their members, their parameters and typedefs), then those of the scope it is declared
  in: a derived class's own type parameters, a module's names where it extends a package's class (#8665). When every parameter has a default, the
  class those make is checked with its module; another specialization's methods when it is first used. A class
  declared in a package is used as `p::C` (`p::C #(…)` too), or by its name where the package is imported, its static
  members as `C::x` or `p::C::x`; a package's methods are checked with the package. Inside package `p` itself, `p::x`
  names its own `x` too (a type, a variable, an enumeration's value, a function or a task: UVM's macros write
  `uvm_pkg::UVM_FATAL`, #8665); `T::f()` calls a static method of the class a type parameter `T` (or a typedef) names,
  `T::get()` (#8665). A handle is shown by its class's
  name without its parameters (`Stack#2`). Errors: two specializations' handles mixed, more values than parameters, a
  parameter with no default given none, a type given for a value or a value for a type, a value that is not constant,
  `#(…)` after a class with no parameters.
- **Events** (#8814, IEEE 1800 15.5): a named event (`event e;`) is triggered by `-> e` and waited for by `@(e)`, as in
  Verilog; `e.triggered` is 1 from its trigger to the end of that time step, so `wait (e.triggered)` goes on whether it
  starts before or after the trigger in the same time step (the race `@(e)` has); `->> e` triggers it in the
  nonblocking region, after the time step's blocking assignments. An `always` whose sensitivity list has a named event
  waits for its first trigger, or for a change of one of the list's signals (`always @(e or s)`): it does not run at the
  start of the simulation, as one of signals alone does (#9609); synthesis and the compiled simulator refuse it, by the
  event's name. `->>` in a Verilog file (`.v`) is named a
  SystemVerilog construct. Errors: an event assigned another event or `null` (event variables are not supported),
  `->` or `.triggered` of what is not an event, and `wait_order`, refused by name.
- **Mailboxes and semaphores** (#8814, IEEE 1800 15.3, 15.4): SystemVerilog's built-in classes, with handles as a
  class's (null, passed to tasks, in queues). `mailbox #(T) m = new(n)` holds messages of type `T` (`mailbox`: of any
  type, each got as it was put), at most `n` of them (`new` or `new(0)`: no bound); `m.put(v)` waits while it is full,
  `m.get(x)` and `m.peek(x)` while it is empty (peek leaves the message); `m.try_put(v)`, `m.try_get(x)`,
  `m.try_peek(x)` return 1 or 0 at once, `m.num()` the messages it holds. `semaphore s = new(k)` holds `k` keys (none
  if not given): `s.get(n)` waits for `n` (1 if not given), `s.put(n)` gives them back, `s.try_get(n)` returns 1 if it
  took them. Waiting processes look again whenever a message or a key comes or goes, in the order the scheduler wakes
  them. `mailbox` and `semaphore` in a Verilog file (`.v`) are named SystemVerilog constructs. Errors: a method that
  waits (put, get, peek, a semaphore's get and put) in an expression, an unknown method, the wrong number of arguments,
  parameters on a semaphore or more than one type on a mailbox, `new h` of either, a typed mailbox given or getting a
  value of another kind (a string for an integer), and a handle of one mailbox type assigned to another; when it runs, a
  null handle's method and a negative bound.
- **Program blocks** (#8814, IEEE 1800 24): `program p (ports); … endprogram`, a test bench's unit: instantiated in a
  module as a module is, or a top of its own; it holds declarations, tasks and functions, `initial` procedures and
  continuous assignments. Its `initial` procedures (and the threads they fork) run in the reactive region: once the
  design's time step has settled, its nonblocking assignments included, so a program reads a flip-flop's new value
  where a module's `initial` block races it; what they write wakes the design again in the same time step. When every
  program's `initial` procedures have ended, the simulation finishes, its note "simulation finished (its program
  blocks ended) at T" (`$finish` before that ends it as before). A program's interface ports are a module's
  (`program test (bus_if.tb b)`). `program` in a Verilog file (`.v`) is named a SystemVerilog construct; synthesis
  refuses a program. Errors: an `always` procedure (`always`, `always_ff`, `always_comb`, `always_latch`) or a module
  instance in a program, and a program with no `endprogram`.
- **Randomization** (#8821, IEEE 1800 18; `packages/silinx-hdl/src/sv-rand.js`, loaded with the classes, on the engine
  above): a class's `rand` and `randc` properties (integral ones: `bit`, `logic`, `int`, `byte`… vectors; `randc` of 16
  bits at most) and its `constraint` blocks, compiled into the engine's constraints when the class is declared: a
  random property is a variable, any other name a constraint reads (a property that is not random, a parameter, a
  constant; in a `with` block the caller's variables too) a value read when `randomize()` runs; in a class's block, so is
  any expression of the object's that reads no random property, `lim[0]`, `used[i].hi` (#8665). A constraint holds
  relations, arithmetic (on unbounded integers, as the engine's), logic, `?:`, `inside`, a constant bit of a random
  property (`a[0]`), `->`, `if … else`, `dist`, `solve … before` and `foreach (q[i]) { … }` (#8665, 18.5.8): over a
  queue or a dynamic array that is not random, one dimension, its items made for each element when `randomize()` runs
  (the array's size and elements then), checked when the class is declared on element 0 (a `dist` or a `soft` inside
  refused, as inside `if`). Errors: "foreach in a constraint runs over a queue or a dynamic array: 'k' is not one",
  "… runs over one dimension". `unique` and `disable soft` are refused ("'unique' in a constraint is not supported"). A derived class's block replaces its base's of the
  same name; `h.randomize()` solves the object's class's blocks (virtual: through a base handle, the derived class's).
  `h.randomize()` is a function: 1 when every constraint is met and the random properties written, else 0, the
  properties as they were and a warning "randomize() of class 'C' failed at T: …" naming the constraints that conflict.
  `h.randomize() with { … }` adds its constraints for that call, a name the object's property first, then the caller's
  (18.7). `randomize()` and `srandom(seed)` in a class's methods are its object's. Each object draws from its own
  stream, seeded from its number, one per call site and per value of what its constraints read, so a run replays and a
  `randc` cycles across the calls of one site; `h.srandom(seed)` starts it again from the seed. `void'(f(…))` drops a
  function's value.
  Part 3 (#8821): `soft e;` (18.5.14) is met when it can be: a randomize() keeps every hard constraint and, from the
  highest priority down (a later block's or item's over an earlier one's, a `with` block's over the class's), each soft
  one that can still be met with those kept; the others are left out, with no warning. `h.x.rand_mode(0)` keeps random
  property `x` as it is (its value read as a constant by the constraints, which still hold on it), `h.c.constraint_mode(0)`
  leaves block `c` out, `h.rand_mode(0)` / `h.constraint_mode(0)` every one, `1` back on; `h.x.rand_mode()` and
  `h.c.constraint_mode()` are 1 or 0; in a method, `x.rand_mode(…)`, `c.constraint_mode(…)` and `rand_mode(…)` are its
  object's; each object keeps its own, `srandom` too. A class's `pre_randomize()` and `post_randomize()` (`function void`,
  no argument; inherited, or the object's class's override through a base handle) run before randomize() solves and
  after it succeeded (not after a failure). `std::randomize(v, …) with { … }` (18.12) gives the variables named new
  values within the with block's constraints (a name among them a variable, any other the caller's), 1 or 0 and a
  warning "std::randomize() failed at T: …"; its stream is the simulation's, one per call site.
  Errors: a random property of another type, a `randc` too wide, an unknown name, an operator the
  engine has not (`**`, a bit select with a random index…), a `dist` inside `if` or `->`, `solve … before` of a name
  that is not a random property, two blocks of one name in a class, `unique` and `disable soft` in a
  constraint (each one error, the block read on), a `soft` constraint inside `if` or `->`, `randomize()` as a statement,
  `randomize(v, …)`, `with { … }` after another method, `srandom` in an expression, `rand_mode` of a property that is
  not random and `constraint_mode` of a block the class has not, `rand_mode()` / `constraint_mode()` as a value of the
  whole object, either with no argument as a statement, a `pre_randomize` / `post_randomize` with arguments or static,
  `std::randomize` as a statement, of no variable, of an expression or of a variable that is not integral; when it runs, a null handle's `randomize()` and a value with x or z bits
  read by a constraint. `rand`, `randc` and `constraint` outside a class are an error that says they belong in a class.
  `constraint` in a Verilog file (`.v`) is named a SystemVerilog construct; synthesis refuses a class.
- **Functional coverage** (#8829, #8664 phase 5, IEEE 1800 19; `packages/silinx-hdl/src/sv-cover.js`, loaded
  with the classes; read by `verilog/parser-refuse.js`): a `covergroup … endgroup` in a module or a program (or a file,
  then sampled by its `sample()` only) is a class of its own: `cg h = new;` makes an instance. Its sampling: its event
  (`covergroup cg @(posedge clk);`: a process of its module that samples every instance at each event), and
  `h.sample()`, or `h.sample(a, …)` with `with function sample(type a, …)`, whose arguments the coverpoints read. A
  `coverpoint e` (named `label: coverpoint e`, else by its expression, an integral one) with `iff (c)` (not sampled while
  `c` is not 1) and its bins: `bins b = {v, [lo:hi], [lo:$]};` one bin of the values listed, `bins b[] = {…}` one bin per
  value, `bins b[N] = {…}` the values shared among N bins in order (the last one taking the rest), `bins b = default` the
  values no other bin has (not counted in the coverage), `ignore_bins` (values left out of every bin) and `illegal_bins`
  (a value sampled in one is an error in the log, "illegal bin b of coverpoint c in covergroup g hit at T: value v", and
  the run goes on); with no bins, automatic ones: one per value up to `option.auto_bin_max` (64), else that many bins of
  equal ranges. A value with x or z bits is not sampled. **Transition bins** (part 3, IEEE 1800 19.5.2): `bins t = (1 =>
  2 => 3), (4 => 5);` one bin hit when the coverpoint's last samples are one of its sequences (each step a set of values
  and ranges; `v [* n]` and `v [* n:m]` the value n times, or n to m times, in a row), `bins t[] = (1, 2 => 7, 8);` one
  bin per transition of single values (`t[2=>8]`); an `illegal_bins` transition is an error in the log ("illegal bin b of
  coverpoint c in covergroup g hit at T: values 9 => 9"), an `ignore_bins` one keeps every transition bin from counting
  the sample that ends it. Each instance keeps a coverpoint's sampled values, as many as its longest transition; a
  transition bin is not a value bin (the default bin counts the values no value bin has). **Wildcard bins** (19.5.4):
  `wildcard bins w = {4'b1?0?};` a value whose bits match the constant's, its x, z and ? bits any bit (`ignore_bins` and
  `illegal_bins` too; ranges as in any bins). A **cross** (part 2, IEEE 1800 19.6), `[label:] cross a, b [, …]
  [iff (c)] [{ … }]`, of two coverpoints or more (declared before or after it; a variable's name makes its implicit
  coverpoint, automatic bins, placed before the cross), has one bin per tuple of its coverpoints' bins (their default
  ones left out), named `<lo,big>`; its body's `bins b = select;` makes one bin of every tuple the select expression
  takes (those tuples no longer bins of their own; a bins that selects none left is no bin), `ignore_bins` and
  `illegal_bins` take tuples out (a tuple sampled in an illegal one: "illegal bin b of cross x in covergroup g hit at T:
  bins <hi,zero>", the run goes on). A select expression: `binsof(p)` (every bin of p), `binsof(p.b)` (bin b, or bins
  array b's every bin), `binsof(…) intersect { values }` (a bin with a value in the set), `!`, `&&`, `||`, parentheses.
  A sample counts every tuple of its coverpoints' bins hit (each bin's own iff true) when the cross's iff holds; a
  coverpoint not sampled (its iff, x or z, ignored or illegal) leaves the cross not sampled. A cross is a point of its
  covergroup: its coverage its bins covered over its bins, weighted by its own `option.weight`. Options (19.7;
  `option.x = v;` in the covergroup, a coverpoint or a cross; `at_least`, `auto_bin_max`, `detect_overlap` and
  `cross_num_print_missing` a covergroup's the default of its coverpoints and crosses): `at_least` (the hits that cover a
  bin, 1), `auto_bin_max` (64), `weight` (an instance's share: a coverpoint's or cross's of its covergroup's coverage, 1;
  0 left out), `detect_overlap` (1: a warning for each two value bins of a coverpoint with a value in common, "coverpoint
  'v': bins lo and mid overlap (option.detect_overlap)"), `name` (the instance's, a string), `goal`, `per_instance`,
  `comment`, `cross_num_print_missing`, `get_inst_coverage` (read, no effect: the report lists every bin never hit, ten at
  most in its warning); `type_option.x = v;` (the type's): `weight` (a covergroup's share of `$get_coverage()`, or a
  coverpoint's or cross's of its type's merged coverage), `goal`, `comment`, `merge_instances`, `strobe` (0 only). A
  coverpoint's coverage is its bins covered over its bins (default ones left out), a covergroup's its coverpoints' and
  crosses' weighted mean: `h.get_inst_coverage()` the instance's, `h.get_coverage()` (and `cg::get_coverage()`) its
  type's (19.11.3: its instances' coverages' mean, by default; with `type_option.merge_instances = 1`, of their counts
  merged, weighted by `type_option.weight`; 0 with no instance), `$get_coverage()` every type's, weighted by its
  `type_option.weight`, reals from 0 to 100 (part 1 merged the counts always: since part 3 as IEEE says); `h.stop()` and `h.start()` stop and start its sampling. The **Coverage report**
  (#8661) lists each covergroup type with its coverage (`get_coverage()`'s) and its coverpoints' bins hit and never hit
  (its instances' counts merged, a bin by its name), adds "covergroup bins
  hit/total" to its totals and its summary line, and warns of each covergroup's bins never hit ("covergroup cg in tb: bins
  c.a, c.b never hit", ten at most named); the MCP's `simulate` with `coverage` returns `covergroups` (summary: each
  coverpoint's bins never hit; full: every bin's count and each instance's coverage; a cross's point names its
  coverpoints, `cross: ['a', 'b']`, and the report shows it as `x (a × b)`). A covergroup's **arguments** (part 3b, IEEE 1800-2017 19.3),
  `covergroup cg(int lo, int hi)`, are given by `new(…)`: its coverpoints and its bins read them, and each object's bins
  are made with its values (two objects of one type may have different bins; the report merges them by name). A
  **covergroup in a class** (19.4) is a property of the class's objects, made by `cg = new(…)` in its methods (its type
  `C::cg`), its coverpoints reading the object's properties, sampled by `cg.sample(…)`. Errors: a bins `with` filter,
  `default sequence`, a covergroup's `ref` arguments, a class's covergroup sampled at an event (each an error that says
  it is not supported yet), an argument that is not an input, a class's covergroup made outside its class's methods, a
  bins made with `new`'s values that has none (an error when the simulation runs: `new of covergroup 'cg'(0): …`), a coverpoint of a value that is not integral, two coverpoints or bins of one
  name, an unknown option, `default` as an array of bins, `get_coverage()` as a statement and `sample` / `start` / `stop`
  as a value, a covergroup with an event outside a module; a cross of one coverpoint, of a cross, of a name neither a
  coverpoint nor an integral variable, of more than 65536 bins, a `binsof` of a coverpoint the cross has not or of a bin
  its coverpoint has not, two bins of one name in a cross, an array of cross bins, a cross bins' `with` or `matches` and a
  cross's functions; a transition's `[-> …]` and `[= …]` repetitions, a repetition of 0, an array of N transition bins,
  wildcard transitions, an array of wildcard bins, more than 4096 transitions in a bins (its repetitions unrolled) or one
  of more than 256 values, `type_option.strobe = 1`, a coverpoint's `type_option` other than `weight`, `goal` and
  `comment`, `option.name` or `comment` not a string; when it runs, a null handle's `sample()`. `covergroup` in a
  Verilog file (`.v`) is named a SystemVerilog construct; synthesis refuses a covergroup and any class's handle.
- **Virtual interfaces** (#8836, IEEE 1800-2017 25.9): `virtual [interface] bus_if[.mp] [#(…)] vif` declares a handle to
  an interface's instance, in a module, a class (a property) or a function's or task's arguments, null by default. It is
  assigned an instance of its interface (`vif = bus`, `drv = new(bus)`, at its declaration too), a modport of one
  (`bus.mon`), an interface port of the module, another virtual interface of its interface or `null`; a modport's
  virtual interface takes an instance that has the modport's signals. `vif.sig` reads the instance's signal, writes it
  (`=` at once, `<=` at the end of the time step) and waits on it: `@(posedge vif.clk)`, `wait (vif.valid)` and an
  `always @(posedge vif.clk)` wait on the signal the handle has when they wait. `==` and `!=` compare two (the same
  instance) or one with `null`. The interfaces being flattened before they are parsed (#8034), `virtual bus_if vif`
  reaches the parser as its signals' types and an instance used as a value as a handle to its signals. The waves show a
  virtual interface's value as its instance's name (or `null`). Errors: a name that is not an interface, a modport the
  interface has not, an instance of another interface, a modport's instance without a signal the virtual interface
  needs, a signal the interface (its modport) has not, a value assigned to it or it assigned to a value, a comparison
  with a class handle; when it runs, a null one's signal read, written or waited on ("null virtual interface: its
  signal 'clk' waited on"). `virtual interface` in a Verilog file (`.v`) is named a SystemVerilog construct; synthesis
  refuses a virtual interface.
- **Clocking blocks** (#8836 part 2, IEEE 1800-2017 14): `[default] clocking cb @(event); [default input #1step
  [output #s];] input a; output #s b; inout c; endclocking` in a module or a program names its signals at a clocking
  event (a signal's edge). An input is sampled just before the event (`#1step`, the only input skew taken): the simulator
  samples it when it changes the event's signal, before any process wakes, so `cb.a` is the value the design had before
  that edge's updates, until the next event. `cb.b <= v` drives an output at the clocking event plus its skew (`#0` by
  default: at that time step's end, as `<=`), at once when it runs at a clocking event (after `@(cb)` or `##n`), else
  at the next one. `@(cb)` waits for the event; `##n` (an expression in parentheses too) for n events of the module's
  default clocking block (`default clocking cb @(…); … endclocking` or `default clocking cb;`), `##0` for none at an
  event, for the next one away from it. An inout signal is both. Errors: `##n` with no default clocking block, an input
  driven, an output driven with `=`, a part of one, or with a delay, a name the block has not or the module has not, two
  of one name, an input skew other than `#1step`, `#1step` as an output's, an edge skew, `@(posedge cb)`, a `default
  clocking` that names no clocking block, a global clocking block, a signal given an expression other than a signal
  (`input x = a + b`; `input x = a` names `a` x in the block), any other item in the block (each an error that says what to write, or that it is not supported yet); when it runs, an
  output or the block read. `clocking` and `##` in a Verilog file (`.v`) are named SystemVerilog constructs; synthesis
  refuses a clocking block.
- **An interface's clocking blocks** (#8836 part 3, IEEE 1800-2017 14, 25.5): an interface declares clocking blocks on
  its signals; each instance has its own (`bus.cb.x`, `@(bus.cb)` in the module of the instance), a modport lists one
  (`modport tb (clocking cb)`: its signals, with their directions, and its event's signal carried), so a module of that
  modport uses it through its port (`p.cb.x`), and a virtual interface reaches the one of the instance it holds when it
  runs (`v.cb.x`, `v.cb.y <= 1`, `@(v.cb)`). A design whose interface has a clocking block synthesizes, the block left
  out (a test bench's). Errors: a clocking block's signal the interface has not, one with no name or no `endclocking`,
  two of one name, a modport's clocking block the interface has not, a clocking block a module's modport does not list,
  a virtual interface given an instance or modport without its clocking block (or its event's signal); when it runs,
  a null virtual interface's clocking block waited on, read or driven.
- **The DPI** (#8852, IEEE 1800-2017 35): `import "DPI-C" [pure|context] [c_name =] function type name(args);` (or
  `task name(args);`), in a module, a program, an interface, a package (#9140) or a file, declares a function (a task) whose calls run the
  C function `c_name` (its name by default) of the project's C files (`.c`, not `build/`'s; its headers, `.h`, found by
  their `#include`) on Silinx's C interpreter (HLS's C simulation's): in the browser, with no compiler. Its arguments and
  result: integral values of 64 bits or fewer (`int`, `longint`, `byte`, `bit`/`logic` vectors; an x or z bit passed as
  0), `real` (C's `double`) and `string` (C's `const char *`), or none (`void`); an argument of more than 64 bits is an
  array of 32-bit words, its least significant first (`const svBitVecVal *`, the IEEE's `svdpi.h`, which Silinx gives
  when the project has none: `svBit`, `svLogic`, `svBitVecVal`, `svLogicVecVal`, `svOpenArrayHandle`, `sv_0` … `sv_x`,
  `SV_PACKED_DATA_NELEMS` and the open arrays' functions; an x or z bit 0), or of `svLogicVecVal` (`aval`, `bval`: 4-state,
  its x and z kept both ways); a
  fixed-size unpacked array of integral values (64 bits or fewer) or reals (`int a[4]`, `real r[0:1]`) is a C array, its
  left element C's `[0]` (`int d[3:0]`: `d[3]`); an open array (`int a[]`: a dynamic array, a queue or a fixed-size
  array given to it) is an `svOpenArrayHandle`, read by `svDimensions`, `svSize`, `svLow`, `svHigh`, `svLeft`, `svRight`,
  `svIncrement` (one dimension, indices 0 to n - 1) and `svGetArrElemPtr1` / `svGetArrayPtr` (a `void *` to its elements,
  `NULL` outside it), an `inout` one's elements written back; an `output` or `inout` argument is the C function's pointer (`int *q`;
  a string's `const char **`), its value after the call the argument's; a subroutine's argument takes unpacked
  dimensions (`int a[4]`), the test bench's functions too; an imported
  task's C function returns an `int` (not read). `export "DPI-C" [c_name =] function name;` gives the C a function of the
  test bench to call (declared in the C, `int name(int a);`, not defined there): it runs at once, in the call's time,
  with input arguments and a result of the DPI's types; the functions a file exports are those its imports' C may call,
  as the import's scope sees them. Each C file's globals are kept from call to call and start again with the run
  (Restart); its `printf` writes in the simulation's console, as `$write`. Errors when the design is checked (when an
  import is called, for its exports): an argument of another type (an array of strings or of wide values, an array
  of arrays), a result of more than 64 bits or an array (an output argument instead), an exported task, an
  export of no function where the import is declared, of a task, or of a function with an `output` argument (each said
  at its line), `import "DPI-C"` not followed by `function` or `task`; when it runs (an error at the call): no C file
  defining the function, or two, a C file with errors (its first one said), its arguments' count, an output or an
  array whose C argument is no pointer, an open array's function given another handle (at its C line), its run's error (a division by zero) at its C line, or `exit()`. The simulation's C, a
  C file of the test benches (its role Simulation: `sim/`'s, `tb/`'s, `test/`'s, a `tb_…` file's) or one including
  `svdpi.h`, is the DPI's, no HLS source (#8865): no HDL made of it, no error, no warning, never a file left out of the
  simulation's hierarchy; its Check Syntax (`Analyzing DPI C file "…"`) checks it as the DPI's C interpreter reads it
  (names, calls, types, `svdpi.h`'s; no HLS rule: a function it declares and never defines, an exported one, is no error). `import "DPI-C"` in a Verilog file (`.v`) is named a SystemVerilog construct; SystemC's DPI (`"DPI-SC"`) is
  refused, its message naming `"DPI-C"`; synthesis refuses an imported function. The MCP's `simulate` and a
  regression's runs take the project's C as the interface does. The simulator gives some C functions itself (#9140:
  `packages/silinx-hdl/src/sv-dpi-builtin.js`), Accellera UVM's, run as its C runs them and before the project's C,
  with no C file: `uvm_dpi_get_next_arg_c(init)` (the run's plusargs one by one, each with its `+`; `init` 1 from the
  first; `""` after the last), `uvm_dpi_get_tool_name_c()` ("Silinx") and `uvm_dpi_get_tool_version_c()` (Silinx's
  version), `uvm_re_compexecfree(re, str, deglob, output exec_ret)` (1 and `exec_ret` 0 when `str` matches POSIX's
  extended regular expression `re`, or its glob when `deglob`, `/…/` already one; `exec_ret` 1 when not; 0 when `re` is
  wrong, its message `uvm_re_buffer()`'s) and `uvm_re_deglobbed(glob, with_brackets)` (a glob made a regular
  expression: `*` and `+` any characters, `?` one, within `^…$`). A `chandle` is an import's argument or result type,
  as UVM's imports declare them; a call that passes one to the project's C or takes one from it is an error at the call,
  "a chandle passed to the project's C or returned by it is not supported yet".
- **Accellera's UVM library** (#8665, IEEE 1800.2-2020: the Accellera Systems Initiative's `uvm-core` 2020.3.1,
  Apache-2.0, its LICENSE and NOTICE in THIRD-PARTY-NOTICES.md): not in the repository nor the release's zip. The local
  server downloads its release's tarball once from its pinned address (`core/uvm-lib.js` `UVM_TARBALL`, its tag, commit
  and SHA-256 in `PINNED`), checks its SHA-256 and keeps it in `~/.silinx/uvm/` (`SILINX_UVM_CACHE` names the folder;
  `server/uvm-lib.js`); a tarball whose SHA-256 is not the pinned one is refused, saying so, and kept nowhere. The page
  reads it at `/vendor/uvm/uvm-core-2020.3.1.tar.gz`, and the browser edition's site publishes it with its assets,
  as downloaded (`assets/vendor/uvm/uvm-core-2020.3.1/`). Its sources are compiled with the design, unchanged, under
  the folder `uvm/`: `uvm/silinx_uvm_pkg.sv`, Silinx's, defines `UVM_HDL_NO_DPI` (the library's C for its access to
  the design's signals by their names, `uvm_hdl_*`, left out) and includes `uvm_pkg.sv`; the library's other C, its
  command line's and its regular expressions', is the simulator's own (#9140: the DPI's functions it gives itself,
  below); every other file is a header (`header`: included, never compiled alone), its `` `include `` names read
  from `uvm/src/` first (a source's `incdir`; UVM's base names repeat), then as a project's. The preprocessor reads its
  macros as IEEE 1800-2017 22 writes them, in any project's file too: a `` `define `` continues past a `//` comment
  that ends in `\`; `` `__FILE__ `` and `` `__LINE__ `` are the file's name (as written where it is included) and the
  line's number where they are used; a macro's argument keeps a string literal whole (its commas and parentheses);
  `` `ifdef `` / `` `ifndef `` / `` `elsif `` name one identifier, the text after it read on, so `` `ifdef A x `else y
  `endif `` holds on one line, in a macro's body too. A library's file (UVM's: a source of role `library`) is
  elaborated as a design's but for two things: its parameterized classes are not checked in the class their defaults
  make (`uvm_registry_common #(type Tregistry = int, …)`'s are placeholders; each specialization used is), and a random
  property that is not integral (`rand int vals[4]`) is refused only where its class's `randomize()` is called (#8665).
  The whole library is elaborated with no error and no warning, and a test runs (`run_test("my_test")`): the
  library's release notes and no warning (#9140: its component names checked by its regular expression, none from
  `UVM_NO_DPI`, which is not defined), the phases from
  `build` to `final`, a `run_phase` that raises an objection and drops it after `#10`, its `` `uvm_info ``, the report
  server's summary, and `$finish` at 10 ns. Check Syntax, Simulate and the MCP's `check_syntax` and `simulate` add the
  library's sources before a design's when one of them uses it (`` `include "uvm_macros.svh" `` or `import uvm_pkg::*`;
  `core/uvm-lib.js` `withUvm`); a run of a top (a simulation, the Check Syntax it starts with, a regression's test
  bench) only when that top's hierarchy uses it (#9117: a source of it, read by the names of the modules, packages and
  classes its sources use and the files they include, `hierarchyUsesUvm`), the sources that use it left out otherwise,
  as files outside its hierarchy, with no warning, and nothing read; Check Syntax of every file adds it whenever one
  uses it. The page reads its tarball once, when a design first needs it, from the local server
  or the browser edition's assets (`web/js/uvm-load.js`), and its console says "Using Accellera's UVM library (uvm-core
  2020.3.1, IEEE 1800.2-2020)"; the local server's tools read the one it keeps. Its files are not listed among the
  project's nor counted in a simulation's coverage; an edition that has no copy (a page opened from a file, with no
  site) says so: "Accellera's UVM library (…) is not in this edition: open the design with the local server".
  The lists of a project's modules need no library (#9327, `core/uvm-outline.js` `compileForList`): the Design pane, the
  Simulation tab, Rename, Duplicate and the MCP's `project_info` and `set_top` read a UVM test bench's modules, ports and
  instances with UVM's macros blanked and its classes' names declared empty, so it is a test bench as any other (its row
  `tb_isqrt_uvm : isqrt`, its menu; no "(no units)" row), and opening a project or asking for its information neither
  downloads the library nor reads it. A check or a run adds it, Mutation Check too when its test bench's hierarchy uses it.
  A UVM test bench of a C function's hardware runs too (#9113, the isqrt-sim example's `sim/tb_isqrt_uvm.sv`, #9116): isqrt's `isqrt.c`
  made into hardware by Silinx HLS, in VHDL and in Verilog, driven through its block protocol by an agent (a driver, a
  monitor and its analysis port, a sequencer) with the corners 0 and 255 and 30 random numbers, each answer checked by a
  scoreboard against the integer square root's definition: 32 right at 10670 ns; the C made wrong, 31 `UVM_ERROR`s. Added
  to isqrt-fpga's project, the regression runs it with that example's two other benches, in the interface and the MCP; in
  isqrt-sim's, with its class-based test bench (`sim/tb_isqrt_cov.sv`, #9116: a class for one call, its argument random
  within a `dist` constraint, its covergroup's bins the argument's ranges and each of the 16 roots, called until its
  coverage is 100%: 92 calls at 29230 ns, each answer
  checked; the C made wrong, each wrong answer an error), the plan's two items.
  A test bench as a course writes one runs too (#9087, `test/fixtures/uvm-adder-tb.sv`): an
  adder behind an interface given through `uvm_config_db`, a sequence item with field macros, a sequence and its
  sequencer, a driver, a monitor and its analysis port, a scoreboard and its analysis imp, an agent, an environment and
  a test, each made by the factory: its scoreboard counts 4 sums right at 100 ns, and, the adder made wrong, says each
  wrong sum as a `UVM_ERROR`, which UVM's report counts.
  The factory's overrides (by type and by name, of a type and of an instance's path, `set_type_override_by_type`,
  `set_inst_override_by_type`, `set_type_override_by_name`), `uvm_config_db`'s wildcards (`"e.*"`, `"*"`, the closer
  setting winning), the field macros' `print`, `sprint`, `clone`, `compare` (its miscompares as UVM says them) and
  `copy` of integral, enum, string, queue, dynamic, fixed and associative array, real and object fields (deep, and the
  `UVM_NOCOMPARE` and `UVM_NOPRINT` flags), a class's own `do_print`, `do_compare`, `do_copy` and `convert2string`, and
  the factory's `print()` give Accellera's output (#9087, `test/fixtures/uvm-factory-tb.sv`, `uvm-fields-tb.sv`).

## The verification plan and the regression

A project's **verification plan** (#8704, the verification roadmap's phase 3, #8659) is a document of the project,
`verification.json` at its root (`core/verification-plan.js`; a file, not a field of `silinx.json`: the project format's
version is unchanged). Its items, one per thing to verify, each name:

- **its module** and **what is checked**, a sentence;
- **its method**: `directed`, `random` or `formal`;
- **its check**: a directed or random item's test bench (`bench`, its module), a random one's `seeds` (1 to 100, each
  the simulation's random seed, #8695: what `$random` and `$urandom` draw from; a Test Bench Wizard's random vectors are
  fixed when it writes them, their seed in its header), its run's `time_ns` and its `end` message, both optional; a formal
  item's proof (`proof`): `equivalence` with a `reference` module, the module's `assertions`, or a state diagram's or ASM
  chart's `property` (`never`, `reach` or `returns` a `state`, `exclusive` `outputs`), its `depth` optional, as Verify proves them;
- **whose it is** (`node`, optional, #11308): the device its module and its test bench are of (`bench` and `lib` for the bench's and the
  Library's own), for a name several places of the project have. An escape has it too. With none, it is the only place that has
  the item's module; when several have it, the check does not run and says whose the name is, to be said in the plan.

isqrt-fpga has one (#8704): a directed item, the display's bench `tb_isqrt` for `isqrt_top`, and a random one, the
C function's constrained-random bench `tb_isqrt_random` for `isqrt` (its three cover points); a project made from it
copies it. Its **escapes** (`escapes`, optional) record each bug found late, on the board, by a teacher or by a student: its `id`,
its `module`, what was `seen`, who found it (`foundBy`: `board`, `teacher`, `student`, `other`), its `date` (YYYY-MM-DD,
a day of the calendar), its `cause` and the `test` bench that keeps its case for good. Every regression runs each escape's
test (a bench an item also names runs once); an escape is **kept** while its test passes and **back** when it fails or is
gone.

The evidence that counts as **done** follows from the method: a directed item, its test bench passes; a random item, it
passes with every seed and every cover point of the run (`@cover`, core/coverage.js) is reached by one seed or another;
a formal item, proved (bounded is not done).

The **regression** (`core/regression.js`) runs every check of a project in one run: each plan item's (its test bench, a
random one once per seed; its proof), then every other test bench of the project once (a module with no ports of a
simulation file; of a name several devices have, each device's, #11308, `core/regression-places.js`, run on its own device's
modules and reported with it, `tb (aa)`), on the simulation view's sources, Accellera's UVM library before them when a test bench uses it, as Simulate's, each test
bench compiled with it only when its hierarchy uses it (#9117) (#9113: a UVM
test bench is a test bench as any other, its `UVM_ERROR`s its failures). A test bench **fails** (#11306, `core/bench-verdict.js`, the
one judgement of a test bench's run: the regression's, the mutation check's, MCP `simulate`'s `failed`, an exercise's `testbench` test's
and a lab's `simulate` check's) when its run has any of these:

- an error or a failed assertion of the simulator (VHDL's `severity error` or `failure`, `$error`, `$fatal`);
- a printed line or a note the console shows as an error (`ERROR: …`, #8709);
- a printed line or a note that begins with `TEST FAILED` (the Test Bench Wizard's) or `VERIFY FAILED` (a counterexample's), in
  capitals, after nothing but spaces or a banner's marks (`*** TEST FAILED ***`). It does not count when a count of none follows
  (`TEST FAILED: 0`, `TEST FAILED: 0 of 8`), nor when the words come later in a line; `0 failed` and "failed" in a sentence are no failure;
- a report of `UVM_ERROR` or `UVM_FATAL` (not its count in UVM's summary, `UVM_ERROR :    0`).

A test bench **passes** when it ends with none of them; it **ends** when it finishes (`$finish`, `std.env.finish` or `stop`), when nothing is left to happen, or when it
says its end message (its item's `end`, else "Simulation finished OK" or "TEST PASSED", the examples' and the Test Bench
Wizard's, its clock left running). It **does not finish** when it is still running at its time (its item's `time_ns`, else
100 ms simulated), at 60 s, or at 20 million time steps in a chunk of its run. A proof passes when it is proved or bounded
(no failure found) and fails on its counterexample (not written into the project). The report gives each check's line
(passed, FAILED, did not finish, did not run; where it ended; its coverage; its first three messages under it), each plan
item's verdict (done or NOT DONE, and why), each escape's (kept or BACK), and the counts; the result is kept in `build/regression.json`, the plan
shown against it. A proof runs by Verify's functions (`core/regression-prove.js`), its messages Verify's warnings and
errors. In the interface the Simulation tab's menus (a test bench's and the hierarchy's empty space's) hold **Verification
Plan…**, a dialog that shows the plan against its last regression (each item Done, Not done or Not run, and why; each escape Kept, Back or Not run),
adds, edits and removes its items and its escapes (an item's fields as its method and proof need them, its Device when places have modules of one name, a wrong one refused beside them with the
plan's problem) and saves it, or saves it and runs the regression; and **Run Regression**, its report in the console
(each check's lines as it ends, a failure an error, a check that did not finish or run a warning; the process completed,
with warnings when an item is not done or a check did not finish, or failed). It is a process as an implementation is
(#9297): one at a time, its project neither closed nor another one opened while it runs, Stop ending it after the check (or
the mutant of an item's mutation check) going on, with nothing kept. The MCP's `verification_plan` reads the plan (each item and escape with its last verdict, the plan's
problems as warnings) or writes it (`items`, `escapes`, each replacing its list, refused with the plan's problems); `regression` runs it (`items`: only those items' checks), a
plan with problems refused.

## The schedule of a C function

Silinx HLS schedules a C function against its clock (`core/c-schedule.js`), filling the period less 27 %. **Room for the wires**
(Pedro's decision, 2026-12-25, #10292): for a known device scheduled with the Artix-7's delays, the function is scheduled again
with half the period left for the wires between its operations, and that design is the one made only where it costs almost no
cycles (`core/c-margin.js`):

- its ports and the II of its loops are the same, and nothing more is warned of, in the C Synthesis Report too;
- it takes at most 3 % more cycles, and so do its region's interval and each of its tasks; a latency not known keeps the first;
- it takes at most a quarter more register bits, or 128 bits more, and at most a tenth more LUTs, by the estimates.

The choice is one for the whole design, with its sub-modules and its region's processes. The other families, and a function with
no device given, have the first schedule alone. The guide has the rest: [c-to-hdl.md](user/en/c-to-hdl.md).

**A struct read from a stream in Silinx HLS** (#10768): `x = s.read();` of a struct or an `hls::vector` means the same with braces
around it or without them, where it is the only statement of a `for`, a `while`, a `do`, an `if` or an `else`.

**The latency Silinx HLS's report gives a function** (#10752) is a shortest and a longest, in cycles, an AXI master's waits left out. A loop
of a constant count runs all its turns in both; one that a `break` or a `return` may leave runs one turn at least in the shortest;
one whose count depends on the inputs may run none, and has no longest without `LOOP_TRIPCOUNT max=`. A `for` loop of constants is counted
as its counter's type holds it (#11541): one that wraps up to its bound has the iterations it runs, one that wraps past it, which may never
end, no count.
Where a loop's end is known later, its test not fitting the clock with the rest, the cycles it takes to stop are counted each time it runs.
A loop's own cycles are counted as the function's, those of the loops in it included.

**A struct on an AXI master of Silinx HLS** (#10760): when the members of an `m_axi` argument's structs are memories of their
own, each is addressed where C lays it out in the caller's memory (`offsetof`, `sizeof`), member arrays and nested structs
included.
Of integers only (#10828), an `hls::vector` of them too, the struct is read and written whole, a word with its members and its padding
where C has them, on a bus of the next power of 2 bytes. When its `sizeof` is no power of 2 (12, 20 or 24 bytes), a struct may start in one
beat of the bus and end in the next: the module turns its bytes to their places and takes a second access for the ones that cross.
That costs cycles and logic. 16 structs of three `int` are read in 46 cycles, written in 48 and copied in 57 (38, 43 and 48 as structs of
16 bytes); of five `int`, in 46, 49 and 59. A loop that adds 1 to each member, with its two masters, takes about a third more LUTs with three
`int` than before #10828, about 80% more with five and about 2.5 times as many with twelve (Yosys, Spartan-3E: 2,334, 3,534 and 6,647
LUTs). **Padded to a power of 2 bytes**, by a member more, the struct needs neither, and costs what it did. One wider than AXI's widest
bus, 128 bytes, has its members read and written one by one, and a warning says so. So do the processes of a
`DATAFLOW`, whatever the size, each member where C has it. A member
written alone keeps the others; the padding of its struct, whose value C leaves unspecified then, is written 0. `AGGREGATE compact=bit` or `byte` packs the word
instead, no longer as the program's memory has it.

**A memory's second port in Silinx HLS** (#1901, #10945) is wired wherever the memory is: a sub-module or a `DATAFLOW` process that
accesses its array on two ports has both in its module, and its caller's array, or the array between two processes, has two
as well. Where the caller's array was asked for with fewer, `ram_1p`, or `ram_2p` whose ports are one that reads and one that
writes, the called module accesses it on one port. Both ports stop while an AXI master makes the module wait. An array on an
AXI master (`m_axi`) has one port, whatever `UNROLL`, `BIND_STORAGE` or `storage_type=` ask (#11540): its bus serves one access a
cycle, so a loop's II is at least its accesses to that array, and the II's warning says so.

**A loop unrolled by a factor and pipelined, in Silinx HLS** (#2247): the accesses of its copies to a two-port memory are shared
between the ports, one then the other, where that lowers the II. Two accesses of a memory hold the II only when they may reach
the same element: two indexes of one counter and different constants (`i`, `i + 1`) are compared by the counter's step an
iteration. When the count is a constant there is no exit between the copies: when it is no multiple of the factor, the copies past the
last turn do nothing, for a counter the loop declares that does not wrap there, and a body with no `break`, `continue`, `return` or stream
that a pipeline makes under a condition (as below); else there is an exit after each copy. The II's warning says
which it was, the ports (`has two ports, accessed 4 times an iteration`) or a dependence. A module that so takes more multiplier
blocks than the device has is made on one port, with a warning, when it takes fewer then.
Such a loop that is not pipelined (`PIPELINE off`) has its copies made together too, an iteration starting once the one before has
ended, when that takes at least a tenth fewer cycles an iteration. Its copies are made one after another when there is an exit
between them, a branch, a loop or a stream in its body, or, with a warning, when they would take more multiplier blocks than the
device has.

**A loop that accesses a memory, with an `UNROLL` and no factor, in Silinx HLS** (#2247) is unrolled whole where it fits: its copies made
together, their accesses on the memory's ports. It fits when its count is a constant, of 256 at most; when it has no `break`,
`continue`, `return`, inner loop, stream or partitioned memory; when the function takes no more multiplier blocks than the device has, nor
over half its LUTs (by the estimate, of a device known; the loop of most copies is given up first); and when it takes fewer cycles than
the loop pipelined. Otherwise it is made as with no `UNROLL`, and a warning (*#pragma HLS UNROLL: this loop is not unrolled:* and why) and
its line in the report say which of these it was, with the figures.

**A branch in a pipelined loop of Silinx HLS** (#2247), pipelined by its pragma or automatically: an `if` that writes a memory in each of its
branches makes one access of it, the address and the data those of the branch run, so the loop starts its iterations as one with
no branch does; with `UNROLL`, its copies share the memory's ports in the same way. An element read more than once by the `if`, in its
condition or its branches, is read once. The accesses take a state each instead, with the warning *it accesses a memory in a branch, an
access a state*, when one way through the `if` writes a memory twice, when a branch reads a memory that the `if` writes, or an element
whose index a branch changes, or when a branch holds a loop, a call, an array of structs or a partitioned array whose memory depends on the index.
Its inner loops are unrolled within the limits of any other's (the device's multiplier blocks, half its LUTs), with the same warning.

**A pipelined loop on a memory of structs or of whole vectors, in Silinx HLS** (#10953) takes an access of a word a state, and is
made a pipeline of stages when the report would say that they miss the clock, when that lowers its II, or when an inner loop,
unrolled, accesses the memory. It keeps its states when the stages would miss the clock too, at a higher II, when they would miss
a clock that the states fit (but for an inner loop unrolled, whose II is lower), or when they would take more multiplier blocks, past the device's. Its inner loops are unrolled within the
limits of any other's (the device's multiplier blocks, the LUTs), with the same warning when they are not. Its first
result then comes some cycles later; its II is no higher for it, but where a write must wait for a value computed over several stages.

**A pipelined loop with several accesses on a memory's port, in Silinx HLS** (#11011): each access's address and data go through the
multiplexer that chooses between them. When the report would say that a loop made in stages misses the clock, it is scheduled again
with that multiplexer counted, and kept so when it then meets the clock at the same II or a lower one, its first result some cycles later;
otherwise it stays as it was, with the report's warning. A loop that meets the clock is not scheduled again.

**A stream's read that may not run, in Silinx HLS** (an operand of `?:`, after `&&` or `||`, #11078): made only when C evaluates it,
in an `if` of its condition before its statement, in C's order. In a loop's header, or beside another side effect, it is an error.

**A loop that never ends, in Silinx HLS** (`while (1)`, an `hls::task`'s, a `break` in it or not, #11077), pipelined: made in
stages, it starts no iteration while a stream of its first stage waits, and the iterations before go on, so every value read is
written with nothing after it. One that reads a stream in a later stage keeps its states, its path said when it is longer than the clock.
The task of an `hls::split` or an `hls::merge` is such a loop, a value a cycle (#2455); where the clock lets it start one only every
few cycles, no message says so: it is not the user's loop. In the C simulation, a task takes the streams of the call that runs, and a
channel not `hls_thread_local` is a new one at each call (#11079); in hardware it goes on from the stream it was at.

**An array between two processes of Silinx HLS made a FIFO** (#2455): one process writes it and one other reads it, each in one
loop `for (i = 0; i < n; i++)` of the same constant count, at index `i`; the write is made in every iteration, and a read made twice, or
only in some iterations, is taken once in each. No `break`, `continue`, `return` or `goto` leaves the loop, it is not unrolled,
and no pragma but `STREAM` names the array. With no depth asked, the FIFO has 2 words where the array is the only way between
the two processes. Where they are joined by another way too, it has as many as the iterations those processes have under way
together, or all the elements when a process takes its arrays in different loops: no process waits for another for ever. Past
32 words the array stays a buffer; so does one whose reader waits for the writer's end all the same, through another array that is a buffer, and one of an
`hls::FIR` or of an RTL blackbox, whose hardware is its own. A depth asked for is made as given, the co-simulation saying so when a call does not end.

**A pipelined loop of Silinx HLS with a stream and a memory** (#2455) is made a pipeline of stages where that lowers its II: two
reads of one element, or a read and a write of different memories beside a stream, no longer take a state each.
So is a loop with a `PIPELINE` pragma that accesses one stream several times an iteration, in inner loops of constant count too, which are
unrolled in it: up to 64 accesses, where its II is a tenth less than the cycles an iteration takes with its inner loops one after another. A
stream's accesses are one a cycle, in the C's order in each iteration and from one iteration to the next: the II is at least their
number, and the warning of an II above the one asked names the stream. A loop pipelined automatically keeps its inner loops.

**The address of an AXI master's argument in Silinx HLS** (#2454) is a multiple of its element's size, as C aligns it; the
largest member's for a struct's members. Nothing checks it in hardware: at another address the module reads and writes the
elements at the multiple below it. View C Synthesis Report lists, under "AXI masters", each bus's width and the multiple each
argument asks. The co-simulation always gives such an address.

**An AXI master's bus in Silinx HLS** (#2454): an `m_axi` argument of `hls::vector` has a bus as wide as the whole vector,
always, as Vitis HLS's (the maintainer's decision, 25 December 2026): whatever the element's type and however the function
reads it, 1024 bits at most (16 `float`: 512 data bits). The width is the source's alone, the same on every device: the
compiler does not choose it. It is so even where the design takes up to 3 cycles more, and it costs LUTs (on an Artix-7,
against a bus of 32 bits): 4 to 16 % of a small design with 4 `float`, 58 to 65 % with 16, 20 % of AMD's `using_fifos` example.
No pragma narrows it: an argument declared an array of the elements (`float a[N * 16]`) keeps 32 bits.

**A vector of floating point numbers read or written whole on an AXI master** (#2454) is one word, an access a vector, where the
design made so takes a tenth fewer cycles, by its report, than with an access an element, and no path of it is longer than the clock's
and than the other's (a sum of a vector's `float`, which would be added in one cycle, stays by its elements). Outside, nothing tells the two apart: the
same ports, the same bytes in memory. An argument written in part only (one element of a vector) stays by its elements, as the word
would be read first; so does one whose vector is not a power of 2 bytes (3 `float`), or is over 1024 bits, or is of
`std::complex` or of fixed point numbers. The same holds of a vector that a `DATAFLOW` process reads or writes on an AXI master, of integers too
(#2455). A run that accesses no vector may take one cycle more. The address of an `hls::vector` argument is a
multiple of its size where that is a power of 2, as its class aligns it.

**A local array of vectors in Silinx HLS** (`hls::vector<T, N> t[M]`, of any element type, #2454) that is a memory (over 64 elements) is one of whole
vectors, an access a vector, on the same terms: the design made so takes a tenth fewer cycles by its report, no path of it is longer than
the clock's and than the other's, and it takes no more than half as many LUTs again by the estimate. All the function's local arrays of
vectors are made so, with its arguments on an AXI master, or none is. Where a loop's count is not known, and so neither is the
latency, the loops are compared: those of a known count together, and one iteration of each of the others, which may not take
longer. Its loops are unrolled over the words up to the LUTs of the design by the elements, though that is over twice what they
take not unrolled. With the project's device known, its local arrays are whole only while the design takes at most half the device's
block RAMs, LUTs and registers, or no more of the one it exceeds than by the elements; else they stay by their elements, and View C
Synthesis Report says so and why (*Local arrays of vectors: … about 4 block RAMs, over half the device's 4*). The figures are
estimates of the function alone, its AXI masters with it; the rest of the project is not counted. The block RAMs are those the
open synthesis gives: a memory under 32 words or 1024 bits on the Spartan-3E, under 256 words or 4096 bits on the Artix-7, is in
LUTs. A source synthesized with no device has no limit, and nothing is said. An array stays by its elements when a
vector is over 1024 bits, when an `ARRAY_PARTITION`, an `ARRAY_RESHAPE` or a `BIND_STORAGE` as registers names it, and in a
`DATAFLOW` region, its processes or a function made a module of its own.

## A part of a part, synthesized

A write to a part of a part (#10399) reaches the bits its source names, and no others, in the netlist as in the simulation: a bit or a slice of a record's field
(a nested one's, an array of records'), of an alias of a slice, of an alias of an alias, of a packed struct's member or of a packed array's element, at a constant or
at a variable index. An index past its part writes nothing, never the next field; a slice partly past it, its bits in the part (#10400: the test benches' simulation too). The synthesis, the compiled simulator and Verify read one description of
the design, so the three agree.

A concatenation assigned with a part at a variable position (#10406), `{q[k], q[7]} <= x`, is built as it is simulated: its parts assigned in its order, a blocking
one's value taken before any of them. A blocking one with an index that an earlier part of it assigns, `{k, q[k]} = x`, synthesis refuses, by a message that says to
assign the parts one by one.

## An instance's `inout` on a part of a bus

The Silinx toolchain does not synthesize an instance whose `inout` is connected to one bit or a slice of a bus, in VHDL and in
Verilog (#10874): a module's, one that only reads it too, and an `IOBUF`'s `IO`. The design checks accept it, and the synthesis
stops with "synthesis failed: expression 'resx' not supported by synthesis". An `inout` connected to a whole bus or to a
one-bit port builds, and so does a tri-state written in the language bit by bit, in a generate loop too.

## What Verify reads

Verify proves what is built (#9837). The lines between `synthesis translate_off` and `synthesis translate_on` (also `pragma`
and `synopsys`), which synthesis skips, are the simulation's:
- **Verify Equivalence**, and the grading's proofs, read none of them, in the module's sources and in the reference's;
- **Verify Assertions**, part by part too, reads none of them either, unless they give the module something to
  prove: an assertion, an assumption or a liveness property, written there or in a checker's instance there. The sources
  are then read whole, and what is there proved with the rest. A process there that drives a
  signal the design outside those lines drives or reads is the simulation's, left out unless it holds an assertion
  itself (`core/verify-sim-lines.js`). When those lines change the design outside them (a constant shortened, a macro
  defined), the proof is of the simulation's design, and a warning in the console says so, with the file and its first
  such line;
- **the counterexample of an assertion** is replayed on the sources as they are. When that does not show the failure, it is
  replayed on them as Verify read them.

## Check for a Chip

An FPGA gives a design things that a chip made of standard cells does not, above all the registers' initial values, and a chip's
flow says little of it: the layout passes every check and the chip does not start (the study, #11108). **Check for a Chip**
(#11127, `core/chip-checks.js`), in a module's menu in the Design pane after Check Syntax, runs Check Syntax, whose errors stop it,
then checks the module and what is under it, as synthesis reads its sources. The MCP's `check_chip` (the `verify` set)
does the same, and takes the reset (`reset`, `active`) when it is not to be found. Each message has its file and line. The areas
are of SKY130, the one process tried, by the study's figures.

| Case | Result |
|---|---|
| A register that the simulation starts at a known value and the reset does not set | an error |
| An output that the simulation shows at a known value and that depends on a register no reset sets (#11229) | an error on the output, which names those registers |
| A reset made by a register that counts from its own initial value | an error on that register, which names those it resets |
| A written memory with first contents that nothing sets again | an error |
| Written memories of more than 8,192 bits in all | an error |
| A vendor's primitive (a buffer too), or a module with no description | an error, by its name |
| A register loaded asynchronously with a value that is not constant | an error |
| An output, or some of its bits, with no driver | an error |
| A written memory | a warning, with its flip-flops and their area |
| A latch, a three-state signal, a clock made by logic | a warning |
| Several resets that set every register only together | a warning, with what each sets |
| A multiplier | its area, said |

A memory only read (a ROM) and an asynchronous set and reset together are accepted.

**The reset** (`core/chip-reset.js`): the design is simulated from several power-ups, every register at a random value and at
its complement, with the reset held for 40 clock cycles, the other inputs at fixed values. A register is refused when the
simulation from the initial values knows its value and the power-ups end with others. So a synchronizer, which takes its
input's value, needs no reset; a register with no initial value that only a power-up counter resets is refused; and one
the simulation itself leaves unknown is not reported when the simulation shows it. The reset is the input, or the bit
of one, that sets the most registers, whatever its name; the check always says which it took and its level, or that no reset was looked
for since no register needs one. A register refused is said to be one that the reset does not set in 40 clock cycles: a reset that takes longer to act is not found.

**A reset made by counting** (#11226): when a counter that starts from its initial value makes the reset, the registers it resets are said in
its one message, not each in its own. They are all those found unknown whose value the counter reaches, by an assignment or a condition
(`core/chip-reach.js`), and that are right once it alone, with the memories, starts from its initial value. A register that only follows a
memory's lost contents keeps its own message, unless the counter reaches that memory too; the memory always keeps its own.

**An output that hides a register** (#11229): a register with no initial value and no reset is unknown in the simulation, but a
comparison in VHDL, a `case`'s `others` or `default`, or a ROM's word gives a known value for it, so the simulation may show an output at
one value where a chip's depends on its power-up. With no register to report, the outputs are compared too, from the same power-ups,
at each clock edge of 40 cycles more with the reset still held, then of 40 with it released (#11230), since an output that the reset holds at
one value shows the register only then: one that the simulation knows and another power-up changes refuses the design.
A comparison that few values of a wide register meet is not left to chance (`core/chip-aim.js`): more power-ups start those registers at each value
the design compares them with, by a comparison or a `case`, and at one below and one above it for an order (`<`, `>=`), so that a register that holds its
value has it, and a counter comes to it while the outputs are compared. The other inputs stay
at the same values throughout, so a design that decides on data it has not been given yet can be refused too. The reset looked for is then the input that sets the registers the simulation does not know, so a design whose reset
sets them is accepted.

**Several resets:** when registers are left, the input that sets the most of them is held with the first, and so on, four at
most. Together they set every register: the design is accepted, since a chip whose resets are all held at power-up starts, with a warning
that names each, its level and what it sets, and says that Tiny Tapeout has one reset pin. A register that none sets is refused. A
reset asked for (the MCP's `reset`) is the only one held.

A power-up that stops the simulation
(a VHDL index out of its range) is drawn again; when nearly all do, the reset is not checked (below). A
design with a vendor's primitive other than a buffer has its reset checked once the primitive is gone.

**Where it runs:** the simulations take from a tenth of a second to a few seconds (micro80-fpga: 1.3 s), so they run off the page's
thread, in a Worker of their own (`web/js/hdl-check-worker.js`), as a process: one at a time, its project not closed meanwhile, **Stop**
ends it. The MCP server runs them in a worker thread (`server/chip-thread.js`) and answers its other calls meanwhile. After 20 s
the check of the reset stops.

**A reset not checked to the end** (the time over, or a simulation that does not run): a warning says so and why, and nothing is said of the
registers. With no error, the design is then neither accepted nor refused: the process fails, saying that (the MCP's `ok` and `checked`
are false), so that no design is accepted because the computer is slow.

The example reaction-chip (#11130, one of the simulation-only ones) is a design made for a chip: every register reset, none with an initial
value, 9 outputs. It is accepted with no warning, its VHDL and the Verilog generated from it, and both exports take it.

An accepted design is one where nothing was found, not a proof. The power-ups do not see:

- a wrong state that few power-ups lead to (one value of a wide register where it stays): a few are drawn, always the same;
- a register with neither an initial value nor a reset, when the outputs are unknown in the simulation too, or when none of those
  power-ups shows it at an output in those cycles (a comparison of what is computed from a wide register, of two registers with each other, or
  with one of more than 64 values, #11230); and the value a latch keeps;
- a reset held for fewer than 40 clock cycles, and inputs that change while it is held (they stay at fixed values);
- the instant the reset ends: its setup to the clock, a metastable value, clocks not in step (all get the same edges);
- what the design does later than 40 cycles after its reset, or with other inputs, nor whether the values its reset sets are the right ones.

## A project for a chip's flow

**LibreLane (chip)** (#11128, `core/chip-export.js`, `core/chip-librelane.js`), in Export Project (.zip)…'s Software row, exports one
module as a project that [LibreLane](https://github.com/librelane/librelane) makes the layout of, unedited. Silinx does not run
LibreLane. The MCP's `export_chip` (the `verify` set) does the same, into the exchange folder.

- **Its fields:** the top module (the project's top at first), the clock's period in ns (20 at first, from 1 to 10,000, kept per viewer
  and never in the project) and the process. Only a process that was tried is offered: SKY130.
- **The check first:** Check Syntax, then Check for a Chip on that module, off the page's thread, with its messages in the console. An error
  makes no file; a warning does not stop it. Two more refusals: a design of several clocks, and a clock that is a bit of a bus.
- **A reset not checked to the end** (#11192; the time over, or a simulation that does not run) makes no file unless the user asks for it, each time.
  The window Reset Not Checked says why the check stopped and asks; Cancel is its first choice and the answer is never kept. The MCP's `export_chip` refuses, with the
  reason, unless it is given `reset_not_checked: true` (false by default), for a user who was told so and asks for it. The check's verdict stays the same: neither accepted nor refused.
  The project is then marked **reset not checked**: in its README's title and in the README's first section, with the reason and what may go wrong; in the first line of
  its Verilog; in the console's lines and in the MCP's answer, whose `checked` is false. Nothing in it says that the design was checked, nor that it has no reset. A
  design with an error, one the check found before it stopped included, makes no file whatever is asked. A design that was checked carries no mark.
- **Plain names alone:** the module's name and the clock's go into file names, LibreLane's settings and its Tcl commands, and a project may come
  from someone else. One that is not of letters, digits and `_` alone, not starting with a digit (a Verilog escaped identifier, a VHDL extended one),
  is refused with an error at its line. No other name of the design reaches the commands. The README quotes the resets, the messages and the
  sources' paths as they are, never as Markdown; a line break in a path is a space, in the flat Verilog's comments too.
- **The clock** is found, not asked for: the input the registers are clocked by. A design with none is timed from its inputs to its outputs.
- **A project with no device** has the row too, with Silinx and the two chip choices alone. With no HDL module, those are disabled, with
  the reason in its tip.
- **Output:** `<module>-librelane.zip`, downloaded; nothing is added to the project. The MCP server never replaces a file.

| File | What it is |
|---|---|
| `<module>.v` | the design as one flat Verilog module, the one Silinx's own synthesis reads |
| `config.json` | LibreLane's settings: the module, the clock, its period, the constraints file |
| `<module>.sdc` | the timing constraints, each with its reason in a comment |
| `README.md` | the command to run, the clock, the reset and its level, the check's messages, the source files, whose licences the design keeps |

**The timing constraints** are Silinx's own. The period is read from `config.json`, so it is changed in one place. 20 % of it is kept for
what drives the inputs and 20 % for what reads the outputs; the clock's uncertainty, the cells' drive, the load and the limits are the
process's figures, from LibreLane.

**A period not met** ends LibreLane with an error. Silinx does not know it beforehand, so the export says it, and where to change the period, in the
console, the MCP's answer and the README. The period has to hold in the slowest case LibreLane checks (slow, 100 °C, 1.6 V). The traffic lights and
the square root, with a reset everywhere, meet the default 20 ns; the micro80 processor misses 25 ns by 0.23 ns and meets 30 ns.

**A design of a few gates** (a layout less than about 21 µm wide; a 4-bit counter is larger) has no room for the power grid, and LibreLane stops with
`PDN-0185`: the README says which two settings give it a fixed size. They are not written for it, since Silinx does not know the
layout's size before LibreLane's synthesis.

## A Tiny Tapeout project

**Tiny Tapeout (chip)** (#11129, `core/tiny-tapeout.js`, `web/js/chip-tiny-tapeout.js`), in the same Software row, exports one module as a project
of [Tiny Tapeout](https://tinytapeout.com), which puts many small designs on one chip. Silinx submits nothing. The MCP's `export_chip` does the
same with `flow: tinytapeout`.

- **The check first:** as for LibreLane, with the same fields and, for a reset not checked to the end, the same question, asked before its window, and the same mark. Refused besides: a port of both directions, a three-state output, and more bits than there are
  pins (8 inputs, 8 outputs, 8 of either). A refused design is told so in the console, before anything is asked for.
- **Then its window:** the title, the author and the description (each needed, never invented), the top module's name (`tt_um_…`), the tiles,
  the licence and the pin of each port's bit. They are kept per viewer, never in the project, since the author's name is personal.
- **The pins** are filled in order: the inputs on `ui`, the outputs on `uo`, what is left of each on `uio`. Each can be changed; two bits on one pin are refused.
- **The licence** is the author's choice: Apache-2.0 at first, or none, to be chosen later. The window says that Tiny Tapeout publishes the design and that the
  licence given to it cannot be withdrawn. When a source file names another licence in a comment, no `LICENSE` is written: the console says
  which file and which licence, and that Tiny Tapeout asks for terms compatible with Apache-2.0. Silinx does not say whether they are.
- **The reset:** Tiny Tapeout has one reset pin, `rst_n`. It drives every reset the check found, each at its level; with none found, a
  one-bit input named as a reset is put on it, and can be moved.
  - **Its level is looked for in the design, not in its name alone** (#12265, #12271, `core/chip-reset-level.js`): the design is simulated for 40 clock cycles with
    the input held at each level, the others changing at random, from several power-ups. A level is shown to be the reset's only when it holds a register at a value
    that the other level never holds it at whatever the inputs, when the other holds none of its own so, and when in no cycle the other has set more. Registers that only take their inputs' values
    are no evidence, since a design does that by running (`q <= d`), at once while a reset that goes through a glitch filter still waits; nor are those
    that both levels bring to rest (a one-shot timer). It is evidence, not a proof: a design that works for longer
    while it is in reset and rests out of it (a memory of 64 words cleared one at a time) misleads it, so the texts say "looks like", and to look in the source.
  - **The design shows one level and the name suggests the other** (an active-low `reset`, an active-high `rst_n`): the window leaves that port's pin to be
    chosen, each time, and the MCP makes no file without it in `pins`, both saying what the design shows and what the name suggests.
  - **What the design suggests never refuses it.** Check for a Chip finds the resets, and accepts or refuses the design, without it; it is added afterwards, to what is said of
    each reset. So a design that the check accepts is exported: its reset connected, asked for, or connected as a guess with its warning.
  - **The design suggests one level and the check held the other**, since more registers are set at it, as when a register has no reset and is set by running: the pin is
    asked for too, both being said, and the pin chosen is warned of.
  - **The design does not show the level**, as when it comes to rest the same way at both, or its reset goes through a filter: that is never a reason to refuse it, and
    never said as known. The export goes on with the level the check took, else the name's. The window marks the pin it proposes "(level not shown)", and the README, the
    console and the MCP's answer say that it is a guess, and which pin to choose instead. When the check took an input not named as a reset, without
    being sure, the one named so is put on `rst_n` too, and said. Check for a Chip and the LibreLane project's README say when the level taken is not shown, or the design suggests the other.
  - **A port put by hand on the pin of the other level** than the design shows is said.
  - **Tiny Tapeout's pages do not say whether `rst_n` is in step with the clock, so this is Silinx's choice:** a button can drive it, so it is taken
    as coming at any time. It acts at once, and is released through two flip-flops, at the second clock edge after it rises, for synchronous and asynchronous resets alike.
- **Initial values** of the registers are left out of the design's text, as a chip has none, and a constant is given in an `always_comb`: in
  Icarus, which simulates the project on GitHub, the logic that reads them would otherwise stay unknown.
- **Output:** `<module>-tinytapeout.zip`, downloaded; the MCP server never replaces a file.

| File | What it is |
|---|---|
| `src/project.v` | the wrapper with Tiny Tapeout's pins, then the design as one flat Verilog module |
| `info.yaml`, and `tb.v` in the folder `test` | Tiny Tapeout's own, filled in, with a first line that says Silinx changed them |
| `src/config.json` | Tiny Tapeout's own; its clock period is the one change, said in the README |
| `.github/workflows/`, and `Makefile` and `requirements.txt` in `test` | Tiny Tapeout's own, as they are |
| `test.py` in `test` | resets the design and checks that none of its outputs is unknown |
| `info.md` in the folder `docs` | the datasheet's headings alone: its author writes it |
| `LICENSE` | Apache-2.0's text, when it is the licence; otherwise `LICENSES/Apache-2.0.txt`, which covers Tiny Tapeout's files only |
| `README.md` | what to do next, the pins, the reset, the clock, the licences the sources name, the check's messages |

Tiny Tapeout's files are those of one commit of its SKY130 template, Apache-2.0 (`core/tiny-tapeout-template.js`, a pin that `pins.yml` follows).

## Unbounded proofs

Verify Assertions and Verify Property (`core/verify-assert.js`) prove first by Yosys's SAT solver to the depth, then
by induction (`sat -tempinduct`). When the induction does not succeed (#8774), ABC's PDR runs on the module's
assertions, made into one output by `miter -assert`, with its assumptions kept as constraints. It runs for 10 seconds
at most (`PDR_SECONDS`, Verify Equivalence's), within the time limit's rest. Its verdicts:
- **an inductive invariant found:** *proved*, "by an inductive invariant, ABC's pdr" (the MCP's `method: 'pdr'`);
- **an assertion that fails after the depth:** still *bounded*, its warning naming the depth that shows the counterexample
  (`beyond`). A state that a reach property's drawing reaches later is said the same way: the depth that shows the way
  there;
- **undecided:** *bounded*, as before, its warning saying that neither the induction nor PDR succeeded.

## Liveness properties

A liveness property says that something comes eventually, whatever the inputs do (#8774). In Verilog, Verify reads
SystemVerilog's `assert property (@(posedge clk) [disable iff (r)] [a |-> | a |=>] s_eventually b)`:
- **its meaning:** after each `a`, `b` comes at `a`'s clock cycle or later (`|=>`: after it); with no `a`, `b` comes
  again and again;
- **the simulation:** a run ends, so it cannot check one. The front end lowers each to its monitor: a wire,
  `silinx$live<N>`, 1 while an obligation is outstanding, and its register. The simulation runs them and reports nothing;
- **not checked, with a warning:** an `assume property` with `s_eventually` (a fairness assumption), one with a pass or
  else action, and one with no clocking event.

In VHDL, Verify reads PSL's `assert always ([a ->] [next] eventually! b) [abort r] @rising_edge(clk);` (#8774):
- **its forms:** VHDL-2008's directive, among the architecture's statements, or the same in a comment, `-- psl assert …`,
  which every VHDL standard reads (as GHDL does with `-fpsl`). Another comment that names psl is a comment;
- **its meaning:** that of the Verilog form, `next` for `|=>` and `abort r` for `disable iff (r)`; `a` and `b` are
  conditions (a `std_logic` is true at '1');
- **the simulation:** as in Verilog. The front end writes its monitor in VHDL and reads it, its signals named as the
  Verilog ones;
- **not checked, with a warning:** any other PSL property (`always (a -> next b)`…), and one with no clock (`@`).

A state diagram's or an ASM chart's Verify Property… has a liveness property too, **returns**: the machine always
returns to state S. The drawing's HDL copy gets it as `-- psl assert always (eventually! (state_reg = S_S))
@rising_edge(clk);` in VHDL and `assert property (@(posedge clk) s_eventually (state_reg == S_S));` in Verilog. Its
counterexample is a loop that keeps the machine away from S, with its test bench.

Verify Assertions proves the module's liveness properties with its assertions (`core/verify-live.js`). Yosys makes the
flat module an AIG, each live wire an output and its assumptions one more (`miter -assert`). Silinx then translates it
to safety (liveness to safety): an input saves the state once, every register is copied then, and a flag per property
says that its obligation has stayed open since. The problem fails when the state comes back to the saved one with a flag
set and no assumption broken. ABC's bmc3 looks for such a loop in the depth's clock cycles, then its pdr for a proof.
ABC refuses an AIG's own justice properties, which is why Silinx does the translation.

The verdicts:
- **proved:** no loop of the design's states leaves an obligation open;
- **failed:** its place, and its loop: the clock cycles that repeat forever and the ones before them. The counterexample's
  test bench plays the loop twice;
- **bounded:** no such loop within the depth, and no proof.

With assertions as well, each has its own verdict, and the whole is proved only when both are (the MCP's `safety` and
`live`).

## Compositional proofs

Verify Assertions can prove a module **part by part** (#8774, `core/verify-compose.js`): its dialog's check box, the
MCP's `verify` with `compositional`. Off by default, the proof is the whole module's, as before. Part by part:
- **the parts:** each module the module instantiates that has assertions (its own or its instances') is proved alone
  first, as Verify Assertions proves it, its outermost instances only;
- **the contract:** then the module is proved with every instance of a proved module replaced by its contract. The
  instance's clocked processes are dropped, so its registers take any value at every clock cycle, and its other logic
  stays. Its assertions become assumptions, and its assumptions, what it needs of its inputs, become assertions the
  module must prove. That over-approximates the instance, so a proof of the module so is a proof of it whole;
- **not enough:** when the module fails so, the failure may come from the freedom alone. The module is then proved
  whole, its instances' assertions with it, with a warning: an instance's assumption not met, or its assertions not
  saying enough of what it does;
- **kept whole:** a module not proved alone (failed, bounded), and every instance when the module has no assertion of
  its own;
- **the console:** each part's verdict comes first, then the module's. The MCP's data adds `parts` (each module, its
  instances, its verdict and method) and `whole`.

## Mutation checks

A **mutation check** (`core/mutation.js`, #8707) judges a test bench by the bugs it catches. Small changes, **mutants**,
are made to a module one at a time, and the bench is run on each:

- an operator swapped: `and`/`or`, `nand`/`nor`, `xor`/`xnor`, `&`/`|`, `^` → `&`, `&&`/`||`, `+`/`-`, `=`/`/=`,
  `==`/`!=`, `===`/`!==`, `<` → `>=`, `>` → `<=`, `>=` → `<`. An assignment's `<=` (VHDL's or Verilog's) is never changed,
  and neither is a sign;
- a `not` (`~`, `!`) dropped;
- a constant changed: a bit literal's or a bit string's last bit flipped, a sized decimal or hexadecimal one made one more
  (one less at its width's top), an integer one more. Never a range's bounds (`3 downto 0`, `[3:0]`), and never an index
  (`sw(3)`, `sw[3]`);
- an `if`'s, `elsif`'s or if-generate's condition inverted;
- a **transition dropped**: in a process or an always block, an assignment to a target named after a state (`state`,
  `next_state`) made a null statement.

Mutants are made from the lexers' tokens, inside the module's architecture or module only, in the text's order; at most
100 (the MCP's `max`), spread evenly over the module. The bench must pass on the design first. A mutant is **killed** when
the bench fails on it, it stops on a run-time error, or it does not finish within twice the design's run (1 µs at least) or in 10 s. It **survived**
when the bench still passes: the bench does not check what it changes, or the change is equivalent to the design
(gates-fpga's `c and c` → `c or c`). A mutant that does not compile or elaborate is left out of the score. The report
gives each survivor (its file, line and change; the first 20), the score (killed of the mutants that compile), and a
warning: the bench is **weak** when it kills none; otherwise the survivors are counted. A module with no operator,
constant, condition or transition of its own has no mutant, and is warned of. The module mutated is the one named, or the
one the bench tests (its unit under test, as the Simulation tab shows it); a bench that tests none must name one. The
MCP's `mutation` (the `verify` set) runs it on the simulation view's sources (`bench`, `module`, `max`, `seed`). In the
interface a test bench's menu in the Simulation tab holds **Mutation Check…**: its dialog names the bench, the module
(the one it tests by default) and how many mutants at most (100), and its report goes to the console (each survivor a
warning; the process completed, with warnings when a mutant survived or the bench is weak, or failed when it could not
run).

A plan item with a test bench may ask for a **least mutation score** (`check.mutation`, 0 to 100 %): once its bench
passes, the regression runs the bench's mutation check on the item's module (its first seed's run), and the item is
done only when the score is at least that much. Below it the item is not done, and the first five surviving mutants are
listed under it. The Verification Plan dialog's item editor has the field, Least mutation score (%).

**Verifying from the specification.** The MCP's `module_spec` (the `verify` set, `core/module-spec.js`) gives an
assistant what it writes a test bench, assertions and a reference model from: the module's header (the comment lines
right above it, library and use clauses and `` `timescale `` skipped, rules of `-` or `=` dropped), its generics and ports
as declared with their lines' comments, its clock and reset (by their names), the test benches that test it, and the
project's own texts (its `.md` and `.txt` files, the build's aside, 6000 characters at most in all). It ends with the steps
by which Silinx checks the work: a self-checking bench (assertions, not prints), its syntax and its run on the design (a
failure reported as a disagreement with the specification, the design not changed to pass it), its mutation check, and
its item in the verification plan with its least mutation score.

## The bench: one model, two views

Decided with the maintainer (#5200), and since the bench-only design (#6431, #6590) one document, the bench. Its model
is blocks and protocols (devices, their interfaces, cables by protocol, each cable's decoder and quantum): it is what
makes the decoded bytes, a fast co-simulation, the register map and the SPI and I²C transactions. It is drawn two ways,
in the Circuit editor:

- **its parts and wires**, the physical view: the boards as parts with their real pins, the breadboard, the LEDs,
  switches, resistors, a level shifter or a sensor between them, the wires pin to pin, and the cables;
- **its components**, the logical view (the System editor's block view of #4700 until #6678): each board and instrument
  a block, its interfaces its ports, each cable a line between two ports.

A bench drawn only as wires would lose the protocol level: the decoders, the speed and the cables' checks. So a cable
between two boards is a **cable**, which carries its kind and settings, and plain wires stay wires.

**The component view** (#6590, the bench-only design's phase 3; Pedro's decision: the System document goes altogether,
and the bench gets a view of its components; `web/js/circuit-components.js`): the Circuit editor's toolbar's
**Components**, on a bench of several devices, flips between its parts and wires and its components. Each board and instrument part is a
block where its part is on the bench (the view has no layout of its own: nothing is stored apart from the bench), its
label (the device's name), its board or kind and its key setting (an FPGA's top module, a microcontroller's firmware, a
Zynq's PS program), its interfaces its ports; each cable is a line between two ports, its label on it (its id, kind and
settings); an MQTT cable to its broker dashed. The other parts (LEDs, switches, breadboards) are not drawn: the status
line counts the components, the cables and the parts not drawn. A click selects the block's part or the cable,
with the same Properties as in the parts view; the Cable tool joins two blocks. It is a bench of several devices' first
view; a bench of one device and any other circuit open on their parts and wires, and have no Components button.

**Cables in the component view, wires in the parts view** (#8552, the maintainer's rule, 2026-12-15): a bench's cables
are edited in its component view only, and its wires in its parts view only. The toolbar shows **Cable** in the component
view and **Wire** in the parts view, one in the other's place, so the toolbar does not move when the view changes. In the
parts view a cable is drawn and can be selected (its Properties, read-only, as in the component view), but cannot be
added, deleted (Del and Delete refuse it, and the console says *Cables are edited in the Components view: Components, on
the toolbar*; in a selection of several items the other items are deleted) or have its route dragged. In the component
view a cable is added with the Cable tool and deleted with Del, and no wire can be drawn. If the other view's tool was
chosen when the view changes, the tool goes back to the arrow. A circuit with no Components view (a bench of one device,
a circuit of a design) has Wire and no Cable, as before. The MCP's `edit_circuit` edits the bench's model, which has no
views, so its `cable` and `reshape` operations are not restricted (#2674: the views are how the interface shows that
model).

**The boards as the circuit's parts** (#5215, `core/circuit-boards.js`; the processor boards' `core/circuit-boards-mcu.js`): the Circuit editor's Parts panel has a Boards
group, the Arduino Uno, Nano, Pro Mini (#10121: `web/js/emulator-arduino-pro-mini.js`, a DIP-24 across a breadboard's channel, its A4 to A7 inside it, off the holes, its chip turned 45 degrees as the board's), SparkFun Pro Micro (#10121: `web/js/emulator-arduino-pro-micro.js`, a DIP-24 too), Leonardo (#10121: `web/js/emulator-arduino-leonardo.js`, its ICSP header's six pins the part's too) and Mega 2560 (#10121: `web/js/emulator-arduino-mega.js` draws it, its headers the Uno's and more, so the
Multi-function Shield fits it), the ESP32 DevKitC (#5495), the Raspberry Pi Pico, Pico W and Pico 2 (#5898, #6644: a DIP-40 across a
breadboard's channel, its pins 1–20 and 40–21 0.7 inch apart; `web/js/emulator-pico.js` draws it; the
LEDs, buttons, chips and sockets of the Picos, the ESP32 DevKits, the Uno, the Nano and the Nucleo drawn where their makers'
photos and drawings have them, #9766, #9767, #9768, #9769, `test/board-art-makers.test.js`), the Basys2, the Nexys2 (their
parts where Digilent's layout and photos have them, #10498, #10499; the Nexys2's D-subs and FX2 connector stand out of its PCB), the
Zybo Z7 (#6433: its Pmods JE, JD and JC along its
bottom edge, the XADC's JA on its right edge, `ZYBO_PMODS`; a Digilent board's Pmods' pins, the Nexys2's too, #10497, as its manual's figure and
the Pmod Interface Specification have them, #10440: pins 1–6 the row away from the edge, pin 1 at the right seen from outside), the Basys 3 and the Nexys A7 (#6602: their Pmods on their left
and right edges, the Basys 3's JXADC too; #9710, as Digilent's photos show them: pins 1–6 the column away from the edge, 7–12
the one by it, pin 1 at the top on the right edge and at the bottom, under 3V3 and GND, on the left one) the Arty Z7 (its JA and JB along its top edge), the Nexys3
(#6607: its JA..JD along its top edge) the Atlys (its one Pmod along its bottom edge), the
Spartan-3 boards (#6610: the S3A Starter's accessory headers J18, J20 and J19, the S3E Starter's J1, J2 and J4 (#8997, by UG230), the Papilio One's wings A, B and C, #10720: each wing's
16 signals in one column, C's and B's pin 0 at the top, A's at the bottom, B beside A and 21 pitches from C (its
examples' parts on their free pins, #10935, which Part info says are others from one example to the next), its supplies in a
column beside them, GND, 2V5, 3V3, 5V by its pins 0–3 and 8–11, C's and A's on the outer side, B's on the inner one; its + VGA board's (#10936)
VGA over B0…B9 and the supplies beside them, VSYNC, HSYNC, blue, green and red from B0 on, as Gadget Factory's LogicStart MegaWing has them; the S3
Starter and the Elbert V2 no pins, their headers drawn, not in their descriptions; the Elbert V2, 122 x 86 mm, as Numato's
dimensions' figure and schematic have it, #10721: its headers P1, P2, P4 and P6 right-angle sockets at its lower edge, pin 1 the
upper right one, its LED0 the leftmost, D8, its DPSwitch0 the DIP switch's top one, 8), the Mimas V2 (120 × 73 mm, #10538; no pins either) and
the Cmod S6 (#10748: a DIP-48 as the Cmod A7, its pins 1–23 and 26–48 PIO1…PIO48, its description's `pio`, 24 VU, the input of a 5 to 15 V
supply, which powers nothing, and 25 GND: it alone of the boards with pins to wire gives the breadboard no supply; the examples' parts it has not on them; by Digilent's schematic, #10827: its connector J4's six pads, pin 1 at the top, BTN1 beside them, its USB
controller IC3, which its 8 MHz clock comes from, its status LED LD5 by the USB), the Cmod A7 (#6636: a DIP-48 that straddles a breadboard's channel as the Nano, its
pins 1–48 Digilent's pio, its Pmod JA past its end drawn, its pins named as its silkscreen, JA1–JA4 and JA7–JA10, #9712), the iCEBreaker (by its maker's PCB, #10724: PMOD1B 9 pitches from PMOD1A, its main board 50 x 37 mm and its snap-off part 21 x 37 mm, joined to it 2 mm from its right edge; the snap-off part's LEDs, #10723: LED1, red, in the middle on pin 26, LED2 on the left 27, LED3 on the right 25, LED4 at the top 23, LED5 at the bottom 21; `led`'s pins stay in the PCF's order, 27, 25, 21, 23, 26), the ULX3S (its LEDs D0–D7 red, orange, green, blue and again, as on the board, #10725), the STEP-MXO2, the MachXO3LF Starter Kit (by
Lattice's guide FPGA-EB-02036, #10763: J8 four rows under J6 on the grid, 3.7 on the board, SW2's position 1 at the bottom, each
header's balls printed beside it) and the
Tang Nano 9K (#6617: the boards alone, their breadboard kits the emulator's, their headers' pins from
`core/circuit-boards.js`, the ULX3S's J1's and the MachXO3LF Starter Kit's J6's and J8's with their connectors' 3V3 and
GND, #10771, and the ULX3S's J2's, GP14…GP27 and GN14…GN27 from the bottom up on its right edge, with its 3V3, GND and
5V output, #10726; the Tang Nano 9K's each at its bank's voltage, J7's 79 to 86 at 1.8 V, bank 3's, #9709), the CrossLink-NX Evaluation Board (#9212: its Raspberry Pi header JP5 upright on its left edge,
JP5_1…JP5_40, its odd pins in its outer column, and its Pmods PMOD0..PMOD2 (J17..J19) upright on its right edge, J17_1…J19_12,
pins 1–6 in their inner column, pin 1 at the top, 9 pitches from one to the next (#10762), each its FPGA's ball; its 5V, 3V3 and GND the breadboard's power; its + VGA board's VGA over
PMOD0 and PMOD1; its own LEDs D3..D16, DIP switch SW1 and buttons PB0, PB1 and GSRN drawn where they are and tried on the
bench, PROG drawn, not a part; 149 x 99 mm, its potentiometer's shaft out of its lower edge, #10762), the Certus-NX Versa Evaluation Board (#9212: a PCI Express card, its Pmods PMOD2, PMOD0 and
PMOD1 along its top edge, J8_1…J8_12, J5_1…J5_12, J6_1…J6_12, pins 1–6 on the inner row, each its FPGA's ball, its 3V3 and GND
the breadboard's power; its + VGA board's VGA over PMOD0 and PMOD1's pins 1–6; its own LEDs D18..D25, digit D36, DIP switch SW10
and buttons PUSHBUTTON1..3 and CAM_RST drawn where they are and tried on the bench, PROGRAM drawn, not a part; the digit, a
design's `hex0`, is the board's fifth, after the four of a display on its Pmods, so that neither shows the other's), the Tang Nano 20K (#6641, #6908: its J5 and J6, J5_1…J5_20 and J6_1…J6_20, each its FPGA's
pin, its 5V, 3V3 and GND the breadboard's power; its LED0..LED5 each lit while its pin, 15 to 20, is low, whatever the
design's port on it is called, #8770; its + VGA board's VGA over J6_1…J6_10, LED0's and LED1's lines among them, and J5_5 and J5_6, #10936), the Tang Nano 4K (#6961: its P7 and P6, P7_1…P7_22 and
P6_1…P6_22, pin 1 of each at its HDMI's end, each its FPGA's pin at its bank's voltage, 1.8, 2.5 or 3.3 V, its 5V, 3V3 and GND the
breadboard's power, its 1V8 and 2V5 drawn, not pins; its LED lit while its pin, 10, is high, #10299; its + VGA board's VGA over P7_1…P7_10), the Tang Nano 1K (#6984: its P5 and P4,
P5_1…P5_20 and P4_1…P4_20, pin 1 of each at its LCD connector's end, each its FPGA's pin at 3.3 V, its 5V, 3V3 and GND the
breadboard's power, its BL702's BL_IO23, BL_IO26 and BL_IO27 drawn, not pins; its RGB LED's red, green and blue each lit while its pin, 9, 11 or 10, is low, #10299; its + VGA board's VGA over P4_1…P4_9 and P4_13), the iCEstick
(#8365: the board alone, its J1 and J3 along its long edges, pin 1, 3V3, at their right end, J3 9 pitches under J1, 8.65 on
the board, J1_3…J1_10 and J3_3…J3_10 its FPGA pins, its Pmod J2 upright between them, J2_1…J2_4 and J2_7…J2_10; its 3V3 and
GND the breadboard's power; its + VGA the same board, its VGA on a breadboard wired to J2 and J3), the GateMate Evaluation Board (#6748: alone, its Pmods J17A and J17B its pins, its GPIO bank
connectors, 1.27 mm apart, drawn, not pins), the Arty S7 (#6750: its JA..JD along its top edge, its shield headers drawn,
not pins) and the EDGE Spartan 6 (its expansion header J5 upright on its right edge: its 5V, 3V3, GND and GPIO0..15,
`EDGE_J5`), their + VGA boards (#6753: their base board's drawing with their VGA module, the PmodVGA or a
VGA board, over the header pins it covers, those not the part's: `VGA_OVER`; the GateMate Evaluation Board's over both its
Pmods, #6760), the Terasic DE10-Lite, DE0-CV and DE0-Nano (#6755: their 2 x 20 GPIO headers' pins, JP1_1…,
each with its FPGA pin, their 5V, 3V3 and GND; the DE10-Lite's Arduino header's D0…D13, SCL, SDA and RESET; the
DE0-Nano's JP2 along its bottom edge, its pin 1 at the right end, #10730, and its 2 x 13 JP3, its analog inputs drawn, not
pins), Terasic's DE1-SoC, DE10-Nano and DE2-115 (#6758: their 2 x 20
GPIO headers' pins, the DE1-SoC's JP1 and JP2 and the DE2-115's JP5 upright on their right side, the DE10-Nano's JP1 and
JP7 along its top and bottom edges, 24 rows apart on the grid, 23.8 on the board, its Arduino header's IO0..IO15 and RESET
inside them, `DE10_NANO_ARDUINO`, the board 106.9 x 68.6 mm by Terasic's mechanical drawing, #10731), the OrangeCrab and the OrangeCrab + VGA (#6893: a
Feather board across a breadboard's channel, its J2 and J1 0.8 inch apart, their pins named as its silkscreen, its VUSB,
3V3 and GND the breadboard's power), the Colorlight i5 (#6899: its extension board's headers P2…P6, 2 x 15, pad
by pad as its pinout gives them, numbered as a ribbon cable's, its 5V, 3V3 and GND the breadboard's power; P1, the
Ethernet's, drawn, not pins), the Tang Primer 20K and 25K (#6902: their Docks' Pmods, pins 1–12 each, the 20K's from PMOD3 at the left to
PMOD0 at the right, each one's 3V3 and GND at its left end, its pins numbered as a Pmod's, not as Sipeed's schematic
numbers its connectors, its DIP switch's SW5 at the top (#10727), and the 25K's
40-pin header J3; their 3V3 and GND the breadboard's power; a + VGA board's VGA board over its two headers' pins; the UPduino + VGA's over J2_19…J2_24 and J3_9…J3_12, #10936), RealDigital's
Boolean Board and Urbana (#6883: their Pmod+ headers upright on their edges, the Boolean's JA..JD, the Urbana's JA, JB
and JAB's 6 pins; their 3V3 and GND the breadboard's power),
the PYNQ-Z1 (#4692: its PMODA and PMODB, JA and JB in its constraints file, along its top edge, 0.9 inch apart),
the PYNQ-Z2 (#4692: its two on its right edge),
the Cora Z7 (#4692: its two on its right edge), each
as large as the board and with its real pins, drawn as
Try it draws it (#5366: the Basys2, Nexys2, Zybo Z7, Basys 3, Nexys A7, Arty Z7, PYNQ-Z1, PYNQ-Z2, Cora Z7, Nexys3, Atlys, the Spartan-3 boards', the GateMate Evaluation Board, the Arty S7, the EDGE Spartan 6, the Terasic boards', the Tang Nano 20K's, the OrangeCrab's and the Colorlight i5's, the Tang Primer Docks' and RealDigital's, their LEDs, switches, buttons and digits where it
puts them, each of them named by its part as the board's layout names it, `led3`, `sw0`, `btn_n0`, `an2`, `power`
(`data-part`, `partName` of `web/js/circuit-draw-board.js`, #8372); a board of several variants drawn as its part's variant
makes it, its device's marking and its resources' pins (the Arty A7-100's FPGA XC7A100T, #8451); a lying power switch drawn lying (the EDGE Spartan 6's SW3, the Urbana's SW16, ON to its
left, #8452); the bench's Try it's Uno, Nano and DevKitC; `BOARD_ART`
gives each drawing's size, pitch and pin 1, the part's body on the grid; the Pmods 0.9 inch apart, the Uno's headers where the real ones are). An FPGA board shows the design's signals
always, in design and in Try it alike (#8070), as I/O Pin Planning's Board view and the bench's Try it's boards do: under each of its parts Try it labels (its LEDs, switches, buttons, digits: its layout's `port`
places, under their silkscreen, never over it), the port its device's constraints put on that part's pin (`led<1>`,
`sw<0>`) in Try it's yellow (dark on a white board, a `vport`'s written downwards), a dash, dimmed, where none is
(`drawBoard`'s `sig`, `web/js/circuit-draw-board.js`); and at its connectors' pins (#8074: its Pmods' and headers', the
board part's pins with a package pin), the port on each, outlined in the same yellow, by the pin toward the board's nearest
edge over the connector's body, else away from it or along its row, cut shorter where it would cover the silkscreen, a part
of the board or another label (a pin with no room for three characters written in its tip alone: `F1 pin 2 (JA2) = tx`),
the same in I/O Pin Planning's Board view and the bench's Try it, an SVG over their drawing
(`web/js/board-header-signals.js`); a device's own chip shows them at its pins (`drawChip`'s `sig`). Its
device's pins are read from its constraints file (`core/bench-signals.js` partSignals: a bench's FPGA device by its part's
label, a lone FPGA's read as its bench, `singleBenchSystem`), again when a part of the bench changes and when a file
is saved or changed on disk (I/O Pin Planning, its text editor, the MCP; `web/js/circuit-signals.js`). The MCP's
`check_drawing` of a bench says them before its check's lines, a line each board or chip (`signalLines`: `Signals at fpga (Digilent Basys2):
led<0> at LED0 (M5), …, x<0> at JA1 (B2)`), and in its data's `signals` ({ part: { package pin: port } }). An
Arduino's pins are its board's (`MCU_BOARDS`: D0…D13, A0…; the Uno's SDA and SCL joined to A4 and A5 inside it, the Mega's to D20 and D21; the
Nano a DIP-30 across a breadboard's channel; the DevKitC's J2 and J3 1 inch apart, its flash's pins and EN not connected); an FPGA board's are its Pmod connectors' (JA1…, each with its package pin
from `core/boards.js`: the Basys2's JA2 and JA3 its UART's). A board powers the breadboard: its 5V, 3V3 and GND, those its connectors have, drive a
1 and a 0, as the supply's terminals, in Try it, the checks and the HDL. Its other pins drive nothing in a circuit
alone; on the bench they are its design's when the bench is tried (Try it, below).

**The instruments as the bench's parts** (#6433, the bench-only design #6431, `core/circuit-boards.js`): the Parts
panel's Instruments group has the Terminal (a computer's serial terminal: its screen, its USB-serial cable's end, TX and
RX, where a cable's wires land) and the MQTT broker (a network: no cable, no pins). Each placed on the bench is a
device of its kind (`term`, `broker`, or its label when free), as a board is, the placement and its label one edit, one
Undo (#9261); the Cable tool and `edit_circuit`'s `cable`
join a board's UART to the Terminal's, and a board's MQTT interface to the broker's: an MQTT cable kept by the broker's
part (its `links`), no drawn cable (#6701, `core/circuit-cables.js` addCable), refused between two boards' MQTT interfaces or a
board's twice; `edit_circuit`'s `delete` removes one as any item.

**A board part's Properties are its device's** (#6433, #6656, #6675, `core/bench-node.js`): its device's settings (its
name, the part's label, its **Name**; an FPGA's variant and base language (its top module, constraints file and modules no
longer there, #7594: Set as Top Module, I/O Pin Planning, its folder and the Library; `edit_circuit` still sets them); a Zynq's PS program, its PS clocks,
CPU clock and FCLK0 in MHz, and its register map; a microcontroller's firmware, language and runtime; a board's USB id
and serial number, the latter this computer's, with Identify… and Forget, #8232), checked as the MCP's `edit_circuit` `set` checks them. Its interfaces are there too: an FPGA
board's `+ UART`, `+ GPIO`, `+ SPI`, `+ I²C` (a Zynq's `+ PS UART`), a microcontroller board's `+ GPIO`, its board's
buses (`+ SPI`, `+ I²C`, each tip naming that board's own buses and pins, #10565) and a network's `+ MQTT` (a Pico W's, a Pico 2 W's, an ESP32's, #9038); each one's fields; Remove Interface (a microcontroller's UARTs are its board's: they
stay, but the one of an MSP430's module given to a bus, one of them at a time: it gives way when it has no cable, and is back when the bus
is removed). A renamed interface's cables follow it, a removed one's go with it; a refusal is said in the console. The MCP's
`edit_circuit` does the same with its `interface` operation.

**The cables** (#6328, the bench model's phase 3, roadmap #6313; `core/circuit-cables.js`, `web/js/circuit-cables-ui.js`):
a cable is an object of the bench as a ribbon or a bundle of jumpers on the real one: it joins an interface of one board
to one of the same kind on another (`uno.Serial` and `fpga.uart`), each end `device.interface`, the board the part
labelled with that device's name. It is stored in the bench's circuit (`cables: [{ id,
a, b }]`), its kind and settings its interfaces'. Its wires are the cable's as the wiring resolves them (TX crossed with
RX, an FPGA's port on its package pin through its constraints), drawn as a bundle between the two boards, its label the
kind and settings (`serial · UART · 9600 8N1`). The Circuit editor's **Cable** tool (a bench of several devices only)
makes one: a click on a board, its interface chosen in a menu, then on another board, one of that kind; Esc or another
tool cancels it. A board with no interface yet (an FPGA's, before its Properties add one; #7790): its menu lists the
interfaces its board takes (`+ UART`, `+ GPIO`, `+ SPI`, `+ I²C`, a Zynq's `+ PS UART`, a microcontroller's buses; of the
cable's kind when its other end is chosen, `core/bench-node.js` `cableAdds`), the one chosen added as its Properties add
it (`addCableInterface`, one Undo, its line in the console), then the cable goes on from it; a board that takes none of
the cable's kind: the console says why. A board's interfaces there are the bench's as it is drawn, saved or not: one that Undo took off is no
longer offered (#11102). The MCP's `edit_circuit` `cable { a, b, id }` does the same, an end naming a
board with none by its device alone and `add` the kind to give it (`uart`, `gpio`, `spi`, `i2c`, `mqtt`, `ps_uart`; none,
or one its board does not take: refused, the kinds it takes listed). The check says a cable refused (an end on
no board of the bench, no interface, two kinds, an interface on two cables, an id a cable's). In a run (Simulate,
Try it, the MCP's `simulate`), the bench's cables are the run's (`withCableLinks`, `core/bench-run.js`
systemInputs: the bench it runs, `inputs.system`): their traffic decoded, their terminals and checks a cable's; a cable
refused is left out of the run (the check says why).

**A cable's wiring** (#6657, `web/js/circuit-cable-wiring.js`; the System editor's Wiring view before, #5216): a
selected cable's Properties show what it carries (`UART · 9600 8N1`), its two ends and its **Wiring**, a table with a
row for each wire, its first end on the left. A row shows the signal (TX, SCK, MOSI, SDA, a GPIO wire's index), the pin
at each end (an FPGA's port and its package pin, `rx · J3`, the board's label of that pin as its tip; an Arduino's
`D1`; on a pin that takes 5 V, on what condition as its tip), the levels, and an arrow towards the input. A wire the check
warns of (an output on an input of a lower level, or one it may not read high) is marked
hot (`⚠`), its warning its tip. Its wires are the check's (`analyzeSystem` of `core/bench-check.js`), so the table and
the warnings cannot disagree. The MCP server's `check_drawing` says them too, a line each after the bench described
(`wiringLines`), and gives them in its data (`wires`).

**A cable's route** (#7818, `core/circuit-cables.js` setCableBend): kept in the bench's circuit as the cable's `bend`
(its middle moved by `[dx, dy]` grid steps from its own, so it follows its boards when they move), and drawn so in the
parts view, set by the MCP's `edit_circuit` `reshape { id, bend }`. In the parts view a cable cannot be edited (#8552),
so its route is not dragged there (#7818 dragged it until then). A selected cable highlights every one of its wires (a serial cable's TX and RX), each
outlined and drawn thicker, the outlines all under the wires (`web/js/circuit-draw-cables.js`).

**The bench's own circuit** (#5215, `core/bench-circuit.js`, `core/bench-sim-circuit.js`): to the engine the bench's
circuit is a device of kind `circuit` (`bench`), its parts other than the boards and instruments and its wires what lies
between the boards. It has no interfaces: its boards are the bench's devices their labels name (an Uno labelled `uno` is
the device uno), and each board pin the bench wires to something is joined to it. A microcontroller's pin (an Arduino's, an
ESP32's, a Pico's, #5898) goes both ways (the AVR's pin is an input or an output as its program says; an input with its
pull-up drives the circuit weakly); an FPGA board's pin is the port of the device's module on that package pin, its
direction the port's (an inout port is not joined yet); an FPGA board's own I/O (its LEDs, switches, buttons, display,
clocks: #8931, the circuits reference's "An FPGA board's own I/O are pins") are pins of it as its connectors' are, always
drawn, a wire on one the port there: an output's the design's; an input's its board's control's (#8971, the maintainer's
decision, 2026-12-19: the level the board sets a switch's or a button's input to, mirrored on the circuit's pin, its clock's
ticks at its period on its clock's), which the circuit reads. The scheduler runs the circuit's own simulation as a device, a
wire of 1 µs each way. The check says a board that names no device or a device of another board, an FPGA pin on no port, a
pin both a cable's and a wire's, a 5 V Arduino pin on one net with a 3.3 V FPGA input, and an FPGA's output on a net a
part's output, the supply or another FPGA output drives, a board's own input pin as an output, its control's (#8931,
#8971: `Short circuit: fpga LED1 and S2 out drive one net (a short whenever they differ)`, `Short circuit: fpga BTN0 and S1 out
drive one net (a short whenever they differ)`, as a single device's Check says it). A run says each circuit's
lamps (lit at the end, the times each lit) and a short. Its clock sources up to 50 Hz tick at their frequency, each edge an
event of the circuit. One above 50 Hz, up to 200 MHz where the bench has an FPGA (#11163, `core/bench-own-clock.js`), is the
clock of each FPGA it is wired to that has no clock of its board's: the FPGA's engine runs at its frequency, as at a board's
oscillator's, and the wire is not in the run. With another part on its net each of its edges is an event too, true and
slow, said as a warning. A source at another frequency than the design is written for (its top's `CLK_HZ`) is a warning of
Check and of the run, with the frequency to set. A bench holding boards alone
(no wire) is left out of the run (`core/circuit-cables.js` `withoutBareBenches`), and a bench is not run on its own (no
Simulate Device, its own Try it nor a row in the Simulation and Try it Properties' devices: `core/bench-alone.js`
`runnableNodes`): it runs with its boards. The bench's Try it draws it beside the boards as the Circuit editor draws it
(#5322): its LEDs lit from the run, a click on a switch or a DIP switch's lever turning it, a button held down while
pressed; the MCP's `try_it` takes its switches and buttons as controls (`S1`, a lever `DIP1:2`) and says which of its
lamps are lit. An FPGA board's own switches and buttons are those its description has as Switches or Buttons, whatever
their names (#10328: the MachXO3LF Starter Kit's DIP switch `sw_n`, the Elbert V2's `dip`): off until used, at the level the
board gives them, each a control by its name and number (`sw_n0`). Its SPI parts' clock (`spiHz`, #5384) is the bench's own setting, in its Properties (SPI clock).

**A new project starts on its bench** (#6328's third step): Multi-device's empty start is its bench alone (its circuit
`bench.circ.json`, empty: `core/bench-doc.js` `newSystemFiles`, both stores and the MCP's `new_project`). A board
placed on any project's bench (no type of project, #7925: one way to place a device; the first FPGA of a bench that held
none named by its board's folder, `basys2`: PROJECT.md) (the Circuit editor's Parts panel, the MCP's `edit_circuit` `add`) is a device of the bench
(`core/circuit-cables.js` `placeBoard`: a microcontroller's, its UARTs its interfaces, or an FPGA's; its id the part's
label when free, else its board's: `uno`, `esp32`, `fpga`…), the part labelled with it, said in the console (`uno: a
device of the bench, its Arduino Uno (A1, labelled uno)`); a part already labelled with its device, nothing. A device renamed
(its part's label, in its Properties or by the MCP's `edit_circuit` `set` of its `label`) renames its cables' ends (`core/circuit-cables.js`
`renamedInBench`, said: `bench.circ.json: its boards and cables follow uno → avr`) and its folder.

**The examples on a bench** (#6328's fourth step): the bench examples (uart-avr, spi-avr, i2c-avr, regs-avr,
uart-fpga-esp32, uart-fpga-microbit, uart-fpga-pic24, uart-fpga-pico, adc-pmod, adc-xadc, uart-zynq, gpio-zynq, regs-zynq, irq-zynq, crc-zynq, uart-two-fpga) hold their boards and instruments on
their bench (`bench.circ.json`), their cables its cables (the System document's old links' ids). `check_drawing`
describes the cables among the bench's devices.

**Old projects migrate onto their bench** (#6477, `core/bench-migrate.js` `migrateToBench`, `server/bench-migrate.js`):
New Project makes a bench and no System document, and an older project's System document is moved onto its
bench when the project opens: a version "before-migrate" kept first; each node's settings onto its board's part
(`core/bench-doc.js` `benchFromSystem`), its links the bench's cables, its name kept (the bench's `system`),
an FPGA node's interfaces on its board's pins, found through its constraints; then the document is removed. Such a project
is told by its description of before (its profile `system`) while its document is there, even when its bench holds one
device, its other nodes (a terminal, a circuit's parts) in the document only (#8043: since no profile is kept, #7925 A3,
the bench alone would read it as a lone FPGA's, its document never migrated, its files moved into the FPGA's folder). A project the
migration refuses (not trusted: it is migrated once trusted; a board no bench part draws; a bench elsewhere) keeps its
document, which opens as a text file, the console saying in one line why it is not a bench
(`web/js/bench-doc-note.js`: the migration's reason, as `core/bench-migrate.js` says it); nothing runs from it.

**A processor board's bench** (#5898, `core/processor-shield.js`): an Arduino, a Pico or an ESP32 alone on its bench
(#5756) may have one circuit around its board: the bench's own circuit, `bench.circ.json`, as any bench's (#6788: `shield/shield.circ.json` and its device `shield` before, renamed when
the project opens, its stimuli's device with it, a version kept first: `core/bench-migrate.js` `renameOldBench`), whose board part is the project's board labelled with its device's id (the board's row's Add
Bench, #6466, Create Assembly and Add Shield before, #6322; the MCP's `run_process` `add_bench`, #6590: a half
breadboard, its supply and the board below it). A new project of one board opens on its bench, its board alone on it
(`bench.circ.json`, #6494): Add Bench completes that bench, its half breadboard and supply around the board, the
board's part and its settings kept (#6539). The board stays the bench's one device: its bench has no cables and no
component view, its Design pane's top row is its Bench (#6314: the shield's circuit, the bench; the project's row, #6834),
the board alone on it too (#8555: before, the board's row was the top till Add Bench, and an Explorer 16/32's, which has
none, always), the board under it and the
board's program under the board, the board's double-click opening the bench, its part selected (#7569; its program
opened by its own row); the board's Try it
and Simulate Device, and the Simulate page's, run the board with its bench (`withShield`); another device placed on the
bench keeps it (the bench's own circuit, its parts run with the board as before, #11285), and so does that device taken off. The Explorer 16/32 has its
own buttons and display, and no part for a circuit: no shield. A real shield that plugs onto the board's headers (the
Multi-function Shield, #6321) is a part of that circuit, placed on the board: its pins are the board's header's, joined
with no wire ([circuits-reference.md](user/en/circuits-reference.md)).

**What a project's circuits may hold** (`core/mode-parts.js`; #6906, #7925: no kind of project refuses a part, the
2026-12-02 rule and #6590's step 2 replaced): the bench and its circuits (#7716: at the root, in `src/` or in the
Library) hold the boards, shields and instruments, and the cables between them; a device's own circuit (an FPGA design's
module, #6809) holds none, the Parts panel and `edit_circuit` refusing them with the same words. A second device is
placed on a bench in every build (#9159). A device taken off the bench
leaves the project what its bench then holds (format 6, #7925, the maintainer's decision), its folder and files as they
were ([PROJECT.md](PROJECT.md), its format 6).


## The bench's actions

The parts are developed together: the bench gets the project's actions, for all its devices at once and for each device
alone, as the Design pane's processes do for a module. The whole bench's are named after the bench (#6590: Pedro's
answer; their Properties dialogs and the MCP's texts too).

| Action | The whole bench | One device |
| --- | --- | --- |
| Check | **Check Bench**: the bench as a circuit and as its devices and cables (#4697) | its module's Check Syntax; its firmware read; a processor's program, each source by its editor's Check Syntax (the MCP's `check_syntax` with nothing named on a single processor board's project, #8605; on a bench of chips alone or of several devices it refuses, naming `check_drawing`) |
| Simulate | **Simulate Bench**: every device simulated together (#4701) | its **Simulate Device**; an FPGA device's test bench |
| Try it (the emulation, #7927, #8051) | **Try it** on the bench: everything on it emulated, every board drawn | the device's **Try it** on its board |
| Implement | **Implement Bench** (every FPGA device implemented), **Build All** (every device not up to date built); with no device chosen, Build builds every device (#7925, the maintainer's decision: the MCP's `run_process` synthesize, implement or bitstream with no `node` on a bench of devices each in its folder runs them on every FPGA, as `node` `*`) | Implement Design for its board; a processor's **Build** |
| Program | **Program All**: every board programmed, one after another, the explicit choice of every device; Program with no device chosen programs the one alone on the bench and asks which when there are several, never taking one on its own (#7925: the MCP's `program_board` with no `node` refuses and lists them) | its **Program Device**; the AVR over Web Serial |

Each action says its devices' results in the console, one line a device; the MCP server does the same (#2674).

### Compiling an Arduino device's firmware

An Arduino device's row in the Design pane has Implement's **Build** (Compile Firmware before #6542; #5503, `server/avr-compile.js`,
`core/avr-compile.js`). Its sketch is built by **Silinx's avr-gcc** (#5934): Arduino's own toolchain (avr-gcc 7.3.0 with
Atmel's patches, binutils 2.26, the Arduino AVR core 1.8.8 with Wire and SPI) compiled to WebAssembly, the package
`@silinx/avr-gcc` (`packages/silinx-avr-gcc`). Nothing to install: the local server, or the browser edition's page, downloads it
from npm's registry on the first build (about 11 MB), checks its SHA-512 and keeps it (`~/.silinx/avr-gcc/`, the browser's
Cache Storage). It builds a sketch as arduino-cli does with the same flags (the package's release checks every test sketch
against Arduino's native toolchain and arduino-cli, byte for byte) but for LTO, which WebAssembly has no linker plugin for
(about 4% more code). A sketch that needs another library than Wire and SPI, or another core, is built by arduino-cli: the
server uses it when config.json names it (`paths["arduino-cli"]`), its Arduino AVR core installed by the user
(`arduino-cli core install arduino:avr`). The MCP's `toolchain_info` says which.

- The sketch is the device's folder's `.ino`, C and C++ files, hand-written or generated from its drawings (#5486: their
  units and the device's sketch, made again first). Its main `.ino` is the one named as the device's firmware, else the first. It is compiled in `build/nodes/<id>/firmware/`.
- **A program set as the top that is not there** (#11753, `core/bench-layout.js` `missingProgram`: renamed or deleted outside
  Silinx, a pull) is refused by its name, never another file of the folder in its place: `ERROR: uno: its program 'other' is not in
  its folder uno/ (its firmware is uno/build/other.hex): put it back, or set another program as its top`. Its Build, Build All
  (that device failed, the others built), a run (the bench's or the device's Try it, Simulate Bench, the MCP's `simulate`: not
  started), Program (that device not programmed, the others are) and grading all say so; its earlier `.hex`, though there, is
  neither run, programmed nor written over. The program set is known by the name of the device's firmware in its folder's `build/`
  (an `.ino`, an `.asm`, a PIC24's assembly; an Arduino's `.asm` set as the top and there, a sketch beside it: the sketch is built, as below), a Python board's by its own path. One deleted in Silinx leaves the
  device with none set (docs/PROJECT.md, A program deleted). A device that never had one set
  (no firmware, `<id>/build/<id>.hex`, a `.hex` kept outside `build/`) finds its program as before: the first of its folder. A
  program in C, or a micro:bit's, is every source of the folder: its firmware's name chooses none.
- The compiler's errors and warnings go to the console as `ERROR: uno/blink.ino:12:3: …` lines, by the project's file
  and line, and the Errors and Warnings tabs' rows open the file there. gcc's notes and quoted lines are left out.
- The `.hex` is written to the device's folder: over the device's firmware when that is a `.hex`, else to
  `<id>/build/<sketch>.hex`, which becomes the device's firmware. the bench's Try it runs it on avr8js.
- **Built first** (#7787): the bench's Try it, a device's Try it, Simulate Bench and the MCP's `simulate` build a microcontroller
  device's firmware before they run it when it is not built yet, or out of date by the record of its last build
  (`build/nodes/<id>/firmware/built-from.json`, kept by the browser edition too), saying so first: `Building uno's
  firmware first (uno/blink.ino changed since its last build)`. A build that fails stops the run, its last line
  `ERROR: uno: its firmware uno/build/blink.hex did not build: the run does not start`; before it, whatever task ran it,
  the console shows the build's lines (its filter turned to them, #7946) and the Errors tab lists why: the compiler's
  errors by file and line, or a build that could not start (`ERROR: uno: <why>`). A build that fails keeps
  the record of the last good build (#7947), so its `.hex` stays that build's: out of date while a source differs from
  it, built again by the next run (and its failure said again), never run in its place. A `.hex` in the
  folder's `build/` with no record runs as it is, and Build All builds it again.
  **A firmware made outside Silinx, with source beside it** (#10453, `core/bench-plan.js` `isGivenFirmware`: an `.elf`, or a
  `.hex` outside the device's folder's `build/` that the record of its last build does not name as made by it) is never written
  over, whatever the board. The plan says it `given (its .hex uno/mine.hex, made outside Silinx)`; Build All, Program, Try it
  and Simulate take it as it is. The device's own Build (`core/device-program-build.js` `buildTarget`) makes the `.hex` of the folder's `build/`,
  makes it the device's Firmware and says so (`uno: its firmware is now uno/build/blink.hex; uno/mine.hex, made outside Silinx, is
  left as it is`); the other is run again by choosing it in Properties. A `.hex` outside `build/` that the record names is
  Silinx's own, written again; so is one not there yet, made where the Firmware says. One of a project from before the records counts
  as made outside Silinx. The page, the local server and the MCP do the same. Every microcontroller Silinx builds is
  built so: an Arduino's, an MSP430's, an STM32's (on the local server by clang-arm in WebAssembly when the computer has
  no arm-none-eabi-gcc or the project is not trusted), a PIC24's assembly, and a PIC24's C where XC16 is (by Silinx's XC16,
  in WebAssembly, for a project that is not trusted too, as msp430-elf-gcc and clang-arm; Microchip's XC16, a program of
  the computer's, for a trusted one only, #7898). Program and
  Program All build first too. A new project's starter ships no `.hex`: its firmware is `<id>/build/<name>.hex`, built
  from its program (the device's folder's `build/`, which git ignores, as the `build/` of every project). The Explorer
  16/32's starter (#7896) is a `main.c` that blinks its LED D3 (RA0) every half second (`<libpic30.h>`'s `__delay_ms` at
  the Fcy the part starts with, 2 MHz; 3.685 MHz with the dsPIC33's module), built by Silinx's XC16 with no warning.
  The examples ship none either: an Arduino's, an MSP430's, an STM32's, a PIC24's, a dsPIC33's and a PIC32's are built from their sources when
  they first run (a PIC24's assembly by silinx-pic24's assembler, an STM32's C by clang-arm where the computer has no
  arm-none-eabi-gcc, downloaded by the local server on its first use, #7817, in both editions). A PIC24's or a dsPIC33's C is built by Silinx's XC16
  (#7813), on the local server and in the browser edition alike, its package downloaded by its first build.
- The MCP's `run_process` does the same, with process `firmware` and the device's id (`*`: every device whose
  program is compiled).
- A project not trusted (imported, cloned, made by an assistant through the MCP server) is built by Silinx's own tools,
  which run in their sandbox: its assemblers, its PIC16 C compiler and its compilers in WebAssembly (avr-gcc, XC16, clang-arm, msp430-elf-gcc).
  A compiler of the computer (arduino-cli named in config.json, Microchip's XC16, arm-none-eabi-gcc) runs on the
  project's text once it is trusted, as ISE does: before, the Build is refused, saying so (`ERROR: uno:
  project 'x' was made through the MCP server (by an assistant): arduino-cli runs only once you trust it …`, its Trust
  Project button). The device's Build, Build All, the MCP's `run_process` (`firmware`, `build`) and a C function's Try it
  (the code editor's, the MCP's `try_it` `routine`: an Arduino's by Silinx's avr-gcc, an untrusted project's too; a PIC24's
  refused only for Microchip's XC16 of the computer) alike (#7946, #9167).
- An **assembly program** (#5933: the device's folder has an `.asm` and no `.ino`) is assembled by Silinx's own AVR
  assembler (`core/avr-asm.js`), with no arduino-cli, on the server and in the browser edition alike. Its syntax is
  avrasm2's (avra's): the names of the board's chip built in, the ATmega328P's, the ATmega2560's or the ATmega32U4's (`PORTB`, `UDRE0`, `INT0addr`, `RAMEND`, `XL`…`ZH`, as
  `.include "m328Pdef.inc"`, `"m2560def.inc"` or `"m32u4def.inc"` gives them), every instruction of that chip (`elpm`, `eicall` and `eijmp` the
  ATmega2560's alone), `.equ .set .def .org .cseg .dseg .eseg .db
  .dw .byte`, and expressions with `low()`, `high()` and C's operators. Its errors and warnings are by file and line
  (`ERROR: uno/hello.asm:2: no instruction frob`); a label defined twice is refused, naming both lines; the manual's
  undefined combinations (`ld r26, X+`) are warnings. Macros and conditional assembly are not supported yet.
- The browser edition builds both in the page: an `.asm` by the assembler, a sketch by Silinx's avr-gcc in a Web Worker of
  its own (`web/js/avr-gcc-worker.js`).
- **The code editor's completion in an assembly** (`core/editor-vocab.js`, #6488, #6572) puts first, where an instruction
  takes a register's address, the registers it takes there: an AVR's `in` and `out` the I/O registers, `sbi`, `cbi`,
  `sbic` and `sbis` the ones up to 0x1f, `lds` and `sts` every one; a PIC24's file register operand (`mov`, `bset`,
  `clr`…) the SFRs. At any other operand (a bit's place, after `#`) the words come by their match alone.
- Not compiled to a firmware: a MicroPython device's program, which its Build checks by MicroPython's compiler (below).

### Compiling a PIC24 device's firmware

A PIC24 device's row (the Explorer 16/32's PIC24FJ1024GB610) has **Build** too. A device whose folder holds
assembly alone (`.s` or `.asm`, no C) is built by **silinx-pic24's own assembler** (#5932, `core/pic24-asm-device.js`), with no
XC16, on the local server and in the browser edition alike: xc16-as's syntax (`.include "p24FJ1024GB610.inc"`, `.global
__reset`, `config __FWDT, FWDTEN_OFF`, the registers and bits by name, XC16's own), linked as XC16's linker places it with the
device's linker script (#7895): the reset vector, the vector table (0x004 to 0x0FE), then from 0x100 the jump table of the
labels `handle()` names, the linker's `__DefaultInterrupt` (BREAK, RESET) unless the program has its own `.global` one, and
the code; the data sections near ones first, then the largest first; the configuration words. The linker's `__SP_init` (the
stack's start, the first address after the data sections, so it moves as they grow) and `__SPLIM_init` (its limit, 16 bytes
below 0x8000) are known by name (#10685), and a program whose data leaves the stack less than 32 bytes is refused, as XC16's
linker refuses it. New Source's Assembly sets the stack by these two names and turns the watchdog off. Its words are XC16's, word
for word (`.org` an offset from the code's start, `.align`'s fill NOPs, `tblpage()` of a label, `clr WREG`), and it refuses
what xc16-as refuses after a REPEAT, and an operand more than an instruction's form takes (`cp w1, w2, w3`: `one operand too
many, its form takes 2 (xc16-as refuses it)`, #8401), never ignoring it, and a suffix a mnemonic or its form does not take,
as xc16-as reads them (#8744): its mnemonic ends at a space or a comma (`add.b, w1, w2, w3`, `push.s,`; a comma after a space,
or a second one, refused: ``rest of line ignored; first ignored character is `,'``), a suffix the mnemonic does not take is
xc16-as's `Invalid mnemonic: 'add.q'` (none but .B or .W, except as XC16 has it: DAW .B only, DIV .S, .U, .SW, .SD, .UW or .UD
only, SE and ZE .W, BSW .C or .Z, BTST and BTSTS .B, .W, .C or .Z, MOV .B, .W or .D, PUSH and POP .W, .D or .S, MUL .B, .W, .SS,
.SU, .US or .UU, the flow's and the others with no operand size none), and one its form does not (BTST.B Ws, BTSC.B Ws,
PUSH.W f, MOV.D with an odd register) refused too. A byte's literal (MOV.B's, ADD.B's and the other arithmetic and logic
ones', RETLW.B's) is -128 to 255, a negative one its byte, a symbol's value checked as XC16's linker checks it (a `.bss` label's
address refused, #8910); a bit instruction's file register may be odd, with .B or without, its bit then the word's high byte's
(`bset 0x801, #3` is `bset.b 0x801, #3`; a bit from 8 to 15 is the word's, #8911). XC16 checks it nightly on every example (#5936). Its errors and warnings are by file and line; a program that
leaves the watchdog on is warned. Several assembly files: the one named as the device's firmware is built (the assembler builds
one file). A device with C goes to XC16 (#5482,
`server/xc16-compile.js`, `core/xc16-compile.js`): [MPLAB XC16](https://www.microchip.com/xc16) compiles and links the
device's folder's C (`.c`, `.h`) and assembly (`.s`, `.S`; MPASM's `.asm` is not XC16's) to an ELF, then `xc16-bin2hex`
writes its `.hex`. That XC16 is Silinx's own, the default, or Microchip's:

- **Silinx's XC16** (#7813, `server/xc16-open.js`, `core/xc16-open-build.js`): Microchip's XC16 v2.10 built from its GPL
  source to WebAssembly, the package `@silinx/xc16` (#7812), with Silinx's runtime (its crt0, linker script, device
  header, `<libpic30.h>`'s delays, `#pragma config`'s table) and picolibc, no Microchip library. Its version is pinned
  (`core/xc16-pin.js`), never shipped nor a dependency: its tarball (4 MB) is downloaded from npm's registry by the first
  build, its SHA-512 checked, and kept (the local server's in `~/.silinx/xc16/`, the browser's in Cache Storage), as
  Silinx's avr-gcc is. The local server and the MCP run it in their process; the browser edition runs it in a Web
  Worker of its own (`web/js/xc16-worker.js`), its C built in the page, its lines those of the local server's (but its
  build folder, which the page has none of). Its steps are xc16-gcc's for the same command (each unit compiled in its
  order at `-O1` with `-g` and `-Wall`, linked with the runtime, `xc16-bin2hex`'s `.hex`), its messages XC16's own, its
  `.hex` the one Microchip's XC16 builds on the same runtime (the package's oracles), its code XC16 2.10's (Try it's
  cycles the same). The console's first line names it: `by Silinx's XC16 v2.10 (Microchip's XC16 in WebAssembly,
  @silinx/xc16 <version>)`. A program for Microchip's own runtime (its `.inc` in an assembly program, its libraries'
  functions) is Microchip's XC16's. When its tarball is not kept and cannot be downloaded (offline, or the version not
  published), Build fails with an ERROR line in the console that says so (`could not be downloaded from <url> (HTTP
  404)`), nothing built; the next build tries again.
- **Microchip's XC16** is proprietary, installed by the user and never shipped, as ISE is. It is found in one of two
places, as ISE's ways (`detectXc16`; the MCP's `toolchain_info` says which one is used and why the other is not):

- **this computer's**: config.json's `paths.xc16` (its `bin` folder), the PATH, `/Applications/microchip/xc16/<version>/bin`
  (macOS's installer) or `/opt/microchip/xc16/<version>/bin` (Linux's), the newest; its `support/PIC24F/gld/` linker
  script needed;
- **the ISE machine's**: the Docker image `silinx/xc16:2.10` (config.json's `xc16.image`; its tag XC16's version), built there from Microchip's Linux
  installer, reached over ssh as ISE's image is (`ssh.host`; the device's build folder sent to `ssh.remoteDir`, its
  `out/` brought back, the remote folder removed).

Silinx's XC16 builds unless config.json's `xc16.mode` asks for Microchip's (#7813): `local` this computer's, `ssh` the
ISE machine's, `docker` the image in this computer's own Docker (the ISE runner's nightly tests, #6019: its build folder
at `/work`, no ssh); without a mode, or with another one, Silinx's (this computer's XC16 and the ISE machine's not looked
for). The MCP's `toolchain_info` says `built in (#7813)` for Silinx's. The tests of the real compilers run on this
computer's XC16 when it has one (`xc16.mode` `local`), and on Silinx's XC16 with `SILINX_TEST_COMPILERS=silinx` (but
those of Microchip's own `.inc` and `.gld`); those of a new source's program and of the server's build
(`test/xc16-starters.test.js`, `test/xc16-compile-server.test.js`) on Silinx's XC16 when no other is asked for, so
they run everywhere.

- The commands are the XC16 C Compiler User's Guide's: `xc16-gcc -mcpu=24FJ1024GB610 -omf=elf -O1 -Wall -o out/<id>.elf
  <sources> -T <install>/support/PIC24F/gld/p24FJ1024GB610.gld -Wl,--heap=512,-Map=out/<id>.map` (the command line
  always names the linker script; a heap, which the C library's `printf` needs), then `xc16-bin2hex out/<id>.elf -a
  -omf=elf`, in `build/nodes/<id>/firmware/` (the sources copied into its `src/`). A dsPIC33EP512MU810's are the same with
  `-mcpu=33EP512MU810` and `support/dsPIC33E/gld/p33EP512MU810.gld` (#11044). An XC16 installed on this computer is
  taken with either device's support; the build refuses a device whose linker script it lacks (#11823).
- **The free licence**: XC16's free licence optimises at `-O0`, `-O1` and `-O2` (`-O3`, `-Os` and `-mpa` are PRO's);
  Silinx compiles at `-O1`, and the console's first line says so.
- gcc's, the assembler's (`file:line: Error:`) and the linker's (`Link Error:`) errors and warnings go to the console
  as `ERROR: pic/main.c:12:3: …` lines, by the project's file and line, as an Arduino's.
- **The JTAG port** (#6027, `jtagWarning`): a `.hex` whose FICD leaves JTAGEN on (erased: XC16's default with no
  `#pragma config JTAGEN = OFF`) while a source uses port A (`TRISA`, `LATA`, `PORTA`, `ODCA`, their bits) is warned
  of: RA0, RA1, RA4 and RA5, the LEDs D3, D4, D7 and D8, are then the JTAG port's, not the program's. The emulator
  drives none of them, as the board does, and says so once a pin.
- The `.hex` is written where the device's firmware says when Silinx makes it, else (none, or one made outside Silinx, #10453) to
  `<id>/build/<id>.hex`, which becomes the device's firmware; the bench's Try it runs it on silinx-pic24. The build plan's XC16 step is the same (Build All).
- The MCP's `run_process` process `firmware` with the device's id; the browser edition builds a device's C by Silinx's XC16
  in the page (#7813), as it assembles its assembly.
- **A drawing's C** (#5552, `core/reactive-c-pic24.js`): a state diagram, an ASM chart, a Petri net or a truth table in
  the device's folder is a unit of its program, as an Arduino's is (the synchronous reactive model's generator,
  `core/reactive-c.js`), on the PIC24's port registers instead of the Arduino API: each pin's `ANSx` bit cleared (a
  digital pin), `TRISx` its direction, its inputs read from `PORTx` and its outputs written to `LATx`, once a tick. Its
  pins are the device's GPIO interfaces named as its ports; else its inputs go on the buttons (S3 RD6, S4 RD13, S6 RD7,
  S5 RA7: a press reads 0), its outputs on the LEDs (D3–D10, RA0–RA7), then on the pins the board leaves free (not its
  USB-UART's, LCD's, EEPROM's, crystals' or PICkit's; a port given one of them is warned of). The device's program,
  `<id>/main.c`, made from its drawings as an Arduino's `.ino` is, calls each unit's `<module>_init()`, then its
  `<module>_tick()` at every tick: Timer1 counts Fcy / 8 (Fcy 2 MHz, the FRC through its divider at reset, as XC16
  leaves the configuration words), its flag T1IF every 10 ms; the watchdog, on in the erased configuration, is
  cleared meanwhile; the JTAG port, on in the erased configuration and on four of the LEDs (RA0, RA1, RA4, RA5), is
  turned off (`#pragma config JTAGEN = OFF`, #6027). A hand-written C file with a `main()` in the folder is the device's program instead. XC16 compiles C:
  a PIC24 device's language is C, not C++. The tests check the C against the model tick by tick: this computer's C
  compiler with a stand-in `<xc.h>`, and XC16's `.hex` on silinx-pic24 when XC16 is there.
  The ISE runner's nightly (`ise.yml`, #6019) runs the tests of the real compilers on its images
  (`SILINX_TEST_COMPILERS=docker`, `test/compilers-lib.mjs`): these, the starter's link, and every Zynq and PIC24
  example's program with no warning, XC16's `.hex` of each PIC24 example run on silinx-pic24 as Silinx's XC16's; an image missing
  fails them.

### Compiling a Zynq board's PS program

A Zynq board's processing system (#4686: an FPGA device of the bench on the Zybo Z7, the Arty Z7, the PYNQ-Z1, the PYNQ-Z2 or the Cora Z7, alone or with others)
has its program compiled by **Compile PS Program** (#4687: the MCP's `run_process` `ps`, with the device's id on a
bench of several devices and none for a lone Zynq; `server/zynq-ps-compile.js`, `core/zynq-ps-compile.js`). In the interface it is a
process of the Design pane's PS row, of a Zynq device's row and of its `ps/` files (`web/js/zynq-ps-ui.js`),
its run in the console. The browser edition compiles it too, with clang (below). The local server's compiler is
[the Arm GNU Toolchain](https://developer.arm.com/downloads/-/arm-gnu-toolchain-downloads)'s `arm-none-eabi-gcc`, installed by
the user (Silinx installs nothing): config.json's `paths['arm-none-eabi-gcc']`, the PATH, Homebrew's folders, or Arm's macOS
installer's `/Applications/ArmGNUToolchain/<version>/arm-none-eabi/bin`. Or, as XC16's (#5482), the Docker image
`silinx/arm-none-eabi:12.2` on the ISE machine (config.json's `armGcc.image`; built there from Debian bookworm's
`gcc-arm-none-eabi` and `libnewlib-arm-none-eabi`, never shipped), reached over ssh: the build folder sent to
`ssh.remoteDir`, its `build.sh` run in the image, its `out/` brought back, the remote folder removed. config.json's
`armGcc.mode` (`local` or `ssh`) chooses one; without it, this computer's when it has one; `docker`, as XC16's, the image in
this computer's own Docker. The MCP's `toolchain_info` says which one is used and why the other is not. The browser edition compiles it in the page by clang and lld in
WebAssembly (#5904, `core/zynq-ps-clang.js`, `web/js/api-local-ps.js`, `web/js/clang-browser.js`: `@silinx/clang-arm`), the same sources,
startup code, linker script and options, its messages the console's lines as gcc's.

- The program: the C (`.c`, `.h`) and assembly (`.s`, `.S`) of the device's `ps/` (a lone Zynq's too, in its folder,
  #7200; a project of before not moved yet, its root's), copied into its build folder (`build/nodes/<id>/ps/`) and linked
  there to `out/<id>.elf`. Beside it, `built-from.json` records what it was compiled from (#4690: each file of the `ps/` it
  took, with its hash), in the local server and in the browser edition alike: a run of the compiled program checks it (below).
- Bare metal on CPU 0, in the on-chip memory (or the DDR, when the device asks for it: "The PS's DDR", below): Silinx's startup code (the vectors at 0, the Supervisor mode with
  the interrupts off, the stack, the `.bss` zeroed, `main` called; a handler of the IRQ when its register map has an interrupt, #4692) and linker script (the OCM's low 192 KB,
  0x00000000–0x0002FFFF, where the boot ROM leaves it after a reset; its 16 KB stack at the top), unless `ps/` has its own
  `startup.S` (or `crt0.S`) or a `.ld`.
- The options: `-mcpu=cortex-a9 -marm -mfloat-abi=soft -mno-unaligned-access -O2 -g -Wall -ffreestanding -nostartfiles
  --specs=nosys.specs` (no floating-point unit: the startup does not turn the VFP on; no unaligned access for a packed
  structure's fields: with the MMU off, as the startup leaves it, the architecture allows none; newlib's stubs, no operating
  system).
- Its ELF is checked: an ARM executable, its segments and its entry in its memory (the OCM, or the DDR). Loading it over JTAG and the PS's UART in
  the console are below.
- Its errors and warnings are the job's ERROR and WARNING lines, by the project's file and line; its memory overflowed is said
  as such.

- With the ELF, its **boot image** (#4692, `core/zynq-ps-boot.js`): `out/BOOT.bin`, which a Zynq board starts at power-on from the
  root of a microSD card's first partition (FAT), its boot jumper on SD. On the SD card only: the QSPI flash is not
  written. Silinx makes it itself, with no bootgen and no first-stage loader of Xilinx's: the chip's boot ROM's header
  (UG585, "BootROM Header"), the program, and a first stage of Silinx's that does what the JTAG load below does, in the same
  order: ps7_init, for a program in the DDR its set-up, its test and the program's copy, then the jump to its entry. A step
  that fails (a PLL, the DDR's training, a word read wrong) leaves the CPU in the first stage, with nothing said. The boot
  ROM loads 192 KB at most, so a program whose bytes do not fit there with the first stage has no boot image: the job says so and
  still ends well.
  The image also **configures the PL** (`core/zynq-ps-boot-pl.js`), before the DDR and the program, with the device's bitstream when it is **up
  to date**: by the bench's build plan (below), or, for a Zynq alone on its bench, by the record of its own last build,
  `build/built-from.json` (`core/lone-build-record.js`: written by a run from the synthesis on that ends well, its sources' hashes
  taken as it starts, and taken away by the next one, with the `BOOT.bin` of before; a run from a later step leaves it). The
  bitstream is packed (its runs of zero words counted, the zero bytes of the others left out) and takes its part of the 192 KB:
  14 KB for micro80-fpga on the XC7Z010 (151 LUTs), 74 KB for seven of it (1,078), 145 KB for fourteen (2,160), 106 KB for 2,070 LUTs of
  random logic; so a design of some 2,500 LUTs fits beside a small program, 14 % of the XC7Z010, 5 % of the XC7Z020.
  It is left out, the image made without it, when there is none yet, when a source changed since, when it is another device's (its ID
  code), encrypted or cut short, or when it does not fit. A program that uses the PL (a register map, a function in the PL,
  EMIO lines) then has a **warning** that says why and what to do (`run Generate Programming File, then Compile PS Program`);
  a device with only a module of its own has it said in the line. Generate Programming File makes no `BOOT.bin`: it is
  Compile PS Program's.
  The first stage holds the PL apart while it is configured (its resets asserted, the level shifters from the PS to the PL
  only), sends it the bitstream 4 KB at a time through the PCAP, by the device configuration's DMA, waits for DONE with no error, then
  opens the level shifters and releases the resets, as UG585's sequence and ps7_init's post-configuration. A PL that is not ready
  or not done leaves the CPU in the first stage, the program not started. In the device configuration it writes the PCAP's selection, the
  PL's PROG_B, the interrupt flags, the DMA's four registers and the loopback alone: never the AES's, the security's, the
  debug's or the lock's bits (a test reads every write). Encrypted bitstreams are not supported.
  A header the ROM refuses stops the chip with JTAG still open, until a reset; the ROM does not check the image's own bytes.
  The first stage writes registers, the on-chip memory, the DDR and the PL alone, nothing that outlasts the power: not the QSPI flash, not the eFUSEs.
  The header's fields are UG585's, compared with AMD's UG1283 and with an independent tool's (zynq-mkbootimage, BSD-2-Clause, no code taken).
  The local server leaves the file in the project's build folder (the MCP's `run_process` ps the same); the browser edition
  has a process, Download BOOT.bin, for it, refused when the last compile is of another device that had the name (#11362), as Run PS
  Program is in the local server. The tests boot it on the Cortex-A9 emulator, with a simulated board and a simulated PL, as UG585 describes the
  boot ROM and the PCAP; no board has.

### A Zynq board's programmable logic from PYNQ's Python

**Write PYNQ Overlay** (#9247: a process of the Design pane's PS row, of a Zynq device's row and of its `ps/` files; the MCP's
`run_process` `pynq`; `core/pynq-overlay.js`, `core/pynq-files.js`) writes what [PYNQ](https://github.com/Xilinx/PYNQ), the Python of
a Zynq board's Linux, needs to use the device's PL in place of a bare-metal program: four files named by its PS–PL register map,
`<map>`, in the build folder's `nodes/<id>/pynq/`, which each run writes anew (the browser edition downloads them too, `<map>_pynq.zip`):

- `<map>.bit`, the device's bitstream as it was built, taken only when it is up to date and this device's;
- `<map>.hwh`, the least that PYNQ's `Overlay` reads: the PS with its PL clocks, and the map's AXI4-Lite slave, its window and registers;
- `<map>_pynq.py`, the map's driver: `load()` configures the PL and sets FCLK0 to the device's frequency
  (`load(download=False)` leaves both as they are), and each register has `read_<register>()` and
  `write_<register>(value)`, those its access allows, a value wider than the register refused;
- `<map>.ipynb`, a starter notebook: it loads the overlay, prints the registers read and writes one.

PYNQ divides the IO PLL as its Linux left it, so the `.hwh`'s divisors are those of the fastest PLL (1600 MHz): the PL never
starts faster than it was built for, and `load()` then sets the frequency. A device with no register map, a map not on AXI4-Lite or
in error, and a bitstream missing, out of date or another device's are refused, nothing written. A program's function in the PL,
its EMIO lines and its register map's interrupt are in the bitstream but not described to PYNQ, which the run says: Python reads and
writes the registers, and is not interrupted. The `.hwh` is made from what the sources of PYNQ 2.7 and 3.0
read; the tests run the driver and the notebook in Python on a stand-in that reads the files the same way. PYNQ
2.7.0's and 3.0.1's own code (3.0.1's with `pynqmetadata` 0.1.2, 0.2.0 and 0.3.0), tried by hand and not in the tests, gives the design's slave, window,
registers and PL clocks, and runs the driver and the notebook with an array in place of the board. `pynqmetadata` 0.1.2 takes as the PS
only the module with `IS_PL="FALSE"`, 0.2.0 and 0.3.0 the one whose `MODTYPE` is the PS's: the `.hwh` has both. No board has run them.

### Loading a Zynq board's PS program over JTAG

A PS program's ELF is loaded into the on-chip memory and started over the board's JTAG (#4687, part 3:
`core/arm-dap.js`, `core/zynq-ps-load.js`), through the Zynq's ARM DAP, the device of the chain beside the PL's TAP:

- CPU 0 is halted through the APB-AP's debug registers (DBGLAR and the OS lock opened, halting debug on), its MMU and
  caches turned off, the instruction cache and the branch predictor invalidated;
- Silinx's ps7_init (`core/zynq-ps7.js`: the MIO, the PLLs, the clocks) is run through the AHB-AP, its PLLs' locks polled;
- when the PL is configured (its DONE, a flag of the DevC's INT_STS that stays set after the PL is cleared: a 1 is written to it alone, which clears
  it unless the PL is configured now, then it is read, #10825), ps7_init's post-configuration (#10758):
  the PS-PL level shifters enabled (LVL_SHFTR_EN), the PL's resets released (FPGA_RST_CTRL), as both are off from the
  reset. On a PL that is not configured they stay as they are and the program still starts: the console says so, as a
  warning when the program uses the PL (its register map, its function in the PL, its EMIO lines). Either order works: the
  PL then the program, or the program, then the PL and Run PS Program again, which the console's line asks for (configuring
  the PL alone enables nothing). Not seen on a board;
- the ELF's segments are written to the OCM 1 KB at a time (the MEM-AP's address wraps there) and read back;
- CPU 0 is started at the entry, in the Supervisor mode with its interrupts off (CPSR 0x1D3).

The writes are bounded twice. The plan (`psLoadPlan`) is checked whole before the first JTAG transaction: every ps7_init
write must be a register of the SLCR, every one of the post-configuration one of its four (the SLCR's lock and unlock,
LVL_SHFTR_EN, FPGA_RST_CTRL), the write that clears DONE's flag that one value, every segment 4-aligned in the OCM's low 192 KB, the entry there. Every write the
DAP makes then goes through the plan's guard, which refuses any other address: on the AHB-AP only ps7_init's registers
(its post-configuration's too), INT_STS with that one value and the OCM, on the APB-AP only CPU 0's debug registers. A WAIT is retried with more idle clocks, a FAULT clears its
sticky error and is said. The tests run it on a simulated Zybo Z7 chain (`test/fixtures/zynq-dap-sim.js`).

**The PS's clocks** are its board's (core/boards-vivado.js `ps`) unless the device sets its own, `psClocks: { cpu,
fclk0 }` in Hz (#5896, `core/zynq-ps-clocks.js`; a lone Zynq's the same, on its bench part since format 5). They are set in the device's
Properties (CPU clock and FCLK0, in MHz) or through the MCP's `edit_circuit` (`set` of its part's `psClocks`). The PLLs stay the
board's, so the CPU's clock is the ARM PLL divided by 1 to 63, at most the -1 speed grade's 667 MHz, and FCLK0 is the IO
PLL divided by two divisors of 1 to 63. A frequency within 100 ppm of one they make is that one (142.857 MHz: 1000 / 7);
another is refused with the nearest ones. ps7_init, the description and Run PS Program use the device's clocks. The tests
check them against Vivado's ps7_init of the ZedBoard, the MicroZed and the ZC702 / ZC706 (IO PLL 1000 MHz, as the Zybo
Z7's): the same frequencies, the same divisors' product. Vivado's pair differs by version (those N x 1, the Zybo Z7's 2018
preset 5 x 4, Silinx's rule). A PL design that takes FCLK0 as its clock is for later.

**The PS's DDR** (#4692) is opt-in: a PS program runs in the on-chip memory unless its device asks for the DDR, `psMem:
'ddr'`, set in the device's Properties (PS program's memory, shown for a board whose DDR is described) or through the MCP's
`edit_circuit` (`psMem`; `''` removes it). A board describes its DDR as `ps.ddr`: the Arty Z7, the Cora Z7 and
the PYNQ-Z2, 512 MB on 16 bits at 525 MHz, by their makers' board files; the Zybo Z7's DDR3L later; the PYNQ-Z1's not, its
memory's datasheet not read. On another board the setting is refused, with that reason. With it (`core/zynq-ps-memory.js`):

- the program is linked from 0x00100000, where every master sees the DDR, to the DDR's end; the startup code gives CPU 0 its
  vectors' address (VBAR), as address 0 is still the on-chip memory's. The compiled program's record says which memory it
  is for: run in the other, it is refused, compile it again;
- the load, after ps7_init, sets the DDR up (`ddrInit`, `core/zynq-ps-ddr.js`: writes of the SLCR's and the DDR controller's
  registers), waits for its I/Os' calibration and its training, then tries it (`ddrTest`): each data bit alone, and a word at
  each address bit, all written before the first is read back. A training that does not end, or a word that reads wrong
  (with its byte lane, in Silinx's own loader), is said, and the program is neither written nor started. The guard then lets writes into the
  DDR and those registers, not into the on-chip memory;
- Simulate and Try it, by either engine, have the DDR's bytes, 0 where nothing was written (on the board, anything), not its
  controller nor its times.

Its values:

- Every value is worked out from AMD's manual, UG585, and the memory's datasheet (Micron's, the 1066 grade's times, CL 7,
  which the boards' -125 parts are compatible with); none is copied from a ps7_init under the GPL.
- Seven are not, Xilinx's for DDR3, from its embeddedsw (MIT; the files and the commit in the code and in NOTICE), as the
  manual gives no rule for them: the I/Os' four drive strengths (`DDRIOB_DRIVE_SLEW_*`), and of the PHY (`PHY_FIELDS`) the
  read's write-enable delay (8), its own termination while idle and writing (3) and how much the DLL's lock may vary (15).
  No other value comes from its files.
- The board's figures (the memory, the clock, the traces' delays) are Digilent's board files'.
- The write termination, 60 ohm, is a choice among the manual's 120, 60 and 40.
- It was not tried on a board, nor compared with Vivado's output for these boards; the tests check each field against a value
  worked out by hand.

**The PS's UART** is the device's interface `{ name: 'PS_UART1', kind: 'uart', ps: true, baud: 115200, frame: '8N1' }`
(the Zybo Z7's UART1; the Arty Z7's, the PYNQ boards' and the Cora Z7's `PS_UART0`): no ports of the module, its pins its board's MIO (48 and 49 on the Zybo
Z7), which reach the board's USB serial port only. It is added by **+ PS UART** in the board part's
Properties, or by the MCP's `edit_circuit` (`interface` `add` with `ps`); one a device. It cables to a serial terminal
only (to another device's UART: refused), with no wires. Simulate and Try it run the PS's program (#4689, below), its
UART's frames on that cable; a device with no PS program leaves the cable out, which the check says. On the board, the
terminal's Real Board reaches it (#4687, part 4).

**The PS's program simulated** (#4689, part 5 of #4688; its first part, `core/zynq-ps-sim.js`). The program's C is run
by Silinx's C interpreter in its program mode (`core/c-interp.js`, `program: true`): no HLS checks, no top, and an
integer cast to a pointer, `*(volatile uint32_t *)0xE0001000`, a memory-mapped register whose reads and writes go to
the PS's model. It is behavioural and says so: no ARM instruction is emulated, and each step of the interpreter is one
clock of the Cortex-A9 (1.5 ns at 666.7 MHz). The PS is as Silinx's ps7_init sets it up. The model has:
- its UART: a byte written to the FIFO is sent at the baud BRGR and BDIV make (10 bits a byte, 8N1), each with its
  time; SR says TXFULL while 64 bytes wait and TXEMPTY once all are sent;
- GPIO bank 0 (MIO 0–31): DATA_0, the masked writes, DIRM_0 and OEN_0; an output pin's changes, each with its time;
- GPIO banks 2 and 3 (#9245), the 64 lines over EMIO to the PL (bank 2 lines 0–31, bank 3 lines 32–63): DATA, DATA_RO, the
  masked writes, DIRM and OEN, 0 at reset, at the addresses of UG585's register pages. As UG585's EMIO Signals says, an output
  is its DATA whatever its OEN is, its enable (EMIOGPIOTN) is DIRM and OEN, and DATA_RO reads the PL's inputs, never the
  outputs. DATA reads what was written, as UG585 says of banks 0 and 1 (GPIO Control of Device Pins), whose registers it says
  these share. The sources differ on the inputs: Xilinx's bare-metal driver (XGpioPs) reads DATA_RO, Linux's reads DATA
  on the Zynq, saying DATA_RO could not be read; not checked on a board (#5985). With the device's EMIO lines (its `psEmio`), the bench's
  run joins them to its board's pins, below; a line on no pin reads 0;
- M_AXI_GP0's window, 0x40000000 to 0x7FFFFFFF: the PL's registers.

Any other address stops the run, and the address is said.

The device can run its compiled program instead, instruction by instruction (#4690, below): the engine's core is
`packages/silinx-cortexa` (MIT). It has the A32 and the Thumb (Thumb-2) instructions of ARMv7-A but the floating-point
and NEON ones, the modes, the exceptions and the interrupts. An instruction it does not have, or a use the architecture
calls UNPREDICTABLE, stops the run, named with its address. It takes one clock per instruction, assumed, and it models no
cache and no MMU (an unaligned access is an alignment fault).
`core/zynq-ps-arm.js` runs a PS program's ELF on it, with the registers of the same model the C interpreter's run has, in
the on-chip memory as after a reset: 192 KB at 0 and its last 64 KB at 0xFFFF0000. An access to an address with no register
ends the run, named with its instruction. So does a byte or a halfword written to a register other than the UART's FIFO;
one read is taken from its word. An exception is said and goes to the program's vector. The memory starts at 0, where the
chip's holds anything.

In **Simulate and Try it** (#4689, part 5b; `core/bench-sim-zynq.js`), a Zynq FPGA device with a PS program has its PS
as a device of the run of its own, `<id>_ps` (the plan's `ps`, `core/bench-build.js`). The interpreter cannot stop
between two steps and go on later, so the program runs in a Worker of its own (`core/zynq-ps-engine.js`; the page's
`web/js/zynq-ps-worker.js`, Device's `server/zynq-ps-worker.js`). It runs up to 100 µs ahead of the
scheduler (#10198), waiting for it at a read of the PL (a register, an EMIO input): once in each of the scheduler's windows for an
input's line or an `ro` register, whose value changes only between two (#10589), at each read for the others. What it did ahead is taken in the
scheduler's own windows: the run, its times and its messages are those of one in lockstep. A `for` or a `while` that only
counts one variable, a delay, is passed many turns at a time (#10589, `core/c-interp-count.js`), the variable and the time
left as those turns would leave them. So is one that waits (`core/c-interp-wait.js`): it touches registers at constant
addresses alone, a turn of it left them as they were, and what it read holds its value. It works through the
ESP32's shared buffer (`core/esp32-link.js`), so the run is deterministic, and needs the page cross-origin isolated, as
an ESP32 does. The device's pins are:
- `tx`: its UART's frames, 8N1 at the baud the program sets, on the PS UART's cable to its terminal;
- `rx`: nothing received;
- its board's PS LEDs on the MIO (the Zybo Z7's `LD4`).

The program's end is said: returned (info), or an error that stops the device.

**What simulates the PS's program** (#4690) is the device's `psEngine`: none, its C by the interpreter (the default), or
`arm`, its compiled ARM code. It is set in the device's Properties (PS program simulated as) or through the MCP's
`edit_circuit` (`psEngine`; `''` removes it). It changes Simulate and Try it only, never the board's program. With `arm`:
- the run takes the ELF Compile PS Program made (`build/nodes/<id>/ps/out/<id>.elf`), all the C and assembly of the `ps/`
  folder, with its startup code and linker script. Compile PS Program writes what it compiled beside it
  (`built-from.json`, each source's hash). With no ELF, no record, or a source changed, added or removed since, the run
  does not start and says which: an old program is never run in place of the one shown. It does not compile by itself;
- the pins, the PS–PL registers, the function in the PL (its driver compiled with the program) and the EMIO lines are the interpreter's (`PsNode` in `core/bench-sim-zynq.js`;
  the engine's device `core/bench-sim-zynq-arm.js`). It needs no Worker and no cross-origin isolation, and its state is saved
  and restored as the other engines';
- `main` returning is no message: the startup code waits for ever, as on the chip. An exception the program meets is a
  warning (not its own SVC); an instruction the engine has not, or an address with no register, ends the program, said with
  the instruction's address;
- a loop that only waits (it leaves the registers, the memory and the PS's registers as they were: `for (;;) { }`, a wait for
  the UART, for an EMIO line) is passed many turns at a time (#10589, `packages/silinx-cortexa/src/idle.js`), up to the first
  clock at which what it reads can change and never past the scheduler's window; the run is that of every turn. So is a delay, a
  loop that only adds the same to registers and to words of the program's memory at each turn (`steady.js`), as far as the turn whose
  conditions differ; one in the Thumb state, or with other instructions than a delay's, is run whole. With a
  breakpoint, a step, or its variables or registers in the waves, every instruction is run;
- the two engines count time differently (a step of the interpreter, or an instruction, is one clock), so a delay loop's
  length differs between them, and from the board's.

**The PS–PL registers** (#4689, part 5c; `core/bench-ps-pl.js`). With the device's PS–PL register map (its `psMap`, read
by `systemInputs`), the PS device is the map's AXI4-Lite slave too, transaction by transaction, wired to the module as the
PL's top wires it (`plTopWiring`):
- a write to M_AXI_GP0's window sets its register's pins at the write's time, each bit a wire to the module's input of
  its name; a strobe's `<name>_wr` is high for one clock of FCLK0;
- a read gives the register's value as the slave gives it (`core/regmap-axi.js`): an ro register's from the module's
  outputs, wired back, as the PS device sees them at the window's start; an rw one's as written; a wo one's 0. The
  program waits for it: the Worker asks the device, which answers in the same window;
- a word with no register is read as 0 and written to nothing, and the run says so once;
- the registers start at their reset values;
- the module's `clk` is FCLK0 (50 MHz on the Zybo Z7), as the top gives it, not the board's clock.

Each register's wires have the scheduler's latency (a write reaches the module about 1 µs after the program wrote it).

**The function in the PL** (#9246; `core/bench-ps-pl.js` PlFunction). With the device's PL function (its `psFn`), the PS device
holds the function's registers too, in their own 4 KB window, and its hardware:
- the hardware is the HDL the build uses, without its AXI slave: compiled by Yosys and run by the compiled engine, clock by
  clock at FCLK0. A call takes the clocks its HDL takes;
- a write or a read of a register is answered at its time in the program: the transfers on AXI take no time, and there is no
  scheduler latency. The handshake itself is not run on the bench: it is proved by the HDL's own tests, where the slaves are
  simulated against a stand-in of the PS7;
- `ap_done` and `ap_ready` are cleared by the read, and an argument reads back as written, as in the slave;
- the interrupt's registers (0x04 to 0x0C) are not simulated: read as 0, said once, as a word with no register is;
- the program's own time is the simulated PS's, one step a clock: not a Cortex-A9's;
- a run that ends while the program waits for the function says so (Simulate Bench's lines, the MCP's warnings), with the time the call
  started. It is not said when an earlier call took as long or longer: a program that calls the function over and over ends its run
  in a call.

**The PS's EMIO lines** (#9245). In the bench's run, each of the device's EMIO lines is a pin of its PS device, `emio_<line>`, on
the board's pin the PL's top would put it on: Simulate, Try it and the MCP's `try_it` show it on the board's LED, and set it by
the board's switch or button (a control's `sw3`, `btn0`); a header's pin is joined to the parts the bench's drawing wires to
it. A pin both ways drives while DIRM and OEN are set, and floats otherwise; it is read back at its own level while it drives, and
a floating one with nothing on it reads 0. A program's read takes the inputs as the PS device sees them at the window's start, as a
register's. An output's line reads 0: the top ties its input low. A device with EMIO lines and no PS program has them built and not
simulated; Check Bench warns of one the bench's drawing wires.

**Run PS Program** (the Design pane's PS row, a Zynq device's row, its `ps/` files; the MCP's `program_board`
with `ps`) runs it on the board through the user's [OpenOCD](https://openocd.org) (`server/zynq-ps-run.js`; config.json's
`paths.openocd`, the PATH or Homebrew's folders; Silinx does not install it, and says so when it is missing). The program
is the ELF Compile PS Program made, refused when there is none or it is older than its sources. OpenOCD's Tcl
(`core/zynq-ps-openocd.js`) is written from the same checked plan, refused the same way before OpenOCD runs: the board's
Digilent FT2232H, OpenOCD's `target/zynq_7000.cfg`, then the engine's steps (`mww` / `mmw` for ps7_init, its post-configuration inside a test of the PL's DONE, `load_image` and
`verify_image` of the segments' files, `reg cpsr 0x1d3`, `resume` at the entry). Both are written to the build folder's
`run/`. The tests run the script's writes and the engine's on two simulated chips and compare them. The board needs its
boot-mode jumper on JTAG. The browser edition compiles the program (above) but does not run it: Run PS Program needs the local server, said
(`web/js/zynq-ps-ui.js`).

### The build and programming plan

A bench has a **build plan** (#5489, `core/bench-plan.js`): each FPGA and microcontroller device's steps, the FPGA devices
first (in the document's order), then the microcontrollers, each starting once it is programmed.

| Device | Built by | Its image | Programmed |
| --- | --- | --- | --- |
| FPGA | the Silinx toolchain, from its folder (not its `sim/`) | `build/nodes/<id>/build/<module>.bit` (its family's bitstream: an iCE40's `.bin`, a Gowin's `.fs`, a Cyclone V's `.rbf`) | over JTAG |
| Arduino, a sketch | Silinx's avr-gcc (#6123; arduino-cli when the local server's `config.json` names it, `paths["arduino-cli"]`) | its sketch's `.hex` (its firmware) | by avrdude (arduino-cli upload) |
| Arduino, an assembly program (its folder's `.asm`, no sketch) | Silinx's AVR assembler (#5933) | its `.hex` | by avrdude |
| Arduino, a `.hex` and no sketch | — (given) | its firmware | by avrdude |
| PIC24, assembly | silinx-pic24's assembler | its `.hex` (its firmware) | by its PKOB4 (MPLAB IPE) |
| PIC24, C | XC16 (#5482) | its `.hex` (its firmware) | by its PKOB4 (MPLAB IPE) |
| PIC24, a `.hex` and no C | — (given) | its firmware | by its PKOB4 (MPLAB IPE) |
| dsPIC33, C | XC16 (#11044) | its `.hex` (its firmware) | by hand, with MPLAB IPE and its PKOB4 |
| dsPIC33, a `.hex` and no C | — (given) | its firmware | by hand, with MPLAB IPE and its PKOB4 |
| PIC32, C | Silinx's mipsel-elf-gcc (#11103) | its `.hex` (its firmware) | by hand, with MPLAB IPE and its PKOB4 |
| PIC32, a `.hex` and no C | — (given) | its firmware | by hand, with MPLAB IPE and its PKOB4 |
| PIC16, C | Silinx's PIC16 C compiler (#10325) | its `.hex` | by hand, with MPLAB IPE and a PICkit |
| PIC16, a `.hex` and no C | — (given) | its firmware | by hand, with MPLAB IPE and a PICkit |
| STM32, C | arm-none-eabi-gcc (in the browser, clang) | its `.hex` | by an ST-Link (SWD) |
| MSP430, C | Silinx's msp430-elf-gcc | its `.hex` | by its eZ-FET (Spy-Bi-Wire) |
| STM32 or MSP430, a `.hex` and no C | — (given) | its firmware | as above |
| Raspberry Pi Pico, C | Silinx's clang (#9231) | its `.hex`, and its `.uf2` | by its `.uf2`, copied by hand to its RPI-RP2 drive |
| ESP32-C3, C | Silinx's clang (#9232) | its `.hex` | not yet |
| MicroPython | — (runs as it is) | its `.py` files (its program, its top or its folder's `main.py`) | over its raw REPL (#8945) |
| CircuitPython | — (runs as it is) | its `.py` files | onto its CIRCUITPY drive |
| micro:bit (MicroPython) | microbit-hex: its `.py` files in MicroPython's firmware | its `.hex` | onto its MICROBIT drive |

A device's sources are its folder's and the Library modules' it lists (#9572: an FPGA's their HDL files; a compiled
program's and a micro:bit's their drawings): an edit of one puts every device that lists it out of date, and no other.
Each device is **up to date**, **out of date** (a source changed, new or removed since its last build, or its board,
variant, module, pins, firmware or language; its part's place on the bench does not count), **not built**, **given**,
**nothing to build** or **not buildable** (said why). A device's build writes what it was built from, `built-from.json`
in its build's folder (its description and its sources' hashes, taken when it starts), whichever process started it; an
FPGA device's at every run that ends well, one up to a netlist model or its synthesis alone too (#9827).

An FPGA device's **reports** (#5632, `web/js/bench-device-reports.js`, `server/bench-implement.js` nodeReports) are its
build folder's, `build/nodes/<id>/build/reports.json` and its files. In the Implementation tab's tree, the device has its **Design Summary/Reports**: its own document, with its
module, device and board, its utilization and timing, and its reports' links in its build folder. They are named by the top it
was built from, a Zynq's `<module>_zynq` when Silinx writes it (#10043). Its steps' reports
sit under them: **View Synthesis Report** under Synthesize, **View Static Timing Report** under Implement Design. A
Spartan-3E's and a Spartan-6's timing report, by the Silinx toolchain, ends with the least period of each clock (#10235, #10258,
`packages/silinx-fpga/src/fpga/timing-bounds.js`, `fpga/s6/timing-bounds.js`): with its placement (each connection on its fastest route, no other net there) and
with its logic as packed (each connection the shortest of its kind on the device), bounds proved by the period's own delays, never an
estimate; a clock with a skew of its own (off the global lines, through a LUT) has none; `reports.json` has them too
(`timing.clocks[].leastNs`). A Spartan-6's Place & Route routes the critical connections of nextpnr's routing again on their LUTs'
faster pins (#10332, [TOOLCHAIN.md](TOOLCHAIN.md)), no path worse than it was: its console has the period before and after.
Tri-state and bidirectional pins build on a Spartan-6 as on a Spartan-3E, an I²C bus's SDA among them; the timing report has the
paths to a pin's data and those to its enable, each a line of the pin's (#10755). A
report not made yet is said in the console. An open device summary is read again after the device's run. The MCP's
`get_report` takes `node`, reading the same summary and reports (`GET /projects/:p/reports?node=<id>`).

**In the browser edition** (#7984, `web/js/api-local-device.js`, `web/js/bench-fpga-program.js`) an FPGA device of the bench
is implemented in the page and programmed over WebUSB, a lone FPGA as any other device. Its Implement runs the Silinx toolchain in the page on the same model as the local server's
(`core/bench-fpga-build.js`: its folder's sources, the Library's, its constraints file's pins), with the same lines
(`basys2: its module top on basys2 (250), its constraints basys2/constraints/top.ucf, built in
build/nodes/basys2/.`, `basys2: done.`), its
outputs and its `built-from.json` in `build/nodes/<id>/` and its reports in the Implementation tab's tree. Program and Program All build
first a device not built or out of date (`Building basys2's bitstream first (no build/nodes/basys2/build/top.bit yet)`), then ask, in the click: **Program
the FPGA**, `basys2: program its build/nodes/basys2/build/top.bit on the Digilent Basys2 over its USB?` (**Program** chooses the board in the browser's
WebUSB dialog; **Skip**: `ERROR: basys2: not programmed: skipped`, counted as failed), then `basys2:
programming build/nodes/basys2/build/top.bit.`, the programmer's lines and `basys2: programmed.`; the summary says `by the board's USB
(WebUSB)`. A browser with no WebUSB (Safari, Firefox) programs none, saying why. The MCP's `program_board` is the local
server's, unchanged.

**Build Plan, Build All and the plan's marks in the browser edition** (#7988, `web/js/api-local-build.js`) are the local
server's, made in the page: the same plan (`core/bench-plan-read.js`), order and lines (`core/bench-build-all.js`), the same
marks in the Implementation tab's tree, asked again after an edit, a build (a failed one too) and a reload. The devices are
built one after another, never two at once: an FPGA device by the Silinx toolchain in the page, a processor's program by its
toolchain in the page, as its own Build (`web/js/bench-firmware-build.js`). A device the page cannot build fails, said why, and the
next goes on: a micro:bit where MicroPython's firmware is not served (the site), an FPGA only ISE or Vivado implements, or one of
an experimental family. Stop ends the device being built, writes nothing of it and starts no other. With the projects in the
browser's storage a bitstream is kept for the page's session only, so after a reload its device is not built; a program's `.hex` is a
file of the project and stays up to date. The MCP's `run_process` `build` is the local server's, unchanged.

**The boards the browser drives** (#8494, `core/usb-program.js` `usbTarget`): the browser edition asks its WebUSB chooser for
a board's own programmer only, by the board's tools: its openFPGALoader cable the browser drives (`webusb`: an FT2232H's,
an FT231X's, a DFU bootloader's), else a Digilent Adept's (vendor 1443) for a Digilent Adept board only (djtgcfg's or
adepttool's: the Basys2, the Nexys2, the Nexys3, the Atlys, the Cmod S6), as `core/bench-usb.js` `fpgaUsbIds` matches it;
with no board, the Adept's. Any other board (the S3, S3E and S3A Starter, the Papilio One, the Elbert V2, the EDGE Spartan
6, the Mimas V2, the Intel DE boards) opens no chooser: its Program, Initialize Chain, PROM and logic analyzer's capture are
refused in the console before its bitstream is asked for (`this browser does not drive the Numato Mimas V2's USB: program
it from the local server`; `… program its PROM …`, `… capture its signals …`), as its Identify is (`… identify its boards
…`). The local server and the MCP program them with their own tools, unchanged. iMPACT's note in the browser edition says
the same, by the board (#8519, `core/usb-program-note.js`, a line each, translated): an Adept board's (its Digilent Adept
USB, Adept's driver replaced by WinUSB with Zadig on Windows, a udev rule for vendor 1443 on Linux, its PROM programmed the
same way), an FTDI board's (its chip named: the FT2232H, FT231X, FT232H, BL702 or BL616; FTDI's driver replaced on Windows,
vendor 0403 on Linux), the OrangeCrab's DFU bootloader (vendor 1209), and for a board the browser does not drive its
refusal alone (`This browser does not drive the Numato Mimas V2's USB: program it from the local server.`).

**The Digilent Adept's USB endpoints** (#8000, `core/adept.js`): the browser takes them from the board's own descriptor
(interface 0), one of the two known layouts: commands on 1 OUT, replies on 2 IN, JTAG data on 3 OUT and 4 IN (the Basys2), or
commands on 1 OUT, replies on 1 IN, JTAG data on 2 OUT and 6 IN (the Nexys3, the Atlys). It holds for Initialize Chain,
Program, the PROM, Identify and the logic analyzer. A board with other endpoints is refused before anything is sent to it,
with what was found: `the board's USB endpoints are not those of a Digilent Adept that Silinx knows (found 1 OUT (bulk, 64
bytes), …): nothing was sent to it`. The Nexys3's XC6SLX16 and the Atlys's XC6SLX45 are recognised on the chain and
configured as the Spartan-3E is; neither board has been tried yet.

- The Bench row's **Build Plan** says the plan in the console, one line a device:
  `fpga: out of date (fpga/uart.vhd changed since its last build); built by the Silinx toolchain to build/nodes/fpga/build/uart.bit, programmed over JTAG`.
- **Build All** builds the devices that are not up to date, but those whose firmware was made outside Silinx (#10453), in the plan's order, each said (`fpga: built,
  build/nodes/fpga/build/uart.bit.`), then a summary line. A device that fails is said and the next goes on; the run then
  ends as failed, naming it. The local server's and the browser edition's alike (#7988). A device's own
  Generate Programming File and a processor's Build are its build.
- The MCP's `run_process` process `build` (a device's id, built whatever its state; `*` Build All) and `check_drawing`'s
  `plan`.
- **Program All** (the Bench row), **Configure Target Device** (under an FPGA's top module, #11281) and **Program** (a processor's row, #6542) program the devices in the plan's
  order (#5489's part 3, #5447, `core/bench-program.js`, `server/bench-program.js`), only on the user's action and a
  trusted project's: an FPGA device's bitstream by its board's programmer, over JTAG or by its own USB (said by the plan and by
  the step: an iCE40 board's SPI flash, the OrangeCrab's DFU bootloader; the GateMate's board is not programmed from Silinx, and is refused with the command to run), its board picked by its serial
  number where the tool can (djtgcfg's `-d SN:<serial>`, openFPGALoader's `--ftdi-serial`; else the first board the
  tool finds, said, when it is the only one of its kind connected); then an Arduino's `.hex` by `arduino-cli upload --verify` (avrdude) on its board's serial port, an
  STM32's by the user's OpenOCD over its ST-Link (#6647, `core/stm32-openocd.js`), an MSP430 LaunchPad's by mspdebug or
  MSP430Flasher over its eZ-FET (#6648, `server/msp430-program.js`), a PIC24's by MPLAB IPE's `ipecmd` over its board's
  PKOB4 (#8492, `server/pic24-program.js`), a CircuitPython device's program copied onto its
  Pico's CIRCUITPY drive (#5697, `server/circuitpy-copy.js`) and a micro:bit's `.hex` onto its MICROBIT drive (#6646,
  `server/microbit-drive.js`), and a MicroPython device's program over its board's raw REPL (#8945, `core/raw-repl.js`,
  `server/repl-program.js`): its board matched by its USB id (MicroPython's 2e8a:0005 on the RP2040 and the RP2350; an
  ESP32 DevKit's USB-UART bridge, Silicon Labs' CP210x 10c4:ea60, WCH's CH340 1a86:7523 or CH9102 1a86:55d4; the S3's
  and the C3's own USB, 303a:4001 and 303a:1001) and its serial port opened by arduino-cli's monitor at 115200 baud, as
  the serial terminal's; its program interrupted (Ctrl-C), its raw REPL entered (Ctrl-A, its banner `raw REPL; CTRL-B to
  exit` awaited), its program written as `main.py` and its folder's other `.py` files at their places (their folders
  made), each by Python's `open()` and `write()` in chunks of 128 bytes (its name a literal of printable ASCII, a newline,
  a control character or a letter beyond ASCII escaped, `\x0a`, `\u03c0`, #8990), read back (hexlified) and compared, then the
  raw REPL left (Ctrl-B) and the board soft-reset (Ctrl-D): MicroPython runs its `main.py`. Its lines: `pico: writing
  pico/main.py as main.py, lib/lcd.py on /dev/cu.usbmodem2101 over its raw REPL (115200 baud).`, a line a file (`pico:
  main.py written (512 bytes, read back the same).`), `pico: the board soft-reset: MicroPython runs its main.py.`; its
  programmer `its raw REPL (arduino-cli monitor)`. Another `main.py` of its folder, when its program is another file, is
  not written, warned (`WARNING: pico: pico/main.py not written: its program pico/blink2.py is written as main.py`). Its
  errors: `its board did not answer as MicroPython's raw REPL (no "raw REPL; CTRL-B to exit"): is MicroPython on it?`,
  `main.py read back different from what was written (… bytes for …): its flash may be full or failing`, Python's own
  (`main.py not written: OSError: 28`), and with no arduino-cli `its programming needs arduino-cli on the local server
  (…); or program it from the browser, over Web Serial`. The browser writes it the same way over Web Serial
  (`web/js/bench-repl-program.js`): in the browser edition, and from the local server's Program when it does not see
  the board (**Choose the Board**'s **Web Serial…**, as an Arduino's); its programmer `its raw REPL (Web Serial)`. Its
  tests run on a simulated MicroPython board (`core/raw-repl-sim.js`), never a real one.
  In a run, a board is one device's alone (#11752): one picked for a second device, or given to it by its serial number, is
  not written again: that device is refused with the name of the one that has it (`its board (…) is ua's already: a board
  holds one device's program`), and **Choose the Board** offers no board another device of the run has. One with
  no board left is refused with who has each (`no board left for it: ua has USB …`). A `CIRCUITPY` or `MICROBIT` drive is one
  device's in a run too. A board is told by the connected device itself, so two boards that share a serial number, or have
  none, are two, each by its port. A board stored for one device is not stored for another (Identify…, Use This Board,
  Properties, `program_board`'s `use`): refused, naming the first, until it is forgotten there. One an earlier version stored
  for several is none's in Program All, said before anything is written: they are refused until each has its own (`ua, ub:
  the same board is given to each (…): identify each one's board, or give each its own serial number`). A device programmed
  alone takes the board it is given, whatever another was programmed on. A programmer moved from board to board (an ST-Link
  dongle, a Blue Pill's or a Black Pill's; an Arduino Pro Mini's USB-serial adapter; an FPGA board's external cable) may be
  stored for several devices: it does not say which board is on it, so Program All writes one of them at most and says to
  move it and program the others alone. Two FPGAs of the bench in one JTAG chain are not told apart either: a device of the
  bench has no position in a chain. In
  the browser edition too, over Web Serial and WebUSB: a board this browser may use that another device of the run has is
  not taken for the next one, which is asked for its own.
  With several boards of a device's kind connected and a programmer that picks none by its serial number (mspdebug,
  MSP430Flasher; xc3sprog, iMPACT, openFPGALoader with a cable that is not FTDI's), the device is refused and no board is
  asked for (#9287, `firstFoundRefusal`): `2 boards of its kind are connected (…) and mspdebug cannot pick one by its serial
  number: connect only this device's board`. An Arduino's or an MSP430's `.hex` is read before it is written, and refused
  when it is damaged (#9288).
  The CrossLink-NX's and the Certus-NX's `.bit` (#9212, `core/nexus-bitstream.js`) is read whole before anything is sent, by
  the local server, the browser edition and the MCP alike: its commands, the CRC of every frame, its end, then its IDCODE
  against the device's. A file cut short or damaged is refused, forced or not (`build/top.bit: the bitstream is damaged (the
  CRC of frame 4131 at byte 363626): generate it again`; `… is cut short (400000 bytes): …`), another device's unless forced.
  It is loaded into the FPGA's SRAM only (`openFPGALoader -b crosslinknx_evn -m`, `-b certusnx_versa_evn -m`); the boards'
  flash is not written.
  An FPGA board programmed alone from the local server (*Configure Target Device*, the MCP's `program_board` with no `device`,
  the PROM's or SPI flash's operations), where no board is picked, is refused, forced or not, when several connected devices
  could be the one its programmer takes (#9356, `server/several-boards.js`; #9212): `2 devices of the board's USB kind are
  connected (…) and openFPGALoader would program the first one it finds: connect only the board to program` (`would use … the
  board to use` for the PROM). With one or none, nothing changes. Which devices count is the programmer's own choice, by its
  cable: openFPGALoader's, every device of the cable's USB id, whatever its name (0403:6010 is many FTDI boards'; a CMSIS-DAP's
  not counted: it refuses several by itself); xc3sprog's, the cable's USB id and, for the cables that compare it (the JTAG-HS1
  and HS2), the product name; djtgcfg's, the Adept boards of the name it is given (a Nexys2 beside a Basys2 is told apart);
  adepttool's, every Adept board 1443:0007; iMPACT's `-port auto`, the Platform Cables, and the board's own USB (the EDGE Spartan
  6's 0403:6010: those of one product name). A board already picked is programmed: on the bench by its serial number, in a
  request by djtgcfg's `SN:<serial>`, adepttool's index or iMPACT's port (`usb21`).
- **adepttool's USB endpoints** (#9550, `scripts/adepttool-silinx.patch`, `server/adepttool-usb.js`): on the local server,
  the PROM's operations, the logic analyzer's capture and adepttool's scan and program take the endpoints from the board's own
  descriptor, the Basys2's layout (1 OUT, 2 IN, 3 OUT, 4 IN) or the Cypress FX2's (1 OUT, 1 IN, 2 OUT, 6 IN). Other endpoints
  are refused before any command is sent, the operation failing with what was found: `the board's USB endpoints are not those of
  a Digilent Adept that Silinx knows (found 1 OUT (bulk, 64 bytes), …): nothing was sent to it`. An adepttool installed before
  this has the Basys2's on every board: with any board but a Basys2, Silinx warns and goes on (`WARNING: the adepttool
  installed uses the Basys2's USB endpoints on every board, and another board may not answer: install it again with
  scripts/install-adepttool.sh`). Not tried on a Nexys2 yet.
  A device whose board is missing or not told apart asks which connected board it is (**Choose the Board**: the connected
  boards of the device's kind first, the first of them chosen, then the others, #11768; the user's
  pick an override of the match; Skip: not programmed). A device not built is not
  programmed, said; one out of date is programmed, warned. One line a device in the
  console, each programmer's own lines as it says them (arduino-cli's too, #6651), then the summary (#6651,
  `summaryLines`: `Program summary (each board in turn):`, a line a device: `fpga: programmed, <bit> by djtgcfg on <board>`,
  `uno: failed, …: <why>`, `pic: not programmed: <why>`) and `Program: 2 device(s) programmed (fpga, uno), 0 failed, 0 not
  programmed.`; a device that fails, the next goes on. The job's result has each device's outcome (`devices`: its status, image,
  programmer, board, what its programmer said, its error), kept when the job fails. The MCP's `program_board` with `device`
  (`*` Program All; its `data.devices` those outcomes) and `connected` (its board by hand: a serial number or a port). The browser edition programs an FPGA
  device over WebUSB and a microcontroller over Web Serial, as below (#7984). Not done: the microcontrollers leaving reset together (each upload resets its own board).


**A processor device's memory report** (#6542, `core/mcu-memory.js`): every Build says, after its firmware's line, what the
program takes of the device's memories, as an FPGA's utilisation, and writes it in `build/nodes/<id>/memory.txt` (View
Memory Report opens it; the MCP's `get_report` `memory`):

```
Memory of uno (ATmega328P, Arduino Uno):
  Flash: 924 of 32256 bytes (3%)
  RAM: 9 of 2048 bytes (0%), its static data (its global variables)
```

The flash is an AVR's bytes (32256 on an Uno, 30720 on a Nano and on either Pro Mini, 253952 on a Mega 2560, 28672 on a Leonardo and on either Pro Micro: Arduino's bootloader's room left out, as arduino-cli
counts them) or a PIC24's program words (352256), a PIC16's too (#10325); the RAM what the build knows: avr-gcc's or arduino-cli's static data,
XC16's linker map (its data memory), a PIC16's variables, its functions' own among them; an assembly program's is not known (what it uses at run time). A MicroPython or
CircuitPython device's Build checks its `.py` by MicroPython's own compiler and reports its files against its firmware's
file system (the Pico's 1408 KiB, the Pico W's 848 KiB, the Pico 2's 3 MiB, CircuitPython's CIRCUITPY 1 MiB, the Pico 2 W's 2560 KiB, the ESP32 DevKitC's and the ESP32-C3 boards' 2 MiB, the ESP32-S3 boards' 6 MiB,
the Nano ESP32's 9600 KiB, the D1 mini's and the NodeMCU's 3 MiB less 20 KiB, the micro:bit's 20 KiB, the Nano 33 BLE's 64 KiB); its RAM is
MicroPython's heap at run time. A memory past its size is warned, and an AVR's static data past three quarters of its
RAM (2048 bytes on an Uno or a Nano, 8192 on a Mega 2560, 2560 on a Leonardo: little left for the stack).

**The Implementation tab** of a bench of several devices (Design's, #8388: the Implement task's before; #5581's part 4, `web/js/bench-implement-tree.js`),
shows the bench's tree where it said "No top module is set":

- the Bench's row: Build Plan, Connected Boards, Build All and Program All;
- a row per device, in the Design pane's order (the Build Plan says the build's, the FPGA devices first), its plan's state its mark (✓ up to date or given, ! out of date) and
  its plan's line its tip;
- an FPGA device's **top module's row**, in bold, and under it its processes: **the same as when it is alone on the bench, in the
  same order and with the same names** (#11281, the maintainer's decision: every device has one list, alone or beside others; made
  by one function, `core/tool-descriptors.js` fpgaRows). A Basys2's: Design Summary/Reports; I/O Pin Planning; Synthesize - Yosys, with
  View RTL Schematic, View Technology Schematic, Check Syntax, View C Model (none for a C source) and View Synthesis Report;
  Implement Design, with Translate, Map, Place & Route (Generate Post-Place & Route Static Timing, Generate Text Power Report,
  Back-annotate Pin Locations, View Implemented Design (FPGA)) and View Static Timing Report; Generate Programming File; Configure Target Device, with Manage Configuration
  Project (iMPACT), disabled there: its page is a lone FPGA's; on a family with the logic analyzer, Analyze Design Using the Logic
  Analyzer, with Logic Analyzer Settings and View the Last Capture. Another family's are its toolchain's, as when it is alone. Each acts
  on its own device: its views open its own build's (`build/nodes/<id>/build/`), in documents of its own, though another device
  has a module of the same name; View Technology Schematic runs its Synthesize first when it is not up to date, View Implemented
  Design its Implement Design, asked first. Each has its own device's state, right after its name: this session's run, else its last
  build's reports; it goes out of date with its own sources or the Library's, never with another device's. A device renamed keeps them
  under its new name (#11511, `web/js/device-follow.js`), whoever renames it, two devices exchanging their names too: its rows' states,
  its open views and its build's files open in an editor, the side pane's tab left as it is; those of a device taken off, or left under a name now another's, are closed, and a
  device placed starts with none, its rows there once the bench is saved (#11521), as those of one taken off go. A process asked for keeps to its device from the click to its end: renamed meanwhile (by the save the
  process starts with, say), it goes on under the new name; taken off, it stops and the console says that the device is no longer on the bench. An FPGA device with no
  top module has no processes: under its row, why, and Set Top Module…, which asks among its own modules and the Library's; alone too, under
  the project's row and the device's; a Zynq with no module of its own, the row of the top Silinx
  writes, and no process of a module's source. A device alone lacks nothing a bench's has: the two steps' reports are in both.
  A run of its build starts with Check Syntax, as alone, with the same messages: its top module's hierarchy, of its own folder's files
  and the Library's alone; with an error the run stops there and nothing is built. Implement Bench, Build All and Program All do
  not: the build says the compiler's errors itself.
  Translate and Map run alone, as Place & Route does; Back-annotate Pin Locations (the Xilinx families') reads the device's own
  constraints file. A device beside others is on a board, whose build refuses a port with no pin and says which (I/O Pin Planning gives it
  one): so there it finds every port with its pin, says it and writes nothing. A bare chip's ports may have none: the tools place them,
  and it asks to write their pins, as alone (#11630).
  The logic analyzer is each device's own (#11281): its settings are on the bench, on the device's part beside its constraints
  (`capture`: probes, clock, depth, pre, trigger), so they follow the device when it is renamed or taken off; its build alone has its core, and is
  out of date when they change (`its logic analyzer changed since its last build`); its capture is read from its own board, the one
  its USB id or its serial number says, never another of its kind taken silently, and is kept in `build/nodes/<id>/capture.json`
  through its next builds. When the devices' names changed outside Silinx (#11362) its board is asked for again: the local server
  refuses the capture and says why, the browser edition asks for it in the browser's list. A capture left armed is its device's,
  under its new name too, and never another's given the name it had. When its trigger does not come in time the capture stays armed on the board: the next Analyze Design Using
  the Logic Analyzer with the same settings asks, **Wait Again** (nothing armed anew) or **Arm a New Capture** (#11360); the MCP's
  `capture` takes `arm: false`. A board programmed since has none armed, and it says so. A device alone keeps its settings the same way, its capture in `build/capture.json`. A project of
  before with `capture` in its `silinx.json` has it put on its device's part as it opens, its version before kept and a line said; of
  several devices, whose every FPGA was built with it, on every FPGA with none of its own, so the builds are the same as before
  (`core/capture-migrate.js`). An FPGA whose design has not a signal of them is as it was: its build stops at Synthesize, `The
  probe 'count' is not a signal of the design`, until its settings are changed or cleared. A project not trusted is not changed as it
  opens: each FPGA with none of its own is built with those of `silinx.json`;
- a co-design device's (a Zynq's) logic list as any FPGA's, then its processor's, a **PS** (Cortex-A9) row with its processes: Compile PS
  Program, Run PS Program, Download BOOT.bin (the browser edition's; the local server leaves it in the build folder) and Write PYNQ
  Overlay, each with its device's state (#11281); there when it has a PS program, the same alone on the bench and beside others;
- a processor device's Implement (#6542, `web/js/bench-implement-tree.js`, the FPGA's shape): its **Build** (an Arduino's or
  a PIC24's program to its `.hex`; a Python device's program checked by MicroPython's compiler; its firmware, when it is
  given and has no sources) with its **View Memory Report** under it, and its **Program** (a PIC24's disabled, its tip why: MPLAB
  IPE; a MicroPython device's with no program, its tip `it has no program (a .py of its folder, its Program)`);
- the bar: Build All and Program All.

The MCP's: `check_drawing`'s `plan`
(each device's state), `run_process` (`build`, `firmware`, a flow's steps, `timing`, `power` and `pins` with `node`), `get_report` and
`timing_paths` with `node`, `related_view` `c` of the file's own device, and `program_board` with `device`. The implemented design
of a device is `GET /projects/:p/fpga-view?node=<id>`.
**The boards by their USB id** (#5489's part 2, `core/bench-usb.js`). Each FPGA and microcontroller device is matched to
a board connected to the computer by its USB id:

- a device's ids are its board's: an FPGA board's on-board programmer (`core/bench-usb.js` `fpgaUsbIds`, #8485): the one
  the browser drives (`core/usb-program.js`: the FT2232H's 0403:6010, the ULX3S's FT231X 0403:6015, the OrangeCrab's DFU
  bootloader 1209:5af0), a Digilent Adept board's (djtgcfg's or adepttool's: Digilent's vendor 1443, theirs only), else
  its own tools' cable (`CABLE_USB`: the S3E and S3A Starter's embedded Platform Cable, Xilinx's 03fd; the EDGE Spartan
  6's and the Papilio One's FT2232, 0403:6010; an Intel board's USB-Blaster 09fb:6001, USB-Blaster II 09fb:6010 or
  09fb:6810 before its firmware), else openFPGALoader's own cable for its board (`OFL_BOARD_USB`, #8486: the Tang Nano
  4K's and 1K's BL702 and the GateMate board's FT2232H, 0403:6010; the Colorlight i5's DAPLink, 0d28:0204); none for a board programmed through an external cable only (the Mimas V2, the Elbert
  V2, the S3 Starter's parallel port), never another vendor's; openFPGALoader picks a board by its serial number only on
  an FTDI cable (`--ftdi-serial`), so Identify refuses the others' (`openFPGALoader picks only an FTDI cable by its serial
  number, not this board's: connect one board of its kind at a time`); an Arduino Uno's ATmega16U2
  (2341:0043, 2341:0001, 2341:0243, 2a03:0043) and its clones' CH340 (1a86:7523); a Nano's FT232RL (0403:6001) and
  CH340, and a Pro Mini's adapter's; a Mega 2560's ATmega16U2 (2341:0010, 2341:0042, 2341:0210, 2341:0242, 2a03:0010, 2a03:0042) and its clones' CH340; a Leonardo's own USB (2341:0036, 2341:8036, 2a03:0036, 2a03:8036), a Pro Micro's (1b4f:9205, 1b4f:9206, 2341:8036; the 3.3 V one's 1b4f:9203, 1b4f:9204, 2341:8036); the Explorer 16/32's debugger, a Microchip device (04d8); a micro:bit v2's DAPLink (0d28:0204, #8486), in the
  chooser of its serial port too;
- a Raspberry Pi board waiting in BOOTSEL mode (2e8a:0003 the RP2040's, 2e8a:000f the RP2350's, #8486) is matched to no
  device, since Silinx writes none there: a Pico's message says it is there (`pico: no board connected for it (…); in
  BOOTSEL mode: USB 2e8a:0003, …: copy a .uf2 to its drive, or plug it in again without BOOTSEL held to run what it
  has`);
- a device may give its own USB id (`usb`: `{ vendor, product }`, a board part's **USB id** in its Properties, the
  MCP's `edit_circuit`); the check refuses an id that is not 4 hexadecimal digits and two devices with one serial number;
- **its board's serial number is this computer's, not the project's** (#8232, the maintainer's decision): it names one
  physical board on one bench, so a project shared between students never carries one student's board to another. The
  local server keeps it in the configuration folder (`~/.silinx/board-serials.json`, `server/board-serials.js`; changed
  under a lock across processes, as the trusted projects' and the back-ups' records there, `server/config-records.js`, #10617), the
  browser edition in its own storage, by project (its id; its name for a project with none) and device: a serial number,
  or none (**Forget**: any board of its kind). Properties' **USB serial** shows and sets it, with **Identify…** and
  **Forget**; the MCP's `program_board` `use` and `forget`. A project's own `usb.serial` (written before, or by
  `edit_circuit`) is read when this computer has none for its device (a fallback, never migrated on its own), and taken
  off the part when Properties stores one here. It follows its device
  (#11295, as its build does, `core/bench-device-moves.js`) and its project (#11631: renamed, it keeps its devices' boards; deleted, another
  project of its name has none of them): a device renamed keeps its board, whatever writes the bench, two
  devices exchanging their names too, and one removed takes its serial number away, so that a device is never programmed
  on the board of another that had its name before; brought back by an Undo, it has none: its board is asked for again when
  several of its kind are connected. It is kept with the device's part of the bench (its id, #11362,
  `core/device-identity.js`), and is the device's only when both its name and its part are: a pull, a switch of branch or a
  merge writes the bench itself, and may bring names that were other devices'. A device renamed that way, or that took
  another's name, has its board asked for again, even with one alone connected (the browser's chooser always opened), and
  another device takes none that could be its; back on the branch where it had its name, it has its board. One kept with no
  part (before #11362) is read by its name, and given its part before a git command runs; when a name kept so is no device's
  any more, every device whose board has no part is asked for. A device in a sub-circuit
  has its placements' ids in its part (`U1/F1`, #11363): renamed there, or its placement renamed on the bench, it is asked for the
  same way, what was kept with no part given its part before that circuit is written;
- a device with a serial number takes its board; the others a board of their ids that no other device could take (a Nano
  that can only be the CH340 leaves the Uno its ATmega16U2);
- a device whose stored board is not connected never takes another of its kind silently (#8232): with one other there,
  Program asks **Use Another Board** (its board's serial number and the other's; **Use This Board** stores the other and
  programs it, **Identify…**, **Skip**), with several, Identify;
- the problems are warnings in the console: `d1: the bench's devices were renamed since its board was stored (connected:
  …): identify it, or give its board's serial number again` (#11362), `uno: no board connected for it (Arduino Uno, USB 2341:0043 or …)`, `uno:
  2 connected boards could be it (…): give it its board's serial number`, `uno, nano: one connected board could be
  any of them (…): give each its board's serial number`, `uno: its board (serial C3) is not connected; another Arduino
  Uno is (…): use it, or identify it`, `uno: its board (serial C3) is not connected; 2 other boards of its kind are (…):
  identify the one to use`.

**Identify** (#8232, `server/board-identify.js`, `core/identify-design.js`, `web/js/board-identify-ui.js`): which physical
board is which, among the connected boards of a device's kind. Opened from Choose the Board (its **Identify…**, several
boards of its kind), Use Another Board, Properties' USB serial and a board part's context menu on the bench. Its dialog, **Identify the Board**, lists the connected boards of the
device's kind, numbered 1, 2… in the listing's order, each with the device it is matched to now and its sign; a board's
**Show Sign** makes it give its sign (a run of its own in the console, `Identify (fpga, board 2)`), **This One** stores the one
chosen as the device's board on this computer, so Program takes it without asking.

- An FPGA board's sign: Silinx's identifying design, made from the board's description (its clock, LEDs, display and their
  levels) in Verilog, built once by the Silinx toolchain and kept in the configuration folder
  (`~/.silinx/identify/<board>-<part><package>-<N>/`): its LEDs blink N in binary twice a second, its seven-segment
  display shows `b N` (b leftmost, N rightmost). It is loaded into the FPGA's SRAM only, by djtgcfg (`-d SN:<serial>`),
  adepttool (`--device N`, the board's index, #8484) or openFPGALoader (`--ftdi-serial`): the board's design is back at its
  next Program or power cycle. Refused, said: a board programmed into its flash (the iCE40's: Identify would overwrite its
  design), one with neither LEDs nor a display, and a programmer that cannot pick a board by its serial number (iMPACT,
  xc3sprog: `Identify needs djtgcfg (Digilent Adept), adepttool or openFPGALoader`).
- A microcontroller board's sign (`core/identify-mcu.js`, `server/board-identify-mcu.js`), its flash never written: an
  Arduino Uno's, Nano's, Pro Mini's or Mega 2560's, a reset through its serial port's DTR (a Leonardo's and a Pro Micro's, their chip's own USB, restart nothing:
  no sign, refused, said, #10566) (its port, arduino-cli's board list's, opened and closed;
  on Windows by PowerShell's `SerialPort`): its bootloader flashes its L LED, then its sketch runs again, untouched; a port
  open in another program (a Serial Monitor) or none found, said. An STM32 board's (the Nucleos: LD2 on PA5; Blue Pill and Black
  Pill: PC13, active low), by the user's OpenOCD over its ST-Link picked by its serial number (`adapter serial`): its program
  halted, its LED blinked N times, three rounds, by writes to its port's registers, then reset and run again; no OpenOCD
  refused (`its sign needs OpenOCD on the local server: …`). An MSP430 LaunchPad's refused: `mspdebug and MSP430Flasher
  cannot pick an eZ-FET by its serial number: connect one MSP-EXP430G2ET at a time`. An Explorer 16/32's (#8492), by the
  user's MPLAB IPE (`ipecmd -TPPKOB4 -TS<serial> -P24FJ1024GB610 -OL`) over its PKOB4 picked by its USB serial number:
  ipecmd reads the part's id, holding it in reset, then releases it, so its program starts again (its LEDs and LCD
  restart), its flash untouched (`its program started again (its PIC24 held in reset by its PKOB4, then released): its
  LEDs and LCD restart`); no ipecmd refused (`its sign needs MPLAB IPE on the local server: …`). The other boards' (a
  Pico's, an ESP32's, a micro:bit's) listed, `the Raspberry Pi Pico gives no Identify sign yet: tell its boards apart by
  their serial numbers or ports`. The dialog says what Show Sign does to each kind (`Show Sign resets that board: its
  sketch starts again, its flash untouched.`; the Explorer's `Show Sign holds that board's PIC24 in reset a moment, then
  releases it: its program starts again (its LEDs and LCD restart), its flash untouched.`).
- An exported or shared copy of a project carries no board's serial number (#8232, the maintainer's decision):
  `core/usb-id.js` `withoutSerials` takes `usb.serial` off every part of a circuit's `.circ.json` (its USB vendor and
  product kept) in Export Project's zip (Silinx's, as a copy too, and ISE's), a design's link and a live share (Share
  Project…: the published files and each one written later); the project's own file is left as it is.
- In the browser edition (`web/js/api-local-identify.js`) the candidates are the boards of the device's kind this browser
  may use over WebUSB (the ones the user gave it, in the browser's order: `The boards of fpga's kind (Digilent Basys2) this
  browser may use:`); **Add a Board…** asks the browser's chooser for another (at its click, its kind's filters) and lists
  them again. An FPGA board's sign is the same identifying design, built by the Silinx toolchain in the browser once a
  session and loaded over the board's USB (its SRAM); an STM32 board's, the same LED's blinks through its ST-Link over
  WebUSB. Refused, said: a board whose USB the browser does not drive (`this browser does not drive the …'s USB: identify its
  boards from the local server`), an Arduino's (`Web Serial gives no serial number of an Arduino Uno's port: in this browser
  its board is chosen by its port at each Program; identify its boards from the local server`), an MSP430 LaunchPad's, an
  Explorer 16/32's (`the browser edition reaches no PKOB4 (its protocol is Microchip's own): identify its boards from the
  local server, with MPLAB IPE`). The
  board stored is this browser's (its own storage); the browser's Program takes it among the boards it may use without
  the chooser (an FPGA device's, an STM32 board's ST-Link; `core/usb-program.js` `grantedBoard`), and with none stored the
  only board of its kind it may use. Never another board silently: the stored board not among them is said (`Its board
  (serial D2) is not among the boards this browser may use: the one chosen in the browser's list is programmed.`) and the
  browser's chooser asks at the click, as it does when several boards of its kind fit and none is stored (an FPGA's
  Program, Initialize Chain, the PROM's; an STM32 board's chooser asks every time but for its stored board).
- **A board's key is its serial number** (#8482, the maintainer's decision): a Basys2's or Nexys2's Digilent Adept chip gives
  no USB serial-number descriptor (WebUSB's `serialNumber` is empty), so its serial number is its own, the one Digilent's
  tools show (`djtgcfg enum`'s, `-d SN:<serial>`): read from the Adept's EEPROM by its firmware's vendor request 0xE4
  (`core/adept.js` `adeptSerial`: the device opened for the request and closed again, no interface claimed; read once a
  device, `core/usb-program.js` `usbSerial`), for the browser's candidates and for its Program's `grantedBoard`. On the local
  server (#8484) the system's USB listing gives none either: its Adept devices with no serial number take the ones adepttool
  lists (`server/adept-serials.js` `READ_SERIALS`, its EEPROM's, each board's index in adepttool's order with it) when adepttool is
  installed, else `djtgcfg enum`'s, in the tool's order (a serial number the listing already has left to its device); the
  tools run only when such a device is connected. djtgcfg then picks a board by `-d SN:<serial>`, adepttool's
  `basys2_prog.py` by its index (`--device N`); a board adepttool did not list is not signalled among several. Nothing is
  written to that EEPROM; Show Sign and Program load the FPGA's SRAM, never its PROM. A board with no serial number at all
  (an Adept whose EEPROM holds none, a USB listing that gives none): in the browser it still signals (the browser holds its
  device), on the local server only when it is the only board of its kind (its programmer takes it unpicked; among
  several, refused: `the board … has no serial number: its programmer cannot pick it among the others`); its row is chosen
  only when it is the only one of its kind, and This One then stores none (any board of its kind: Program takes the only one).
- **A board with no serial number of its own: its port** (#8487, `core/bench-usb.js` `boardKey`): a serial number is a
  board's key only when no other connected board of its USB id has it (a CH340 gives none; an older CP2102 gives every board
  `0001`; ST-Link V2 clone dongles one serial number); else its key is its port (its serial port's address, arduino-cli's,
  stable while it stays in the same USB socket), or none. Identify's rows take that key (This One stores the port; an
  Arduino's Show Sign resets it by its port; a board whose programmer picks it by serial number, an FPGA's or OpenOCD's,
  signals among several only by a serial number of its own: `… has a serial number another connected board shares: its
  programmer cannot pick it among the others`); Choose the Board and Use This Board the same. A stored serial number that
  several connected boards share takes none of them (`uno: 2 connected boards share the serial number 0001 (…): identify the
  one to use (by its port)`), and Program refuses a board picked for a programmer that picks by serial number when another
  connected board has that number too (`its board's serial number … is another connected board's too: its programmer cannot
  pick it (…)`).
- The MCP's `program_board` with `device` and `identify` (`true`: the boards listed, numbered, each with its sign; `N`: board N
  signals, a board with no serial number said so: `board 1 (no serial number) signals: …`), `use` (a serial number stored as the device's board on this computer) and `forget`.

The local server lists the devices, read only (`server/usb-devices.js`): macOS's `system_profiler`, Linux's
`/sys/bus/usb/devices`, Windows's `Get-PnpDevice`, and arduino-cli's `board list` for a serial port's address (an
upload's). config.json's `paths["usb-devices"]` names a command printing them as JSON instead. The Bench row's
**Connected Boards** says the devices and each device's board; the MCP's `check_drawing` with `boards` gives them. The
browser edition sees only a board it was given, when it programs it.

## Try it

**Try it is the only way to run a design on its board or its bench** (#7927, #8051, the maintainer's decisions): there
is no Emulate. Try it on the bench runs everything on it, its boards drawn and run in real time with their programs,
instruments and cables; a device's Try it runs that device alone on its board (#7785). Every Try it of an FPGA is the
same, from the Design pane's rows, the bench, its toolbar, the Processes and the MCP's `try_it`: one engine, the bench's
co-simulation scheduler (`core/bench-sim.js`), a device alone one device on its bench. The bench's
Try it and a device's Try it are this section's runs (#8051's phase 5).

**An FPGA in Try it** runs on its drawn board, with every peripheral the board has (#8051):

- **Its board's peripherals**, a board model beside its device in the bench's worker: its LEDs and digits, switches and
  buttons, the VGA monitor (`core/vga.js`), the LCD, the board's own USB-UART as a terminal, the rotary encoder, the
  power switch, the XADC, the header modules and Pmods, the presses held; under the compiled engine and the
  event-driven one alike.
- **Its design** as a lone board's was built: its clock's period from its constraints (not a fixed 50 MHz), its timing
  generics scaled in its RTL (`autoTimeScale`), its model (its RTL, or one its toolchain makes) and its **engine**:
  compiled by default, **event-driven** chosen per FPGA in its box (X values, the design's messages; a bench runs
  at its slowest device's pace), or when its design cannot be compiled.
- **Its box** per FPGA, in the bench's Try it panel's body (#8372 phase 4; the old view's side panel before):
  Watch and the oscilloscope (on any bench, kept per device under its top module's key, silinx.json's `emulator`), its
  model, its engine, its timing scale; and, when its constraints wire them, its **VGA monitor** (640×480, its timing's
  summary under it; every colour depth of the boards' connectors, up to 8 bits a colour, each pixel's bits kept whole,
  a frame its pixels and its colours' widths, never a table of every colour, so that a frame costs the same at any depth,
  #8499) and its **serial terminal** (its baud rate, Clear, a line typed sent on its RX pin) (#8372, the
  maintainer's decision of 2026-12-14: `fpgaPanelViews` of `web/js/bench-emu-fpga.js`).
- **Its character LCD** (the Spartan-3E's and -3A's Starter Kits', the DE2-115's) is written live on the board's
  drawing, on its glass, its custom characters drawn from their dots, nothing while it is off (#8372, the maintainer's
  decision of 2026-12-14, "No desenho da placa": the board's `lcd` place, `web/js/circuit-draw-board.js` `lcdCells`), as
  the Explorer 16/32's LCD is.
- **Its rotary encoder** (the Spartan-3E's and -3A's Starter Kits') is turned on the board's drawing (#8496): its knob
  where the board has it, pressed as a button (ROT_CENTER), and ↺ / ↻ beside it, as a circuit's encoder turns: a click a
  detent (ROT_A and ROT_B in quadrature, `core/bench-emu-fpga-io.js` `knobSteps`, the MCP's `try_it` `rot` control's),
  its mark turned 18° a detent; a knob its design does not read does not turn.
- **Its power switch** is clicked on the board's drawing (#8505): off, the board dark and its switch drawn down (a lying
  one to its OFF side, Terasic's red push button pressed in); on again, its design started again from now (the console
  saying when the event-driven engine cannot), as the MCP's `try_it` `power` control. Every FPGA board's drawing has
  one where the old view had it, the DE0-CV's red button too (#8504: a place of its drawing, as the DE1-SoC's).
- **A button kept pressed** (#8512, the old view's): a board's button Shift+clicked stays pressed until it is Shift+clicked
  again, then is let go at once, paused too (a hold the person made and ended: a design that needs a longer press); clicked, it is pressed while the pointer is down, then held until the design
  has run with it (#3109, #8457); a Power cycle lets every button go (#8508).
- **No menu while it runs** (#8506, the old view's #1985): a context menu over a part of the bench (a finger's long press
  holding a board's button on a tablet) opens none, Silinx's nor the browser's.
- **Its clock in the console** (#8496: the old view's note under its board): once, when Try it first runs, a line per
  FPGA, `Try it: bench: <device>: Clock clk: 50 MHz on the board` (assumed when its constraints have none, a manual clock's
  buttons, or no clock), and after it `· not emulated: …` the parts its design wires that the run does not show (not its
  LEDs, digits, switches, buttons, knob, its LCD when its drawing writes it, its VGA monitor, its serial port's lines);
  what a wire of the run joins, a cable's or the bench's circuit's, is emulated (#10218): a connector (`ja`) is listed when
  the design's ports on it are all on no wire, by the pins that are on none (`JA3`) when only some are, and not at all when
  every one is on a wire; an information, no warning (`core/fpga-note.js`; the MCP's `try_it` gives the same in its result's `notes`). The bench's
  Try it runs its boards headless, drawn on the bench (the old view's boards gone, #8372 phase 6).
- **One list of rates** for every Try it: Real time, Max speed (the scheduler's windows run unpaced), ½, 1/10, 1/100 and
  1/1000 of real time; a bench holding one FPGA and no processor has its clock's rates too (100 kHz … 1 Hz: the FPGA's
  clock slowed).
- **What an FPGA board shows in a frame** is what its design did in the board's time the frame covers: a LED (and a segment
  of a display with no anodes, `HEXn`) at the share of it that it was lit, a multiplexed display's digits by the
  persistence of vision (one not lit in the frame stays as it was until the scan has passed it). In a frame with no clock
  cycle (a clock slowed to 10 Hz or 1 Hz, or no time gone by) each signal counts at its present level, on both engines: a
  lit LED stays lit, the digit whose anode is on shows its segments and the others stay as they were (#10301).
- **What the bench's own lamps show in a frame** (`core/circuit-lamps.js`, #10483), drawn and in the MCP's `try_it`: an LED (a
  bar's, a shield's) at the share of the circuit's time in the frame that it was lit, as a board's; a 7-segment display's
  segments by the time any of the display was lit, seen for 25 ms of the circuit's time after it was last lit, as the
  Multi-function Shield's digits: a multiplexed display's digits all show, as bright as one always on. With no time gone
  by, each as it is now. The report of `try_it` says each on or off (`leds`), and how bright (`glow`, 0 to 1) for the parts with
  a lamp lit part of the time alone (#10511). The time is counted when a level changes: a circuit whose levels stay costs the run nothing (#10482).
- **The checks before it runs**, every Try it the same: every file saved, the drawings' code made, each FPGA's Check
  Syntax, its pins (I/O Pin Planning offered when none are set), constraints made for another board regenerated, its
  model made, the processors' firmware built; then it runs, and runs again when a design or its pins change, its
  settings kept (a netlist model's run says it is the one before instead).
- **Try it Properties…** (the bench's row's menu, and each FPGA's, #11304): which devices run, each FPGA's model, engine and
  rate. They are kept under silinx.json's `system.emulate.nodes` and `system.emulate.models` (the keys keep their names:
  no format change, a project of before read as it is); the MCP's `set_process_properties` sets them by `try_nodes` (no
  `emulate_nodes`; `null` every device, `[]` refused as the dialog refuses none ticked, #8617). No keyboard shortcut runs Try it.
- **The MCP's `try_it`** with a device or the bench says every peripheral after its run: the LEDs, the digits, the LCD's
  rows (`lcd`, null when it is off; a character code that is not ASCII's as `?`), the bytes the board's serial port sent
  over the whole run (`serial`), its VGA monitor (`vga`: its timing's summary and warnings, the colours of its last frame
  and the frame's checksum, its pixels' CRC-32; `vga_image` writes the frame as a PNG to the exchange folder, a new file
  as an export's: `server/mcp-vga.js`), the XADC, the modules; its `controls` set the encoder, the terminal's input and
  the power switch as well as the switches and buttons. Decided at night (#8051, for the maintainer to revisit): the
  frame's image only when `vga_image` names it (no file written in the user's Downloads by every run);
  `set_process_properties`' result keys follow `try_nodes`: `tryNodes`, `tryModels` (`emulateNodes`, `emulateModels`
  before), its text "The bench's Try it runs …".

**Built** (#8051's phase 1a): a bench's FPGA device is compiled with what its board shows watched
(`core/emulate-board-watch.js`: `boardWatch`, `BoardReader`, shared by `core/emulate-compiled.js` and
`core/bench-sim-compiled.js`): its LEDs and digits counted cycle by cycle, its LCD's transfers, its serial port's TX
decoded, its VGA monitor's frame (`core/bench-emu.js` `fpgaShows`: `{ leds, digits, lcd, serial, vga }`, the frame only
where it is asked for); its clock its board's, at its period. Phase 1b: an FPGA's engine chosen
per FPGA (`core/bench-engines.js`: `ENGINES`, `nodeTiming`; compiled by default), the event-driven one an `EventNode`
reading its board (its LEDs, digits and LCD; no VGA nor serial port), its timing generics divided
(`autoTimeScale`, the console saying so) on the event-driven
engine only; a module that does not compile for the compiled engine runs on the event-driven one, with a warning in the
console that says why (`systemInputs`' `fallback`, the page's Try it and the MCP's `try_it`): its netlist not made, or made
and refused by the compiled engine (a combinational loop: compiled once, checked only, before the run, #8172); its module
elaborated with its device's primitives (a DCM, a block RAM, a buffer: their cells in its netlist, the page's `prepareHere` and the MCP alike, #8167; an XADC's design on either engine, its box
shown, #8166, #9252). Phase 2: the MCP's `try_it`
says an FPGA's LCD, serial port and VGA monitor; `try_nodes`. Phase 3a: the bench's Try it's view draws an FPGA's board
with its LCD (its custom characters too), VGA monitor (640×480, its timing's summary under it, the frame
asked of the worker at most 30 times a second while it is drawn) and serial terminal (what its TX pin sent, at the baud
rate chosen, 9600 at first, Clear; its pins in the console; its TX a design's output on the board's serial TX pin, never a
bidirectional port: an I²C bus's SDA on the pin a Pmod's UART would use is no serial port, its traffic no bytes, #9170),
from what the worker says the board showed
(`web/js/bench-emu-fpga.js`; `core/bench-host.js`' `run` with `vga`, `baud`); the VGA monitor and the serial terminal
with the compiled engine only, the console saying so on the event-driven one. Decided at night
(#8051, for the maintainer to revisit): phase 3 in three parts, 3a the board's LCD, VGA monitor and serial terminal, 3b
each FPGA's side panel (Watch, the scope, its model, its engine, its timing's scale) and the rates, 3c the encoder, the
XADC, the modules, the power switch and the line typed to the serial port's RX (their core with them). Phase 3b: the
bench's Try it's side panel has each FPGA's box (`web/js/bench-emu-side.js`): its model, its engine (Compiled, or
Event-driven: the bench run again on it, its timing generics divided and said; the VGA monitor and serial terminal not run
there, said) and its timing generics (their values, and divided their values in the run) with their divider, a
Timing list (#8135: real (÷1), ÷10 … ÷100000; chosen, the bench run again with it, said; not chosen, the
engine's: real on the compiled one, `autoTimeScale`'s on the event-driven one; the MCP's `try_it` `timing`, { id: k }); its rates the one list (Real
time, Max speed: the run unpaced, 1/2 … 1/1000 of real time; a bench of one FPGA and no processor its clock's too, 100 kHz
… 1 Hz: its clock slowed to that many cycles a second), a rate changed paced from where the run is. The MCP's `try_it`
takes `engines` (`{ id: 'compiled' | 'event' }`, an engine of no FPGA of the run refused), the event-driven FPGA's timing
generics divided and said as the page says them. Decided at night (#8051, for the maintainer to revisit): Watch and the
oscilloscope go with 3c (the worker reading a device's own signals); an FPGA's engine chosen in its box is kept while the
view is open (Try it Properties… keep it with phase 5). Phase 3c: an FPGA board's rotary encoder (its knob's ⟲ / ⟳, ROT_A
and ROT_B in quadrature, a detent's four states 1000 of its clock's cycles each), the line typed to its serial port's RX
(the line and a CR as UART frames at the baud rate chosen, Send or Enter) and its power switch (off: the board dark, what
it sends not shown; on: its design started again from now, its registers as after configuration, its LCD blank; the
event-driven engine's goes on as it was, the console saying so) are the worker's (`core/bench-emu-fpga-io.js`;
`core/bench-host.js`' `sequence`, each board's sequences queued in the run's time, and `power`); the modules on its
headers (#5641) drawn and driven as the board's own parts, its buttons, switches, LEDs and digit enables at the level the
design's top is given (its generics `BTN_LOW`, `SW_LOW`, `LED_LOW` and `AN_LOW`), as the bench's parts are (#10608); a switch's or a button's bit with no pin rests off, at '1' where the
top is given it active low (#10607). The MCP's `try_it` (and a stimulus file's) `controls` take an
FPGA board's `rot` (`value`: detents, clockwise above 0), `rx` (`value`: a line sent with a CR, `baud`, 9600 by default)
and `power` (`on`); a board switched off said "power off". Decided (#8051, for the maintainer to revisit): phase 3c in
two parts, 3c the inputs above, 3d the XADC, Watch and the oscilloscope (the worker reading a design's own signals).
Phase 3d: each FPGA's box has its Watch (the design's signals by their names from the top, their values after each run
on either engine), its oscilloscope (two channels, a one-bit signal or a vector's bit each, what changed since the last
state, on either engine: the event-driven engine's waveforms, or the compiled engine's two probes, #5383: compiled into
its code with its board's watch, `compileNetlist`'s `watch.probes`, each set on a net while it runs, `CompiledSim.probe`,
no recompiling, sampled after each rising edge of the main clock as its pins are, so exact for its synchronous signals,
a change from an input seen at the next edge; the channels' tips say so; a behavioural design's netlist keeps its own
signals' names, an alias as `tick <= cnt(2)` too, `prepCommands`' opt_clean without -purge, a netlist of logic primitives' purged as before, so that the compiled
engine's Watch and probes read its internal signals, #9235) and, a design
with an XADC, its analog inputs (its die temperature, VP / VN and VAUX0..15, on either engine: the compiled one's model of
the XADC, `core/compiled-prims-xadc.js`, keeps them in registers of its netlist a run sets, `CompiledSim.poke`, #9252); the Watch and the scope kept in the project (`emulator: { <module>: … }`, its key kept
from before #8051), shown again when the bench runs again. The worker reads them
(`core/bench-emu-watch.js`; `core/bench-host.js`' `watch`, `scope`, each state's `looks`, and `xadc`). The MCP's `try_it`
takes `watch` (`{ id: [signal] }`: their values at the end, its text's "<id>'s Watch: …" line, `data.watch`) and an
`xadc` control (`input`: temp, vp or vaux0..15, `value` °C or V, `instance` when the design has several), and its
`scopes` an FPGA's oscilloscope (#5383, `server/mcp-bench-scope.js`: `{ id: { ch1, ch2, tdiv, vdiv, … } }`, its channels
by their names from the top, the project's channels and settings under those given; recorded from the run's start, its
screen at the end, each channel's measurements on a line "<id>'s oscilloscope: CH1 an(0) f 250 Hz, T 4 ms, D 75 %, Vpp
3.3 V, Vavg …; CH2 …" and in `data.scope`; a channel off said "off"; an FPGA's id and a bench oscilloscope's in the same
`scopes`; its waveforms are the view's, simulate gives a run's waves).

**Try it's one front door** (#8051's phase 4, `web/js/try-it.js` `tryIt`): every Try it of a device or of the bench (a
device's row, the bench's row, its toolbar's Try it, a link's) checks first: the open documents saved, the project read
again when another program changed a source or a drawing the page is not told of yet (#10378: the change runs at once and
is no change of the design after it), the drawings' missing code made, each FPGA that runs through its Check Syntax
(its hierarchy's errors in the console and the Errors tab, nothing run); a lone FPGA also its pins
("Pins not set", I/O Pin Planning one click away) and its constraints its board's (another board's: said, their
regeneration offered); then the firmware and the models made, as before. It runs again when the design changes (a
source saved with a change, a drawing, its pins): "Try it: the design changed: run again." (the bench's "Try it: bench:
…", a device's "Try it: basys2: …", its pins read again, the constraints' as they are then, #8456), its checks first and quietly, its engines and its rate kept, the document in front kept in front (one the person brings
forward while it runs stays there, #8175); the project read again is no change: Try it takes the design once it is read
(#9537); a netlist model's
run is not, said once ("the design changed — the <model> model tried is the one before; try it again to update it.").
A netlist model with a cell or an entity that has no model (it would run as an empty black box) is said, each error an
ERROR line of the console, and asked (#8135, `core/model-errors.js`): "The design has N
elaboration error(s), … The results will not match the hardware. Run anyway?"; No: nothing runs ("Try it: <name>: not run
(<id>'s <model> model has errors)."); the MCP's try_it runs it and says it in a WARNING line.
The MCP's `try_it` checks the same:
each FPGA that runs through its Check Syntax first, its errors the tool's ("Try it: basys2: top has 5 error(s)
(check_syntax): …"). Decided at night (#8051, for the maintainer to revisit): the pins' alert and the other board's
constraints are a lone FPGA's only (a bench's FPGA's pins are its constraints file's, their problems the
run's warnings, as before); the run again is said in the console. Each FPGA's engine (#952,
#8135): the user's last choice in its side panel, remembered by the browser for every project (`silinx.emulator.engine`,
its key kept from before #8051), else the compiled one, or on a slow device (a phone, a tablet, under 4 processor cores or 4 GB)
the event-driven one, its console note saying why ("the event-driven engine by default on this device (2 processor
cores): choose Engine ▸ Compiled…"); each run says in the console how each FPGA runs (compiled at up to the board's
rate, or its HDL at a reduced rate) and, with a 7-segment display, the display's persistence (#5292;
`web/js/bench-emu-side.js` `tryEngine`, `engineNotes`). Decided at night (#8135, for the maintainer to revisit): the
engine is the user's preference, not the project's (not kept in Try it Properties).

**A lone device's Try it: the toolbar and the flow** (#8051's phase 5b, its second part): a lone device's Try it runs its
top module, whatever module the Design pane has selected, with no question (#8467, the maintainer's: #223 asked
first, OK or Cancel). The Implementation tab's processes and the device's row menu always run the top, the tree's row naming it, and so do the
toolbar's Implement and Try it; its Processes (the Design pane's, Implement's) have no Try it row (#8444, the maintainer's: they had one). The main toolbar's **Try it** and its design flow's step **Try it** ("Try it: the design on its
board") are the project's Try it (`web/js/try-it.js` `tryProject`), a
lone device on its board, a bench of several devices' whole bench; enabled with a top module or a bench,
hidden in a project with no device, as before. The Tools menu has no board view of its own (Try it is the device's row's menu's and the
toolbar's), nor has the MCP. A lone FPGA's
Try it runs on its behavioral model or on one of its netlist models, its Try it Properties' (#8118, below, An FPGA
device's models), as the MCP's `try_it` does. The flow step's key is `try` (`emulate` before #8051).

**Every FPGA runs in Try it** (#8051's phase 6b, engine B): there is no board view of its own (the Board Emulator,
`openEmulator`, its module `emulator.js`, its toolbar, side panel, serial terminal and compiled engine's worker,
`emulate-remote.js`, were removed). What both used stays, in modules of its own: the boards' drawings (each board's
art and its parts' places, `web/js/emulator-<board>.js`, registered in `web/js/circuit-draw-board.js`: the bench's; the
Board Emulator's DOM layouts, their breadboard kits and their parts' style gone with #8540, their parts' DOM,
`emulator-board.js`, the LEDs' look and the print view with #8372 phase 6), the Try it panel's boxes' style and the
7-segment digit (`web/js/emulator-style.js`, the bench's drawing's and Try it panel's), the compiled
engine's Yosys (`web/js/emulator-yosys.js`, Verify's and the exercises' too), the scope and the XADC panel. A view kept before (a reload, a design link's `ui=`, a followed owner's) with an old board view's document (`emulator:<top>[@<model>]`) opens nothing in its place, without a message (its other documents open as before);
a shared project's follower follows only Try it. The console's emulation lines are Try it's, Design's (no filter of their own, #8386). No text the app shows names the Board Emulator (#8183): the netlist models' lines ("Post-Synthesis model for Try it, with the design's own generics: …"), the MCP's `emulator` property ("<project>: Try it on <module>: Watch …") and its tools' descriptions say Try it; its labels' translations went with it. A lone FPGA's netlist models run on its
board in Try it (#8118) and as waves (Simulate Post-… Model); a model's line, once it is made, offers the
Simulation view alone ("Post-Map simulation model: … (simulate it in the Simulation view).", #8942). `core/emulate-compiled.js` stays: the
examples' unit tests run their designs on it as a reference.

**One task: Design** (#8051's phase 5b, its third part: no Emulate task; #8388: no Implement task, Design's
Implementation tab; #8545: no Simulate task, Design's Simulation tab): Design is the only task (`core/tool-descriptors.js`
`barTasks`: a tool's tasks but the side panel's pages; `hasTask`, no `emu`, its `sim` and its `impl` pages of Design's
side panel, `page: true`, their tabs there only when the tool has them; docs/UI-GUIDELINES.md's task bar).
The task switcher's and the narrow screen's tab bar's buttons are **Design, Simulate, Implement, Collaborate** (#8388):
Simulate, Implement and Collaborate bring Design forward on its Simulation, Implementation and Collaboration tabs, Design
on its Design tab,
each showing the side panel if it was folded; Collaborate is off with no Collaboration tab (no git and no live sharing),
never hidden (`web/js/tasks.js` `press`, `barButton`: the button pressed by the task and the tab in front).
With no project every button is off and the empty document area shows Start, the Start page's icon and "Open or create a
project." (in the browser edition, after a refresh that needs the workspace folder's permission again: the project that waits
for it, why, and *Reopen <project>*, #9997) (#8388; Design's button stayed on before, #1260). A view kept with the old Emulate task in front reopens on Design,
with the old Implement task (or the Program task before it) on Design with its Implementation tab in front, and so does a design
link's `ui=` (`core/design-link.js` decodeUi: its page `impl`). What the Emulate task held is
elsewhere: Try
it (a device's row's menu; a bench of several devices' Processes, an FPGA's models under it; the bench's row and Processes;
the toolbar; no row of a lone FPGA's Implementation tab, #8444), Try it Properties… (the bench's Processes and row menu),
I/O Pin Planning (the Design page, #8085), the constraints and memory images (the Files view; the Implementation tab held
no list of them above its processes after #8444, the maintainer's: it holds the project's tree and its processes alone). The MCP's tools name no task: `run_process`, `get_report` and the rest
run the implementation's processes by name, as the Implementation tab does (`web/js/tasks-impl.js`; nothing changed
there by #8388). A drawing running the bench's Try it is a board, a Design task's document (`web/js/tasks.js`
`isBoardRun`): on a narrow screen (under 1024 px) it folds Design's side panel, its room (#1463, #5299, #8511: the viewer's
choice kept while one runs, the panel shown again once it stops, `arrangement`'s `board`); its zoom the circuit editor's
(Try it's own view's document, `sysemu:…`, and its board's fit and zoom, `tasks-emu.js`, `bench-emu-zoom.js`,
gone with #8372 phase 6); on a phone (#5121, on the bench's Try it #8520, the
maintainer's decision, 2026-12-14), each FPGA board's switches and buttons repeated for a finger in its box of Try it's
panel, 44 px each, in the board's order (its silkscreen's, left to right), each with its name (SW0, BTN1) and the design's
bit it drives ("—" and dimmed for one the design does not use): a switch's tap toggles it, a button is held while the
finger is down, the same input as a tap on the drawing (the run's face's `board`), both showing the run's state, paused
too (`web/js/circuit-try-touch.js`, `web/css/phone.css`; none on a desktop or a tablet); the Try it panel at least 55% of
the drawing's height on a phone, its bar wrapping there; its modules outside the board, the VGA monitor and the serial terminal,
always in its FPGA's box in Try it's panel, folded and docked with it: no "Show" menu to hide one, the old view's #2522
gone with it, the maintainer's decision on #8372, 2026-12-14), the Design task's console filter
showing the emulation's lines with the design's checks (`web/js/messages.js`). A reload comes back to Try it's board,
run again on the bench's drawing (#163, #8135, #8465): while Try it runs, the bench's key in the view kept is
`bench-try:` (the project's own device), `bench-try:<node>` (a bench's device), `bench-try:<node>@<model>` on a netlist
model (`web/js/try-it.js` `reopenKey`, `web/js/view-state.js`) or `trybench:<file>` (the bench's own Try it); stopped, its
drawing's own again, and a reload does not run it (the old Try it view's key, `try:…`, a view kept from before, runs
it on the bench's drawing too, #8372 phase 6); a device no longer on the bench is not reopened, and nothing is said. A shared project's
follower follows the owner's Try it on the bench's drawing (#4002, #8135, #8478): the owner's view sends the bench's
drawing by its own key while it runs (`circ:<file>`, `web/js/view-state.js` `liveKeyOf`: its `bench-try:` / `trybench:`
key is the owner's reload's, opening it starts nothing), and its run goes through the `try` channel as the bench's kind
(`core/collab-try.js` `bench`: running or paused, its rate's value, each board's switches and buttons and the bench's
own parts' inputs as set, its boards' knobs' detents (the Spartan-3E's and -3A's Starter Kits', #8496), its circuit's
encoders' turns): the follower's own bench Try it started and stopped as the
owner's, those put on it as a click puts them (`web/js/circuit-try.js`, `circuit-try-bench.js` `follow`), its own time.
A follower, a viewer or an editor alike, sends nothing of its run: its own click on its board, its Run / Pause, its rate,
its Stop are its own, browsing alone, and never reach the owner's run, which no follower pauses, stops or starts again;
the MCP's `follow_project` gives the owner's run (`Their Try it of the bench …: running at …, n of m switches and buttons
set on.`, and its data). A design link's layout naming the old Emulate
task (`t: 'emu'`) opens on Design (`core/design-link.js` `decodeUi`); the collaboration's follower is never told of it
(`core/collab-channels.js`). The MCP's runs are `try_it`'s; `project_info`'s tree is the Design
pane's and Simulate's and Implement's. Decided at night (#8051, for the maintainer to revisit): Try it's board opens in the Design task (not a task of
its own); on a narrow screen Design's side panel folds for the board; Design's console filter shows Try it's lines. The console's tabs are All, Design, Simulation and Implementation (the
maintainer's decision, #8386): Try it's lines are Design's, with no tab of their own (a Try it tab, Emulation before
#7925, until #8386).

**Try it's links and labs** (#8051's phase 5a, #7927's answers 2, 3 and 6): a design link has no `emulate`
view any more (`core/design-link.js` `LINK_VIEWS`: `try`, `simulate`; an old link with `view=emulate` refused as any
unknown view, "the link's view 'emulate' is not one of try, simulate", no mapping kept); its `view=try` on the top
module, an HDL one too, on a board is the device's Try it on its board (`onBoard`; another module not a drawing refused
as before); Share Project…'s Open in lists the project only, Try it and Simulation. The stopwatch lab
(`stopwatch-emulator`, its id kept: links and progress name it) is "Try it on the board", its step `try` (the device's
row ▸ Try it). The MCP's `link` the same (`view`: try or simulate); a bench run with controls and no name of its own is
named Try it's ("Try it: bench", "Try it: a, b"), the MCP's `simulate` having no controls (`try_it` runs the bench).

**Share Project…'s Module list** (#8533): it offers only the modules the link's view opens, built from the link's own
check (`core/design-link.js` `linkModules`, which keeps the modules `viewProblem` takes): no offered choice gives an
error. A module is one of the design's: an HDL file's entity or module, a drawing's module as its HDL makes it (on the
bench, where the drawing has no HDL file, its HDL made in memory, #8219), a C / C++ source's; never an entity a drawing's
HDL adds for its symbols (a schematic `s`'s `s_fdc` for its FDC), which the compiled design holds but is no module of
its own. Open in Try it lists the drawings Try it opens and the top module on its board; Simulation the test benches;
the project only the design's modules. A module the link cannot open is left out rather than offered and refused; with none left (Try it of a project whose
only module is HDL on no board) the list is empty and the window says why, as before, with no link. The
MCP's `link` (`make`, its `top`) takes the same check: `s_fdc` refused, "the design has no module 's_fdc'".

The bench's Try it:

- **Each device's board is drawn**, side by side: the FPGA boards' existing drawings, and new drawings of the Arduino
  Uno / Nano, the Pico and the ESP32 DevKit, Silinx's own, made from the KiCad footprints of the catalogue. The
  cables are drawn between their connectors.
- **Every part is interactive**, as today.
- **A serial terminal per UART**, and per microcontroller's console.
- **The peripherals are set while running**: a potentiometer turned, a sensor's temperature changed.
- **The cables' decoded traffic**: in Try it, the decoders' lines in the console (`web/js/bench-emu-view.js`); a Simulate run's link
  inspector (`web/js/bench-sim-view.js`) shows each cable's decoded bytes with their time.
- **The bench's waves**: one VCD with every device's signals and the cables' named signals, in the waveform viewer. A
  Simulate run records every pin of its processors (#6550: `core/bench-waves.js` `recordNodes`, the scheduler's
  `record` and `hold`): each pin once, its level on the board (what the device drives; an input, or one it only pulls up,
  what reaches it: a cable, a header pin or a button held by the stimulus or a click), its pins on no cable too, those that
  were ever 0 or 1. A Try it run, which has no end, records none. The stimulus file's `controls` hold a processor's
  free header pin (`{ "node": "uno", "control": "D2", "value": 1, "at_ns": 1000000 }`, 0, 1 or `"z"`, #5885).
  Its FPGA devices' every output too (#6651: `systemFromInputs`'s `record`, `core/bench-sim-compiled.js` `recordedPins`:
  their cables' pins first, then the top's other outputs and inouts, each bit; their cabled inputs as their cables reach
  them), and each UART cable's bytes beside its line (`<link>_byte`, 8 bits: a byte from its start bit to its frame's end,
  unknown between; its frame the plan's, `wireFrames`), so the bench's whole run reads on one time scale.
  A recorded processor's registers too (#6651: the adapters' `regNames` and `watchRegs`, an AVR's r0..r31, SREG and SP, a
  PIC24's W0..W15 and SR, their PC left out; `sim.regs`, a scope `regs` under the device): at most `REG_CHANGES` (500 000)
  changes a device, then every register unknown from that time (`sim.regsCut`), not warned; the waveform viewer lists them
  in its tree, not as rows until added.
- **A processor's variables and registers** (#6558): an assembly program's named data (an AVR's `.dseg` labels, a PIC24's
  `.bss` ones, each its bytes to the next label) are waves of their own under the device's `vars` scope, of 8, 16 or 32
  bits (a buffer over 4 bytes left out), each change kept at its instruction's time (the adapters' `watchVars`). Its
  source is assembled again when the run is made and matched with the firmware it runs (`core/program-vars.js`): a source
  edited since its Build, or a sketch's or C program's firmware, has none (their `.elf`'s symbols: a later issue). Its
  registers are not waves (they change at almost every instruction): the Simulate view shows them when the run stops
  (`Registers of uno at 1 ms`: an AVR's r0..r31, SREG, SP, PC; a PIC24's W0..W15, SR, PC), the MCP's simulate gives them
  (`registers`).
  A MicroPython program's globals are its variables too (#7070, `core/micropython-vars.js` `pyVariables`): those found in
  its source that change (assigned more than once in the module's lines, its top level and its blocks', not a def's;
  changed in place; a `for`'s; declared `global`), at most 32, a wave of 1 bit when given only True and False, else of
  32 (an int's two's complement; another type, or none yet, unknown). `systemFromInputs` marks a recorded run's
  MicroPython firmware `watch`. An ESP32's, a Pico 2's and a micro:bit's engine (`core/esp32-python.js` `_watch`) reads
  them after each line, its time not moved (each line 1 µs): a change at the end of the line that made it, its engine's
  `var` event. A Pico's (rp2040js) program is hooked for it as Try it's is (`core/micropython-debug.js`, its setup's
  `_dw`): each hook writes the changes into its flag's buffer, and the device reads them as the hook ends, its clock still
  meanwhile; its program starts later (its setup typed first), and the watch can make a turn of its loop some tens of µs
  longer (20 µs measured with MicroPython 1.29.0, #11271).
  A variable never an int is left out of the waves.
- **Breakpoints and stepping** (#6565, `core/bench-breaks.js`): a click in the gutter left of an assembly program's line
  numbers (a processor's `.asm` or `.s`, `web/js/editor-breakpoints.js`) sets or clears a breakpoint, a red dot, kept in
  the Simulation Properties (`system.simulate.breakpoints: [{ file, line }]`; a line with no instruction its next
  one's). A Simulate run (Simulate Device, Simulate Bench) stops before its instruction: `Simulate Device uno: uno stopped
  at uno/blink.asm:9, at 250 ns.` in the console (a link to the line), the registers shown; **Step** runs one instruction
  of the stopped processor, **Run** goes on to the next stop. The line's address is its instruction's, from the source
  assembled again and matched with the firmware (the assemblers' `code`). While a processor has breakpoints the
  scheduler's windows are at most 1 µs (`BREAK_WINDOW`), so a stop ends the run soon after it, every other device run to
  that window's end. When it goes on, the stopped processor runs to that time first, before anything is delivered to it
  or another device goes on (#9617), so the resumed run is the run with no stop, with several devices on the bench too:
  every pin's, cable's, variable's and register's changes at the same times. Two processors that stop in one window each
  have their stop, in time order, the second's as soon as the first has caught up. A run that stops calls each engine's
  `hold()`, where it has one: a device that keeps a wall clock does not count the stop as lag. The MCP: `set_process_properties`' `simulation:
  { breakpoints }`; `simulate` stops at the first reached (`stopped: { device, file, line, time, pc }`, its registers). A Try it run has none.
- **Triggers** (#5497, `core/bench-trigger.js`): a condition on the bench's signals that stops a Simulate run as a
  breakpoint does, kept in the Simulation Properties (`system.simulate.triggers`), each `{ kind, on, … }`: `edge`, a
  device's pin (`uno.D13`, its level on the board as its wave has it) or a cable's wire (`serial_uno`), `edge` `rising`,
  `falling` or `any` (an unknown level is no edge); `uart`, a UART cable (both ways) or one of its wires, `byte` (none:
  any); `spi`, an SPI cable, a transfer's `mosi` and `miso` bytes (none: any); `i2c`, an I²C cable, `addr`, `dir`
  (`read` or `write`), `byte` (a data byte; none: the address stops it). Every match is a stop, at the end of the
  scheduler's window it falls in: `Simulate Bench: stopped by the trigger serial_uno byte 0x48 'H', at 991.083 µs.`, the
  time the match's own (an edge's; a UART byte's last stop bit's middle; an SPI byte's last sampling edge; an I²C byte's
  ninth clock). The windows are those of a run with no trigger, so the resumed run is that run; no processor is
  stopped with it, so the run goes on, with no step. A stop of a processor in the same window comes first, the
  triggers' once it has caught up. A trigger on a signal the run does not have is left out, a warning: `trigger: no SPI
  cable 'bus' in this run: left out`. In the interface, the simulation view's **Triggers…** (`web/js/bench-triggers-ui.js`)
  lists them, a row each, on the signals the run has; on OK they are kept and watched from the run's time on. The MCP: `set_process_properties`' `simulation: { triggers }`; `simulate` stops at the
  first (`stopped: { trigger, saw, time }`), its `debug: ['continue']` goes on to the next (`stops`). A Try it run has none.
- **The debugger** (#6609, #6541's phase 4a, `core/bench-debug.js`, after #6565's breakpoints): a stopped processor's
  steps in the view's bar, **Step Into** (to the next line's instruction, into a call; at a loop of one
  instruction, `for (;;) { }`, its next turn, #10474), **Step Over** (to the next line
  in its routine or a caller: a call run through), **Step Out** (until its routine returns: the next line in a caller),
  **Run to Cursor** (the line of its source's editor's cursor, a breakpoint used once; a line with no instruction its
  next one's), **Run** on; a breakpoint on the way stops any of them. **Pause** while it runs stops the first processor
  with a source before its next instruction (the run on until then, 100 ms at most, #8627), its steps then offered. At
  every stop (#9165) its line is marked in its source's editor (as SSim's test benches', #6650) until the run goes on, its
  registers are shown, and the run's lines (its stop, its call stack, its circuits' lamps and displays, in the interface's
  language) are the console's Simulation lines, shown under the Simulate task's filter. The adapters run such a
  program instruction by instruction and keep its **call stack**: a call is an instruction whose stack grew by a return
  address that is its next instruction's (an AVR's RCALL, CALL, an interrupt between two instructions: 2 bytes, the
  stack growing down; a PIC24's RCALL, CALL: 4 bytes, growing up), a return the stack back where it was before its
  call. When it stops the view shows its **Call stack** (each routine, the nearest code label at or before its PC, at
  its line; its callers at their calls) and its **Memory** (the data memory's rows of 16 bytes that hold its data labels
  and its stack's top, 64 bytes of it: its return addresses), the console its stop and `Call stack: wait
  (uno/blink.asm:19) ← blink (uno/blink.asm:15) ← main (uno/blink.asm:11).`; the report's `debug` ({ device, stack, memory
  }). The MCP's `simulate`: `pause` (its processor paused at the run's end) and `debug`, the steps after each stop
  (`into`, `over`, `out`, `continue`, `cursor:N`, N a line), each stop said with its call stack (`stops`; `stopped`'s `stack`
  and `memory`).
- **An Arduino sketch's C** (#6618, #6541's phase 4b, `core/elf-dwarf.js`, `core/c-debug.js`): Silinx's avr-gcc compiles a
  sketch with `-g`, as the Arduino AVR core's recipes do (its `.hex` the same), and Build keeps its ELF as text,
  `build/nodes/<id>/firmware.elf.b64` (base64; arduino-cli's ELF too). A Simulate run reads it when it is the firmware
  the device runs (its `.text` the `.hex`'s flash): its DWARF line table (`.debug_line`, 2 to 4) gives each line of the
  sketch's `.ino`, `.c` and `.cpp` its statements' addresses (a sequence the linker left out, at 0, skipped; an address
  of several rows its last one's), its symbols its routines (its functions and the Arduino core's, C++ names
  demangled) and its globals (the memory's labels, the waves' variables). The editor of such a file has the breakpoint
  gutter; a breakpoint is its line's first statement (or the next line's); Step Into and Step Over stop at another
  line, or at their own line's start again; a routine with no lines (the core's `main`, `digitalWrite`) is its name in
  the call stack, the start-up code's call of `main` left out. The MCP: Build (`run_process firmware`) keeps the ELF,
  `simulate`'s `debug` steps through the C lines.
- **An STM32's C** (#7068, `core/stm32-debug.js`, `core/bench-sim-stm32.js`): its firmware is its build's ELF (clang's
  or arm-none-eabi-gcc's, `-g`), so a Simulate run reads its own debug information: its DWARF line table (clang's
  DWARF 5 too: `core/elf-dwarf.js` reads a version 5 header's directory and file entries by their forms, `.debug_line_str`
  and `.debug_str` included), its C lines named as the project's (its build folder's `src/…` the device's folder's; Silinx's
  own startup and system files have no breakpoint), its symbols its routines and its globals in the SRAM (CMSIS's
  `SystemCoreClock` among them). Its adapter has the PIC24's hooks: `watchVars` (its globals of up to 4 bytes, each change
  at its instruction's end), `regNames` / `watchRegs` (R0..R12, SP, LR, xPSR), and its debugger (`ArmCalls`, the
  processors' `ProgramDebug` with an ARM call stack: a call an instruction that left its next one's address in LR and
  went elsewhere, an exception taken between two instructions, a return the PC back at a frame's return address); it
  checks a breakpoint before an instruction, never in a WFI's sleep, and its SRAM's rows from its SP (a full
  descending stack's). `systemInputs` gives an STM32 device's firmware its variables, debug information and breakpoints.
  A board's device (the Nucleos, the Blue Pill, the Black Pill) runs the `.hex` its Build makes, its ELF kept beside it in
  `build/nodes/<id>/firmware.elf.b64` (the server's arm-none-eabi-gcc's and the browser's clang's, as an Arduino's):
  `programDebug` (`core/program-vars.js`, `core/stm32-debug.js` stm32HexDebug) reads it when its loaded bytes are the
  `.hex`'s (none for a source edited and not built since). The editor of the device's `.c` has the breakpoint gutter;
  Simulate Device stops at its lines, shows its registers, call stack and SRAM, and its globals in the waves; the MCP's
  `simulate` does the same (`debug`'s steps, its globals and registers in the VCD).
- **A Raspberry Pi Pico's C** (#9231, `core/bench-sim-rp2040-c.js`): as an STM32's, by the same ELF reader and `ArmCalls`,
  before each of rp2040js's instructions; an exception is taken there, so its handler's first line can stop. Its call
  stack is kept from its start when it has source lines, else only in a stop or a step (#10395). The build
  makes each line a statement of the line table's (`-gno-key-instructions`) and gives `pico.h`'s inline functions no
  debug information (`nodebug`): their instructions are the calling line's. Neither changes the machine code.
- **An ESP32-C3's C** (#9232, `core/bench-sim-esp32c3.js`): as a Pico's, by the same ELF reader (a RISC-V's ELF) and `ArmCalls`,
  RA in LR's place: a call is an instruction that leaves in RA the address after it, 2 or 4 bytes on. A program that crashes
  loops in `Default_Handler`: Pause shows it in the call stack, called from the line that crashed. A watchdog's reset empties the
  call stack. Its registers are RA, SP … T6, by the calling convention's names.
- **A Zynq's PS program** (#4690, `core/zynq-ps-debug.js`, `core/bench-sim-zynq-arm.js`), of a device whose `psEngine` is
  `arm`: as an STM32's C, by the same ELF reader and `ArmCalls`, before each of the Cortex-A9 emulator's instructions, its node
  `<id>_ps`. Its lines are those of the `ps/` folder's C and assembly in the ELF Compile PS Program made; Silinx's own
  startup code has none. Its globals are the ELF's writable data in the on-chip memory (a constant is none), its registers R0
  to R12, SP, LR (its mode's), PC and CPSR. An exception's handler is called from the instruction that raised it, and
  out of it is that instruction or the next one, as its handler returns. Its variables, its registers and its pins (its
  PS LEDs, its registers in the PL) are in the waves, as the other processors'. The editor of a `ps/` file has the
  breakpoint gutter whatever the engine; a run by the C interpreter does not stop, and says so in a warning with the first one:
  `zybo: the breakpoints of its PS's program (zybo/ps/main.c:6) are not used: its C is interpreted. Set PS program simulated
  as to Compiled ARM code in its Properties`. The browser edition's clang makes each line a statement of the line
  table's, as a Pico's.
- **Its instructions** (#4690, `core/zynq-ps-code.js`): where a Zynq's compiled PS program stopped, the views show its
  **Instructions** after its call stack: up to 16 before the one about to run, which is marked, and 24 after it, each its
  address, its bytes as the memory has them now, its text (`packages/silinx-cortexa`'s disassembler, in the unified
  assembly language), its routine's name before its first one and its source's line where one starts. What is A32, Thumb or
  data is what the ELF's mapping symbols say; an instruction with no text (a floating-point one…) is `.inst` and its word, a
  constant `.word`. **Step Instruction** runs one instruction, into a call or an exception; the stop says its address first
  (`zybo_ps stopped at 0x5c (zybo/ps/main.c:5), at 19.5 ns`). In a Simulate run a click left of an instruction sets or
  clears a **breakpoint by address**. It lasts for that run alone, never kept in the project: after another compilation the
  address is another instruction. When the bench is run again (Restart, or Simulate again) the console says once which are
  gone: `Simulate Bench: its breakpoints by address (0x5c) were the last run's alone: none in this one.` An address where no
  instruction starts is refused. A Try it run has the instructions and the step, no breakpoints. The MCP's `debug`:
  `instruction`, and `address:0xN` (a breakpoint there for the run, then on; `simulate`'s only), each such stop said with
  its instruction, `stopped.code` the listing. The other processors, and the PS's C by the interpreter, have none of it.
- **A PIC24's C** (#7069, `core/pic24-c-debug.js`): XC16 compiles with `-g` (its `.hex` the same), and its Build keeps
  `out/<id>.elf` as the sketch's is kept (`build/nodes/<id>/firmware.elf.b64`, when it is XC16's ELF, elf32-pic30, its
  machine EM_DSPIC30F). XC16's ELF keeps a program word in 4 bytes (its 24 bits and a phantom byte) at its PC, and its
  debug sections with a zero after each byte: `.debug_line` is unpadded before its DWARF 2 line table is read
  (`dwarfLines`' second argument). A Simulate run reads it when it is the firmware the device runs (each `.text`'s words
  the `.hex`'s at their PC): its C lines by their PCs (its sources named as its build folder's `src/…` or as their own
  in the device's folder), its symbols (a C name with a leading `_`) its routines and its globals in the data memory
  (0x800 to 0x87FF; a dsPIC33EP512MU810's, #11044, 0x1000 to 0xDFFF), those of the sections the program writes, so no constant,
  whose window begins at 0x8000 (#11074): the waves' variables (`watchVars`, as an assembly program's data), the memory's labels. The PIC24's
  adapter and debugger are #6565's and #6609's as they are; the editor's breakpoint gutter is on a PIC24's `.c`. The MCP:
  Build (`run_process firmware`) keeps the ELF, `simulate` stops at a C line and steps.
- **An ESP32's MicroPython** (#6619, #6541's phase 4c, `core/esp32-python.js`, `core/esp32-engine.js`): the program
  runs traced line by line (its time), and the trace asks the engine at each line of the program (its `exec`'s
  frames, `<string>`) whether it stops there (`_silinx.debugging()`, `_silinx.at(line, depth)`: a breakpoint's line, Step
  Into's next line, Step Over's in its function or a caller, Step Out's in a caller, Run to Cursor's line, Pause's next
  line; its depth its frames' through `f_back`). Stopped, it sends its frames (`co_name:f_lineno`, the innermost first)
  and its globals (`repr`, 80 characters at most; MicroPython's frames give no locals) and waits (its Worker blocked, or
  JSPI's suspended call) until a command carries its step; its time stays where it stopped. The device
  (`core/bench-sim-esp32.js`) keeps the stop as the processors' (`takeBreak`, `resume`, `pause`, `debuggable`,
  `debugging`); the view's **Variables** panel in place of the memory, its top level named as its file. Its breakpoints
  are its program's (its firmware `.py`'s) lines, the editor's gutter on an ESP32's `.py`; one on a line with no code
  never stops, Run to Cursor's line is its own. A `while` loop's header stops at its first check only.
- **A Pico's MicroPython** (#6649, `core/micropython-debug.js`, `core/bench-sim-rp2040.js`): its real firmware (on
  rp2040js) has no `sys.settrace`, so its program runs with a hook on each of its lines, on the line itself (`pyHooks`:
  `_d(7, "bump");count += n`, `if _d(9, "f") or x:`, `for i in _d(4, "f") or range(3):`; none on `def`, `class`, `else`,
  `try`, `except`, `finally`, a decorator, `global`, `while True:`, a statement's continuation; a breakpoint there is the
  next hooked line's), so its lines' numbers and tracebacks stay as they are. The hook (`pyDebugSetup`, typed into its raw
  REPL before the program) keeps its call stack by `micropython.stack_use()` (a line's frame: the entries deeper than it
  popped), decides whether it stops as the ESP32's trace does, and stopped writes its frames and globals into a buffer of
  its RAM, a bytearray whose address it printed first (`\x1f@<address>`, taken off the console), and waits on its flag
  there. The device reads the flag after each instruction (stopped there and then), writes Pause and each step into it,
  and runs a hook with its clock still: nothing of its timers happens in a hook, and a stop costs no time but a few µs at
  most (after one, MicroPython 1.29.0's next lookup of a name can take 1.2 µs more, #11271). A run is hooked only when debugged (a breakpoint in its program; a Try it run; the
  MCP's `pause` or `debug`: `systemInputs`' `debug`), so that a plain run keeps its times: a hooked program starts some
  50 ms later (its hook typed in) and each line costs some 20 µs (its call).
- **A Pico's CircuitPython** (#6722): the same hooks on its code.py, but CircuitPython has neither `uctypes` nor
  `micropython.stack_use()`. The hook's Python is a module of its drive (`_silinx_debug.py`), imported by a first line
  of its own before the program's (`CP_PRELUDE`: the program's globals given it; its tracebacks' line numbers in code.py
  taken back by one, `cpTraceback`); it prints its bytearray's `id()`, the object's address, and the device reads the
  data's pointer there (MicroPython's `mp_obj_array_t`'s fourth word, `cpData`); as each hook begins the device writes the
  stack's use (the RAM's end less the core's SP) into the buffer, the hook's depth in place of `stack_use()`.
- **Try it's Pause** (#6627, #6541's phase 4d, `web/js/bench-emu-debug.js`, the panels `web/js/bench-debug-view.js`
  shared with Simulate's view): the bench's Try it's Pause stops its boards and its first processor with a source to
  debug where it runs (a window of 100 ms at most, the run ending at the stop: it stops before its next instruction or
  line, a program waiting between its lines too, #8627), says the stop and its
  call stack in the console and shows its **Debugger** (its registers, its call stack, its memory or its variables) with
  its steps (Step Into, Step Over, Step Out, Run to Cursor: the line of the file's editor's cursor), each run in real time
  until it stops again; **Run** goes on. On the bench's drawing (#8372 phase 3) its steps are on the Try it bar, after
  Power cycle and the rate, and its Debugger's panels in the Try it panel's body, shown only while its processor is
  stopped (the System Emulator's view had them in its toolbar and its side panel, gone with #8372 phase 6). A Try it run keeps no calls while it runs (at full speed): its call stack is what was called
  since its Pause (an ESP32's whole, from its frames). The MCP: `try_it` with `device` or `bench` takes `pause` and `debug` too.

**Its core** (#5212, `core/bench-emu.js`): each FPGA device's board is wired by its constraints (`boardWiring`: its module's
ports on its board's pins, the device's `pins`), each device its own engine in the scheduler. Its switches and buttons are
the inputs no cable drives (`setBoardInput`). Its LEDs and display are watched outputs, kept by the scheduler's `watch`
and shown on its board (`boardOutputs`). An Arduino's board shows its pins' levels and its LED L
(D13); an Explorer 16/32's its LEDs, buttons, R6, temperature and LCD (`core/bench-emu-explorer.js`, #5484). The bench's worker (`core/bench-host.js`) gets `init { emulate }`, `set`, and each `state` with what the
boards show since the last.

**A processor board's own serial port and header pins** (#5885). An Arduino Uno's, Nano's or Mega 2560's `Serial` (D1, D0) and the
Explorer 16/32's USB-UART (the MCP2221A on RF5 and RF4, the UART the program maps there through PPS) are a terminal of
their own, `<id>.usb` ("uno · Serial (USB) · 9600 8N1"), when the board is alone on its bench or with its shield (#6172), no cable takes the UART and no other wire (a shield's, a
GPIO cable's) uses its pins (`core/bench-usb-serial.js`: the plan's two wires and its terminal device `<id>_usb`); its baud
and frame are the device's UART interface's when it declares one on no cable, else 9600 8N1, and a wrong baud gives garbage as
on a real terminal. Its Real Board… joins the board's own USB serial port. A Leonardo's `Serial` (#10121), its
chip's own USB, is its `<id>.usb` too, always there and with no baud. A Pico's and an ESP32's USB console is their
REPL's (`<id>.repl`). An ESP32-C3-DevKitM-1's program in C has its console on UART0, the board's USB serial port (GPIO21 and GPIO20,
115200 8N1: its library's `printf`), shown as `<id>.usb` whatever else is on the bench, while no wire uses its two pins
(#9232). On the bench's Try it these terminals are in Try it's panel, the drawing having no part for them
(#8372). A header pin of an Arduino, a Pico or an ESP32 that no wire uses is an input (`core/bench-emu-pins.js`) with no
menu on the bench: the user places a switch or a button and wires it to the pin, as for a board with no switches of its
own (the maintainer's decision of 2026-12-14, in the place of the old Try it view's menu, Not driven, Held at 0, Held at 1,
Push button); the MCP and the stimulus files keep driving it. The Explorer's are its buttons, and its port pins are inputs
for the MCP. The MCP's
`simulate` types into `<id>.usb` with `type` and holds a pin with a control `{ node, control: 'D2', value: 0 | 1 | 'z' }`
(`on` for 1 or 0); the board's line says `D2 held at 0`.

**The devices it runs** (#5581, `core/bench-alone.js`). There is one bench's Try it, and it runs the devices chosen:

- The bench's **Try it** runs the devices the project's **Try it Properties** tick (`silinx.json`'s `system.emulate.nodes`,
  its key kept, #8051's D5; every device when none is ticked off), on the bench's drawing. Its lines say `Try it: bench: …`.
- A device's **Try it** runs that device alone (with the bench's parts, #5898, #11285), on the bench's drawing too (#8372): the
  console says `Try it: fpga on its board`, and every line of the run, as it is prepared and as it runs, starts with the
  device's name, `Try it: fpga: fpga ready, 1 board(s).`, a lone device's as a bench's, in the page and in the MCP's
  `try_it` alike (#10766).
- The bench is cut to those devices. A cable to a device that does not run has its open end replaced:
  - a UART's end becomes a serial terminal named after the cable, at its baud and frame;
  - a GPIO input is held at 0; a GPIO output, an SPI or an I²C end is left open;
  - the bench's circuit runs with the devices that run (#11285): every part of it is there, so that a board run by itself
    gives the same whatever else is on the bench; a device that does not run stays on it, its pins driven by nothing, and one that
    something is wired to is said: `circuit bench: fpga is not run, what is wired to it is left open`;
  - another circuit whose boards do not all run is not run;
  - a terminal runs with the devices it is cabled to.
- Each replaced end is a warning in the console:
  `WARNING: Try it: fpga: link serial: uno is not run, its end fpga.uart is the terminal serial here (9600 baud, 8N1)`.

**Its commands** are the Design pane's rows' (#6537, #7660, #8051: the top row the bench's, named after the project,
its `[Circuit]` badge; each device's row its name, its board or part as meta; no button bar, #5939: the commands in
the rows' menus), the emulation's options and runs alone (#5597: no firmware file, no Build):

- the bench's row and Processes: Try it Properties… (`web/js/bench-emulate-ui.js`); the bench's Try it its row's menu's
  (no Try it row of the Processes, #8444);
- each device's row: its Try it, its menu's; an FPGA device's I/O Pin Planning on the Design page (#5611, #8085).

Simulate and Implement have the same kind of tree (#5581's parts 3 and 4, #7660).

**Its controls** (#5613), a board's that a bench has, are on the bench's Try it bar (#8372 phase 2, the circuit editor's,
`web/js/circuit-toolbar.js` `circuitSimBar`; the System Emulator's view's toolbar's before #8372 phase 6), after "Try it":

- Run / Pause (running once ready; Step pressed meanwhile: once ready, its step, then paused, #10403);
- Step: one clock cycle of its one FPGA device; with several, or none, one step of its scheduler, 100 µs (Pedro's);
- Power cycle, in the place of a circuit's Reset (a circuit's own Try it keeps its Reset and has none of these): from time 0,
  its devices compiled again, running again if it ran; its boards' switches, buttons and knobs drawn as the new run has
  them, off and at rest, as the bench's own parts are (#8508; the run started again by a change of the design alike;
  what Try it itself saves or makes as it starts, an edit of the bench not saved yet, is no such change: it runs once, #10135);
- its rate against real time: Real time, Max speed, 1/2, 1/10, 1/100, 1/1000 of real time (a lone FPGA's clock's rates too);
- the MCP's `try_it` runs the bench for `time_ns` and pauses at its end (`pause`): its Run, Pause and Step; the rate paces
  only what the user watches;
- its ⋮ menu (the old view's): what it does while hidden (the choice of every Try it, the bench's too);
- its status line: the time, its devices and its rate against real time (`6 devices: emulation at 0.3× real time`), each
  FPGA device's model; while it runs, rewritten twice a second at most (#1106, #8135: every frame, its
  figures changed too fast to be read; the bench's drawing's status line's time too, #8461), paused at once. One worker and one scheduler run every device (#7199, the maintainer's choice): a bench is never
  refused for its size, it is slowed down, and a run below half its chosen rate for 5 s is said once in the console, the
  browser edition's line suggesting Silinx on the user's computer (`core/emulation-load.js`).

**An FPGA device's models** (#5612, `core/bench-models.js`): an FPGA device is emulated on its RTL or on one of the models
its board's toolchain makes (Post-Synthesis, Post-Translate, Post-Map, Post-Place & Route), as a lone FPGA's Try it is. The Silinx
toolchain makes a GateMate's, a CrossLink-NX's and a Certus-NX's (#9212) Post-Synthesis model only, and none of a MachXO2 or a MachXO3.
A VHDL model's entity has the top's ports as bits and vectors, a vector of one element a vector too, `(0 downto 0)`, so that the
test bench's port map is right on it (#10888).

- A lone FPGA has the same (#8118, `web/js/try-own-model.js`, `server/own-model.js`): its row's menu's **Try it
  Properties…**, right after its Try it, chooses its model (the dialog has no devices to tick), kept by the same key; the
  models are those its project's tool makes, and a device whose tool makes none (AMD Vivado's and Intel Quartus's flows, a
  MachXO2's, a MachXO3's, a Cyclone V's) has no such item. Its Try it, the toolbar's and its bench's all run on that model.
- A lone FPGA's model is read from the project's own build (`build/reports.json`), made first by the project's flow when it
  is not there, and made again when it is out of date: in the interface when its process, or its stage's, is marked Out of
  date (the marks kept between sessions); in the MCP when a file its build reads is newer than it (its HDL, the Library's,
  a drawing's HDL, made again first when the drawing changed, a drawing with no HDL file, a header, a memory image, the
  constraints file), one was removed from the project or added to it since (#9827: the list of them the build keeps,
  `build/sources.json`; the interface marks the processes Out of date at a removal), or the device is another. The console
  and the tool's result say which.
- Its Processes list no models nor Try it (#8444: its Try it had them under it before, `Post-Synthesis Model`…); its model
  is the Try it Properties' (below), and the MCP's `try_it` takes one.
- The Try it Properties choose each FPGA device's model for the bench's Try it (`silinx.json`'s `system.emulate.models`),
  each beside its device's name; a lone FPGA's have one line, The model it runs on (#8118).
- A bench's device's model is read from its device's build (`build/nodes/<id>/build/reports.json`), made first by the device's flow when it is
  not there, and made again when it is out of date (#9827), in the interface and in the MCP, with the same lines as a lone
  FPGA's: by the record of what its build was made from (`built-from.json`, below, kept by every run of the device's flow),
  so when a source of its folder or a Library module it lists changed, is new or was removed since, or its description
  changed; a build with no record is made again. Its netlist runs with the device's primitives in place of the device's RTL.
- The MCP: `set_process_properties`' `try_nodes` takes `fpga@postsynth`, a lone FPGA's too; `try_it` with `device` or `bench` runs the
  models; `run_process`' models take a `node`.

**Its run** (#5212, `web/js/bench-emu-view.js`): the bench's Try it's, on the bench's own drawing (#7785, #8372; a
document of its own, `sysemu:<file>`, before #8372 phase 6, its boards mounted apart from the bench, the Board Emulator's
parts, `mountBoardParts`). An FPGA board's button is held down until the design saw a real press (`pressHolds`), at most a
second of the user's time while the board runs, counted as it passes (#5849, #8134, #9207: on the event-driven engine
100 ms of the board's time is a minute or more; not foreseen from the rate measured at the click, many times too low just
after a run starts). The terminals are in the Try it panel. The run follows real time, a run going
as far as the last one's pace allows in about 50 ms of its engine's own time, as its worker measures it (at least 10 µs,
at most 50 ms of the board's: a press seen at once on the event-driven engine too, #8134; a run's round trip, its
messages, its boards' state and VGA frame and the page's thread, the same at any length, left out, #8502), and stopped
once it has taken about 50 ms of that time, at the end of its window (100 µs of the board's at most), short of its length
(the budget the page's run asks for; a step, the MCP's run and a stimulus's go to their end):
a run asked for while its engine idled (a board powered off, cheap then) does not take seconds once the engine is busy
again (#8523); a run started again (Power cycle, another engine) from the least again, not the last run's length (#8528);
the backlog dropped when it falls behind; the bench's status line has the time and the rate. The MCP server's
`try_it` with `bench` (`simulate` before #7785) takes `controls` (`[{ node, control: btn0, on, at_ns }]`) and says what the boards show at the
end, through the same functions.

## The PROM, the JTAG chain and the bitstream

What Configure Target Device does besides programming the FPGA, and its MCP tools:

- **The PROM** of a Basys2 or a Nexys2 is programmed with the project's PROM file, made with the bitstream (the flash erased
  first, then verified unless told not to), verified against that file, read into a backup in `build/prom-backup/`, or erased; the
  FPGA may be loaded from it, its mode jumper on ROM. An EDGE Spartan 6's SPI flash is only programmed. A file built for
  another device is refused unless forced, and a project the user does not trust programs nothing. The MCP's `program_prom` does
  one of these (`op`) and answers with the programmer's log.
- **Initialize Chain** lists the devices of the board's JTAG chain, by name and IDCODE, and writes nothing. The MCP's `jtag_scan` does
  it for the project's board, or for the `board` given with no project.
- **The bitstream's header** says the design, the part and when it was built, with a warning when the part is not the project's. An
  open family's file has no such header: its size is given. The MCP's `bitstream_info` answers the same, or that there is no
  bitstream yet.

## Real boards

**Building and programming each device:**

| Device | How it is programmed |
|---|---|
| FPGA | as today: the Silinx toolchain, Vivado or Quartus, then WebUSB or the server |
| AVR | over **Web Serial**, with the Arduino bootloader's STK500 protocol (#5448: `core/stk500.js`, tested against a simulated Optiboot, `core/stk500-sim.js`; an Uno's and a Nano's: a Mega 2560 and a Leonardo are refused there, said, #10168; the browser edition's Program, and the local server's when the user chooses Web Serial for a board it does not see); from the server, arduino-cli's upload (avrdude) on its serial port |
| STM32 | OpenOCD over its ST-Link from the server; WebUSB or Web Serial in the browser |
| MSP430 | mspdebug or MSP430Flasher over its eZ-FET, from the server |
| PIC24 | MPLAB IPE's `ipecmd` over the board's PKOB4, from the server (#8492); the browser reaches no PKOB4: its `.hex` offered for MPLAB IPE |
| CircuitPython (the Pico) | its program copied onto the CIRCUITPY drive, from the server |
| micro:bit | its `.hex` copied onto the MICROBIT drive, from the server |
| ESP32, ESP8266, Pico, Pico 2, Nano 33 BLE (MicroPython) | their `.py` over the board's raw REPL (#8945), from the server (arduino-cli's monitor) or the browser (Web Serial); MicroPython itself put on the board once by hand (a Pico's UF2; an ESP32's by esptool: esptool-js from Silinx is a plan) |

Web Serial is in Chrome and Edge. It is not in Firefox, Safari nor on the iPad, which have no WebUSB either.

**A real board's serial terminal** (#5449, `core/serial-line.js`): a bench terminal's **Real Board…** in the bench's
Try it (`web/js/bench-serial-ui.js`; a terminal its drawing shows, a Terminal part, has a row of its own in Try it's
panel with it, its text and its line the drawn Terminal's, #8475) opens a board's USB serial port through Web Serial, at the terminal's cable's baud
and frame (7 or 8 data bits: a serial port's). The port chooser offers the ports of the board at the cable's other end (an
Arduino's USB ids, `MCU_USB`; the Explorer 16/32's USB-UART, its MCP2221A, 04d8:00dd, never its PKOB4, the programmer's,
#9395; every port for an FPGA board, a Blue Pill or a Black Pill, whose USB-UART is an adapter). While joined, the terminal
shows the board's bytes as the simulation's text (`bytesText`), so a class compares the simulation, the emulation and the
board, and the line typed goes to the board; Disconnect, or the board unplugged (said), gives it back to the emulation.
The local server does the same for the MCP's `serial_terminal` (`server/serial-monitor.js`) through arduino-cli's monitor
(no serial library of Silinx's): a device's board (`device`) matched by its USB id as Program's, or a port given. An Explorer 16/32's port is its USB-UART's, its PKOB4
connected or not; with none connected, several, or two Explorers on the bench and one USB-UART, it is refused, said: the
port is given.
A device of a project not trusted (imported, made by an assistant) is refused until the user trusts it, as programming a board is. A port
given alone, without a project, is the caller's own choice and is opened. **Real Board…** in the page asks for no trust: the user
picks the port in the browser's chooser at each click.

**Hardware in the loop** (#9248, `core/bench-real.js`): each device of a Simulate run is either simulated or real: its
Properties' **In Simulate Bench** on the bench (Simulated, Real board), kept in the Simulation Properties
(`system.simulate.real`, the ids; the MCP's `set_process_properties`, `simulation: { real }`).

- **What can be real**: a microcontroller or an FPGA board on the bench by one UART cable, 7 or 8 data bits. A cable of
  another kind (GPIO, SPI, I²C) or a second UART refuses the run, said. Its pins that a circuit wires are left out, a
  warning: `uno: a real board, only its serial port is on the bench: its D13 in the circuit is left out`.
- **Its program is the board's own**: nothing of the device is compiled, built nor programmed for the run.
- **Its port** is opened last, the simulated devices ready, at its cable's baud and frame; an Arduino, which restarts when
  its port opens, is given 2 s to start. What it sends before the run starts reaches the bench at time 0. A port that
  does not open is the run's error, said late too (nothing heard from the board yet); a board gone after that is an
  error in the console, the bench going on. The port is closed however the run ends, a cancelled call's at once.
- **A project not trusted** (imported, made by an assistant) opens no port: its run with a real device is refused until
  the user trusts it, as programming a board is.
- **The bench runs in real time**, on the real-time boundary above: the console says the board and its port at the start,
  and how far behind the bench was (`the bench was at most 12 ms behind real time`).
- **In the interface** (`web/js/bench-real-ports.js`) the port is a Web Serial one (Chrome and Edge), asked for on the
  click that starts the run, before anything is built, after the trust check; it is kept for the page's next runs until the
  board is gone or the device's choice is changed. It is open while the simulation's tab is, and closed with it, with its
  project or when the run's worker fails. The run is in its worker, the bytes messages between it and the page. The
  time the run is paused is not counted.
- **The MCP's** `simulate` opens it on the local server, by arduino-cli's monitor, the board matched by its USB id as
  Program's, or its port given (`ports`: an FPGA board's USB-UART adapter).
- **Not together yet**: a stimulus that sets a board's controls and a real board in the run; refused, said.
- Only a Simulate run has real devices: Try it has none, nor has grading (#7894), which reads no Simulation Properties: a
  bench whose device is set to its real board is graded with that device simulated, its program built from the submission,
  and no port is opened. Not checked on real hardware yet.

**An ESP32 in QEMU** (#9773, `server/qemu-device.js`). In a Simulate run an ESP32 runs its behavioural MicroPython, or its
real firmware (ESP-IDF's, Arduino's, MicroPython's own) in Espressif's QEMU on the local server. The Simulation Properties
say which: `system.simulate.qemu`, `{ device: its flash image }`, set by the MCP's `set_process_properties`,
`simulation: { qemu: { esp: "esp/flash.bin" } }`. The interface cannot choose it yet: a device set so says **In QEMU** at
its Properties' In Simulate Bench, until Simulated or Real board is chosen there; its Simulate Bench runs the device's
MicroPython, with a warning.

- **It joins the bench as a real board does**, and what is said above of one holds: one UART cable, its other pins left out
  with a warning, nothing of it built for the run, a trusted project only, the bench in real time, Try it without it. The
  same device cannot be both.
- **The UART on its cable is the firmware's UART0**, its console, whatever UART the cable names: its boot messages cross the
  cable too, as a DevKitC's USB port sends them. The console says it.
- **Its flash image** is one file of 2, 4, 8 or 16 MB, of the project or of the user's images' folder. The user's `main.py`
  is not run: MicroPython's firmware runs what its own image holds.
- **The ESP32 alone**: not its S3 nor its C3.
- **What it receives while it boots is lost**, before its firmware takes over its UART0: MicroPython 1.29's empties it as it
  starts. So a stimulus types to it once it has booted (`at_ns`), not `simulate`'s `type`, which types at the start.
- **An Espressif's QEMU older than its release 20261109 is run with a warning** (#11695): there, a byte that reaches the ESP32
  while its firmware boots can crash it, and it restarts again and again. It is a fault of that QEMU, its interrupt matrix
  (espressif/qemu#184), not of the firmware nor of Silinx, which does not hold the byte back. A device that echoes what it
  receives, as `uart-fpga-esp32`'s FPGA does, sends the boot messages back to it and so meets it. The warning says the
  release found and where a newer one is; ESP-IDF 5.5.2's `idf_tools.py` installs an older one.

What it is for, and what is planned:

- **A real microcontroller and a simulated FPGA.** The board's USB serial port is joined to the simulated FPGA
  device's UART. The real firmware then talks to the student's HDL before it is synthesized.
- **A real FPGA and a simulated microcontroller.** This goes through the FPGA board's USB-UART where it has one. Later,
  it goes through a pin bridge over JTAG: a generated BSCAN core, as the logic analyzer's, reading and writing a
  Pmod's pins. The bridge is slow (kHz), fine for slow GPIO only.
- **All devices real, with probes** (planned). The FPGA's logic analyzer captures the pins the microcontroller is wired to,
  named after the cable and decoded.

## The logic analyzer

The logic analyzer shows the signals inside an FPGA as the design runs on its board. A capture core is added to the design,
samples the signals chosen on a clock, and is read over the board's JTAG cable (`core/ila.js`, `core/ila-insert.js`,
`core/ila-link.js`, `core/ila-capture.js`, `web/js/capture-ui.js`). Its three processes are under Configure Target Device:
Logic Analyzer Settings, Analyze Design Using the Logic Analyzer, and View the Last Capture.

### The settings of a capture

They are kept in the project (`silinx.json`, `capture`) and checked on the design as Implement elaborates it. Each problem is
said in the dialog, whose Save stays disabled until there is none:

- **The signals to watch** (the probes): one or more, each once, by their path below the top (`count`, `u_ctl.state`): a
  vector, an integer, a state or a bit, never a memory. They take 256 bits at most, together.
- **The clock**: a signal of one bit, or **the board's clock**, its oscillator, for a design with no clock. Its pin
  then goes to the core; where the design uses that pin already, Implement refuses it and names the design's port to choose
  instead.
- **The samples**: a power of 2 from 16 to 16384; those before the trigger, from 0 to one less than all of them.
- **The trigger**: conditions on the probes, all of them or any. A probe equals or differs from a value (a number, or a state's
  name), or changes; one of a single bit rises or falls. With no condition, the first sample after those before the trigger.
- **The memory**: the dialog says the block RAMs it takes, of the device's. One is always left for the design. A small capture
  takes none: its samples are in distributed RAM where synthesis finds that cheaper.
- **Clear** takes the capture off the project: Implement adds none.

### What Implement adds

- The Silinx toolchain adds the core and a wrapper around the top, with the top's ports. The probes are read by their names:
  the project's sources are not changed, and nothing is added to its files.
- It does so on the Spartan-3E, the Spartan-6 and the 7-series, through the FPGA's JTAG user register 1. On another family
  the implementation stops with an error, until the capture is cleared.
- AMD Vivado and Intel Quartus Prime implement the design without it, a warning saying so.
- The Design Summary has the capture: its signals, clock, samples, trigger and block RAMs.
- Settings that no longer fit the design (a signal renamed, say) stop Implement, each problem a `capture: …` error.

### Reading a capture

- **Boards**: the Spartan-3E's with a Digilent Adept USB, the Basys2 and the Nexys2: over WebUSB in the browser edition,
  through adepttool on the local server. On the other families the core is added, but no capture is read yet (#3773).
- The core is armed, the trigger awaited for 10 s, the samples read. The board must have the core of these settings: with
  another number of bits or samples in it, the capture stops and says to implement and program again.
- A trigger that does not come in that time is an error, and the capture stays armed. One that is not armed, or does not
  end, says that its clock may not be running.
- A project the user does not trust captures nothing, as it programs nothing.
- The capture is saved in `build/capture.json` (each probe's samples, the trigger's place, the time it was taken) and opens in
  the waveform viewer, a wave for each probe, the cursor and a marker on the trigger. A sample is drawn every 20 ns, whatever
  the clock's period. View the Last Capture opens that file again.

### The MCP's

`capture_settings` shows, changes or clears the settings, with the same checks: a setting not given keeps its value, `clock:
board` is the board's clock, and settings with a problem are refused and not saved. `capture` arms and reads, on the local
server's cable: `timeout_s` is the time to wait, and `arm: false` waits again for the capture already armed.

## Example benches for a course

1. **`uart-avr`** (phase 1). An Arduino sends commands over UART, the FPGA shows them on its LEDs and 7-segment
   display, and answers with its switches. It teaches serial protocols, state machines and a shared baud rate.
2. **`regs-avr`: an SPI peripheral with a register map.** It is generated from the map: the FPGA side (a PWM, a counter) and the
   AVR's header. It teaches the hardware/software interface, a small AXI-Lite.
3. **A sensor, an ESP32, an FPGA and VGA** (an idea: no example yet). An I²C temperature sensor is read by an ESP32 in MicroPython, sent over
   SPI or UART to the FPGA, and drawn as a bar on VGA. It teaches what goes to software and what goes to hardware.
4. **Two ESP32s over MQTT** (an idea: no example yet). One publishes a sensor's topic; the other subscribes and passes the value on to an FPGA.
   The broker is a device of Silinx's. It teaches IoT and topics.
5. **Precise PWM** (an idea: no example yet). The AVR computes the servos' positions; the FPGA generates eight exact PWMs.
6. **`regs-zynq`: Zynq.** The A9's C writes the student's module's AXI-Lite registers.
7. **`uart-fpga-pic24`** (#5484). The PIC24 course's board, the Explorer 16/32, with an FPGA: the PIC24 writes its title on
   its LCD, sends "Hi from PIC24!" over UART (UART2 on the USB-UART's pins through PPS, 9600 baud), and shows on the
   LCD's second row each byte the FPGA echoes back or sends (its BTN0: "Hello from Silinx!"), the last one on its LEDs;
   the FPGA (the uart-fpga example's module) shows them on its LEDs. Both sides are at 3.3 V: no level shifter. Its firmware
   is C, `pic/lcd_uart.c` with the Explorer's helpers `pic/explorer.c` and `explorer.h` (#7898), built into
   `pic/build/lcd_uart.hex` by Silinx's XC16 when it first runs (#7787). It teaches PPS, a UART polled while it sends (its 4-byte receive buffer) and a character LCD through the PMP.
8. **`adc-pmod`** (#5384). A Basys 2 reads a Digilent Pmod AD1 on its JA header over SPI and shows the 12-bit code in
   hexadecimal on its four displays, its top 8 bits on its LEDs. The AD1 and a potentiometer on its A0 are a circuit
   device, the board one of its parts; turn the potentiometer while it runs. A circuit with an SPI part's clock wired makes its wires
   answer in a sixteenth of the SPI clock (3.125 MHz by default: 20 ns, said in the console), so that the FPGA reads each
   bit as the converter puts it out; a faster SCK is the circuit device's SPI clock, in its Properties (`spiHz`). It
   teaches SPI, an A/D converter's code (⌊VIN × 4096 / VCC⌋) and multiplexed displays.
9. **`adc-xadc`** (#9273). A Basys 3 reads a potentiometer with its own A/D converter, the XADC: VAUX6 converted again
   and again, its code read on the XADC's DRP at each end of conversion, shown in hexadecimal on its four displays and as a
   bar of its top 4 bits on LD0–LD14. On its bench the potentiometer (10 kΩ, under a 24 kΩ resistor from the JXADC header's
   3V3, so that its wiper stays under 0.97 V) has its wiper on JXADC1 (VAUXP6), JXADC7 (VAUXN6) on GND; its voltage reaches
   the XADC through the bench's analog/digital boundary (#9268), on either engine; turn the potentiometer while it runs.
   The Silinx toolchain refuses the XADC (#9252): it needs Vivado to be built. It teaches an FPGA's own A/D converter, its
   unipolar 0 to 1 V range (⌊V × 4096⌋) and a divider that keeps a 3.3 V supply inside it.
10. **`uart-fpga-pico`** (#5697). `uart-avr` with a Raspberry Pi Pico on CircuitPython: its `pico/code.py` sends "Hello from the
   Pico!" over `busio.UART` (GP0/GP1, 9600 baud) and prints each line the FPGA echoes, its LED toggling; the FPGA's BTN0
   message is printed too. Both sides at 3.3 V. The FPGA's first byte comes before the Pico's: the Pico's TX is
   low, by the RP2040's pull-down at reset, until its program opens its UART, and the FPGA's receiver takes the frame it is
   reading when the line rises. Its value depends on that moment (0xFC in Try it, 0x00 in Simulate Bench, #11525); its echo
   ends before the Pico's receiver is on, so the program never reads it. It teaches CircuitPython's
   `busio`, `board` and `digitalio` and its CIRCUITPY drive.
11. **`uart-fpga-esp32`** (#5495). An ESP32 DevKitC in MicroPython with an FPGA: its `esp/main.py` sends "Hello from ESP32!"
    over UART (UART(2), GPIO17 and GPIO16, 9600 baud) and prints each byte it receives, the FPGA's echo and its BTN0's
    "Hello from Silinx!", in its console; the FPGA (the uart-fpga example's module) shows them on its LEDs. Both sides at 3.3 V.
    It teaches a UART from Python, the same program on the real board.
12. **`uart-fpga-microbit`** (#6646). A BBC micro:bit v2 in MicroPython with an FPGA: its `microbit/main.py` sends "Hello
    from the micro:bit!" over its `uart` on P1 (TX) and P2 (RX) at 9600 baud; each line the FPGA echoes (its BTN0's message
    too) turns the heart on its display over, and B scrolls their count. Its uart on its pins, its USB serial port is not its
    console any more, as on the real micro:bit, so it says what it got on its display. Both sides at 3.3 V.
13. **`uart-zynq`** (#4687). A Zybo Z7 alone, its two sides in one device. Its PL (`zybo/leds.vhd`): LD0–LD2 follow
    SW0–SW2, LD3 blinks from the 125 MHz clock. Its PS's program (`zybo/ps/main.c`, the starter) says "Hello from the
    Cortex-A9 of Digilent Zybo Z7" on the board's USB serial port at 115200 baud and blinks LD4. Its PS UART is cabled
    to a serial terminal. Simulate runs the PL and the PS's program (#4689): its hello reaches the terminal. On the
    board, Compile PS Program, Run PS Program and the terminal's Real Board show the hello. It teaches the Zynq's two sides, bare-metal C on its Cortex-A9.
14. **`gpio-zynq`** (#9245). A Zybo Z7 alone, its PS's program on its PL's pins. The program (`zybo/ps/main.c`) reads SW0
    and drives LD0 over the PS's EMIO lines 1 and 0 (the device's `psEmio`), bits of its GPIO's bank 2; it reads the
    switch in `DATA_2_RO`, as UG585 and Xilinx's driver do (not checked on a board, #5985). Its bench holds the board alone (#9683). Its PL (`zybo/blink.vhd`) only
    blinks LD3. The device's Implement builds Silinx's top, `blink_zynq`; Try it has LD0 follow SW0. It teaches a
    processor's GPIO and that a pin of the logic can be the processor's.
15. **`regs-zynq`** (#4688). A Zybo Z7 alone, its PS driving its PL through a register map on AXI4-Lite. Its PL
    (`zybo/counter.vhd`) is a counter that steps every `period` clocks of FCLK0 while `enable` is set, with `count`
    shown on LD0–LD3. Its map (`zybo/cnt_regs.regs.json`, the device's `psMap`) holds `enable`, `period`, `count` and
    `clear` (a strobe). Its PS's program (`zybo/ps/main.c`) clears the count, sets the period to a quarter of a second
    and enables it, then prints the count it reads back on the USB serial port. The device's Implement builds Silinx's
    top, `counter_zynq` (the PS7, its M_AXI_GP0 on the map's slave, the counter); Simulate runs both sides, the counts
    on the terminal (#4689: with a shorter period and delay, as its tests do). It teaches memory-mapped
    registers between a processor and the logic, the Zynq's way.
16. **`irq-zynq`** (#4692). regs-zynq's counter interrupting the PS's program instead of being asked. Each step of the PL
    (`zybo/counter.vhd`) raises `tick`, its map's interrupt, until the program strobes `ack`. The program (`zybo/ps/main.c`, with the map's
    header `cnt_regs.h`) sleeps in a `wfi`; its `cnt_regs_irq` reads the count and acknowledges, and the program prints it. Its PS's program is
    simulated as compiled ARM code, so it is compiled first (Compile PS Program). It teaches an interrupt: who asks, who
    answers, and why it must. Not tried on a board.
17. **`crc-zynq`** (#9246). A Zybo Z7 alone, its PS's program with a function to move into the PL. The program
    (`zybo/ps/main.c`) prints the CRC-32 of "123456789" on the USB serial port, `CBF43926`, the published check value; its
    function `crc_byte` (a byte more in the CRC, a bit at a time) is in the PS as the example is made. **Move Function to
    the PL** makes its hardware, **Compare Function in the PS and the PL** gives both versions' figures, and the
    terminal shows the same line with it on either side. Its PL (`zybo/blink.vhd`) only blinks LD3; once the function is there, the
    device's Implement builds Silinx's top, `blink_zynq`. It teaches the choice of what runs in software and what in hardware.
18. **`uart-two-fpga`** (#7431). Two FPGA boards joined by a UART cable: a Basys2 (`sender/`, uart-avr's FPGA module:
    BTN0 sends "Hello from Silinx!") and a Nexys2 (`receiver/show.vhd`: each byte received on its LEDs, the count and
    the byte on its display). The modules both use, the UART receiver and the display, are the project's Library
    modules (`lib/uart_rx.vhd`, `lib/sevenseg.vhd`), each board listing them in its modules: one file built into both.
    Simulate Bench carries the message from one board to the other. It teaches the two scopes of modules: a device's own
    and the Library's (docs/PROJECT.md).

The processor boards alone have examples of their own (#5874, `core/examples.js` `PROCESSOR_EXAMPLES`): the FPGA
examples' designs (blinky, traffic, stopwatch, clock, lock) with the same behaviour on the board's own parts, projects
of one board (its one microcontroller device on its bench, `core/processor-board.js`), listed by New Project's Board
Type and the MCP's `list_examples` `board_type`, and made on any board of their type that has their pins (`exampleOnBoard`): the Uno's six on the Nano, the Pro Mini, the Mega 2560 and the
Leonardo, the Pico's six on the Pico W, the Pico 2 and the Pico 2 W, each wire on that board's pin of the same name:
as it is where the pin is in the same place (the Mega 2560, the Leonardo, the Picos), moved as Change… moves it where it is not (the
Nano, #10449; the Pro Mini, #10121). The Explorer
16/32's (`blinky-pic24` … `lock-pic24`) are C (`pic/<name>.c` and `pic/explorer.c`), built by XC16 when they first
run (#7787: no `.hex` ships), and those of its dsPIC33EP512MU810 module (`blinky-dspic33` … `lock-dspic33`, #11044) the same programs
in `dspic/`, with the chip's own registers and pins; each runs on a 10 ms tick of Timer1, its buttons S3..S6 standing for the FPGA boards' buttons and switches, R6 for
the lock's switches. **On a board with no shield** (#9790) the others' switches and buttons read off: each program pulls
them down in the chip, a weak level the shield's own wins over (#6072), but where the chip has no pull-down, the Arduino
Uno's and the ESP32's GPIO34, 35, 36 and 39 (its buttons'); the micro:bit's by MicroPython's default. Blinky also lights
the board's own LED, on at each odd step: the Pico's (GP25), the Nucleo's LD2, the Pills' (PC13), the Arduino's L and
the G2ET's D3 red, these two on the pin of the shift register's clock, held at the LED's level between two shifts; the
micro:bit's display shows its speed bright and dim. The FR2433's two LEDs are on BTN0's and BTN1's pins, the ESP32 DevKitC
has none, and the S3's and the C3's RGB LED needs a driver Silinx's MicroPython does not have: theirs is not lit. The Raspberry Pi Pico's (`blinky-pico` … `lock-pico`, and `uart-pico` on its console) are
MicroPython on a shield (#5898) that gives it the FPGA boards' parts: LD0..LD7 on GP6..GP13, BTN0..BTN3 on GP14..GP17
(each to 3V3, a pull-down on its pin), SW0..SW3 on GP18..GP21 (logic switches) and an HD44780 16x2 LCD in 4-bit mode for
their display. The ESP32 DevKitC's (`blinky-esp32` … `uart-esp32`) are the
same programs on its shield (LD0..LD7 on GPIO13, 12, 14, 27, 26, 25, 33, 32, BTN0..BTN3 on GPIO34, 35, 36, 39, SW0..SW3
on GPIO4, 5, 18, 19, the LCD on GPIO21, 22, 23, 15, 2, 0); `uart-esp32` echoes a line at a time, read by input() (its
MicroPython reads its console by lines), a Timer watching BTN0 meanwhile (#6171). The Arduino Uno's (`blinky-arduino` … `uart-arduino`) are the same designs as Arduino sketches (`uno/<name>.ino`,
built by Silinx's avr-gcc when it first runs, no `.hex` shipped) on its shield: LD0..LD7 on a 74HC595's QA..QH (SER D11, SRCLK D13, RCLK D10: the Uno's
twenty pins are too few for them all), BTN0..BTN3 on D2..D5 (pull-downs on the shield), SW0..SW3 on A0..A3, the LCD on D6,
D7, D8, D9, D12, A4; `uart-arduino` on its USB serial port's terminal, `uno.usb` (#5885, #6171). The BBC micro:bit's (`blinky-microbit` … `uart-microbit`, #6646) are the same designs in MicroPython on a
shield of LEDs and switches on its edge connector (`scripts/microbit-examples.mjs`: LD0..LD7 on P0, P1, P2, P8, P9, P12, P19, P20,
SW0..SW3 on P15, P16, P13, P14: no switch on P19 or P20, which the board pulls up, #9845), its own buttons A and B, A and B together and its touch logo for the FPGA boards' buttons,
its display and its console for the LCD; `uart-microbit` echoes each byte on its console, the character on its display.
The STM32 boards' (`blinky-nucleo` … `uart-nucleo`, `blinky-nucleof446` … `uart-nucleof446` on the same pins, `blinky-bluepill` … `uart-bluepill`, #6647;
`blinky-blackpill` … `uart-blackpill`, #10122) are the same designs in
C on the Pico's shield (`scripts/stm32-examples.mjs`): the same `main.c` on every board, the shield's functions in
`shield.c` (SysTick's milliseconds, the core asleep in WFI between them; the LCD's HD44780 in 4-bit mode; the serial port
received by its interrupt), each board's pins, USART and clock (its HSI) in `board.c`. On the Nucleo: LD0..LD7 on
PC0..PC7, BTN0..BTN3 on PB4..PB7, SW0..SW3 on PB12..PB15, the LCD on PB0, PB1, PC8..PC11.
On the Blue Pill: LD0..LD7 on PB8..PB15, BTN0..BTN3 on PA4..PA7, SW0..SW3 on PA0..PA3, the LCD on PB0, PB1, PB5..PB7,
PA8. On the Black Pill: LD0..LD7 on PB3..PB10, BTN0..BTN3 on PA4..PA7, SW0..SW3 on PB12..PB15, the LCD on PB0, PB1,
PA1..PA3, PA8. They ship no `.hex` (#7787): each is built into `<id>/build/<id>.hex` when it first runs; `uart-nucleo` runs on the ST-Link's virtual COM port (USART2,
`nucleo.usb`), `uart-bluepill` on a USB-serial adapter on USART1 (`bluepill.usb`), `uart-blackpill` likewise (`blackpill.usb`). A circuit sends a pin's level back
to the part that drives it a few microseconds later: the STM32 device takes a level it drove in the last 50 µs as its own
echo, not a short circuit (the LCD's E pulsed in microseconds). A short on a pin a circuit
or a cable is on is said by the circuit, which knows each driver's strength (the Nucleo's PB4, pulled up at reset, then driven
to 0 on a gate's input: none, #10295), or by the scheduler (*A short over a cable*, above), and not by the part too; the
part says one on a pin its USB chip, a line held idle or a hand sets.
The PICDEMs' (#10325) are C on the boards' own parts, each its program and the board's helpers (`picdem.c`, `picdem.h`), built
by Silinx's PIC16 C compiler when they first run (no `.hex` ships). The PICDEM 2 Plus's (`blinky-picdem2plus` …
`lock-picdem2plus`): the LCD, the LEDs D3 to D5, S2 and S3 (whose pin is D2's: D2 is `traffic`'s alone, which has R16 for the
day's light in place of S3), the digit of the lock by R16 and its alarm on the buzzer; the clock's seconds are Timer1's, from
the board's watch crystal. The PICDEM 4's (`blinky-picdem4`, `traffic-picdem4`, `lock-picdem4`): the LEDs D8, D10, D12 and D14, S1
and S3, the lock's code in the data EEPROM; no stopwatch and no clock, since its LCD is not simulated.
`test/processor-examples-picdem.test.js` runs them. The MSP430 LaunchPads' (`blinky-g2et` … `uart-g2et`, `blinky-fr2433` … `uart-fr2433`, #6648) are the STM32 boards'
programs (their `main.c`, TI's `msp430.h` for `stm32.h`; stopwatch's laps in 16 bits, the G2553's 512 bytes of RAM) on the
ESP32-C3's shield (`scripts/msp430-examples.mjs`: the G2553 has 16 port pins, the FR2433 19): LD0..LD7 and the LCD on two
74HC595s in a chain, SER on P2.0, SRCLK on P2.1, RCLK on P2.2 (U2's QA..QH the LEDs, U1's QA..QF the LCD's RS, E and
D4..D7); `shield.c` counts Timer0_A's milliseconds with the CPU in LPM0 between them, and `board.c` holds each LaunchPad's
clock (8 MHz: the G2553's DCO by its calibration constants, the FR2433's locked by its FLL to REFO), inputs and UART. On
the G2ET: BTN0..BTN3 on P1.4..P1.7, SW0..SW3 on P2.3, P2.4, P2.5 and P1.0 (P1.3 left to S1
and its pull-up). On the FR2433: BTN0..BTN3 on P1.0..P1.3, SW0..SW3 on P1.6, P1.7, P2.4, P2.5. They ship no `.hex` (#7787):
Silinx's msp430-elf-gcc builds each when it first runs; `uart-g2et` and `uart-fr2433` run on the eZ-FET's backchannel UART (UCA0, `g2et.usb`,
`fr2433.usb`).
The Arduino Uno R4 Minima's (`blinky-unor4` … `uart-unor4`, #10124) are the STM32 boards' programs (their `main.c`, Silinx's
`ra4m1.h` for `stm32.h`) on the LaunchPads' shield at 5 V (`scripts/uno-r4-examples.mjs`: the header has 20 pins, too few for
the LEDs' and the LCD's own): BTN0..BTN3 on D2..D5, SW0..SW3 on D6..D9, SER on D10, SRCLK on D11, RCLK on D12; blinky lights L
at each odd step. `board.c` makes D11 and D12 pins of their port (they are the JTAG's TDO and TDI after a reset). `uart-unor4`
runs on SCI2 (D1, D0), its terminal `unor4.usb`. They ship no `.hex`: Silinx's clang builds each when it first runs.
The Arduino Uno R4 WiFi's (`blinky-unor4wifi` … `uart-unor4wifi`, #10124) are the same on the same shield and the same header
pins, by its own `board.c`: its outputs are on two ports (D11 and D12 on port 4), and `uart-unor4wifi` runs on SCI9, its USB's
serial port, its terminal `unor4wifi.usb`.
`test/processor-examples.test.js` runs each one,
`test/ui/processor-examples.test.js` makes them in New Project.

A scenario test fits `grade` and the labs: press the Arduino's button, expect "OK" on the FPGA's UART.

## Grading and the class

An exercise is graded by its tests, each with a verdict and points, by the same code in the page (the Exercise document), in
`silinx grade` and in the MCP's `grade`. How to write one and to run a class: [grading.md](user/en/grading.md),
[classroom.md](user/en/classroom.md).

### The exercise's file

A `<name>.exercise.json`, refused with every problem it has, and then nothing is graded:

| Field | What is accepted |
|---|---|
| `silinxExercise` | 1 |
| `id` | letters, digits, `-` and `_`, the first a letter or a digit, at most 64 |
| `title`, `statement` | a text, or one by language (`{ "en", "pt" }`): the one asked, else English, else the first given; the statement may be left out |
| `top`, `ports` | the module graded; each port `{ name, dir, width }`, `dir` `in`, `out` or `inout`, 1 to 1024 bits, no name twice in any case |
| `program`, or `bench` | in place of `top` and `ports`, a processor board's program or a bench of devices (below); such an exercise has no `reference` nor `device` |
| `allow` | `languages`, `drawings`, `primitives` (the FPGA's, a module's or a bench's); what is left out allows all. `verilog` is SystemVerilog too |
| `limits` | `simNs` (1 000 000; at most 10⁹), `steps` (5 000 000; at most 10⁹), `seconds` (10; at most 600), `memoryMb` (256; at most 4096); no other name |
| `reference` | `{ files }`, the right design, its top named as the exercise's |
| `device` | the synthesis tests' part, package and speed; the Basys2's XC3S250E when left out |
| `tests` | one or more, each `{ id, title, visible, points, kind, limits }` and its kind's fields; no `id` twice in any case |

A test is hidden unless `visible` is true, and worth 1 point unless `points` (0 or more) says otherwise. Its own `limits`
replace the exercise's. With none of its own, a synthesis or an equivalence test has at least 120 s and 1024 MB, and a program's
or a bench's test has 60 s and 1024 MB where the exercise gives no limits.

A file's text is in the exercise (`{ path, text }`), or in a file beside it (`{ path, file }`; a vectors test's `file`), read
from the exercise's folder: a path that leaves it, by a link too, a file that is not there and a hidden one are problems of the
exercise.

### A module's tests

| `kind` | Accepted when |
|---|---|
| `vectors` | every compared output has its expected value in every row |
| `reference` | the same, the rows being the reference's own outputs on `cycles` (1 to 100 000) rows of random inputs |
| `testbench` | the teacher's test bench (`top`, `files`) does not fail (as the regression judges it, #11306), prints its `done` text, when it has one, from its own files, and the submission does not stop the simulation |
| `synthesis` | the open synthesis takes the design within `luts`, `ffs` and `slices`, with no latch when `latches` is false and no warning, Check Syntax's too, when `warnings` is false |
| `equivalence` | Verify Equivalence proves the top equivalent to the reference, or finds no difference in `depth` clock cycles (20; at most 1000); the report says which |
| `check` | each of its `checks`, a guided lab's (`project`, `file`, `module`, `syntax`, `simulate`, `drawing`, `pins`), passes; `process` is refused, being the synthesis test's |

- **Vectors.** The first line names the inputs, a `|`, then the outputs, one at least; each line after it is a row of values, at
  most 100 000; `#` starts a comment. A value made of 0, 1, X, Z and `-` alone, as many as the port has bits, is binary; else it
  is `0x…`, `0b…` or a decimal number, a negative one in two's complement. `-` is an output not compared, or an input left as it
  was. The clock is not among the inputs: the grader drives it.
- **When the values are read.** With a `clock` of period T (`periodNs`, 20 ns when left out), row k's inputs are set at k·T, the
  clock low, it rises at k·T + T/2, and the outputs are compared at k·T + 3T/4. With no clock they are compared at k·T + T/2.
- **The reference** is compiled and run apart, never with a submission. Its random inputs come from `seed` (1 when left out),
  the same on every computer; `hold` gives an input's first values, `fixed` its value after them. An output of it that is X or Z
  is not compared. When it does not compile, run or finish, in twice the test's `seconds`, nothing is graded and the reason is
  said.
- **The slices** need Place & Route: where nextpnr's chip database cannot be had they are not checked, the report says so, and
  the test's other limits give the verdict.

### The verdicts

| Code | Name | What gives it |
|---|---|---|
| `AC` | Accepted | the test passes |
| `WA` | Wrong Answer | the first value, level or text that is not the expected one; a test bench's error, or its end not reached; a check's reasons; a difference from the reference |
| `CE` | Compile Error | the submission cannot be read, does not compile, or lacks a file it lists; a warning, in a program's or a bench's test that allows none |
| `IE` | Interface Error | no module of the top's name, other ports than the statement's, a language, a drawing or primitives not allowed, a design unit named as one of the exercise's test benches; another board or other devices |
| `NS` | Not Synthesizable | the synthesis or the equivalence check refuses the design; a warning, in a synthesis test that allows none |
| `LI` | Latch Inferred | a latch where none is allowed |
| `TLE` | Time Limit Exceeded | `seconds`, `steps`, the simulator's limits of delta cycles and of loop iterations |
| `MLE` | Memory Limit Exceeded | the grading process's heap |
| `RE` | Runtime Error | the design's or the program's own error as it runs |
| `RL` | Resource / Timing Limit | more LUTs, flip-flops or slices than allowed |
| `GE` | Grading Error | the grader could not run the test: never the submission's fault, and the message says why |

A test gives all its points when it is Accepted, else none. A submission that cannot be made ready (it does not compile, its
interface is not the exercise's) has that verdict in every test. The submission's points are the sum, its maximum that of the
tests run, and its verdict the first, in the tests' order, that is not Accepted.

### What a submission may be, and how it runs

A submission is a project: its folder, or a zip with `silinx.json` at its root or in its one folder. A folder with no
`silinx.json` is a folder of submissions, one for each folder and zip in it. A symbolic link is refused, and so are more than 2
MB a file, 20 MB or 2000 files in all; hidden files, `build/` and `node_modules` are not read. What cannot be read is a Compile
Error of that submission, and the others are graded. Its design is the HDL its `silinx.json` lists, but the test benches, and
its drawings, each one's HDL made again from it: a change made by hand in a drawing's file does not count.

`silinx grade`, `silinx classroom grade` and the MCP's `grade` grade each submission in a process of its own, within `memoryMb`,
that is stopped at a test's `seconds`. Where Node has its permission model, the process reads Silinx's own files and those it is
given, and writes none. The page grades the project as it is saved, on the student's own computer: a simulation there has its
`steps`, and a synthesis, a `run` test and a pattern their `seconds` too; there is no limit of memory. The local server's page
has its server do the synthesis tests.

### What the student sees

- **The student's copy** has the visible tests alone, and neither the reference nor the tests that read it (`reference`,
  `equivalence`), the visible ones too. Silinx writes it (`silinx grade --student-copy`, Export Student Copy, the MCP's
  `student_copy`) with its tests' files in it.
- **A report** gives, for each test, its verdict and points. A visible test has its messages and, for a Wrong Answer in vectors,
  the rows around the first difference. A hidden test has nothing more in a student's report; in the teacher's (the console of
  `silinx grade`, of the Results document and of the Exercise document, the MCP's answer) it has its messages, but never a Wrong
  Answer's, which hold the expected values.
- **`--visible`** runs the visible tests alone, and their points are the maximum. The grading process is not given the hidden
  ones.

### The command

`silinx grade <exercise> <submission…>` prints a report for each submission (none with `--quiet`) and how many are Accepted.
`--json` writes the whole results, `--csv` a row for each submission (`submission`, `points`, `max`, `verdict`, then each test's
verdict and points; a cell that a spreadsheet would read as a formula starts with an apostrophe), `--annotations` GitHub's
workflow commands: the total and the tests, the failed ones first, at most ten errors and ten notices, what is left over said in
the total. A hidden test's is its verdict and its points alone, whatever the run (#10785). The exit status is 0 when every
submission is Accepted, 2 when one is not, and 1 when the exercise or the command is wrong.

### The Exercise document

*Project ▸ Exercise…* opens the project's exercise, asks which when it has several, and with none offers New Exercise: of the
project's bench when it has two devices or more, or a Zynq whose processors run; else of its one processor board's program; else
of its top module. The new one has one visible test to fill in. Its file is `<top>.exercise.json`, with `-2`, `-3`… when there
is one already. When none can be made (the top does not compile, a device of the bench is on no board, Silinx has no compiler
for the board), the console says why.

- **Run Visible Tests** and **Run All Tests** save the documents, then run; the console has the report, the document the
  verdicts and points, until the exercise is changed.
- **Ports from the Top** replaces the exercise's top and ports by the project's, or a bench's exercise's bench by the project's.
- **Reference from the Project** makes the project's design the reference: a file inside the exercise's folder by its path, read
  when the tests run; a drawing's HDL, and a file outside the folder, written in the exercise.
- **Expected from the Reference** fills the selected vectors test's outputs, over what was there, where its text is. The inputs,
  the comments and the first line stay as written, and each output is written as its column is: binary, `0b…`, `0x…` or decimal.
  An output of the reference that is X or Z becomes `-`.
- **Export Student Copy**, **Classroom Template…** and **Class Results…** are the class's (below and above).

A module's exercise alone has ports and a reference: on another, Ports from the Top (a program's) and Reference from the Project
say so and change nothing.

### The class with GitHub Classroom

**The template** (`silinx classroom template`, Classroom Template…, the MCP's `template`) is a repository's files: a starter
project, `<id>.exercise.json` (the student's copy, its visible tests' files beside it), those files, a `README.md` in English
and Portuguese, `.gitignore`, and `.github/workflows/silinx-grade.yml`. The command and the MCP write it to a new or empty
folder only; the page saves it as `<id>-template.zip`. The starter project is the one given to the command, without its
exercises, hidden files and `build/`; else one made from the statement, the top module with its ports and an empty body, in VHDL
or Verilog. The page's and the MCP's is on the project's board and device, the command's on the Basys2. A visible test's file
named as one of the starter project's, or hidden, is refused.

**The workflow** runs on each push, on a pull request from a fork and by hand. It installs the release of Silinx that made it
(`--silinx-version`: another), checked against the release's `SHA256SUMS`, and runs `silinx grade --visible`; the report is in
the job's summary, each verdict an annotation of its check, and the job fails when a visible test is not Accepted. It has no
secret and reads the repository only.

**The teacher's run** (`silinx classroom grade <exercise> --org … --assignment … --out …`) uses the teacher's own GitHub CLI. It
clones each repository of the organization named `<assignment>-<student>` that is not archived into its folder of `--out`, a new
or empty one, and grades every test. `--before`, a date or a date and time, takes the last commit before it. A repository that
cannot be cloned, or with no commit in time, is graded as having no submission, and its result says which. No workflow of the
students' runs, no hook, no symbolic link is followed, and nothing is pushed. `--csv` and `--json` are `silinx grade`'s, the
submission being the student's name. Nothing is written on GitHub unless the teacher gives `--issues`: a new issue in each
repository, its title the points, its text the student's report. The exit status is `silinx grade`'s.

**The class's results** are a run's JSON, opened by Class Results…, by the MCP's `results`, or from the Files as `grades.json`
or `<name>.grades.json`. The file is checked first, and refused whole when it is not JSON, is not a list of results, has none or
more than 5000, or has two exercises'. They are shown by test, the one fewest students were Accepted in first, with its most
frequent other verdict, and by student, with the number Accepted and the mean. Export CSV is `--csv`'s. Names and messages are
shown as text.

### The MCP's `grade`

`action` is `run` (the default), `check`, `ports`, `reference`, `expected`, `student_copy`, `template`, `results` or `new`, each
the command's or the document's of that name. `exercise` may be left out when the project has one. `run` grades the project, or
the `submissions` of the exchange folder. What it writes outside the project goes to the exchange folder, as a new file or
folder: one that exists is never written over. The starter project of a template made there is marked as made through the MCP
server, untrusted until the user trusts it.

### A program's exercise

`grade` runs one device's program so (#7894): an exercise with a `program` (`{ board, baud }`: any processor board; the baud where
its serial port has one)
in place of `top` and `ports`, whose `run` tests have the stimulus file's `controls`, `type` and `expect` lists, their times `at_ms`
or `at_ns`. The submission's one device on that board is built from its sources (never its `.hex`), in the board's languages that `allow.languages` takes, the code of its drawings made again from them, and run on a bench of the
grader's own, the board alone: the grader drives and reads its header pins and its USB serial port, and what the student wired
around it does not count. A MicroPython program is `main.py`, checked by MicroPython's compiler,
its serial port its console; its uncaught exception is a Runtime Error. A Pico's or a Pico 2's exercise in CircuitPython (#9996) says so in its
`program`'s `runtime` (`circuitpython`; none: MicroPython): its language is Python alone, a submission on the other firmware an
Interface Error, its program `code.py` with its folder's files on its CIRCUITPY drive, checked by MicroPython's compiler as its
Build does, what CircuitPython alone refuses its traceback, a Runtime Error; its console is read from `code.py output:` on. A bench's
Pico takes the firmware the exercise's bench gives it. A Pico's program in C has no USB
serial port, so its tests read its pins alone; an ESP32-C3's has its UART0 there, at 115200 baud. The run is Simulate Bench's, at most 10 s of the bench's time. A grading process
killed at a test's time limit counts against that test alone (#10670): the next one runs in a new process with its whole time. Making the
submission ready (compiling it) is no test's time: it has the exercise's limit, whatever its first test's own, past which the submission is Time
Limit Exceeded, and twice that in a new process, past which the tests left are Grading Errors. The grading process gets
its compiler and firmware from the process that starts it; it may start a Worker only for an ESP32's, a micro:bit's or a Nano 33 BLE's
MicroPython and for a Zynq's program, and that Worker reads no more than it does. Its compiler's warnings are in
the report and cost no points, unless the test says `"warnings": false`. Expected from the Reference fills a run test from the
teacher's project's own program, which is not kept in the exercise: each pin check's value becomes the pin's level at its time, a
text stays as written, one not sent then being a warning; nothing is filled when the program does not build or stops. The page
tries an expected text's regular expression, a bench's terminal's too, in a Worker of its own, ended when the test's time is over (#9764): Time Limit Exceeded,
as in the grader's process, and the page answers meanwhile; a `check` test's patterns and a test bench's end message (`done`) the
same way (#9856). A guided lab's step gives the regular expressions of each of its checks (a file's `contains`, the expected
`warnings`, the simulation's `messages`) 5 seconds together, apart from its simulation's 60 (#9874): past them the step is not
done, its reason that the pattern took more than 5 s and is the lab's to correct, not the project's. The page tries them in the
same Worker, the MCP server's `lab` in a thread, and both answer meanwhile. The
Classroom template's workflow keeps the board's compiler and firmware, those of all the boards of a bench, in the repository's
cache, by the release and the boards.
A submitted `.hex` is never run.

### A bench's exercise

`grade` runs a bench of several devices so too (#7894): an exercise with a `bench` (`{ circuit, wiring }`, `circuit` the bench
as `bench.circ.json` holds it) in place of `program`, or of `top` and `ports`. The submission's bench must have the exercise's
devices, the same names on the same boards, and no other (else an Interface Error). Its processors' programs are built and its
FPGAs' designs compiled from its own files, an FPGA's ports on the pins its own constraints file gives, and all of them run
together on the exercise's wiring: the submission's does not count, unless the exercise says `"wiring": "graded"`. Then the
submission's bench is run as it is wired, and the student's copy of the exercise holds none of the teacher's wiring. A `run`
test's entries are the stimulus file's, each with its `node` or `terminal`; an expectation names an FPGA's pin as its board
does (`LED0`, `JA2`), a pin with no port on it being `z`. The page runs each in the bench's worker, as Simulate Bench: the page itself runs no
compiled engine. A bench or a test that cannot run is an Interface Error when
the submission is why: its wiring is graded, or its design has no port on a pin that a cable or a control uses. Otherwise it is a
Grading Error. New Exercise makes such an exercise in a project whose bench has
two devices or more, Ports from the Top takes the project's bench again, and Expected from the Reference takes the levels of
the project's bench. A Zynq whose processors run
(#9996) is such a device, and a bench's exercise may have it alone: the submission's PS program, register map and EMIO lines take
the place of the exercise's, as its module and its constraints file do; the program is checked by the C interpreter that runs it (an
error a Compile Error at its line), needs `c` among the languages allowed, and runs in a Worker of the grading process, with no
compiler, whatever `psEngine` (#4690) the exercise's device or the submission's has, a function in the PL or none; an expectation's pin is the module's, an EMIO line's or a PS LED's on the MIO. A PS program that one of the two devices,
the exercise's and the submission's, has and the other has not is an Interface Error, and so is a map that does not fit the
module. The submission's function in the PL (its `psFn`) is its own as its program is: `prepareFunction` (`core/grade-zynq.js`)
makes its hardware by Silinx HLS and Yosys before any test, as Simulate Bench does, and the run is given its registers and its
netlist (`systemInputs`' `plFns`), so the page's bench worker compiles nothing. Its source missing, refused by Silinx HLS or not
compiling is a Compile Error, a name its module or its register map has an Interface Error. Whether the exercise's bench or the
submission's has one is not compared: the tests see what the program does. An expectation not met while the program waits for
the function has Simulate Bench's line of it after its message. Its new exercise's run is of 20 ms, the C interpreter doing 666 000
steps in each millisecond; its starter has an empty program, and no map, EMIO lines nor function in the PL.
A submission's Zynq complete with no module of its own (`psAlone`, #9657) is graded by its program, its lines and its function in the
PL, with no design compiled (#10358), whether or not the exercise's device has a module, by decision (#10419): it is graded by what
its pins do. One not complete without a module is a Compile Error that says what it lacks: its PS program, its EMIO lines, or the
module its register map needs; an FPGA that is no Zynq needs its module, "no top module". A submission's own module, where the
exercise's device has none, is compiled and run. The starter of an exercise's device with no module keeps its EMIO lines, which it
needs to be complete, and has no HDL nor constraints file. A `run` test past its time limit, of a
program or of a bench, says how many milliseconds of its run had been simulated. Not graded is a device
on no board, by decision (#9996): what a course would grade there is its module, and a module's exercise (`top`, `ports`) needs no
board; the refusal says so.
The starter project of such an exercise, in its Classroom template, has the bench with an empty program for each processor, a top
module without ports and an empty constraints file for each FPGA, and the exercise's wiring, or none when the wiring is graded.
With `language: pt` the MCP's `grade` answers its report, and the
class's `results`, in Portuguese (#9726): the verdicts' names, the grader's messages, the tests' titles; a compiler's, a simulator's or a program's own
line stays as printed, and the results, the CSV, the verdicts' codes, the page's console and the Classroom's issue stay in English.

### Handed in by pull request

An exercise is handed in by pull request too (#9241), with no GitHub Classroom: the student forks the teacher's repository on
github.com (Silinx does not fork) and opens the fork. Submit as Pull Request… (the Git menu, the Collaboration tab, the MCP's `git`
`pull_request`) submits the project's branch to the repository it was forked from, on its default branch; from a repository that
is no fork, to its own default branch, never from that branch itself. Everything is committed and pushed first, else what is missing is said and nothing is
made. The dialog asks a title and a message, and says who can read the pull request: anyone when the repository it goes to is
public, everyone who can read it when it is private. A branch has one pull request open: when it has one, its address is said and
none is made. With no sign-in, or one GitHub refuses, the console gives GitHub's own page to make it, filled in. Silinx never merges, closes or
edits a pull request. The MCP server submits only to a repository of `mcp.remotes`. Its answers, and the console's after a
submission, say who can read the pull request as the dialog does. GitHub Checks reads, for a fork, the checks of its open pull request in
the repository it goes to beside the fork's own; what cannot be read there is a warning. The Classroom template's workflow runs the visible tests
on a fork's pull request as on a push: on its last commit, read-only and with no secret (`pull_request`, never `pull_request_target`), and not on a
pull request between the repository's own branches, whose push ran them.

The teacher's run grades a repository's pull requests too (#10154: `silinx classroom grade --pulls <owner>/<repository>`), in place of an
organization's repositories: one submission per student, the account that opened the pull request from a fork. Of a student's several,
the last one opened that was not closed without merging counts, and with none, the last one closed; the run says which. With a
deadline (`--before`), one opened after it does not count, and the submission is the last of the pull request's own commits before it; a
date alone is the end of that day. A bot's pull request and one from the repository's own branch are not graded. They are read as the
assignment's repositories are: no hooks, no symbolic links, none of the students' workflows run, nothing pushed, each graded in a process of its
own, into the same CSV and JSON. Nothing is written on GitHub unless the teacher gives `--comments`: each report is then a comment on the
student's pull request, a hidden test's verdict and points alone, never the comparison of the submissions; one that could not be read gets none.

### Similar submissions

A teacher's run can compare the submissions with each other (#9244: `silinx grade --similarity`, `silinx classroom grade
--similarity`, the MCP's `grade` with `similarity`), a hint to look at and never a verdict, and its texts say so. Each design is read as
fragments without its names, comments, spacing, numbers and order: a code's runs of 12 tokens, a drawing's short walks along its
graph (a schematic's and a circuit's by their nets). The starter project's fragments (the one given, the one made from the
statement) do not count, nor, from 10 submissions, those that more than half of them have. A design with too few left (100 of
code, 20 of a diagram, 150 of a schematic or a circuit) is said to be too small to tell and is in no pair; a truth table is not
compared. Two designs of the same language or kind of drawing are a pair when they share 60% or more of the smaller one's. The pairs
are the teacher's: beside the results in the run's JSON (`{ results, similarity }`, else the list of results), in the Results document and
in a CSV of their own, never in a result, so in no student's report, copy, issue or check, and a run of the visible tests refuses the
comparison. Each submission is read in a grading process of its own, and nothing leaves the teacher's computer.

## File Changed on Disk

The question says that another program (an editor, Git, the MCP server, another tab) changed or deleted a file that has
changes not saved yet in its editor here, and asks which of the two versions to keep. Where it comes among the project's
changes made outside is in [PROJECT.md](PROJECT.md).

- **It is asked** when the change is told, or when a save finds it first. The file is not written until it is answered.
- **It is asked too** when a command of this page, its Undo or its Redo writes a file while the user edits it, whenever that
  edit was made since the command, the Undo or the Redo began: it stays in the editor until the answer, and nothing is asked when
  the editor has what was written already (#11868). The question and the console say "by the
  command" or "by Undo / Redo" (#11863).
- **A source is joined instead** (#11868) when the command and the user changed different places of it: the command's lines go into the
  editor's text, as one step of the editor's own Undo, the cursor and the view as they were; the source stays not saved until its
  next save, and the console says that the two were joined. It is asked, as above, when both changed the same lines or lines that
  touch, when the file was deleted, and in a project shared live.
- **A document's save waits for the command** (#11868), a source's, a drawing's or the bench's: its autosave and its Ctrl+S, asked while a command, an Undo or a Redo runs, are made
  once that ends, or after 30 s if it does not; until then the tab shows the document as not saved. What saves at once, as with
  no command running: a command that saves the documents itself, a document or a project closed, the page hidden, and a project
  shared live. A Ctrl+S that waits is forgotten once nothing is left to save (what was typed undone, #11931).
- **It is not asked** when a save finds on the disk what this page wrote there last: its own save, a command's, or, in a project
  shared live, an editor's change that the sharing writes on the owner's disk (#11393). That holds while the write is on its
  way, and when the file was read just before it: the file is read again. A write that does not answer is waited for 10 s, no
  longer. Another program's change made at the same moment is asked about; so is a text this page wrote before that another
  program puts back, once the page has read something else there (#11403).
- ***Keep the Editor's*** writes the editor's version over the version asked about, never over a newer one: that one is asked
  about in its turn.
- ***Load from Disk*** loads the file as it is when the question is answered (#11393), not as it was when it was asked: what was
  written there meanwhile is in it. The changes not saved in the editor are left out. In a project shared live, what the
  editors wrote since it was asked is put into the version loaded, and everyone gets that version.
- A document with no changes of its own is reloaded with no question, never with a text read before a save of the page's own
  that ended meanwhile (#11392): the line just typed stays.

## The timing paths

The Static Timing Report's Paths panel lists the slowest path into each register, slowest first, from the newest timing analysis: the
Silinx toolchain's, ISE's or Vivado's. A path has its clock, its delay, its slack and its stages. Show Path marks it in the HDL,
in the FPGA view and in the drawing its HDL comes from. The paths between two registers chosen are the Silinx toolchain's only:
ISE's and Vivado's reports name none. In a large design only each register's slowest paths are kept, said.

The MCP's `timing_paths` lists the first 10 paths, or `count`; with `path`, one path's stages and what Show Path marks; with
`from` or `to`, those between registers. With no analysis yet, it says to run one.

## The Block Memory and XADC wizards

As the Clocking Wizard, each makes one HDL file that keeps its settings in its header, and by them opens again; the name,
the language and the folder stay.

- **Block Memory**: a RAM or a ROM in the block RAMs of a Spartan-3E or a Spartan-6, with one port or two, 1 to 256 bits
  wide and 2 to 1,048,576 words deep. It is written as the device's primitives, in the shape that takes the fewest blocks, or as HDL
  that synthesis infers. A memory that needs more blocks than the device has is refused. The contents come from a `.mem`
  (hexadecimal) or a `.coe` file of the project, zero where it says nothing; a word too wide, or past the end, is refused.
- **XADC**: a module for a 7-series device that converts the channels chosen in turn and keeps each one's last 12-bit code on an
  output: the die's temperature, the supplies, VP/VN and the 16 auxiliary inputs, each of these with its two pins as ports. Its
  clock, DCLK, is 8 to 250 MHz; the converter's is DCLK divided by 2 or more, 26 MHz at most. A channel chosen twice, or
  two ports with one name, is refused.

The MCP's `block_memory` and `xadc_wizard` make the same modules with the same checks, and with `edit` make one again with the
settings given changed.

## I/O Pin Planning

I/O Pin Planning puts the ports of an FPGA's top module on the pins of its package, and keeps them in one constraints file.
Which file that is, how it starts, and what the board gives a port follow
[PROJECT.md](PROJECT.md); a design's pins on the bench and the Board Resources
panel, [SPECIFICATION.md](SPECIFICATION.md); its toolbar and panels, [UI-GUIDELINES.md](UI-GUIDELINES.md).

### Availability

- It opens for the top module of an FPGA on the bench. Each FPGA has its own.
- With no FPGA on the bench its menu item is disabled. For a top that is not in the project it says so, and how to set one.
- On a phone, and in a followed project, it is read only, with a notice: no *Auto-assign from Board*, no *Clear All*, its
  fields disabled, no port dragged or taken off its pin.

### The format of the constraints file

| Format, and extension | Families of devices |
|---|---|
| UCF | Spartan-3, 3E, 3A, 3AN, 3A DSP, Spartan-6, Virtex-4, 5, 6 and 7 |
| XDC | Artix-7, Spartan-7, Kintex-7, Zynq-7000 |
| PCF | iCE40 |
| LPF | ECP5, MachXO2, MachXO3 |
| CST | Gowin GW1N |
| CCF | GateMate |
| QSF | MAX 10, Cyclone IV E, Cyclone V |
| PDC | CrossLink-NX, Certus-NX |

### Ports and names

- There is one row per port bit. A bus's bit is `led<3>`, as in a UCF; the other formats write `led[3]`.
- In a UCF, `x[1]` and `x(1)` of a bus of the top are read as `x<1>`, and written so when they change. Another name in brackets stays as
  it is written, with no comment added to its line, and Check Constraints says it is no port; a file written whole marks it
  `# not a port of the top module`.
- In a UCF an escaped Verilog name and a VHDL extended identifier take the name XST gives them: `\opcode[0]` is
  `_opcode[0]_`, `\Mixed\` is `_Mixed_`.

### Properties of a pin

| Format (–: none) | I/O standard | Drive (mA) | Slew | Pull |
|---|---|---|---|---|
| UCF, XDC | the family's | 2, 4, 6, 8, 12, 16, 24 | slow, fast, quietio | up, down, keeper |
| PCF | – | – | – | up |
| LPF | the ECP5's list | 4, 8, 12, 16 | slow, fast | up, down, keeper |
| CST | the Gowin's list | 4, 8, 12, 16, 24 | – | up, down, keeper |
| CCF | – | 3, 6, 9, 12 | slow, fast | up, down, keeper |
| QSF | the family's, by Quartus's names | – | – | up |
| PDC | the Nexus's list | – | slow, med, fast | up, down, keeper |

- On a Gowin device an output with no drive gets 8 mA. The drives are each pin's own, by its I/O standard: one the pin does not have
  (24 mA at LVCMOS33 on some of the Tang Nano 9K's pins, 16 mA at LVCMOS18) stops the implementation, which names those it has (#11472).
- Every format holds a clock's period: a CST, a CCF and a QSF hold it in a `create_clock` comment; a PCF and an LPF hold it
  as a frequency in MHz.
- A pin with no I/O standard of its own is written with its board's in an XDC (the pins changed), a QSF, a CST and a PDC. An I/O standard given
  by the user wins.
- A UCF gets its board's I/O standards pin by pin, as each pin is given (#10539): the Atlys's buttons LVCMOS18, the Spartan-3E
  Starter Kit's LEDs LVTTL, nearly every other pin LVCMOS33. ISE and the Silinx toolchain build a pin with none as LVCMOS25,
  and a bank cannot hold 2.5 V and 3.3 V, so:
  - a new file has them on every pin the board describes: a new project's, a bench device's, Auto-assign's with no port on a
    pin yet, Update Constraints' (which writes the whole file again);
  - a file already there is not changed on its own. A pin added to one whose pins have none gets none; added to one whose pins
    have them, its board's. A file with both goes by the most of its pins, at least half of them for the board's; a `NET` with
    wildcards counts for the pins it names, and a pin it gives a standard gets no other;
  - a pin moved takes the new pin's when it had its board's, and keeps another, the user's. A pin left without one where it
    was stays so, by Auto-assign too;
  - a pin the board does not describe gets none. Beside pins of 3.3 V in its bank it needs its standard from the user: the
    Silinx toolchain refuses the bank, on the Spartan-3E and on the Spartan-6, and says of the pin that it has no I/O standard,
    that it is taken as LVCMOS25, and the line to write (`NET "x" IOSTANDARD = LVCMOS33;`).

### Placing, moving and clearing

- **In the table**, a pin is typed, or chosen among the board's resources.
- **On the board**, a port is dragged onto a part of the drawing or a row of Board Resources:
  - a bus takes the pins in a row, its lowest bit on the part dropped on, and moves back when the row ends too soon;
  - the bits a row has no room for lose their pin, with a warning: *d has 6 bits, btn 4: d<4>, d<5> not placed*;
  - one bit of a bus, dragged alone, moves alone; the other bits keep their pins;
  - the pin takes the resource's pull, drive and slew, and a one-bit input dropped on a clock takes its period;
  - a pin another port has is taken from it, and the console says so: *sw<0> taken from a*;
  - an output on an input of the board, or an input on an output, is placed with a warning. An inout, and a Pmod, have none.
- **On a digit of a seven-segment display**, one bit takes the digit's anode, and a port named `dp` the point. Seven bits
  take the segments, eight the segments and the point, and as many bits as digits the anodes.
- **Off its pin**: a port's or a bit's `✕` in the Ports list, or *Remove … from its pin* on a used resource's right-click
  menu. A clock's period goes with it.
- **The same pin on two ports**, typed in the table, is accepted and saved. Both cells are marked, and the console warns
  each time the set of such pins changes: *pins assigned more than once: M5, P11.* Where two parts of the board are on the pin (#10932), it
  names them: *20: LED4 and SW4 are both on it, and a design uses only one of them*. On a pin of more than two parts (the OrangeCrab's 0) they are
  those of the ports given to it.
- **Clear All** takes every port off its pin, its other properties and its clock's period with it, in a file written by hand too. A property given
  to several pins (`led<*>`, a whole bus) stays (#11733); a line that gives several pins one pin (`NET "led*" LOC`) is refused, with its
  number, in a UCF and an XDC. `pin_planning`'s `clear` is the same. Undo and Redo cover the pins and the file's text together.

### Auto-assign from Board

- A port goes by its name to the board's resource of that name. `btn0` and `led_1` go to that one button or LED.
- A port that already has a pin moves to the one found for it. Its pull and slew stay where the board sets none; its I/O
  standard is as in [Properties of a pin](#properties-of-a-pin).
- Ports no name matches go by direction: inputs to the free switches, then the free buttons; outputs to the free LEDs.
- A part on another part's pins (#10932: the Tang Nano 1K's switches 4 to 7 on its LEDs 4 to 7) is given last, after the ports by name and by
  direction: all the bits the port needs, or none when another port is on one of those pins, or was in the file and is not moved. The bench's
  Try it shows and sets a port there as that part's, not the other's (#11036): the UPduino's `dp` on LD0's pin is the display's point, and lights no LED (#10933).
- An inout is never guessed. A display, serial or clock port (`seg`, `tx`, `rx`, `clk`) never goes by direction.
- The pull, the drive and the clock's period come from the board. The console says how many were assigned, those by direction,
  and those *not assigned*; when none is, as a warning.

### Changing a file written by hand

Opening a file does not change it, and text typed in the Text view is saved as typed. A change of a pin, of a property or of a
clock (the table's, the board's, `pin_planning`'s, a bench device's pins) edits the file in place, in every format (#10805).

| Of the file | After a change |
|---|---|
| Every line of nothing that changed: comments, blank lines, order, line ends | as it was; with nothing changed, the file is the same byte for byte |
| A pin changed, UCF and XDC | its line replaced where it is, the comment at its end kept; given in several lines, the last is replaced, the others go |
| A pin changed, the other formats | the value alone, in the last statement that sets it, or that statement written again when it gains or loses a property; the earlier ones lose the property |
| A pin given | on its `# … # unassigned` line (UCF), else after the last pin's line, with its board's I/O standard where the board's own file writes it |
| A pin taken off | all its statements go, its comments stay; in a UCF an `# unassigned` line takes its place |
| A property given to several pins (`led<*>`, a whole bus) (#10804) | stays; the pin changed gets a line of its own, after it when both set the same property |
| A line that names several pins one by one | the pin changed leaves it, the others stay |
| A setting the table does not show (`OPENDRAIN`, `-nowarn`, `HYSTERESIS`…) | stays with its pin |
| An XDC's configuration (#10803) | stays; the board's properties the file does not set are added at a change, but `CFGBVS` and `CONFIG_VOLTAGE` go together: with one of them there, the other is not added |
| A clock changed | its constraint changed where it is (`TIMESPEC`, `create_clock`, `FREQUENCY`, `set_frequency`) |
| `BLOCK`, `SYSCONFIG`, `ldc_set_sysconfig`, a QSF's other assignments | as they were, where they were |
| The first line | Silinx's own is renewed; another stays |
| A file Silinx wrote, edited by nobody | written again whole, as a new one |

Which line of a pin has the last word, by format, and where the rule comes from:

| Format | The last word | From |
|---|---|---|
| UCF | the last line that sets the property, one with wildcards too | ISE's ngdbuild (#773) |
| XDC | the last command, a whole bus's too | Vivado runs its commands in order |
| LPF, CST, CCF, PDC | the last statement, a whole bus's or a pattern's too, but not its pin, which goes to none | Silinx's, which gives nextpnr each bit's result (#9384) |
| PCF | the last `set_io` of the port; a bus's name is no port | the same |
| QSF | the bit's own, then its bus's, then a pattern's, wherever they are | the same, for nextpnr-mistral (#9311) |

- A change that cannot be made with certainty is refused, with the line that stops it, and the file stays as it was: a pin set
  in a Tcl loop or condition, by a filter or by a variable, that may be the pin changed; a statement to be written again that has a
  comment inside it (LPF, CCF).
- An XDC's, a PDC's and a QSF's command goes to its closing bracket, over as many lines as it takes.
- The text is read again before it is written: each pin, clock, configuration property and other statement must be the one asked
  for or the one that was there, else nothing is written.
- **A file that cannot be read** is never written over (#10806): the table's change is taken back and the console gives the line, and
  `pin_planning` refuses. In a UCF, that is a missing `;`, an unterminated string, or a line that is no statement; in a PCF, an LPF, a CST, a CCF
  and a PDC, also a statement nextpnr does not apply. The Text view corrects it.
- A property the format cannot write (a PCF's I/O standard) is left out.

### Saving

- A change is saved on its own. A new file is not written by being shown: a save or a *Check* makes it. The three views
  follow the file when its text editor or another program changes it.
- When the file changed on the disk and that is not yet known, a save asks first (*File Changed on Disk*): *Load from Disk*
  or *Keep the Editor's*.

### Check Constraints

| Finding | UCF | PCF, LPF, CST, CCF, QSF, PDC, XDC |
|---|---|---|
| A syntax error | error, each one | error, the first only |
| A name that is no port of the top | error; a timing constraint's, a warning | warning |
| One pin given to two ports | error | error |
| A pin the package does not have, by its form or by its place in the package (`ZZ9`, #10807) | error | error |
| A pin of the package that is no user I/O: a transceiver's, a Zynq's PS's, a supply's, the configuration's, which the makers' tools may take (#10807) | warning | warning |
| A pin on no resource of the board | warning | warning |
| An I/O standard the family does not have | error | warning |
| An I/O standard of another voltage than the pin's bank | – | error, with a board |
| A drive or slew the family does not have | error | error |
| Port bits with no pin | warning, once a pin is placed | warning |

Of several devices, a device's file is checked against its own top (its ports, its language), whatever another device's top
of the same name has (#11532): the interface's check, the check as it is typed, its completion, I/O Pin Planning's, and the MCP's.

- One pin given to two ports, where two parts of the board are on it (#10932), says which: *the pin 20 is given to led[4] too (line 1): LED4 and
  SW4 are both on it, and a design uses only one of them*; `pin_planning` refuses it in the same words.
- A pin goes to one bit: a whole bus given one in an LPF, a CST, a CCF, a PDC, a QSF or an XDC is warned of, as no port of one bit (#10807).
- An XDC's pin set again is judged by its last command. With pins set in a loop, a condition or by a filter, which are not read, none is
  said to be missing.
- A Zynq's ports that the top Silinx writes joins to its processor need no pin (#11742): its register map's registers, their
  strobes, its interrupt, and `clk` when no pin has it. A port that top brings out of the chip needs one.
- The time of the check grows with the file's length, not with its square (#11417): a file of 5000 lines takes under 0.1 s.
- A UCF also reports a whole bus given a pin with no bit, a bit out of the bus's range, a missing `;`, a timing group nothing
  defines and a wildcard that matches no port (errors), and an attribute it does not know (warning).

### MCP tools

- **`pin_planning`** (with several devices, of the device `node`) applies `clear`, `auto`, `pins`, `attributes`, in this
  order. In `pins`, `""` takes a net off its pin and its properties with it, not its clock's period; in `attributes`,
  `none` takes one off.
- It answers the file's path, the nets on a pin and in all, and warns of those with none. With no file yet it makes one,
  starting from the board's pins. On a Gowin, a pin given takes its bank's I/O standard, over the one the net had.
- It refuses, and leaves the file as it was, for:
  - a pin given to two nets; a net that is not of the top; a property of a net with no pin;
  - a property the format does not have, or a drive, slew or pull outside the table above;
  - a pin the package does not have, of those it gives or moves (one of its pins that is no user I/O is taken, and warned of); one the file
    had already stops no other's edit, unless its name has not the package's form (#10807);
  - in every format but the UCF and the XDC, an I/O standard of another voltage than the pin's bank's;
  - a file it cannot read, or cannot change with certainty, with the line
    ([Changing a file written by hand](#changing-a-file-written-by-hand));
  - `auto` with no board; a project with no top; a project with no FPGA.
- **`check_constraints`** checks the project's file, or `file`. It refuses another kind of file, and one that is not there.
- **`constraints_wizard`** is deprecated: it runs `pin_planning` with `auto`, and warns.

## The Clocking Wizard

The Clocking Wizard (Add Source ▸ Clock Manager (DCM / PLL) ▸ Wizard) makes a module with the device's own clock manager, for
the frequencies asked (`web/js/clock-wizard.js`, `core/clocking.js`, `core/clocking-gowin.js`, `core/clocking-intel.js`,
`core/pll-solver-intel.js`). It has one for these families; on any other it opens no dialog, and the console says which:

| Device | Primitive | Input (MHz) | Outputs |
|---|---|---|---|
| Spartan-3E | `DCM_SP` | 5 to 240 (speed -5: 275); divided by 2, 10 to 480 (-5: 550) | nine, of fixed kinds |
| Spartan-6 | `PLL_BASE` | 19 to the speed's limit (-3: 400) | up to 6, 3.125 to 400 (-2: 375, -1L: 250), a phase each |
| Gowin GW5A-25A | `PLLA` | 6.25 to 800 (from 3 it is in the PLL's range, but no VCO frequency can be made) | up to 7, 6.25 to 1600 |
| Cyclone V (DE0-CV, DE1-SoC, DE10-Nano) | `altera_pll` | 5 to 320 | up to 9, 0.586 to 550 |

- **The DCM's outputs**: CLK0, CLK90, CLK180 and CLK270 at the input's frequency, CLK2X and CLK2X180 at twice it, CLKDV at
  the input divided by 1.5 to 7.5 in halves or by 8 to 16, CLKFX and CLKFX180 at the input × 2 to 32 / 1 to 32. Each has a
  range of its own (DS312's). The whole module may have a fixed phase shift, −255 to 255 256ths of the period.
- **A PLL's outputs** all come from one internal frequency, the VCO's, each by its own whole divider. The Spartan-6's phases are
  in steps of 45° / the divider; the other two have no phase.

**The frequency reached and the one asked.** The nearest the primitive can make is taken, and shown beside the one asked, with
how it is made and, near it, the others it can make (a click asks for one):

- The DCM's CLKDV and CLKFX are each the nearest to their own.
- The Spartan-6's and the GW5A's PLL take the VCO whose worst output is the least wrong, relative to what was asked; among
  equals, the fastest VCO. A frequency within the range is never refused for being inexact.
- The Cyclone V's takes Quartus Prime's own settings, so every output must be within its tolerance (500 Hz; below 5 MHz,
  100 ppm). When no whole multiplier does it, a fractional one is used and said (an input of 50 to 100 MHz). Frequencies
  no setting makes so, or whose setting was not measured against Quartus, are refused.
- With the Silinx toolchain, a Cyclone V PLL has as many outputs as its input's pin can route: more than the board's best pin
  routes is an error; more than its main clock's, a note that names the clock to connect.

**What it refuses**, on the page where it is: an input or an output out of its range, a DCM's input too fast (it says to divide
it by 2), no output, a name the language does not allow or reserves, two ports with one name, a module's name
taken by another, a device with no clock manager. A file that exists is asked about before it is replaced.

**The module made:**

- One file in the language chosen, with the primitive, its parameters and a comment with each output's frequency. On the
  Xilinx devices each output is on a global buffer (BUFG), and the input comes from its pin through an IBUFG unless that is
  turned off. The GW5A's and the Cyclone V's have neither.
- The input's frequency is the board's oscillator's at first, or 50 MHz. The reset and LOCKED are ports, both optional.
- Its first line keeps the wizard's settings (`silinx-wizard: {…}`). By that line the Design pane shows the module as the
  wizard's, and opening it opens the wizard with them; its name, language and folder stay.
- Changed by hand since, the wizard says so: Finish writes the module again from the settings, and those changes are lost. One
  made for another family of devices does not open: a new one is to be made.
- The module simulates at its real frequencies, in VHDL and in Verilog, LOCKED included.

The MCP's `clock_manager` makes the same module with the same checks; a file that exists is refused, but the one `edit` names,
made again from its settings with those given changed. It does not show the frequencies near the one asked: it answers with the one made, and says where it is not the
one asked.

## Quick fixes

A quick fix corrects a message of a VHDL or Verilog source in one click (`core/quickfix.js`, `web/js/editor-fixes.js`). One is
offered only when it is clear from the source what was meant; otherwise the message has none.

**Where:** a `Fix: …` button in the message's tooltip in the editor and in its row of the Errors and Warnings tabs (three at
most); on the message's line, Ctrl+. (Cmd+.), a click on its mark, or the right-click menu's Quick Fix…, which list the line's.
On a line with none, the console says `No quick fix here.` A fix is one edit in the editor, one Undo takes it back, and
the file is checked again. A read-only text, such as a drawing's generated HDL, has no fixes: its drawing is what is
corrected.

| The message | What the fix changes |
|---|---|
| a name, type, function, module or port not found | the name, to the nearest declared one of its kind; up to three when equally near |
| an undeclared signal that is assigned | declares it, when its type is clear from the assignment (`signal`; Verilog `wire` or `reg`) |
| a `;` missing | adds it at the end of the line |
| an `end` missing (VHDL's, Verilog's `end`, `endcase`, `endmodule`…) | adds it where the indentation shows the construct ends; the file's first syntax error only |
| VHDL: vectors of two widths, in `y <= a;` | extends with zeros, `resize`, or keeps the low bits |
| VHDL: `numeric_std` or `std_logic_1164` not in use | adds the `use` clause |
| VHDL: `=` for an assignment; `<=` to a variable | writes `<=` or `:=` |
| VHDL-93: an output read | an internal signal, read in its place and assigned to the port |
| VHDL: a signal missing from a process's sensitivity list | adds it |
| VHDL: a function that is not pure | declares it `impure`, in its package too, unless a pure function calls it |
| VHDL: a statement label with another declaration's name | renames the label to a free name, after its `end` too |
| Verilog: a wire assigned in an `always`; a reg by an `assign` | declares it `reg`; `wire` |
| Verilog: `=` in a clocked block; `<=` in a combinational one | writes the other, for that signal in all the block |
| Verilog: an incomplete event list | `always @(*)` |

The MCP's `check_syntax` lists each message's fixes. `quick_fix` lists those of a line, or applies the one named, writes the
file and answers with the messages left. A drawing's generated HDL, a line with no fix and a fix that is not there are refused.

## Silinx HLS

Silinx HLS makes one C or C++ function, the **top function**, into one VHDL or Verilog module. How to use it is in the
user guide: [Silinx HLS](user/en/hls.md) and [C to HDL](user/en/c-to-hdl.md). Which C is Silinx HLS's is in
[the project model](PROJECT.md); the room for the wires in [The schedule of a C function](#the-schedule-of-a-c-function).

### The source and its top function

- A source is a `.c` or a `.cpp` file. A C source that includes `svdpi.h` is not Silinx HLS's.
- The top function is the last one defined other than `main()`. `#pragma HLS TOP name=<function>` chooses another; a name
  that is not defined is an error: `the top function 'zz' is not defined`.
- A source with no function but `main()` is an error: `no function to synthesize: …`.
- A function's prototype may be at the top of the file or in a block (`int g(int x);`, #11418): it only declares. A function that
  the file does not define is an error where it is called: `the function 'g' is not declared`.
- `main()` is the test bench. It is never made into hardware, and may do what hardware cannot (files, `malloc`).
- The module has the function's name. A project's header is read in place where it is included.
- `__SYNTHESIS__` is defined for the hardware and not for the C simulation.
- A header that is neither the project's nor known is an error: `the header 'x.h' is not one of Silinx HLS's (…)`.
- Known in C and C++: `ap_int.h` `ap_fixed.h` `stdint.h` `stdbool.h` `stdio.h` `stdlib.h` `string.h` `math.h` `stddef.h`
  `limits.h` `assert.h` `malloc.h`. In C++ only: `hls_stream.h` `hls_task.h` `hls_vector.h` `hls_streamofblocks.h`
  `hls_np_channel.h` `hls_burst_maxi.h` `hls_fir.h` `hls_fft.h` `ap_axi_sdata.h` `ap_float.h` `cstdint` `cmath` `complex`
  `vector` `algorithm` `random` `map` `chrono` `iostream` `fstream` `sstream` `iomanip`.

### Types and widths

- `bool` has 1 bit, `char` 8 (signed), `short` 16, `int` 32; `long`, `long long` and `size_t` 64; `float` 32, `double` 64;
  `ap_int<W>` and `ap_uint<W>` W, from 1 to 1024.
- Integers follow C: its promotions, its conversions, and results that wrap at their width.
- A value made a `bool` is 1 when it is not 0.
- `ap_int` results are wide enough for their value: 8 + 8 bits give 9, an unsigned 8 by a signed 4 gives a signed 12.
- `ap_fixed` truncates and wraps by default; `AP_RND` and `AP_SAT` round and saturate. Its port carries its raw bits.
- Not made, each an error: a 64-bit integer converted to a `float`; a `float` converted to an `ap_fixed`.

### The C and C++ refused

An error names its line, and no module is made.

| In the synthesized code | Message |
|---|---|
| Recursion | `recursion is not possible in hardware (Silinx HLS, as Vitis HLS): f → f` |
| `malloc`, `free` | `malloc: dynamic memory is not possible in hardware (…: fixed sizes; use an array)` |
| `exit`, `rand`, `time`, `system`, `fopen` | `… is a system call: not possible in the synthesized code (…)` |
| `goto` | `'goto' is not supported in Silinx HLS (use loops, 'break' and 'continue')` |
| A virtual function | `… is not possible in hardware (Vitis HLS: no virtual functions)` |
| A function declared only | `'g' is declared but not defined` |
| A constant index out of its array | `the index 7 is outside 't' (0 to 3)` |
| A constant division by 0; a shift past the width | `division by zero`; `a shift by 40 of a 32-bit value is undefined in C` |
| A pointer set to another kind of value | `the pointer 'q': set to something other than an array, &x, &a[i] or a + i: …` |
| A `switch` that accesses a memory | `a 'switch' that accesses a memory is not supported yet in a sequential module (…)` |
| A memory write with `++`, `=` or a call in it | `a write of the memory 'a' with another side effect in it (…): …` |
| A large local array initialized and written | `'t': a memory initialized with { … } and written: make it static (…) …` |

- `new`, `delete`, `try`, `throw`, lambdas, pointers to functions and two functions of one name are errors too.
- `printf`, `puts` and `fprintf` are left out with a warning, `… is ignored by synthesis (it only prints in C simulation)`;
  so is `assert`, `… is ignored by synthesis (the C simulation checks it)`.
- Templates of functions and classes, namespaces, `constexpr`, default arguments, references, classes with constructors
  and methods, unions and bit-fields are made.

### Limits

An array has at most 4,194,304 elements and, in the hardware, 8,388,608 bits; parentheses and statements nest 255 deep; a
chain has 1,024 operators; an expanded macro 65,536 tokens, macros nested 256 deep. Past a limit there is one error.

### Clock, reset and block protocol

- A function is **combinational** or **sequential**. The clock can decide: one function can be combinational for a slow
  clock and sequential for a fast one. A function that keeps a value between calls (a `static`, a global) is sequential.
- A sequential module has `ap_clk`; its registers change at its rising edge. A combinational one has no clock, except
  with `ap_ctrl_chain` or an `s_axilite` interface.
- The reset is `ap_rst`, synchronous and active high. With an `axis`, `s_axilite` or `m_axi` interface it is `ap_rst_n`,
  active low. A `static` and a global take their initial value at the reset, and keep their value between calls.

| Protocol (`INTERFACE … port=return`) | Ports |
|---|---|
| `ap_ctrl_hs`, the default | `ap_start` in; `ap_done`, `ap_idle`, `ap_ready` out |
| `ap_ctrl_chain` | the same, and `ap_continue` in: `ap_done` is held until it is 1 |
| `ap_ctrl_none` | none; combinational: the data ports only; with streams: `ap_clk` and the reset only |

- `ap_idle` is 1 between calls. With no pipeline, `ap_done` and `ap_ready` are 1 together, for one cycle.
- In a combinational module `ap_done` and `ap_ready` are `ap_start`, in its cycle, and `ap_return` follows the inputs.
- In a pipelined function `ap_start` held at 1 gives a call every II cycles, each taken when `ap_ready` is 1; `ap_idle` is
  1 only when a call is taken at once.
- `ap_ctrl_none` on a sequential function that needs its protocol gives a warning, and `ap_ctrl_hs` is made.

### Ports of the arguments

| Argument `p` | Ports |
|---|---|
| A scalar | `p` in |
| A pointer or a reference | read: `p` in; written: `p` out, `p_ap_vld`; both: `p_i` in, `p_o` out, `p_o_ap_vld` |
| The returned value | `ap_return` out |
| An array | `p_address0`, `p_ce0`; `p_we0`, `p_d0` when written; `p_q0` when read |
| `hls::stream` | read: `p_dout`, `p_empty_n` in, `p_read` out; written: `p_din`, `p_write` out, `p_full_n` in |
| A stream of `ap_axiu` | `p_TDATA`, `p_TVALID`, `p_TREADY`; `_TKEEP`, `_TSTRB`, `_TUSER`, `_TLAST` if not 0 wide |
| A struct | as a scalar or a pointer, its members packed each at its C size |

- An array is one memory, whatever its dimensions, its last index the fastest; its address is as wide as its size needs.
- A pointer used with an index is a memory. Its size is `depth=` of its `INTERFACE`; with none, 1024 and a warning.
- A pointer the call does not write keeps the caller's value.
- A stream is read or written, not both: the other is an error.
- A name that is a reserved word of VHDL or Verilog takes `_r` (`in` → `in_r`), with a warning.

| `INTERFACE` mode | Effect |
|---|---|
| `ap_none`, `ap_hs` on a pointer | no `_ap_vld`; `_ap_vld` and `_ap_ack` |
| `ap_fifo` on a pointer or an array | the ports of a stream; elements used out of order are an error |
| `axis` on an array | an AXI stream, when it is read or written once, in order, in one loop; else a warning, a memory |
| `bram` | `_Addr_A` (32 bits), `_EN_A`, `_WEN_A`, `_Din_A`, `_Dout_A`, `_Clk_A`, `_Rst_A` |
| `s_axilite` | the argument a register of `s_axi_<bundle>_*`, `control` with no `bundle=` |
| `m_axi` | `m_axi_<bundle>_*`, `gmem` with no `bundle=` |

- `s_axilite`: arguments start at 0x10, a 64-bit one in two words; `offset=` places one. With `port=return` the protocol is
  in the control register and `interrupt` is a port; without it, the protocol keeps its ports. `ap_done` is cleared when
  read. An array keeps its memory, with a warning.
- `m_axi`: addresses have 64 bits; the data bus has 32 bits or more, a power of 2 of bytes, `max_widen_bitwidth=` if that is
  more, and an `hls::vector`'s is as wide as the vector (#2454). A struct's members are where C has them (#10760).
- An `m_axi` argument's base address is a multiple of its element's size: a register of an `s_axilite` bundle; with
  `offset=direct` a 64-bit port; with `offset=off` none.
- `ap_ack` and `ap_stable` give a warning, `… is not made yet: ignored (its default interface made)`.

### Pragmas

Names are not case-sensitive. A loop's pragma is inside the loop.

| `#pragma HLS` | Effect |
|---|---|
| `PIPELINE II=n`, `off` | the loop, or the top function, starts an iteration (a call) every n cycles; `off`: not a pipeline |
| `UNROLL`, `factor=n` | the loop's copies made side by side: all, or n; all of a loop that accesses a memory where it fits, else none, with a warning |
| `ARRAY_PARTITION` | `complete`: registers, of a local array; `cyclic`, `block`: `factor` memories (`p_0_…`, `p_1_…`) |
| `ARRAY_RESHAPE` `cyclic` | one memory of wider words |
| `BIND_STORAGE type=ram_2p`, `ram_t2p` | on an argument, a second port, `p_address1`… (none on an `m_axi` one) |
| `BIND_OP op=mul impl=fabric` | the variable's multiplications without multiplier blocks |
| `ALLOCATION operation instances=mul limit=n` | at most n multipliers, in more cycles |
| `INLINE off` | a module of its own, its instances `<function>_U0`…; with no pragma, inlined |
| `DATAFLOW` | each call of the region is a process, a module that runs beside the others |
| `STREAM depth=n` | the depth of a stream between processes |
| `LOOP_TRIPCOUNT` | the bounds of the loop's iterations, in the report only |
| `LATENCY min=n` | wait states added; `max=n` only gives a warning when the function takes more |

- Unknown: warning `#pragma HLS FOO is not a pragma Silinx knows: ignored`.
- `RESOURCE`, `OCCURRENCE`, `PROTOCOL`, `STABLE`, `RESET`, `SHARED`, `ALIAS`, `CACHE` and `PERFORMANCE`: warning
  `… is accepted and ignored: Silinx does not make it`. Any other `#pragma`: warning `… is ignored (only #pragma HLS)`.
- `UNROLL factor=0`, `PIPELINE II=0` and `ARRAY_PARTITION` with no variable are errors.
- With no pragma, an innermost loop is a pipeline of II = 1 where it can be, and an inner loop of at most 64 iterations is
  unrolled in the loop around it.
- `DATAFLOW`: a stream's depth is its pragma's, else its type's, else 2. An array between two processes that one writes and
  the other reads an element an iteration, in order, is a FIFO, both running at once (below); any other is a buffer: its reader
  starts once its writer is done. A stream has one writer and one reader, else an error. A region with other statements and no
  stream is made sequential, with a warning.
- `STREAM variable=<array>`: `depth=` the FIFO's, as given; `type=pipo` or `off` keeps the buffer. An array that cannot be a
  FIFO stays a buffer, with a warning.

### An RTL module called from C

A JSON description of the project makes a C function an existing Verilog or VHDL module. The C simulation runs the C model,
the hardware and the co-simulation the module, one instance a call. A wrong description is an error that starts with
`syn.blackbox:` and names what to correct.

### The schedule and the report

- The target clock is the board's oscillator, or 20 ns with no board. The report says which.
- Operations take the delays of the device's family, and multiplications stay within its multiplier blocks.
- **II** is the cycles from an iteration to the next. An II above the one asked for is made with a warning. Where the
  report calls an II the least, it gives the reason: a memory's ports, or a value the next iteration needs.
- A pipelined loop of N iterations takes (N − 1) × II + its depth.
- **Latency** is in cycles, a bound from the shortest to the longest path, so its minimum can be one no call takes. It
  leaves out the waits on streams and on an `m_axi` bus. A loop whose iterations are not known gives a warning.
- A `DATAFLOW` region's latency and interval are the least it takes: the report says `at least N cycles, the waits on the FIFOs
  and buffers not counted`, of the region, of a module or a loop that calls it, and in the warning of a `LATENCY max=` passed. The
  co-simulation's latency is the measured one.
- A warning that a loop `may not reach` the clock comes from an estimate of the delay once placed and routed.
- View C Synthesis Report lists the module, its protocol, states and register bits, the target clock, the ports, and, where
  there are any, the loops, the sub-modules with their calls, the processes and the AXI masters: each bus's width, the
  multiple each argument's address asks.

### C simulation

- It runs `main()`, shows its output and ends with `main() returned N; K call(s) of 'top'.`. A value other than 0 is shown
  and does not fail the process.
- It fails on: an index out of its array, a division by 0, an undefined shift, a false `assert`, a read of an empty stream,
  no `main()`, or an endless loop (the limit of steps).
- A test bench opens only the project's files; a path out of the project is an error. What it writes stays in memory.
  `system()` runs only `diff`.

### C/RTL co-simulation

- It runs the C simulation, then replays each call `main()` made of the top function on the VHDL or the Verilog.
- After each call it compares `ap_return`, the outputs, the words of the memories and those of the streams.
- All equal: `C/RTL co-simulation PASS: K call(s), the same results`, whatever `main()` returned. Any difference is a
  FAIL, each with its call, its port, the C's value and the HDL's.
- It fails too when the C simulation fails, when `main()` never calls the top function, and when a call does not end:
  `a call did not end in N cycles`.
- It gives the measured latency, least, greatest and average, of a sequential module.

### The generated HDL

- The HDL is made in memory from the C, in VHDL or Verilog, and is read-only: `Read-only, generated from mac.c`. It is made
  again when the C, or a file of its RTL module, is saved. Its first line says to edit the C source.
- The module's row in the Design pane has the badges `C*` or `C++*`, `ASM` when it is sequential, and its language. A C with
  an error has the badge `No HDL`.
- A sequential module's state machine is shown as a read-only ASM chart.

### The MCP tool

`hls` takes `project`, `path` and `action`.

- `simulation`: the output, what `main()` returned, the calls. `synthesis_report`: the report and its warnings.
- `cosimulation`: PASS or FAIL, the mismatches, the latency; `language` is `vhdl` or `verilog`, else the project's.
- `generated`: with `what`, `hdl` or `asm`.
- A C with an error gives an error result with the interface's messages: `ERROR:SilinxC - "<path>" line N: …`.

## Where each part runs

| Part | Browser | Local server | Outside tools |
|---|---|---|---|
| The bench, its check, the scheduler, the FPGA engines | yes | yes | — |
| The microcontrollers (the engines' table, above) and a Zynq's PS | yes | yes | avr8js, rp2040js, MicroPython (MIT) |
| ESP32 (real firmware) | — | yes, if the user installs it | Espressif's QEMU (GPL-2.0) |
| Compiling C / Arduino | yes, Silinx's avr-gcc in WebAssembly (#5934) | yes, the same, or arduino-cli when config.json names it (#5503) | avr-gcc / arduino-cli (GPL); ESP-IDF (Apache-2.0, binary Wi-Fi libraries), arduino-esp32 (LGPL-2.1) |
| The bench's Try it, the waves | yes | yes | — |
| Compiling C for the ARM boards, the ESP32-C3 and the MSP430s | yes, Silinx's clang and msp430-elf-gcc | yes | clang (Apache-2.0 with LLVM's exceptions), gcc (GPL) |
| Compiling a PIC16's C | yes, Silinx's own compiler (`silinx-pic24/pic16-cc`, #10325) | yes, the same | Silinx's (MIT) |
| Compiling a PIC24's or a dsPIC33's C | yes, Silinx's XC16 in WebAssembly (`@silinx/xc16`, #7813) | yes, the same, or the user's XC16 | XC16's GPL sources |
| Compiling a PIC32's C | yes, GNU GCC in WebAssembly (`@silinx/mips-gcc`, #11103) | yes, the same | GCC and binutils (GPL), picolibc (BSD) |
| Programming over Web Serial and WebUSB | Chrome, Edge | yes | — |

## The MCP server

Every action is a tool (#2674), through the same functions as the interface:

| Tool | What it does |
|---|---|
| `edit_circuit` on the bench (`edit_system`, #4700, removed with no alias, #7925) | adds, changes or removes a board, its interfaces, a cable |
| `run_process` `add_bench` | a processor board's bench made, as Add Bench (#6590) |
| `check_drawing` on the bench (Check Bench; `check_system`, #4700, removed with no alias, #7925) | describes the bench and runs the check, as Check Bench |
| `simulate` (a bench) | the existing tool: `top` the bench (a bench of several devices' by default) runs it for a time and returns each wire's bytes, the terminals' text and the warnings; the VCD in `build/<name>.vcd` (#4701); `#a,b` its devices a and b alone, and with `controls` the Try it Properties' devices (#5581) |
| `set_process_properties` `try_nodes` | the devices the bench's Try it runs, the Try it Properties (#5581; `emulate_nodes` before #8051, no alias) |
| `run_process` `firmware` | compiles an Arduino device's sketch to its `.hex` with Silinx's avr-gcc (#5934; arduino-cli when config.json names it, #5503), a PIC24 or a dsPIC33 device's C with XC16, a PIC16 device's with Silinx's PIC16 C compiler (#10325), any other processor's program by its compiler, and checks a Python one; its `node` a device's label, `*` every one, none a single device project's board (#9166, as `get_report` `memory` takes it) |
| `run_process` `build`, `check_drawing`'s `plan` | the bench's build plan, its devices not up to date built (#5489) |
| `check_drawing` with `boards` | the connected boards matched to the devices by USB id, as Connected Boards (#5489) |
| `program_board` with `device` | programs a device's board, `*` every one (#5489, #5447: in place of a `program_node`, #5520) |
| `try_it` | runs the bench, pressing, setting and reading each device (its `controls`); a device named by its label, as the bench shows it, or by its part's id on the bench (`F1`, #9166) |

`set_process_properties` sets a device simulated or real (`simulation: { real }`, #9248), an ESP32 in QEMU (`{ qemu }`, #9773).

`capture` serves the FPGA devices; `program_board` with no `device` programs the project's one device; `serial_terminal` is a
board's serial port, read and written.

- The tools come in sets. A session starts with the `core` set, and with those `SILINX_MCP_TOOLS` names (`all`: every one). `tool_sets`
  lists the sets, enables others and leaves them out again, but `core`; the client is told that its list changed. A
  call to a tool of a set not enabled is refused, naming the set.

## Risks and unknowns

- **Speed** is the first unknown. #4696 measures it before the rest is built.
- **No open ESP32 engine runs in a browser.** The behavioural MicroPython device is honest but limited, and the guide
  says so.
- **avr8js and rp2040js are masters only for SPI and I²C.** An AVR as an SPI or I²C slave is not simulated: that
  would be a contribution to avr8js.
- **`inout` ports in the compiled engine** (#4709, done): a top-level `inout` is three signals there, its input
  (`set`), its output and its enable (`get('p')`, `get('p:en')`), so an FPGA's I²C slave (an open-drain SDA) runs
  on it; the I²C cables resolve the line (a pull-up, a low from either end: #5214, done).
- **MicroPython's WebAssembly build** runs under JSPI, or in a Worker of its own with Atomics where JSPI is missing
  (`core/bench-sim-esp32.js`): each device is suspended and resumed by one or the other.
- **Web Serial** is Chrome's and Edge's (`core/serial-line.js`): not on Safari, Firefox nor the iPad. Windows needs drivers for the CH340 USB-serial chips.
- **Several boards in a project** touch the build flow: Implement Bench builds every FPGA device, one after another, each
  on its own board (`server/bench-implement.js`, in `build/nodes/<id>/`).

## Phases

What is done is marked so; the rest is still to do.

1. **Two devices, UART, simulated** (done):
   - #4696 the scheduler, the FPGA engines' adapters and a benchmark (first);
   - #4697 the System document and its check (read from the bench since #6590);
   - #4698 an AVR device, a given `.hex`;
   - #4699 the cables' decoders and the waves;
   - #4700 the System editor (removed, #6678: the bench in the Circuit editor, its component view, #6590);
   - #4701 the simulation view;
   - #4702 the MCP tools, the `uart-avr` example, the user's guide.
2. **Try it and more cables** (done):
   - the bench's Try it with several boards;
   - GPIO, SPI and I²C cables and their checks;
   - the peripheral devices (#3902), as the circuit's parts in a circuit device: the character LCD 16×2 first (#5330), then the graphic OLED on I²C (#5336: an Arduino's TWI reaches it through a circuit device, its lines open drain, pulled up on the breadboard), then the temperature sensor LM75 (#5342: the I²C peripheral's reads, its temperature set while running), then the servo (#5347: an Arduino's or an FPGA's PWM, its arm moving);
   - the register map generating both sides;
   - a circuit as a device, its Arduino simulated (#4396's AVR step); the boards as the circuit's parts;
   - the System editor's wiring view, each cable pin by pin (#5200; a cable's Properties since #6657).
3. **Real boards:**
   - Web Serial (done, #5448);
   - programming the AVR (done, #5448);
   - the real board's terminal (done, #5449);
   - hardware in the loop over UART (#9248: done);
   - the logic analyzer on the cables;
   - Implement Bench and Program All: every device at once (done, #5200, #5489).
4. **RP2040, then ESP32, in MicroPython** (the Pico first: exact and in every browser):
   - rp2040js (done);
   - MicroPython in WebAssembly with Silinx's `machine` (done);
   - `.py` onto the real boards (done: CircuitPython's CIRCUITPY drive, the micro:bit's, MicroPython's raw REPL, #8945);
   - an MQTT broker device (done: the `mqtt-broker` part).
5. **Compiling firmware:**
   - an Arduino device's Build (Compile Firmware before #6542): arduino-cli on the local server (done, #5503), then Silinx's avr-gcc in
     WebAssembly in both editions (done, #5934);
   - Espressif's QEMU as an optional engine.
6. **Zynq and soft cores:**
   - the PS set up by Silinx's own ps7_init (#4686, part 1): `core/zynq-ps7.js` makes the SLCR's register writes from
     a board's `ps` description (`core/boards-vivado.js`: the Zybo Z7's, the Arty Z7's, the PYNQ boards' and the Cora Z7's PS_CLK, PLLs, CPU, UART on the
     MIO, FCLK0), with no DDR (a program in the OCM): the MIO, the ARM and IO PLLs, the clocks, then after the PL is
     configured the level shifters and the PL's resets; data the JTAG loader runs through the ARM DAP (#4687); the DDR's own
     writes for the Arty Z7, the Cora Z7 and the PYNQ-Z2 (#4692, `core/zynq-ps-ddr.js`), run after it for a program in the DDR;
   - a Zynq board as a co-design device (roadmap #5412; #4686, part 2): no device kind of its own (Pedro's model) but an
     FPGA device on a board with a `ps` (the Zybo Z7, the Arty Z7, the PYNQ-Z1, the PYNQ-Z2, the Cora Z7), its PL built as any FPGA board's (the Cora Z7-07S's
     XC7Z007S, #4692, with the XC7Z010's databases, its die's, under its own ID code, a design past its own LUTs, registers, block RAMs
     or DSPs refused with an error that says so; marked not confirmed by a bitstream of Vivado's nor a board until one is), its processing
     system's program its `ps`, a C file of its folder's `ps/` (`core/zynq-ps.js`: its place, its checks, its starter
     program, its description; the PL's build leaves `ps/` out), set by edit_circuit's `set` of its part's `ps` (its starter written when the
     project has none); a lone Zynq the same, its `ps` (its bench part's) in its device's folder
     (`zybo_z7/ps/main.c`, #7200);
     in the interface (part 2b) the device's Properties' PS program and New PS Program (its starter written when the
     bench is saved), New Source's PS Program (Zynq) for a lone Zynq (the MCP's new_source `ps`), the Design pane's
     PS (Cortex-A9) row with its program; a PS's C is never a Silinx HLS source; its program compiled by the user's
     arm-none-eabi-gcc (#4687, part 1: Compile PS Program, the MCP's run_process `ps`), its ELF in the on-chip memory;
   - the PS–PL's AXI-Lite register map (done, #4688: the device's `psMap`, not a cable), the Zynq's processor engines as the scheduler's adapters;
   - #4396's soft cores as FPGA devices with the common instruction view.

The general model's phases (roadmap #5479, which generalises this one, #4695):

7. **The PIC24** (first: a course needs it next semester):
   - #5480 the PIC24F core emulator in JS (done: `packages/silinx-pic24`);
   - #5481 the Explorer 16/32's peripherals (done);
   - #5482 XC16 on the local server (done; XC16 in WebAssembly, #5491, now the default in both editions);
   - #5483 MPLAB X's simulator as the oracle (open);
   - #5484 the board's drawing and the PIC24 device kind (done);
   - #5491 XC16 built from its GPL source for WebAssembly (done: `@silinx/xc16`, `core/xc16-pin.js`).
8. **The general model:**
   - #5485 the device contract and the cable kinds formalised (done);
   - #5486 the synchronous reactive model, its C generator for the Arduino (done);
   - #5487 its MicroPython generator (done);
   - #5488 devices as folders, the Design pane grouped by device (done);
   - #5489 the build and programming plan (Program All, Program Device; done).

## In a release

A release carries every feature Silinx has (#9159, the maintainer's decision, 2026-12-20: "Silinx always supports
everything that exists"): the site's root, the release's zip and its local server offer what the development build (the
site's `dev/`, a checkout's local server) does, the processor boards, New Project's Multi-device start, the bench
examples, a second device and the instruments on the bench, its runs, and the MCP server's tools alike. There is no
build's channel and no switch holding a feature back in a release (#5202's, removed). What tells a development build from a release is its
version label and its Development menu's list of changes (`core/version.js` `BUILD`), never what it can do, with one
exception.

**The Teaching tab is the development build's alone** (#10119, the maintainer's decision, 2026-12-23): the side panel's
Teaching tab is shown in the published development build (the site's `dev/`, the development single file and zip) and in a
checkout's local server, and hidden in a release (the site's root, the single file, the release's zip, the local server of
either, a checkout of the release's tagged commit). A build that cannot tell hides it. The tab alone is limited: the
Project menu's Guided Labs… and Exercise…, the exercise document's commands and the MCP server's tools are in every build.
The page lists, for the project open, Guided Labs… and Exercise…, and the class's tools of the project's exercise (Export
Student Copy, Classroom Template…, Class Results…: the one exercise, one of several picked from a list, or Exercise…'s
dialog with none), by the menus' own functions. The single file knows by its `BUILD`; the local server says it in
`core/teaching-tab.js` as it serves it (`server/teaching-build.js`: its own `.git` and no release's tag on the commit, or
the mark `scripts/package-release.mjs dev` leaves in the development zip). `web/index.html` holds the tab hidden, so a
release never shows it as it starts.

## Decided

- The bench is the project's top (#5041), its one document since #6590 (no System document, no System editor: Pedro,
  2026-11-30); its FPGA devices' tops are modules of that project. New Project's Start with Multi-device,
  `new_project start multi`: a project of the multi-device examples, or with none chosen an empty bench; the start is
  only how it begins, the project what its bench holds, no kind of its own (format 6, #7925, the maintainer's decision).
  Set as Top Module on the bench (the MCP's `set_top` with `bench.circ.json`) makes it the project's top again
  (`core/bench-top.js`, #5402); a System document of before is no top (#7925): only the migration reads it, and
  `set_top` refuses one that was not migrated, as not the project's bench. A top module is a device's, not the bench's (Pedro, #5583): Set as Top Module (the MCP's `set_top`) on a
  module of an FPGA device's folder makes it that device's top module (its `module`, which its processes and
  Configure Target Device use), and the bench stays the project's top. A Library module is a device's top too (#8228): Set as Top
  Module on its row under a device makes it that device's (the device listing it), the MCP's `set_top` with `node`, the
  device (with none, the one board listing it, else refused, the boards named). A module in no device's folder nor
  in the Library, another device's, or a microcontroller's, is refused. Unset as Top Module (`unset_top` with `top`, its
  `path` when two boards have a module of that name, its `node` when several boards have a Library module as their top;
  in the Design pane its row's device) on an
  FPGA device's top module leaves that device with none, the other devices keeping theirs (#7533, `core/bench-top.js` nodeUntop);
  one Undo sets it again. The Design pane marks each FPGA device's top module as a top.
- The AVR comes first; the ESP32 comes in MicroPython.
- The firmware was a given `.hex` or `.elf` first; each device's program is now built by its compiler (Build), in both
  editions (avr-gcc, XC16, msp430-elf-gcc in WebAssembly; the STM32's clang in the browser, arm-none-eabi-gcc on the server).
- The bench is the model, the circuit its drawing: the boards are the circuit's parts, the bench's own circuit a device
  of the engine's, and a cable is pin by pin in its wiring (#5200). Since #6590 one document, the bench, in two views: its parts and wires,
  and its components.
- The bench has the project's actions for every device at once and for each device alone (#5200).
- Cables are pins on the FPGA's side, the microcontrollers' peripherals converted by the cables' adapters; one
  window, bounded by the cables' lookahead (measured, see Speed).
- The boards' drawings are Silinx's own; there is no project kind (#7925): New Project's start only chooses what a
  project begins with (#5041).
- One scheduler serves the circuit's Arduino, the bench's devices and the Zynq's processors.
- The FPGAs are configured first, then the microcontrollers start one after another, each once it is programmed; they do not
  leave reset together (the maintainer's decision, 2026-12-25).
- The ESP32 runs MicroPython in WebAssembly, with a virtual time per line through `sys.settrace`, under JSPI or in a
  Worker of its own. The Pico runs MicroPython's real firmware on rp2040js and comes first in phase 4.
- Implement Bench builds every FPGA device of the bench (phase 3, done).
- A microcontroller is the master of SPI and I²C cables, and the FPGA is the peripheral.
- A cable's synchronisation is a property of the cable. A fixed latency is exact at every quantum and is the default,
  because grading needs determinism. An adaptive quantum is faster, but its timing-sensitive exchanges depend on the
  quantum (#4710's benchmark).
- The bench is the general case (#5479, decided 2026-11-24): a graph of typed devices and typed cables; there are no
  modes nor profiles (#6906, #7925). A device is a folder of the one project, not a sub-project, and the Design pane
  groups by device.
- Each device has its own base language; languages mix only where the toolchain joins them (C with assembly, C with C++).
- FSM, ASM, Petri nets and truth tables generate C and MicroPython through a synchronous reactive model, with tick
  semantics; there is no schematic on a CPU, and hand-written code is never translated.
- The PIC24 (the Explorer 16/32, PIC24FJ1024GB610) comes first, emulated by Silinx's own JS emulator (#5480), MPLAB X's
  simulator its oracle. Its compiler is Silinx's XC16 in WebAssembly by default (#5491, #7813), in both editions;
  Microchip's XC16, installed by the user, when config.json asks for it.
- The PIC24 emulator is a monorepo package of its own, `packages/silinx-pic24`, as `silinx-fpga` is, under the MIT
  licence (Pedro, 2026-11-24).
- Analog is behavioural first; SPICE by ngspice (#5386) on the local server, a drawing's Try it option (`try_it`'s
  `ngspice: true`), Silinx's own solver the default.
- Hardware in the loop runs in real time, over UART (#9248); without it the simulation is behavioural.
- OS-based devices are real boards or QEMU only.
- One Try it, no Emulate (#8051, the maintainer, 2026-12-10): every Try it of an FPGA runs on one engine, the bench's
  scheduler, its FPGA devices with a lone board's peripherals, checks and settings (above, Emulation); the event-driven
  engine chosen per FPGA, compiled by default; one list of rates (Real time, Max speed, ½ … 1/1000 of real time), the
  clock's rates only for a lone FPGA; **Try it Properties…** the properties' name; no keyboard shortcut; silinx.json's
  `system.emulate.*` and `emulator` keys kept as they are, the MCP's `emulate_nodes` renamed `try_nodes` with no alias;
  Watch and the oscilloscope on every FPGA of any bench.
