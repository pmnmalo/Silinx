# Silinx: the user's guide

Silinx is a digital and embedded systems lab, in the browser: FPGAs and microcontrollers designed, simulated, tried and
built alike, alone or several on one bench. These pages go from the first gates on a breadboard to a design on a real
board, a program on a microcontroller, and a bench of several devices cabled together.

**Start**

- [What Silinx is](what-is-silinx.md): what is in it, for whom, the interface, where it runs.
- [Getting started](getting-started.md): open it in the browser or install it, step by step.
- [What a project starts with](modes.md): a circuit, a single device or multi-device; a project is what its bench holds.
- [The examples](examples.md): every example, what it holds and what it teaches.

**Design and simulate**

- [Designing](designing.md): VHDL and Verilog, schematics, state machines, ASM charts, Boolean algebra, Petri nets.
- [SystemVerilog](systemverilog.md): the fourth HDL, its `.sv` files, drawings and examples in it, the toolchains that build it.
- [C and C++ to hardware](hls.md): Silinx HLS, a C function made into a module ([the reference](c-to-hdl.md)).
- [Simulating](simulating.md): test benches, the waveforms, Try it.
- [Verifying](verifying.md): a module proved, the logic analyzer on the board, timing and power.
- [From an FPGA to a chip](chips.md): what a chip needs that an FPGA does not, a layout with LibreLane, Tiny Tapeout.

**Circuits**

- [Circuits on a breadboard](circuits.md): 74xx and 4000 chips, resistors, capacitors and potentiometers wired as on
  the bench, simulated live, the oscilloscope ([the reference](circuits-reference.md)).

**Devices**

- [Try it](emulator.md): a device running on a picture of its board, the whole bench at once.
- [FPGA boards and toolchains](boards.md): building for a real FPGA board and programming it.
- [Processor boards](processor-boards.md): an Arduino, an ESP32, a Raspberry Pi Pico or Pico 2, an
  STM32, a PIC24, an MSP430 board or a micro:bit, its program built, tried on the drawn board and loaded.
- [A bench of several devices](bench-devices.md): FPGAs and microcontrollers on one bench, cabled by
  UART, SPI, I²C and MQTT, simulated and tried together, built with Build All and programmed with Program All.

**Projects and sharing**

- [Projects](projects.md): versions, git and GitHub, merging another person's copy, import and export, VS Code.
- [A relay of your own](live-relay.md): live sharing for a group whose network blocks a direct path.
- [Silinx in a course](teaching.md), [automatic grading](grading.md) and [GitHub Classroom](classroom.md).

**AI and automation**

- [Silinx for an AI assistant](ai-mcp.md): the MCP server, its tool sets, the command line.

**Reference**

- [Every feature](features.md), in detail; [the toolchains](toolchains.md) (the Silinx toolchain, AMD Vivado,
  Intel Quartus Prime, programming the board); [questions and answers](faq.md).

Changing Silinx itself? See [CONTRIBUTING.md](../../../CONTRIBUTING.md).
