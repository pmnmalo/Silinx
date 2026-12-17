# Silinx

**A digital and embedded systems lab for teaching, in the browser.** Silinx takes a student from logic gates on a
breadboard to a design running on a real FPGA board, and, in its development build, to a microcontroller beside it.
Draw a circuit (digital or analog), a schematic, a state machine or an ASM chart, or write VHDL, Verilog or C; simulate
it, try it live and run it on an emulated board; then build it for a real board with Silinx's own open toolchain, or
with AMD Vivado and Intel Quartus Prime. Guided labs, automatic grading and live sharing come with it. Nothing to
install.

**[▶ Try it in the browser](https://pmnmalo.github.io/Silinx/)** · [Install it](docs/user/en/getting-started.md) ·
[User's guide](docs/user/en/README.md)

![Silinx: the traffic light example's state diagram, its design hierarchy and its properties](docs/images/hero.webp)

## What it does

<table>
<tr>
<td width="50%"><a href="docs/user/en/designing.md"><img src="docs/images/schematic.webp" alt="The schematic editor"></a>
<b>Design your way.</b> VHDL and Verilog with live errors explained for beginners, schematics, state diagrams, ASM
charts, Boolean algebra and Karnaugh maps, Petri nets, even C. Every drawing makes its HDL.</td>
<td width="50%"><a href="docs/user/en/simulating.md#three-ways-to-see-a-design-work"><img src="docs/images/try-it.webp" alt="Try it: a circuit on a breadboard running, its LEDs lit"></a>
<b>Try it.</b> Click a drawing's inputs and step its clock: a schematic, a state diagram, an ASM chart, a Petri net or
a circuit on a breadboard shows its signals, states and LEDs live. No test bench needed.</td>
</tr>
<tr>
<td><a href="docs/user/en/simulating.md"><img src="docs/images/simulation.webp" alt="The waveforms of a simulation"></a>
<b>Simulate.</b> Silinx's own simulator runs VHDL and Verilog in the browser: test benches made by a wizard or drawn
on the waveforms, any instance's signals added, cursors, markers, values in hexadecimal.</td>
<td><a href="docs/user/en/emulator.md"><img src="docs/images/emulator-basys2.webp" alt="Try it: the design on a Basys2"></a>
<b>Run it on an emulated board.</b> The design runs on a picture of the board, a Basys2, a Nexys3 or another one:
press its buttons, flip its switches, watch its LEDs, its displays and its VGA screen.</td>
</tr>
<tr>
<td><a href="docs/user/en/boards.md"><img src="docs/images/implement-nexys2.webp" alt="The Design Summary after an implementation"></a>
<b>Build for a real board.</b> Synthesis, place and route and the bitstream with Silinx's open toolchain (or Xilinx
ISE and AMD Vivado, if installed), and the board programmed over USB, from the browser.</td>
<td><a href="docs/user/en/teaching.md#sharing"><img src="docs/images/share.webp" alt="Share Project: the project shared live"></a>
<b>Collaboration.</b> Share a project live: others follow it read only, or edit it with you, peer to peer or through
<a href="docs/user/en/live-relay.md">a free relay of your own</a>. A design in a link for your slides, a project on
GitHub.</td>
</tr>
<tr>
<td><a href="docs/user/en/circuits.md"><img src="docs/images/analog.webp" alt="An analog circuit tried: an RC oscillator on the oscilloscope, a potentiometer, an LED and a voltmeter"></a>
<b>Circuits, digital and analog.</b> Wire 74xx and 4000 chips, resistors, capacitors and potentiometers on a
breadboard as on the bench, and watch them run: LEDs, displays, a voltmeter, an oscilloscope, ngspice for a second
opinion.</td>
<td><a href="docs/user/en/teaching.md#guided-labs"><img src="docs/images/lab.webp" alt="A guided lab beside the project, its steps checked"></a>
<b>Teach with it.</b> Guided labs that check each step, exercises graded automatically (in the interface, on the
command line or as a GitHub Classroom assignment), errors explained for beginners, the examples from the first gates
to a microprocessor.</td>
</tr>
</table>

## Boards

The Silinx toolchain builds for the **Basys2**, **Nexys2**, **Nexys3**, **Atlys**, **iCEBreaker**, **ULX3S**, **STEP-MXO2**,
**MachXO3LF Starter Kit**, **Tang Nano 9K** and **GateMate evaluation** boards (and the 7-series' Basys 3, Nexys A7, Arty A7, Zybo Z7 and Arty Z7, an experimental family: the Zynq
boards' programmable logic) with nothing else installed; AMD Vivado, which you install yourself, adds the other 7-series
boards (the Arty S7 and RealDigital's Boolean Board and Urbana too). Silinx no longer synthesizes with Xilinx ISE 14.7 (XST). Terasic's Intel
boards (DE10-Lite, DE0-CV, DE1-SoC, DE10-Nano, DE0-Nano, DE2-115) are there too, each an experimental family: their pins and constraints (QSF),
built by Intel Quartus Prime Lite, which you install yourself (the Cyclone V's DE0-CV, DE1-SoC and DE10-Nano by the Silinx toolchain too,
through nextpnr-mistral), and programmed with openFPGALoader. A project starts as a **Circuit** (no device at all) or a **Single device** (one FPGA board): [What a project starts with](docs/user/en/modes.md). [Boards and toolchains](docs/user/en/boards.md)

**In the development build** (https://pmnmalo.github.io/Silinx/dev/, not yet in a release): the **processor boards**,
an Arduino Uno or Nano, the Explorer 16/32 (PIC24), a Raspberry Pi Pico, an ESP32, a BBC micro:bit, an STM32 board or
an MSP430 LaunchPad, a project's device as an FPGA board is, its program in C, assembly or MicroPython, built, tried on
the drawn board and its bench, and loaded into the real one ([processor boards](docs/user/en/processor-boards.md)); and
the **Multi-device** start, a bench of several devices, FPGAs and microcontrollers cabled by UART, SPI, I²C or GPIO, a
Zynq's processor and logic, simulated and tried together and programmed device by device
([a bench of several devices](docs/user/en/bench-devices.md)).

| Explorer 16/32 (PIC24) | An Arduino Uno and a Basys2 on one bench |
|---|---|
| ![The traffic-pic24 example tried on the Explorer 16/32, its LEDs and its LCD](docs/images/pic24-board.webp) | ![The uart-avr example's bench tried: an Arduino Uno and a Basys2 cabled by a UART](docs/images/bench-try-it.webp) |

| Basys2 (Spartan-3E) | Nexys3 (Spartan-6) |
|---|---|
| ![The stopwatch-fpga example on an emulated Basys2](docs/images/emulator-basys2.webp) | ![The vga-fpga example on an emulated Nexys3, its VGA monitor](docs/images/emulator-nexys3.webp) |
| **iCEBreaker (iCE40)** | **Basys 3 (7-series)** |
| ![The clock-fpga example on an emulated iCEBreaker](docs/images/emulator-icebreaker.webp) | ![The clock-fpga example on an emulated Basys 3](docs/images/emulator-basys3.webp) |

## Try it

- **In the browser:** open **https://pmnmalo.github.io/Silinx/**, click *New Project…* and start from an example.
  Your projects stay in your browser. Nothing to install, and it works on a tablet too (on a phone: to read,
  simulate and emulate).
- **Synthesis and bitstreams need no Xilinx tool** for the **Basys2-100 / 250, Nexys2-500 / 1200, Nexys3, Atlys,
  iCEBreaker, ULX3S, STEP-MXO2, MachXO3LF Starter Kit, Tang Nano 9K and GateMate evaluation board** (and, each an experimental family, the 7-series' Basys 3, Nexys A7,
  Arty A7, Zybo Z7 and Arty Z7, and the Cyclone V's DE0-CV, DE1-SoC and DE10-Nano): the
  *Silinx toolchain*, the default mode (the project's device's toolchain: Design Properties' *Toolchain*), synthesizes (Yosys), places and routes (nextpnr) and writes the bitstream, in the
  browser or locally.
- **On your computer:** download `silinx-<version>.zip` from the
  [latest release](https://github.com/pmnmalo/Silinx/releases/latest), unzip it and start it with Node.js (22.22.3 or
  later on 22, or 24.15.0 or later: the current LTS): your projects as folders, offline, with AMD Vivado or Intel
  Quartus Prime for the other boards.

Step by step: [Getting started](docs/user/en/getting-started.md)

## Documentation

- **[The user's guide](docs/user/en/README.md)** (also [on the site](https://pmnmalo.github.io/Silinx/docs/)), along a
  course's path:
  - start: [what Silinx is](docs/user/en/what-is-silinx.md), [getting started](docs/user/en/getting-started.md),
    [project starts](docs/user/en/modes.md), [the examples](docs/user/en/examples.md);
  - design and simulate: [designing](docs/user/en/designing.md), [C and C++ to hardware](docs/user/en/hls.md),
    [simulating](docs/user/en/simulating.md), [verifying](docs/user/en/verifying.md);
  - circuits: [circuits on a breadboard, digital and analog](docs/user/en/circuits.md);
  - boards: [Try it on the board](docs/user/en/emulator.md), [boards and toolchains](docs/user/en/boards.md);
    in the development build, [processor boards](docs/user/en/processor-boards.md) and
    [a bench of several devices](docs/user/en/bench-devices.md);
  - teaching: [teaching with Silinx](docs/user/en/teaching.md), [automatic grading](docs/user/en/grading.md),
    [GitHub Classroom](docs/user/en/classroom.md), [projects, versions and git](docs/user/en/projects.md);
  - [AI assistants](docs/user/en/ai-mcp.md), [questions](docs/user/en/faq.md).
- **Reference**: [every feature](docs/user/en/features.md), [the toolchains](docs/user/en/toolchains.md),
  [circuits](docs/user/en/circuits-reference.md), [C and C++ to HDL](docs/user/en/c-to-hdl.md),
  [the changes of each version](CHANGELOG.md).
- **Changing Silinx**: [CONTRIBUTING.md](CONTRIBUTING.md), [developing Silinx](docs/DEVELOPMENT.md),
  [the architecture](docs/ARCHITECTURE.md), [the toolchain](docs/TOOLCHAIN.md), [the history](docs/HISTORY.md),
  [every developer's document](docs/README.md#for-those-who-change-silinx).
  Security: [SECURITY.md](SECURITY.md).

Using Silinx in a course, a school or on your own? Tell us on
[GitHub Discussions](https://github.com/pmnmalo/Silinx/discussions/151).

## About

Silinx is an independent open-source project. It is not affiliated with, endorsed by or supported by AMD/Xilinx.
Xilinx, ISE, ISim, iMPACT, Spartan and Virtex are trademarks of AMD. ISE and Vivado, where you use them, are
installed by you. Silinx was made to teach digital systems after AMD/Xilinx discontinued ISE; who started it and why:
[the history of Silinx](docs/HISTORY.md).

*About the name:* Silinx = **SI** + **linx**. SI stands for *Super Intelligence*: the tool was generated by an AI.
*linx* stands for the programmable links of an FPGA, the interconnect that wires its logic blocks together, and the
cables that join a bench's devices.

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
