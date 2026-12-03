# The examples

[User's guide](README.md)

An example is a complete project: its sources, its constraints and its test bench, which checks it. Each one
simulates with no errors and builds on every board it is made for; together they go from the first gates to a
microprocessor, and each shows a kind of source, or a part of the board, that the others do not.

The examples are also Silinx's own test designs: every change of Silinx is checked on them, so what they do is what
Silinx does.

## Starting from an example

*New Project…* asks what the project starts with first (Circuit, Single device or Multi-device, see
[project starts](modes.md)); its **Example** field then lists those examples, or **Empty project**: a Circuit the
Circuit examples, a single FPGA board the FPGA examples. The new project is a copy, yours to change; the example stays as it was,
and another *New Project…* starts from it again. It opens on the example's circuit: its bench, or its own circuit when it
has one (breadboard-fpga's); an example with no circuit opens on its Design Summary.

![New Project: starting from the traffic-fpga example](../../images/new-project.webp)

An example also opens from a link, with nothing to create or import: `…/Silinx/#open=example:gates&view=try` opens
the gates-fpga example in Try it, `#open=example:traffic&top=traffic&view=try` the traffic-fpga example's state diagram;
`view=simulate` runs its test bench, `view=emulate` its board emulator. A teacher puts such a link on a slide
([a design in a link](features.md#a-design-in-a-link-for-lecture-slides)).

## The Circuit examples

Drawings and circuits only, with no board and no HDL to read: a Circuit project shows its drawings and their
simulation. Each has a test bench whose checks are assertions; its last line says they all passed.

| Example | What it holds | What it teaches |
|---|---|---|
| **gates-fpga** | a schematic of logic gates | a 4-bit prime-number detector, twice: an AND-OR circuit from its Karnaugh map, and the same function with NAND gates only; the first project |
| **breadboard-fpga** | 74LS chips wired on a breadboard: a 74161 counter, a 74194 shift register, a 7486 and a 7408 | a digital circuit as on the bench: a button synchronised with the clock, its presses counted up to 15 |
| **traffic-circuit** | a state diagram, a truth table, a schematic | the pedestrian crossing: its phases a state machine, its lamps a truth table, its timer a counter of the palette |
| **blinky-circuit** | a schematic | a knight rider: a counter, XOR gates and a decoder |
| **stopwatch-circuit** | a schematic | two decade counters, each a counter and a comparator, started and stopped by a T flip-flop |
| **lock-circuit** | a state diagram, a truth table, an ASM chart, a Petri net, schematics, a circuit on a breadboard | the combination lock made of every kind of drawing, a 74LS175 on the breadboard |

**gates-fpga** and **breadboard-fpga** start a Board project too: the same drawing on an FPGA board, its switches the inputs and
its LEDs the outputs. The four others are the Circuit versions of the FPGA examples of the same name: the same problem
solved with drawings alone, to compare with the HDL solution.

## The FPGA examples

Board projects for an FPGA board, each with its constraints (the board's pins), its test bench and its bitstream
built by the Silinx toolchain. On the board, or on the [Board Emulator](emulator.md), the buttons, the switches, the
LEDs and the 4-digit display are the design's.

| Example | What it holds | What it teaches |
|---|---|---|
| **gates-fpga** | a schematic | logic gates on the board: the switches in, two LEDs out |
| **breadboard-fpga** | 74LS chips on a breadboard | a digital circuit run on the FPGA: a press of BTN0 counted on the LEDs |
| **traffic-fpga** | a state diagram, a truth table, VHDL and Verilog | a pedestrian crossing: the cars' green until a pedestrian presses the button, the seconds left to cross on the display |
| **blinky-fpga** | VHDL and Verilog in one design, an ASM chart | the clock divided: a knight rider or a binary counter on the LEDs, eight speeds set with the buttons (the ASM chart) |
| **pong-fpga** | Verilog | a game for two on the LEDs, the score on the display: buttons debounced, a ball that gets faster |
| **stopwatch-fpga** | VHDL, a block RAM, the multipliers | a stopwatch with up to 1023 laps kept in a block RAM, its digits found by multiplications instead of a divider |
| **clock-fpga** | Verilog | a digital clock set with the buttons, its decimal point blinking every second |
| **vga-fpga** | VHDL, VGA | a picture on a VGA monitor (640x480 at 60 Hz): the sync pulses, eight colour bars and a square moved with the buttons |
| **isqrt-fpga** | C (Silinx HLS), VHDL | a C function made into hardware: the integer square root, its loop a state machine ([C and C++ to hardware](c-to-hdl.md)) |
| **uart-fpga** | VHDL, a UART | serial communication with a terminal, 9600 baud, 8N1: each character received sent back and shown |
| **micro80-fpga** | VHDL, a block RAM, a microprocessor | an Intel 8080 compatible processor (light8080) running a hand-assembled program from its memory: two numbers' product on the display |
| **lock-fpga** | VHDL, Verilog, a schematic, a state diagram, a truth table, a Petri net, an ASM chart, a digital circuit, C and C++ | a combination lock made of every kind of source at once: the code 2 0 2 6, a penalty after a wrong digit, the alarm after the third |

They run on every board of the Silinx toolchain: the Basys2-100 / 250 and Nexys2-500 / 1200 (Spartan-3E), the Nexys3
and the Atlys (Spartan-6), the iCEBreaker, the ULX3S, the OrangeCrab (its display, LEDs, switches and buttons on its Feather headers; led<2..7>, btn<2..3>, sw<4..7> and the UART warned), the Colorlight i5 (its LEDs, display, switches and buttons on its extension
board's Pmods), the STEP-MXO2 and the MachXO3LF Starter Kit, the Tang Nano 9K, the Tang Nano 20K (not vga nor micro80), the Tang Nano 4K (on its headers and its keys; not isqrt, uart nor micro80), the Tang Nano 1K (on its headers, its keys and its RGB LED; not stopwatch, isqrt, uart nor micro80), the Tang Primer 20K (on its Dock's Pmods), the Tang Primer 25K (on its Dock's Pmods and header J3; not micro80), the GateMate evaluation board, the Basys 3 and
the Nexys A7, the Arty A7, the Cmod A7-35T (its display, LEDs and switches on its DIP pins), the Zybo Z7 and the Arty Z7 ([boards and toolchains](boards.md)). What a board lacks (a display,
switches) is on its Pmods or its headers, as the constraints say; vga needs a VGA connector (on the iCEBreaker, a PmodVGA). The
UPduino v3, a DIP module on a breadboard, has room for the LEDs, switches and buttons only: gates-fpga and breadboard-fpga run on
it, not the examples with a display or vga. On the
Spartan-3E boards Silinx's tests also build them with Xilinx ISE 14.7, the toolchain's reference, with no warnings.

The examples' sources are in the repository, in [examples/](../../../examples/): each top file's first lines say what
the design does and what each button, switch and LED is.

## The guided labs

Four examples come with a guided lab, a step-by-step tutorial opened beside the project (*Project ▸ Guided Labs…*),
each step checked on the project by *Check Step*:

| Lab | Example | Its steps |
|---|---|---|
| First steps | **gates-fpga** | Check Syntax, the simulation, an output added to the schematic, its pin on the board |
| A state machine | **traffic-fpga** | the state diagram, the simulation, a new output of the state machine, the synthesis |
| The clock and the board | **blinky-fpga** | the board, the clock's pin and period, the simulation, twice as fast, Implement Design, the bitstream |
| The emulator | **stopwatch-fpga** | the Board Emulator, the test bench, the reset moved to SW7, the emulator again |

They are in English and Portuguese. A link opens a lab with its example:
`…/Silinx/#open=example:stopwatch&lab=stopwatch-emulator`. A teacher writes labs of their own (*Add Source ▸ Guided
Lab*): see [teaching with Silinx](teaching.md#guided-labs) and [the features](features.md#guided-labs).
