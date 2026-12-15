# What Silinx is

[User's guide](README.md)

Silinx is a digital and embedded systems lab for teaching, in the browser. A student wires a circuit of real chips on a
breadboard, draws a schematic, a state diagram, an ASM chart or a truth table, or writes VHDL, Verilog or C; simulates
it, tries it live, runs it on an emulated board, and builds it for a real FPGA board, all in one place. The teacher's
tools come with it: guided labs, exercises graded automatically, a design in a link for the slides, a project shared
live with the class.

It was made because the tool many courses were built on, Xilinx ISE, was discontinued long ago. Silinx works like
ISE's Project Navigator, so the course materials still fit, and it brings its own open toolchain, so the students
need nothing else installed. Who started it and why: [the history of Silinx](../../HISTORY.md).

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
- **FPGA boards** ([Try it on the board](emulator.md), [boards and toolchains](boards.md)): the design on a picture of
  the board, its buttons pressed and its LEDs, displays and VGA screen live; Silinx's own open toolchain for the
  Spartan-3E, Spartan-6, iCE40, ECP5, MachXO2, MachXO3, Gowin and GateMate boards (and AMD Vivado and Intel Quartus for the
  others); the board programmed from the browser; a logic analyzer on the Spartan-3E boards.
- **Microcontrollers and benches of several devices**, in the development build
  (https://pmnmalo.github.io/Silinx/dev/) until they are released ([processor boards](processor-boards.md),
  [a bench of several devices](bench-devices.md)): an Arduino, a PIC24 on the Explorer 16/32, a Raspberry Pi Pico, an
  ESP32, a micro:bit, an STM32 or an MSP430 board, its program in C, assembly or MicroPython, tried on the drawn board
  and its bench; FPGAs and microcontrollers cabled by UART, SPI, I²C or GPIO, and a Zynq's processor and logic,
  simulated and tried together and programmed device by device.
- **Teaching** ([teaching with Silinx](teaching.md)): examples from the first gates to a microprocessor, guided labs,
  exercises graded automatically, GitHub Classroom, a project shared live, GitHub, the project's versions.
- **An AI assistant's tools** ([Silinx for an AI assistant](ai-mcp.md)): everything the interface does, as the tools
  of an MCP server.

## For whom

- **Students**: open the site, start from an example, and get to a working board without installing anything.
  Errors come with an explanation and how to fix them, in English and Portuguese.
- **Teachers**: guided labs, exercises graded automatically, a design in a link for the slides, a project shared live
  with the class. See [Teaching with Silinx](teaching.md).
- **Anyone** who wants to learn digital design, from the first gates to an FPGA board.

## The interface

![The Silinx interface](../../images/hero.webp)

Its task bar (*Design*, *Simulate*, *Implement*, *Collaborate*) is in the header, beside the search (the command
palette, Ctrl+K / Cmd+K) and *Settings* (⚙). The one side panel has the project's tabs (*Start*, *Design*, *Simulation*,
*Implementation*, *Files*, *Collaboration*), and a right-click on a Design-pane row shows what it can do. It began as ISE's
Project Navigator; its ISE style interface was retired.

It is in English and in Portuguese: the browser's language is chosen, and *Settings ▸ Language* changes it.

## Where it runs

- **In the browser**, at https://pmnmalo.github.io/Silinx/: nothing to install, the projects kept in the browser
  (or, in Chrome and Edge, in a folder of your disk). On a tablet too, and on a phone to read, simulate and emulate.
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
