# Project modes: Circuit, Board, System

[User's guide](README.md)

Every Silinx project is in one of three **modes**, each a step on from the one before. A mode is what the project
shows and lets you use: which parts its circuits may hold (the Circuit editor's Parts panel offers those alone) and
which views it has. **New Project…** asks the mode first, with three cards, and a project can move to another mode
later with **Project ▸ Change Mode…**.

| Mode | What it is for | What it shows |
|---|---|---|
| **Circuit** | Elementary components with no board: gates, flip-flops, circuits on a breadboard, schematics, truth tables, state machines, ASM charts, Petri nets, drawn and simulated. | Its drawings and their simulation. No board, no constraints, no synthesis or implementation, and no HDL shown (each drawing still makes its HDL, hidden). Its circuits hold parts and wires: no board, no shield, no instrument. |
| **Board** | Exactly one board, with its own flow, emulator and programming. The board is an FPGA board (its design synthesized, implemented and programmed as a bitstream) or a processor board: an Arduino Uno or Nano, the Explorer 16/32 (PIC24), a Raspberry Pi Pico or Pico W, an ESP32 DevKitC (its firmware built and run). | An FPGA board: the sources, the constraints and the whole flow, the Board Emulator. A processor board: its firmware, its bench (the board, its shields and the parts around it), and its board's Emulate, Simulate and Program. |
| **System** | Several devices cabled by UART, SPI, I²C or GPIO: FPGA boards, microcontrollers, a serial terminal, an MQTT broker, the parts between them. | Its bench (several boards, the Terminal and the MQTT broker, the cables between them) with its component view, each board's files in its folder, and the bench's simulation, emulation, builds and programming (see [Systems](systems.md)). |

## Starting a project

- **Circuit**: an empty project (its top a drawing: a schematic, a state machine, a truth table, a circuit…), or one of
  the Circuit examples, made with no board: **gates-fpga** (logic gates drawn as a schematic), **breadboard-fpga** (74LS chips
  wired on a breadboard), and the Circuit versions of four FPGA examples, drawings only, each with a test bench that
  checks it: **traffic-circuit** (the crossing's state diagram and lamps' truth table, its timer a counter of the
  palette), **blinky-circuit** (a knight rider: a counter, XOR gates and a decoder), **stopwatch-circuit** (two decade
  counters, each a counter and a comparator, started and stopped by a T flip-flop) and **lock-circuit** (the
  combination lock: a state diagram, a truth table, an ASM chart, a Petri net and a 74LS175 on a breadboard).
- **Board**: its card asks the **Board Type**, FPGA, Arduino, PIC24, Raspberry Pi Pico or ESP32, and the settings page
  lists that type's boards. An FPGA board makes the FPGA project of every release before (start it empty or from any
  FPGA example, blinky, pong, uart…). A processor board needs no FPGA field, and the project starts with a firmware that
  blinks the board's LED
  (an assembly program for an Arduino, a MicroPython or CircuitPython one for a Pico, MicroPython for an ESP32; the
  PIC24 starts with none: its row's **Add Source** makes its `main.c`, XC16's starter, an assembly `.s` or a header, or
  imports its `.c`, `.h`, `.s`, `.asm` or `.hex`), or from one of its Board Type's examples: the FPGA examples' designs, the same behaviour on the board's own LEDs,
  buttons and display, named with the board's suffix, so that the hardware and the software solutions of a problem
  compare. The Explorer 16/32 (PIC24) has **blinky-pic24** (the knight rider, its steps on the LCD), **traffic-pic24**
  (the pedestrian crossing), **stopwatch-pic24** (with its laps), **clock-pic24** and **lock-pic24** (the code set with
  the potentiometer R6), in assembly, each with its `.hex`; the buttons S3..S6 stand for the FPGA boards' buttons and
  switches, each program's first lines say which. The Raspberry Pi Pico has **blinky-pico**, **traffic-pico**,
  **stopwatch-pico**, **clock-pico**, **lock-pico** and **uart-pico** (its console the terminal), in MicroPython, on a
  shield with the FPGA boards' parts: LEDs LD0..LD7, buttons BTN0..BTN3, switches SW0..SW3 and a 16x2 LCD for their
  display, the same names and the same behaviour. The ESP32 DevKitC has the same six (blinky-esp32 … uart-esp32) on its
  shield; its uart echoes a line at a time, as its MicroPython reads its console. The Arduino Uno has the same six (blinky-arduino …
  uart-arduino) as Arduino sketches on its shield, its LEDs on a 74HC595 shift register; each sketch's `.hex` comes with
  it, and Implement's **Build** makes it again with Silinx's avr-gcc (downloaded on first use; arduino-cli when Toolchain
  Settings name it). Its uart runs on its USB serial port's terminal.

  Select the board's row in the Design pane for its **Emulate Node**,
  **Simulate Node**, and Implement's **Build** (its **View Memory Report** under it: its flash and RAM against the
  device's) and **Program** ([the four steps](designing.md#the-four-steps-try-it-simulate-emulate-implement)). An Arduino, a Pico or an ESP32 has no buttons, switches or display of its own:
  its row's menu's **Add Bench** (a right-click on the board's row) puts a bench around it (`bench/bench.circ.json`, as a System project's: a breadboard, its supply and the
  board), the Design pane's **Bench**, where its buttons, switches, 7-segment displays, LCD and LEDs are wired to its
  pins, or a shield placed on it (the Multi-function Shield on an Uno); its row's and the Bench's Emulate Node and
  Simulate Node then run the board with its bench. In the emulator, an Arduino's `Serial` and the Explorer's USB-UART
  are a terminal of their own (a Pico's and an ESP32's console is their REPL's), and a click on a header pin no shield
  uses holds it at 0 or 1 or makes it a push button.
- **System**: an empty bench, or a System example (uart-avr, spi-avr, i2c-avr, regs-avr, uart-fpga-pic24, adc-pmod,
  uart-fpga-pico, uart-fpga-esp32, uart-zynq, regs-zynq; uart-fpga-pic24 was named uart-pic24 before, a name that still
  opens it, in a link too; uart-pico and uart-esp32 are now the Pico's and the ESP32's own Board examples).

Systems, and with them the processor boards, are in the development build until they are stable.

In every mode, boards, shields and instruments go on the project's bench (`bench/bench.circ.json`) alone. A circuit
inside a device, such as an FPGA design's module (breadboard-fpga's), offers none of them in its Parts panel and refuses
one pasted into it. One already there stays, and its Check Circuit warns of it.

## Changing the mode

**Project ▸ Change Mode…** shows the three cards with the project's own checked. Choose another and the dialog says
what the change does before anything is done:

- **Going up is always possible and loses nothing.** A Circuit project given a board becomes a Board project (its
  constraints file written from the board's pins). A Board project becomes a System: its board is the System's first
  board, its files move into the board's folder (`fpga/`, a System builds each board from its own folder). Place the
  other boards and instruments on its bench from the Parts panel, and cable them.
- **Going down from a System is refused while its bench holds what the lower mode hides**, each thing said: for a
  Board, a second board, an instrument (a Terminal, an MQTT broker) or a cable; for a Circuit, any board. Take them off
  the bench first; nothing is deleted and nothing is changed. A System whose bench holds one board goes down to a Board
  with that board.
- **A Board down to a Circuit is allowed, with a warning** listing each thing lost: its board, its constraints file and
  the HDL sources no drawing makes. Each loss is also a warning in the console.

Nothing is ever deleted: what leaves the project stays in its folder on the disk, and a version of the project is kept
just before the change (**Versions…** in the menu of the project's row restores it). A Board → System → Board round trip gives back the same
board, top module and constraints.

A processor board's firmware is no drawing, so its project does not go down to Circuit.

## Projects made before the modes

They open as they are, with nothing to convert: a design and simulation project ("Digital Logic") is a Circuit
project, an FPGA project a Board project, an Embedded / SoC or System project a System project. Their files are not
touched. A System's finer setting, Embedded / SoC or System (the kinds of nodes it allows), stays in **Design
Properties**.

## For an AI assistant

The MCP server does the same ([Silinx for an AI assistant](ai-mcp.md)): `new_project` takes `mode` (`circuit`,
`board`, `system`) and a processor board as its `board`; `new_project_from_example` takes `mode circuit` for a Circuit
example; `list_examples` gives each example's modes and Board Type (its `mode` and `board_type` list only those),
and `new_project_from_example` makes a processor board's example on another board of its type (`board`); `set_design_properties` with `mode` changes a project's mode, a change down only with
`confirm`, the refusal saying what would be lost; `project_info` and `list_projects` give each project's mode.
