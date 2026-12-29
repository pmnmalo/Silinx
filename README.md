# Silinx

**A digital and embedded systems lab, in the browser.** Silinx designs, simulates and builds for FPGAs and
microcontrollers alike, alone or several on one bench. Draw a circuit (digital or analog), a schematic, a state
machine or an ASM chart, write VHDL, Verilog, SystemVerilog, C or MicroPython; simulate it and try it live on a
picture of its board; then build it for the real board, an FPGA with Silinx's own open toolchain (or AMD Vivado and
Intel Quartus Prime), a microcontroller with its compiler, and program it from the browser. A project is what its bench
holds: a circuit, a single device, or several devices, FPGAs and microcontrollers, cabled together and simulated as
one. Nothing to install.

**[▶ Try it in the browser](https://pmnmalo.github.io/Silinx/)** · [Install it](docs/user/en/getting-started.md) ·
[User's guide](docs/user/en/README.md)

![Silinx: the traffic light example's state diagram, its design hierarchy and its properties](docs/images/hero.webp)

## What it does

<table>
<tr>
<td width="50%"><a href="docs/user/en/designing.md"><img src="docs/images/schematic.webp" alt="The schematic editor"></a>
<b>Design your way.</b> VHDL, Verilog and SystemVerilog with live errors explained, schematics, state diagrams, ASM
charts, Boolean algebra and Karnaugh maps, Petri nets, C and C++ made into hardware. Every drawing makes its HDL on an
FPGA, its C or MicroPython on a microcontroller.</td>
<td width="50%"><a href="docs/user/en/emulator.md"><img src="docs/images/emulator-basys2.webp" alt="Try it: the design on a Basys2"></a>
<b>Try it.</b> A drawing stepped clock by clock, a device running on a picture of its board, the whole bench at once:
press its buttons, flip its switches, watch its LEDs, its displays, its LCD and its VGA screen. No test bench
needed.</td>
</tr>
<tr>
<td><a href="docs/user/en/boards.md"><img src="docs/images/implement-nexys2.webp" alt="The Design Summary after an implementation"></a>
<b>FPGAs.</b> Spartan-3E and Spartan-6, iCE40, ECP5, MachXO2 and MachXO3, Gowin, GateMate and the 7-series boards:
synthesis, place and route and the bitstream with Silinx's open toolchain (or AMD Vivado and Intel Quartus Prime), and
the board programmed over USB, from the browser.</td>
<td><a href="docs/user/en/processor-boards.md"><img src="docs/images/pic24-board.webp" alt="The traffic-pic24 example tried on the Explorer 16/32, its LEDs and its LCD"></a>
<b>Microcontrollers.</b> Arduino Uno, Nano, Pro Mini (5 V or 3.3 V), Mega 2560 and Leonardo, SparkFun Pro Micro (5 V or 3.3 V; AVR), ESP32, Raspberry Pi Pico and Pico 2, STM32, PIC24, MSP430,
micro:bit and a Zynq's Cortex-A9: a program in C, C++, assembly, MicroPython or CircuitPython, built, emulated with
breakpoints and variables, and loaded into the real board.</td>
</tr>
<tr>
<td><a href="docs/user/en/bench-devices.md"><img src="docs/images/bench-try-it.webp" alt="The uart-avr example's bench tried: an Arduino Uno and a Basys2 cabled by a UART"></a>
<b>Several devices, one bench.</b> FPGAs and microcontrollers cabled by UART, SPI, I²C, GPIO and MQTT, with the parts
between them, simulated together on one time scale, tried together, then built with <i>Build All</i> and programmed
with <i>Program All</i>.</td>
<td><a href="docs/user/en/simulating.md"><img src="docs/images/simulation.webp" alt="The waveforms of a simulation"></a>
<b>Simulate and verify.</b> Silinx's own simulator runs VHDL, Verilog and SystemVerilog in the browser: test benches
made by a wizard or drawn on the waveforms, UVM, coverage, a program's pins beside the FPGA's waves, a module proved
equal to another.</td>
</tr>
<tr>
<td><a href="docs/user/en/circuits.md"><img src="docs/images/analog.webp" alt="An analog circuit tried: an RC oscillator on the oscilloscope, a potentiometer, an LED and a voltmeter"></a>
<b>Circuits, digital and analog.</b> Wire 74xx and 4000 chips, resistors, capacitors and potentiometers on a
breadboard as on the bench, and watch them run: LEDs, displays, a voltmeter, an oscilloscope, ngspice for a second
opinion.</td>
<td><a href="docs/user/en/projects.md"><img src="docs/images/share.webp" alt="Share Project: the project shared live"></a>
<b>Collaboration.</b> Share a project live: others follow it read only, or edit it with you, peer to peer or through
<a href="docs/user/en/live-relay.md">a free relay of your own</a>. A design in a link for your slides, a project on
GitHub, its versions kept.</td>
</tr>
</table>

## Devices

**FPGA boards.** The Silinx toolchain builds for the Spartan-3E's **Basys2** and **Nexys2**, the Spartan-6's **Nexys3**,
**Atlys**, Mimas V2 and EDGE Spartan 6, the **iCEBreaker** and iCEstick (iCE40), the **ULX3S**, Colorlight i5 and
OrangeCrab (ECP5), the **STEP-MXO2** and **MachXO3LF Starter Kit**, the **CrossLink-NX Evaluation Board** and **Certus-NX Versa** (Lattice Nexus), the Sipeed **Tang Nano** and Tang Primer boards
(Gowin) and the **GateMate evaluation** board, with nothing else installed (and the 7-series' Basys 3, Nexys A7, Arty A7, Cmod A7-35T,
Arty S7-50, Boolean Board, Urbana, Zybo Z7, Arty Z7, PYNQ-Z1, PYNQ-Z2 and Cora Z7, an experimental family: the Zynq boards' programmable logic); AMD Vivado, which you install
yourself, adds the Cmod A7-15T and the Arty S7-25. Terasic's Intel boards (DE10-Lite, DE0-CV, DE1-SoC, DE10-Nano, DE0-Nano,
DE2-115) are there too, each an experimental family, built by Intel Quartus Prime Lite, which you install yourself (the
Cyclone V's by the Silinx toolchain too, through nextpnr-mistral). Silinx no longer synthesizes with Xilinx ISE 14.7
(XST). [Boards and toolchains](docs/user/en/boards.md)

**Processor boards.** The Arduino Uno, Nano, Pro Mini (5 V or 3.3 V), Mega 2560, Leonardo, Nano 33 BLE Rev2 and Uno R4 Minima and WiFi, the SparkFun Pro Micro (5 V or 3.3 V), the ESP32 DevKitC, DevKit V1, ESP32-C3 and ESP32-S3, the XIAO ESP32C3 and ESP32S3, the ESP32-C3 SuperMini, the Arduino Nano ESP32, the LOLIN D1 mini and the NodeMCU (ESP8266), the Raspberry Pi Pico, Pico W,
Pico 2 and Pico 2 W, the STM32 Nucleo-F401RE, Nucleo-F446RE, Blue Pill and Black Pill, the PIC24's Explorer 16/32 (with a dsPIC33 or a PIC32 module too), the PIC16's PICDEM 2 Plus and PICDEM 4, the MSP430 LaunchPads and the
BBC micro:bit, and the Zynq boards' processor: each with its examples, its program emulated on the drawn board, and
programmed from the browser or the local server (the Uno R4s not yet). [Processor boards](docs/user/en/processor-boards.md)

**A bench of several devices.** New Project starts with a circuit, a single device or multi-device; placing a board
turns a circuit into a single device project, a second device makes it multi-device. Each device keeps its files in a
folder of its own and the modules they share live in the project's Library, `lib/`. The examples include an Arduino
and an FPGA over UART, SPI and I²C, a Pico, an ESP32 or a micro:bit talking to a Basys2, two FPGAs cabled together and a
Zynq's processor and logic. [What a project starts with](docs/user/en/modes.md) ·
[A bench of several devices](docs/user/en/bench-devices.md)

| Explorer 16/32 (PIC24) | An Arduino Uno and a Basys2 on one bench |
|---|---|
| ![The traffic-pic24 example tried on the Explorer 16/32, its LEDs and its LCD](docs/images/pic24-board.webp) | ![The uart-avr example's bench in its component view: an Arduino Uno and a Basys2 joined by a UART cable](docs/images/bench-components.webp) |
| **Basys2 (Spartan-3E)** | **Nexys3 (Spartan-6)** |
| ![The stopwatch-fpga example tried on a Basys2](docs/images/emulator-basys2.webp) | ![The vga-fpga example tried on a Nexys3, its VGA monitor](docs/images/emulator-nexys3.webp) |
| **A Raspberry Pi Pico on a bench** | **Basys 3 (7-series)** |
| ![The blinky-pico example's bench tried: a Raspberry Pi Pico wired to LEDs, buttons, switches and an LCD](docs/images/pico-bench.webp) | ![The clock-fpga example tried on a Basys 3](docs/images/emulator-basys3.webp) |

## Try it

- **In the browser:** open **https://pmnmalo.github.io/Silinx/**, click *New Project…* and start from an example.
  Your projects stay in your browser. Nothing to install, and it works on a tablet too (on a phone: to read,
  try out and simulate).
- **Synthesis and bitstreams need no Xilinx tool** for the **Basys2-100 / 250, Nexys2-500 / 1200, Nexys3, Atlys,
  iCEBreaker, ULX3S, STEP-MXO2, MachXO3LF Starter Kit, CrossLink-NX Evaluation Board, Certus-NX Versa, Tang Nano 9K and GateMate evaluation board** (and, each an experimental family, the 7-series' Basys 3, Nexys A7,
  Arty A7, Cmod A7 (the 35T), Arty S7-50, Boolean Board, Urbana, Zybo Z7, Arty Z7, PYNQ-Z1, PYNQ-Z2 and Cora Z7, and the Cyclone V's DE0-CV, DE1-SoC and DE10-Nano): the
  *Silinx toolchain*, the default mode (the project's device's toolchain: Design Properties' *Toolchain*), synthesizes (Yosys), places and routes (nextpnr) and writes the bitstream, in the
  browser or locally.
- **Programs need no compiler installed either:** MicroPython and CircuitPython run as they are, and the Arduino's,
  the STM32's and the MSP430's C is compiled in the browser.
- **On your computer:** download `silinx-<version>.zip` from the
  [latest release](https://github.com/pmnmalo/Silinx/releases/latest), unzip it and start it with Node.js (22.22.3 or
  later on 22, or 24.15.0 or later: the current LTS): your projects as folders, offline, with AMD Vivado or Intel
  Quartus Prime for the other boards.

Step by step: [Getting started](docs/user/en/getting-started.md)

## Documentation

- **[The user's guide](docs/user/en/README.md)** (also [on the site](https://pmnmalo.github.io/Silinx/docs/)):
  - start: [what Silinx is](docs/user/en/what-is-silinx.md), [getting started](docs/user/en/getting-started.md),
    [what a project starts with](docs/user/en/modes.md), [the examples](docs/user/en/examples.md);
  - design and simulate: [designing](docs/user/en/designing.md), [SystemVerilog](docs/user/en/systemverilog.md),
    [C and C++ to hardware](docs/user/en/hls.md), [simulating](docs/user/en/simulating.md),
    [verifying](docs/user/en/verifying.md), [from an FPGA to a chip](docs/user/en/chips.md);
  - circuits: [circuits on a breadboard, digital and analog](docs/user/en/circuits.md);
  - devices: [Try it](docs/user/en/emulator.md), [FPGA boards and toolchains](docs/user/en/boards.md),
    [processor boards](docs/user/en/processor-boards.md), [a bench of several devices](docs/user/en/bench-devices.md);
  - projects: [projects, versions and git](docs/user/en/projects.md), [a relay of your own](docs/user/en/live-relay.md);
  - [AI assistants](docs/user/en/ai-mcp.md), [questions](docs/user/en/faq.md).
- **Reference**: [every feature](docs/user/en/features.md), [the toolchains](docs/user/en/toolchains.md),
  [circuits](docs/user/en/circuits-reference.md), [C and C++ to HDL](docs/user/en/c-to-hdl.md),
  [the changes of each version](CHANGELOG.md).
- **Changing Silinx**: [CONTRIBUTING.md](CONTRIBUTING.md), [developing Silinx](docs/DEVELOPMENT.md),
  [the architecture](docs/ARCHITECTURE.md), [the toolchain](docs/TOOLCHAIN.md), [the history](docs/HISTORY.md),
  [every developer's document](docs/README.md#for-those-who-change-silinx).
  Security: [SECURITY.md](SECURITY.md).

Using Silinx in a course, a lab or on your own? Tell us on
[GitHub Discussions](https://github.com/pmnmalo/Silinx/discussions/151).

## About

Silinx is an independent open-source project. It is not affiliated with, endorsed by or supported by AMD/Xilinx.
Xilinx, ISE, ISim, iMPACT, Spartan and Virtex are trademarks of AMD. ISE and Vivado, where you use them, are
installed by you. Silinx was first made for a digital systems course after AMD/Xilinx discontinued ISE; who started it and why:
[the history of Silinx](docs/HISTORY.md).

*About the name:* Silinx = **SI** + **linx**. SI stands for *Super Intelligence*: the tool was generated by an AI.
*linx* stands for the programmable links of an FPGA, the interconnect that wires its logic blocks together, and the
cables that join a bench's devices.

## Contributors

- [Martijn Vervoort (Quiddle11)](https://github.com/Quiddle11) proposed the Spartan-3E XC3S1600E and the Pano Logic G1 board,
  and wrote the first version of both ([#10099](https://github.com/pmnmalo/Silinx/issues/10099)). The Silinx
  toolchain builds the board's bitstreams.

How to contribute: [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

Silinx is Copyright 2026 Pedro Maló and is free software, licensed under the
[GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-only), with an additional permission
to combine it with elkjs (EPL-2.0) — see [NOTICE](NOTICE). Modified versions, including ones offered
to users over a network, must make their source code available under the same licence. Your
designs, and the HDL Silinx generates for them, are yours: the licence does not cover them.

Silinx includes open-source components under their own licences: CodeMirror (MIT), Express and
its dependencies (MIT, ISC, BSD-3-Clause), Yosys (YoWASP, ISC), a port of adepttool (MIT) and elkjs
(EPL-2.0 or GPL-3.0-or-later). Their licence texts are in
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md), generated with `node scripts/third-party.mjs`
(run it again after changing the dependencies; the tests check it is up to date).
