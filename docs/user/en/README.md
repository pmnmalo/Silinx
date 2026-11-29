# Silinx: the user's guide

Silinx is a digital and embedded systems lab for teaching, in the browser. These pages follow a course's path: from the first
gates on a breadboard to a design on a real board, and the teacher's tools around it.

**Start**

- [What Silinx is](what-is-silinx.md): what is in it, for whom, the two interfaces, where it runs.
- [Getting started](getting-started.md): open it in the browser or install it, step by step.
- [Project modes](modes.md): Circuit, Board and System, what each shows, moving between them.
- [The examples](examples.md): every example, what it holds and what it teaches.

**Design and simulate**

- [Designing](designing.md): VHDL and Verilog, schematics, state machines, ASM charts, Boolean algebra, Petri nets.
- [C and C++ to hardware](hls.md): Silinx HLS, a C function made into a module ([the reference](c-to-hdl.md)).
- [Simulating](simulating.md): test benches, the waveforms, Try it.
- [Verifying](verifying.md): a module proved, the logic analyzer on the board, timing and power.

**Circuits**

- [Circuits on a breadboard](circuits.md): 74xx and 4000 chips, resistors, capacitors and potentiometers wired as on
  the bench, simulated live, the oscilloscope ([the reference](circuits-reference.md)).

**Boards**

- [The Board Emulator](emulator.md): the design running on a picture of the board.
- [Boards and toolchains](boards.md): building for a real board and programming it.

**Microcontrollers and systems**

- [Processor boards](processor-boards.md): an Arduino, a PIC24, a Raspberry Pi Pico or an ESP32 alone, its program
  built, emulated with its shield and loaded.
- [Systems](systems.md): FPGAs and microcontrollers linked by UART, SPI, I²C, GPIO or MQTT, and a Zynq's processor and
  logic, drawn, simulated, emulated and programmed together.

**Teaching**

- [Teaching with Silinx](teaching.md): the examples, guided labs, sharing, GitHub.
- [Automatic grading](grading.md) and [GitHub Classroom](classroom.md): exercises graded by their tests.
- [Projects](projects.md): versions, git and GitHub, merging a student's copy, import and export, VS Code.
- [A relay of your own](live-relay.md): live sharing for a class whose network blocks a direct path.

**AI and automation**

- [Silinx for an AI assistant](ai-mcp.md): the MCP server, its tool sets, the command line.

**Reference**

- [Every feature](features.md), in detail; [the toolchains](toolchains.md) (the Silinx toolchain, Xilinx ISE 14.7,
  AMD Vivado, programming the board); [questions and answers](faq.md).

Changing Silinx itself? See [CONTRIBUTING.md](../../../CONTRIBUTING.md).
