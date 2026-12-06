# Designing

[User's guide](README.md)

A Silinx project is made of modules, and each module is written or drawn the way that suits it best. A drawing is
the module's source: Silinx generates its VHDL or Verilog from it, always up to date. *[Add Source]* on the device's
row of the Design pane (or *Project ▸ Add Source…*) opens one dialog: its *New Source* tab adds a module of any kind the
device takes, most of them with a wizard, and its *Import Files* tab copies files in, only those the device takes; on a
System, each node's row has its own, its sources in its folder: an FPGA's HDL,
drawings, wizards and C / C++ for Silinx HLS; an Arduino's sketch, C, C++ and assembly; a Pico's or an ESP32's Python;
a PIC24's .hex, imported. A constraints file is not a new source: I/O Pin Planning makes it.

## VHDL and Verilog

![The HDL editor: the stopwatch-fpga example](../../images/hdl.webp)

- Both languages, mixed in one project.
- Live errors and warnings, with an **explanation and how to fix it** for the common ones, and quick fixes.
- Auto-complete, language templates, go to definition, rename a signal everywhere it is used.
- Design checks as you type: a latch inferred, an incomplete sensitivity list, a signal never used…

## Schematics

![The schematic editor: the gates-fpga example](../../images/schematic.webp)

Gates, multiplexers, adders, counters, registers and your own modules as symbols, wired as in ISE's Schematic Editor.
*Simulate* in the editor runs it live: click an input, see the wires change. Every symbol has its datasheet
(*Symbol Info*). The adders, subtractors, comparators, counters, multiplexers, decoders, demultiplexers and encoders can be pushed into (*Push
into*, or a double-click in a simulation): how they are built, level by level down to the gates (ADD8 of two ADD4,
ADD4 of four FA1; M8_1 of two M4_1 and an M2_1), each level simulated, with the symbol's values when it is pushed into
from a simulation.

## State machines and ASM charts

![An ASM chart: the blinky-fpga example's speed control](../../images/asm.webp)

- **State diagrams (FSM)**: states and transitions, Moore or Mealy, drawn or made by the FSM Wizard.
- **ASM charts**: state, decision and conditional output boxes, as the textbooks draw them.
- A state diagram becomes an ASM chart and back; *Try it* runs either, step by step.

## Boolean algebra and Karnaugh maps

![Boolean algebra: the traffic-fpga example's lamps](../../images/algebra.webp)

A truth table, or expressions, become a circuit: the Karnaugh map, Quine-McCluskey with its steps, the canonical
forms, and the circuit each gives (its gates and delay). An expression can even be written by hand, with a pen.

## Circuits, Petri nets and C

- **Digital circuits on a breadboard**: real 74xx and 4000 chips, see [Circuits on a breadboard](circuits.md).
- **Petri nets**: places, transitions and tokens, simulated, and their hardware generated.
- **C and C++**: a function made into a VHDL or Verilog module, as AMD's Vitis HLS does: see
  [Silinx HLS](hls.md).

## The Design pane

One row per module: its drawing first, then the HDL generated from it. A design and simulation project (no FPGA, no
board) shows only the drawings, for a course that does not reach the board. Implement and Emulate have a Files tab
beside their processes' tab, with the constraints file and the memory images under the top module (on their own when
the project has no top). The side panels of Implement, Emulate and Simulate start with the same
hierarchy: the project, its device (none in a Circuit project), then Implement's and Emulate's top module with their
processes under it, or Simulate's test benches, each with its objects (the unit under test, its submodules) under it.

A drawing's HDL is made from the drawing and is not edited by hand. **Eject**, in its HDL file's menu, makes a copy of
it a source of its own, `<module>_copy` (`_copy2`… when taken), beside it: a variant you edit, no longer tied to the
drawing, while the drawing and its own HDL stay as they were.

The project's **Library**, `lib/` at its root (its test benches in `lib/sim/`), holds the modules its devices and its bench
share: one file, changed for all. Its row comes first under the project's row in the hierarchy, its **Add Source** making a
Library module, each of its modules with how many times it is used: `debounce ×4`. Hovering the count says where (`db1 in
pong, db2 in pong…`); a Library module no top instantiates shows `×0`. A Library module's rows, and its uses, are tagged
**Library**. Under each device's row come its own modules: its top's tree, then the modules no top instantiates, greyed.
Selecting a module's row marks its instances in the tree; opening one used several times says in the console how many
instances the change affects. Drag a module's row onto the project's (the bench's) row to place a chip of it on the bench,
or a Library module's onto a device's row of a multi-device project to add it to that device's **Modules** (its Properties:
the Library modules it uses). An FPGA builds a listed module's HDL as it is; a microcontroller lists drawn modules, each
drawing's code made for that device's pins in its build, beside its own sources, nothing written beside the drawing (an
Arduino's and a PIC24's in C, an ESP32's and a Pico's in MicroPython; an STM32's, a micro:bit's and CircuitPython's are
not made yet, said by the build). A device's or the bench's module cannot take a Library module's name. A module's menu moves it between the two: **Move to
Library** moves a device's or the bench's module into `lib/` (its drawing, its HDL file, its symbol, its `tb_` test bench into
`lib/sim/`), its device listing it; **Make Local Copy**, on a Library module's row under a device, gives that device a copy
of its own, `<module>_<device>` in its folder, its instances there renamed and its listing dropped. Each is one command: one
Undo takes it back. A project of
before whose devices listed modules from elsewhere has them moved into `lib/` as it opens. The MCP's `project_info`
reports the same modules and uses.

## The four steps: Try it, Simulate, Emulate, Implement

Every device, an FPGA board, a processor board or a System's bench, goes through the same four steps, and each answers
one question:

- **Try it**: does this piece do what I think? A drawing's component tried at once, its inputs set by hand.
- **Simulate**: how does it behave over time, under a stimulus I wrote? An FPGA's test bench and its waves.
- **Emulate**: what does it look like on the real board? The board drawn, running, its buttons and switches clicked.
- **Implement**: put it on the hardware. An FPGA's Synthesize, Implement Design and Generate Programming File, then the
  board programmed, with their reports. A processor's (an Arduino's, the Explorer 16/32's PIC24, a Pico's, an ESP32's)
  **Build**, its program compiled or assembled to its `.hex` (a MicroPython or CircuitPython program is not compiled:
  Build checks it with MicroPython's own compiler), then **Program**, written on the board. Its **View Memory Report**,
  under Build, says what the program takes of the device: the flash (an Arduino's bytes, a PIC24's program words) and
  the RAM its build knows (a sketch's global variables), or, for a Python program, its files against the board's file
  system; a program too big for its device is warned. The build's console says the same lines.

Next: [Simulating](simulating.md). Every editor in detail: [the features](features.md).
