# What Silinx is

[User's guide](README.md)

Silinx is a digital and embedded systems lab, in the browser. It designs, simulates and builds for FPGAs and
microcontrollers alike: wire a circuit of real chips on a breadboard, draw a schematic, a state diagram, an ASM chart or
a truth table, or write VHDL, Verilog, SystemVerilog, C or MicroPython; simulate it, try it live on a picture of its
board, and build it for the real one, an FPGA board or a processor board, all in one place. A project is what its bench
holds: a circuit, a single device, or several devices, FPGAs and microcontrollers, cabled by UART, SPI, I²C and MQTT and
simulated together.

It began in a digital systems course whose tool, Xilinx ISE, was discontinued long ago: Silinx works like ISE's Project
Navigator, so the course materials still fit, and it brings its own open toolchain, so nothing else needs installing. Who started it and why: [the history of Silinx](../../HISTORY.md).

![Silinx: the traffic-fpga example's state diagram](../../images/hero.webp)

## What is in it

- **Circuits** ([circuits](circuits.md)): 74xx and 4000 chips, switches, LEDs and displays wired on a breadboard as on
  the bench; resistors, capacitors, potentiometers, light and temperature sensors and diodes, solved with the logic;
  a voltmeter, an oscilloscope and a function generator; ngspice for a second opinion; KiCad's parts.
- **Drawings that make the hardware** ([designing](designing.md)): schematics, state diagrams, ASM charts, Boolean
  algebra and Karnaugh maps, truth tables and Petri nets, each making its VHDL or Verilog; VHDL and Verilog written
  with their errors explained; C and C++ made into a module by Silinx HLS ([C and C++ to hardware](hls.md)).
- **Simulating and checking** ([simulating](simulating.md), [verifying](verifying.md)): Silinx's own simulator in the browser, test benches made
  by a wizard or drawn on the waveforms, Try it on the drawings themselves, a module proved equal to another, its
  assertions or a state machine's properties proved, the timing's slowest paths back to the source lines.
- **FPGA boards** ([Try it](emulator.md), [boards and toolchains](boards.md)): the design on a picture of
  the board, its buttons pressed and its LEDs, displays and VGA screen live; Silinx's own open toolchain for the
  Spartan-3E, Spartan-6, iCE40, ECP5, MachXO2, MachXO3, Gowin and GateMate boards (and AMD Vivado and Intel Quartus for the
  others); the board programmed from the browser; a logic analyzer on the Spartan-3E boards.
- **Processor boards** ([processor boards](processor-boards.md)): an Arduino Uno or Nano, an ESP32, a Raspberry Pi
  Pico or Pico 2, an STM32 Nucleo or Blue Pill, a PIC24 on the Explorer 16/32, an MSP430 LaunchPad, a micro:bit, a Zynq's
  Cortex-A9; its program in C, C++, assembly, MicroPython or CircuitPython, built, debugged with breakpoints and its
  variables, tried on the drawn board and loaded into the real one.
- **Benches of several devices** ([a bench of several devices](bench-devices.md)): FPGAs, microcontrollers and the
  circuit between them, cabled by UART, SPI, I²C, GPIO and MQTT, simulated on one time scale and tried together, then
  built with Build All and programmed with Program All.
- **Projects and sharing** ([projects](projects.md)): versions, GitHub, a project shared live, a design in a link,
  another person's copy merged back.

The processor boards and benches of several devices are in the development build
(https://pmnmalo.github.io/Silinx/dev/) until a release turns them on.

- **An AI assistant's tools** ([Silinx for an AI assistant](ai-mcp.md)): everything the interface does, as the tools
  of an MCP server.

## For whom

- **Students and makers**: open the site, start from an example, and get to a working board, FPGA or microcontroller,
  without installing anything. Errors come with an explanation and how to fix them, in English and Portuguese.
- **Courses and labs** in digital systems, embedded systems and computer architecture: the same problem solved in
  hardware and in software, a design in a link for the slides, a project shared live.
- **Anyone** who wants to learn digital and embedded design, from the first gates to a bench of several boards.

## The interface

![The Silinx interface](../../images/hero.webp)

Its task bar (*Design*, *Simulate*, *Implement*, *Collaborate*) is in the header, beside the search (the command
palette, Ctrl+K / Cmd+K) and *Settings* (⚙). The one side panel has the project's tabs (*Start*, *Design*, *Simulation*,
*Implementation*, *Files*, *Collaboration*), and a right-click on a Design-pane row shows what it can do. It began as ISE's
Project Navigator; its ISE style interface was retired.

It is in English and in Portuguese: the browser's language is chosen, and *Settings ▸ Language* changes it.

## Where it runs

- **In the browser**, at https://pmnmalo.github.io/Silinx/: nothing to install, the projects kept in the browser
  (or, in Chrome and Edge, in a folder of your disk). On a tablet too, and on a phone to read, try out and simulate.
- **As one file**, `Silinx.html`, to keep and open offline.
- **On your computer**, with Node.js: the projects as folders, AMD Vivado and Intel Quartus Prime for the boards the
  Silinx toolchain does not build for, and the board programmed with the installed tools.

[Getting started](getting-started.md) shows each way.

## What it is not

Silinx is not affiliated with, endorsed by or supported by AMD/Xilinx. Xilinx, ISE, ISim, iMPACT, Spartan and Virtex
are trademarks of AMD. ISE and Vivado, where you use them, are installed by you.

*About the name:* Silinx = **SI** + **linx**. SI stands for *Super Intelligence*: the tool was generated by an AI.
*linx* stands for the programmable links of an FPGA, the interconnect that wires its logic blocks together, and the
cables that join a bench's devices.
