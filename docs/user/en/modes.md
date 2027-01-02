# What a project starts with: Circuit, Single device, Multi-device

[User's guide](README.md)

A Silinx project is **what its bench holds**: drawings and circuits, and devices or none: one device (an FPGA, an
evaluation board, a processor board) alone on its bench, or several cabled together. There is no kind of project.
**New Project…**'s first page, **Start with**, only chooses what it begins with, with three cards, **Circuit**,
**Single device** and **Multi-device**; after that, placing a device on the bench or taking one off is what changes what
the project holds. There is no menu to change it.

| Start with | What it is for | What it shows |
|---|---|---|
| **Circuit** | Elementary components with no board, **Digital** or **Analog**: gates, flip-flops, circuits on a breadboard, schematics, truth tables, state machines, ASM charts, Petri nets; or resistors, capacitors, comparators and their instruments; drawn and simulated. | Its drawings and their simulation. No board, no constraints, no synthesis or implementation, its drawings' HDL shown as in any project. Its circuits hold parts and wires; a board or a chip placed on its bench is its device. |
| **Single device** | Exactly one device, with its own flow, Try it and programming. The board is an FPGA board (its design synthesized, implemented and programmed as a bitstream) or a processor board: an Arduino Uno, Nano, Pro Mini (5 V or 3.3 V), Mega 2560 or Leonardo, a SparkFun Pro Micro (5 V or 3.3 V), the Explorer 16/32 (PIC24), a Raspberry Pi Pico or Pico W, an ESP32 DevKitC (its firmware built and run). | An FPGA board: the sources, the constraints and the whole flow, Try it. A processor board: its firmware, its bench (the board, its shields and the parts around it), and its board's Try it, Simulate and Program. |
| **Multi-device** | Several devices cabled by UART, SPI, I²C or GPIO: FPGA boards, microcontrollers, a serial terminal, an MQTT broker, the parts between them. | Its bench (several boards, the Terminal and the MQTT broker, the cables between them) with its component view, each board's files in its folder, and the bench's simulation, emulation, builds and programming (see [A bench of several devices](bench-devices.md)). |

## Starting a project

![New Project's first page: Circuit (chosen, its Circuit Type shown), Single device and Multi-device](../../images/project-starts.webp)

- **Circuit**: its card asks the **Circuit Type**, **Digital** (the one chosen at first) or **Analog**: the examples offered are
  that type's, and an empty Analog project has a function generator and an oscilloscope beside its breadboard, not wired,
  ready for you to wire. It only chooses where the project begins: it is not kept, and every
  part is there in both. The card starts an empty project, opened on its bench, a full breadboard and its 5 V supply wired to its rails, ready for
  its parts (its top a drawing: a schematic, a state machine, a truth table, a circuit…), or one of
  the Circuit examples, made with no board, each opening on a breadboard ready to try. Digital: four circuits of 74xx chips alone,
  **gates-circuit** (a prime-number detector in NAND gates), **breadboard-circuit** (a counter of button presses),
  **blinky-circuit** (a knight rider: a counter, XOR gates and a decoder) and **stopwatch-circuit** (two decade counters
  on 7-segment displays); and two whose top module is a chip on the breadboard, wired to switches, buttons and LEDs:
  **traffic-circuit** (the crossing's state diagram and lamps' truth table, its timer a counter of the palette) and
  **lock-circuit** (the combination lock: a state diagram, a truth table, an ASM chart, a Petri net and a 74LS175 on a
  breadboard). Analog: **rc-circuit** (a capacitor charged through a resistor),
  **oscillator-circuit** (a 7414 as an oscillator), **debounce-circuit** (a chattering contact cleaned), **pwm-circuit** and
  **ladder-circuit** (two simple DACs) and **nightlight-circuit** (an LED lit in the dark), each tried on its bench with Try it. Under Digital, two simulation-only examples too: **isqrt-sim** (a C function's hardware and
  its SystemVerilog test benches, one with a covergroup, one with UVM) and **reaction-chip** (a reaction timer made to be [a chip](chips.md)), each opened on its test bench and simulated.
- **Single device**: its card asks the **Device Type**, FPGA, Arduino, PIC24, PIC16, Raspberry Pi Pico, ESP32, micro:bit, STM32 or MSP430
  LaunchPad, and the settings page
  lists that type's boards (the ESP32's: the ESP32 DevKitC, the ESP32 DevKit V1, the ESP32-C3-DevKitM-1, the ESP32-S3-DevKitC-1, the XIAO ESP32C3, the XIAO ESP32S3, the ESP32-C3 SuperMini, the Arduino Nano ESP32, the LOLIN D1 mini and the NodeMCU). An FPGA board makes the FPGA project of every release before (start it empty or from any
  FPGA example, blinky, pong, uart…: the example is made for the board, the device and the preferred language you chose,
  its drawings in that language, its HDL written by hand as the example has it). A processor board needs no FPGA field, its language is your **Device Languages**
  default (an Arduino's C or C++, a Pico's MicroPython or CircuitPython), and the project starts with its board alone on
  its bench and a firmware that blinks the board's LED, a template that is yours to
  change or delete
  (an assembly program for an Arduino, a MicroPython or CircuitPython one for a Pico, MicroPython for an ESP32; the
  PIC24 starts with none: its row's **Add Source** makes its `main.c`, XC16's starter, an assembly `.s` or a header, or
  imports its `.c`, `.h`, `.s`, `.asm` or `.hex`), or from one of its Device Type's examples: the FPGA examples' designs, the same behaviour on the board's own LEDs,
  buttons and display, named with the board's suffix, so that the hardware and the software solutions of a problem
  compare. The Explorer 16/32 (PIC24) has **blinky-pic24** (the knight rider, its steps on the LCD), **traffic-pic24**
  (the pedestrian crossing), **stopwatch-pic24** (with its laps), **clock-pic24** and **lock-pic24** (the code set with
  the potentiometer R6), in C (each its program and the board's helpers, `explorer.c` and `explorer.h`: the LCD, the
  buttons, the 1 ms tick), built by Silinx's XC16 when it first runs; the buttons S3..S6 stand for the FPGA boards' buttons and
  switches, each program's first lines say which. The Explorer 16/32 (dsPIC33EP512MU810) has the same five, **blinky-dspic33** …
  **lock-dspic33**, and the Explorer 16/32 (PIC32MX360F512L) too, **blinky-pic32** … **lock-pic32**. The Raspberry Pi Pico has **blinky-pico**, **traffic-pico**,
  **stopwatch-pico**, **clock-pico**, **lock-pico** and **uart-pico** (its console the terminal), in MicroPython, on a
  shield with the FPGA boards' parts: LEDs LD0..LD7, buttons BTN0..BTN3, switches SW0..SW3 and a 16x2 LCD for their
  display, the same names and the same behaviour. With only the board, its switches and buttons read off, **blinky** blinks
  the board's own LED (the Pico's, the Arduino Uno's and Uno R4's, the Nucleos', the Blue Pill's, the Black Pill's and the MSP-EXP430G2ET's; on the micro:bit
  its display) and **uart** answers in the terminal; the others need the shield. The ESP32 DevKitC has the same six (blinky-esp32 … uart-esp32) on its
  shield; its uart echoes a line at a time, as its MicroPython reads its console. The ESP32-S3-DevKitC-1 has them too
  (blinky-esp32s3 … uart-esp32s3) on the same shield wired to its pins, and the ESP32-C3-DevKitM-1 (blinky-esp32c3 …
  uart-esp32c3) on a smaller one: its header has fewer pins, so its LEDs and its LCD are on two 74HC595 shift registers
  in a chain; the ESP32 DevKit V1, the XIAO ESP32C3, the XIAO ESP32S3, the ESP32-C3 SuperMini and the Arduino Nano ESP32 have them on that same smaller shield (blinky-devkitv1 …, blinky-xiaoc3 …, blinky-xiaos3 …, blinky-supermini …, blinky-nanoesp32 …), and the LOLIN D1 mini and the NodeMCU on one with a 74HC165 for its inputs (blinky-d1mini …, blinky-nodemcu …). Each ESP32 board offers its own examples. The Arduino Nano 33 BLE Rev2 has the same six in MicroPython (blinky-nano33ble … uart-nano33ble), and the Uno's and the Nano's are not offered on it. The BBC micro:bit has the same six (blinky-microbit … uart-microbit) on a shield
  of LEDs and switches on its edge connector (LD0..LD7 on P0, P1, P2, P8, P9, P12, P19 and P20, SW0..SW3 on P15, P16, P13 and
  P14), its own buttons A and B and its touch logo for the buttons, its display and its console for the LCD. (A project
  made from them before, with SW2 and SW3 on P19 and P20, keeps its own wiring and runs as before with its shield.) The Nucleo-F401RE, the Nucleo-F446RE, the Blue Pill and the Black Pill have the same six in C (blinky-nucleo … uart-nucleo, blinky-nucleof446 … uart-nucleof446,
  blinky-bluepill … uart-bluepill, blinky-blackpill … uart-blackpill) on the Pico's shield wired to their pins, each program's `.hex` with it; their uart
  runs on the Nucleos' ST-Link's virtual COM port, or on a USB-serial adapter on the Blue Pill's or the Black Pill's PA9 and PA10. The MSP430
  LaunchPads, the MSP-EXP430G2ET and the MSP-EXP430FR2433, have the same six in C (blinky-g2et … uart-g2et,
  blinky-fr2433 … uart-fr2433) on a shield of LEDs, buttons, switches and an LCD; their C and assembly are built by TI's
  msp430-elf-gcc (in the browser too, nothing to install), emulated with their LEDs and buttons, simulated with
  breakpoints, their registers and their globals in the waves, and **Try it** calls one C function or assembly routine;
  Program writes the board by mspdebug or MSP430Flasher with the local server, else offers the `.hex` for UniFlash. The Arduino Uno
  R4 Minima has the same six in C (blinky-unor4 … uart-unor4) on the LaunchPads' shield, its uart on D1 and D0, and the Arduino
  Uno R4 WiFi (blinky-unor4wifi … uart-unor4wifi) on the same shield, its uart on its USB serial port. In a
  bench of several devices their SPI and I²C (the BoosterPack's buses) are a master's, and the G2553's comparator and flash
  run as on the chip. The PIC16's boards have theirs in C on their own parts, built by Silinx's own compiler (in the browser
  too, nothing to download): the PICDEM 2 Plus five (blinky-picdem2plus … lock-picdem2plus, on its LCD), the PICDEM 4 three
  (blinky-picdem4, traffic-picdem4, lock-picdem4, on its LEDs). The Arduino Uno has the same six (blinky-arduino …
  uart-arduino) as Arduino sketches on its shield, its LEDs on a 74HC595 shift register; each sketch's `.hex` comes with
  it, and Implement's **Build** makes it again with Silinx's avr-gcc (downloaded on first use; arduino-cli when Toolchain
  Settings name it). Its uart runs on its USB serial port's terminal.

  Select the board's row in the Design pane for its **Try it**,
  **Simulate Device**, and Implement's **Build** (its **View Memory Report** under it: its flash and RAM against the
  device's) and **Program** ([the four steps](designing.md#the-steps-try-it-simulate-implement)). An Arduino, a Pico or an ESP32 has no buttons, switches or display of its own:
  its row's menu's **Add Bench** (a right-click on the board's row) puts a bench around it (`bench.circ.json`, as any bench's: a breadboard, its supply and the
  board), the Design pane's **Bench**, where its buttons, switches, 7-segment displays, LCD and LEDs are wired to its
  pins, or a shield placed on it (the Multi-function Shield on an Uno); its row's and the Bench's Try it and
  Simulate Device then run the board with its bench. In Try it, an Arduino's `Serial` and the Explorer's USB-UART
  are a terminal of their own (a Pico's and an ESP32's console is their REPL's), and a click on a header pin no shield
  uses holds it at 0 or 1 or makes it a push button.
- **Multi-device**: an empty bench, or an example of several devices (uart-avr, spi-avr, i2c-avr, regs-avr, uart-fpga-pic24, adc-pmod,
  adc-xadc, uart-fpga-pico, uart-fpga-esp32, uart-fpga-microbit, uart-zynq, gpio-zynq, regs-zynq, irq-zynq, crc-zynq, uart-two-fpga; uart-fpga-pic24 was named uart-pic24 before, a name that still
  opens it, in a link too; uart-pico and uart-esp32 are now the Pico's and the ESP32's own Board examples).

The processor boards have [a page of their own](processor-boards.md).

In every project, boards, chips, shields and instruments go on the project's bench (`bench.circ.json`) and in the
circuits it holds: a circuit at the project's root, in its `src/` or in its Library (`lib/`) offers them in its Parts
panel too, and placed on the bench as a chip (a sub-circuit, at any depth), its devices are the project's, each with its
row in the Design pane: `U1_uno (Arduino Uno, in U1)`. A Library circuit may be placed as many times as wanted, each
placement's devices named after it (`U1_uno`, `U2_uno`); one of the project's own once only (the Parts panel no longer
offers it, a second one pasted is refused, saying to move it to the Library) ([A bench of several devices](bench-devices.md)). A circuit inside a
device, such as an FPGA design's module, offers none of them in its Parts panel and refuses one
pasted into it, nor a circuit holding devices. One already there stays, and its Check Circuit warns of it.

The project's bench is the project itself, never a module: a circuit's Parts panel does not list it among the project's
modules, and no circuit nor schematic can hold it.

## The bench's devices: their settings, languages and tops

Each device on the bench carries its own settings on its part, in its **Properties** (double-click its row in the
Design pane, or **Properties…** in its menu): its **Name** (its folder's: renaming it renames the folder), an FPGA's
**Variant** and **HDL language** (its **(default)** first, as the Variant's: an FPGA on a bench of several devices on (default)
follows the project's Preferred Language, its badge in the Design pane saying which; a single device's language is its
project's), a
microcontroller's firmware, its USB and its interfaces. Its top module is set by Set as
Top Module, its constraints by I/O Pin Planning, and its modules are its folder's and the Library's. A single device
project keeps them there too: the project's description holds what no device holds.

**Device Languages…** (in the Settings menu, and in View) sets the language each kind of device takes when it is
placed: an FPGA's VHDL-93, VHDL-2008 or Verilog; a MicroPython board's MicroPython or CircuitPython; a C board's C or
C++. They are yours, kept for every project on this computer, and the MCP server's `set_device_languages` sets the
same. They are taken from the OK on; if they cannot be saved, the console says so and the ones before are back. A
device's own language is changed in its Properties: its drawings' code is made again in it, and a change that
a file written by hand in the other language would break is refused, said, nothing changed. An FPGA's is never refused:
VHDL and Verilog mix, its C is made hardware in either, and a Zynq's PS program is not its HDL.

Every device has exactly one top:

- an FPGA's is a module: **Set as Top Module** on it (**Unset as Top Module** on the top leaves that device with none,
  the other devices keeping theirs), a module of its folder or of the Library, from its row under the device; on a
  module of the bench, Silinx offers to move it into the FPGA first;
- a microcontroller's is its program, a file you write (`main.py`, a sketch's `.ino`, the PIC24's `main.c`, an
  assembly program): **Set as Top Module** on it in the Files page, and its firmware is built from it.

A drawing in a microcontroller's folder gets its C (or C++ or MicroPython) with two functions, `<module>_init()` and
`<module>_tick()`: C on an Arduino (or C++), the PIC24, an STM32 board and an MSP430 LaunchPad (on the chip's own port
registers, its inputs on the board's buttons and its outputs on its LEDs first), MicroPython on an ESP32 and a Pico. Your
program calls them, `setup()` the first and `loop()` the second every few milliseconds. Silinx
writes no program from the drawings. A program it wrote before is yours when the project opens: its first line says
so, the rest stays as it was, and it builds the same. A drawing's code you deleted (in the Files view, for example) stays
deleted, its **[C]** badge marked not made: a click on it makes it again and opens it (or says the drawing's errors), and
Simulate, Try it, Build and Check Syntax make it first, said in the console. A drawing's code changed by hand is
kept in a version of the project and made again from the drawing, said, as its HDL is.

A module of the device's sources that its top does not instantiate is not built, and **Synthesize** says so in the
console: *spare (src/spare.vhd): not built: the top module 'top' does not instantiate it*. A library of modules is
fine; nothing is wrong.

A project saved by a newer Silinx opens **read-only**: its editors show it, but nothing of it is written, and the
console says so, with the project's format and the one this Silinx reads.

## Placing and deleting devices

Open the project's bench (double-click the project's row in the Design pane) and use its Parts panel:

- **Place a board or a chip on a circuit's bench** and the project becomes a single device: its board is the one
  placed (a chip: its device), and its constraints file is written from the board's pins.
- **Place a bare chip**: the Parts panel's **Chips** group (the bench's and its circuits', as the Boards) has every FPGA the
  toolchains support, in each of its packages, and an ATmega328P, an RP2040 and an MSP430G2553. A chip is a device of
  its own, named after its part (`xc3s250e`, `atmega328p`), its row in the Design pane naming its chip; a
  microcontroller's runs as the board it is the microcontroller of (an Arduino Uno's, a Pico's, an MSP-EXP430G2ET's),
  each of its pins that board's pin (the ATmega328P's PB5 the Uno's D13).
- **Place a second device** beside the first: each device's files are in its own folder (`fpga/`), nothing moved, and
  the cables between them are drawn on the bench.
- **Delete a device** (**Delete** on its row in the Design pane or on its part in the Circuit editor, or the Delete
  key): when its folder holds sources, a question names them first. They leave the project (no longer compiled, its top
  module and test bench unset with them), but its folder stays on the disk and in the Files view, nothing deleted; the
  Library's modules are not touched. One Undo brings it all back; later, a device placed again with the folder's name
  takes the folder back, its sources and its top module with it.
- **Change a device** (**Change…** on its row in the Design pane or on its part in the Circuit editor), chosen with New
  Project's fields: an FPGA board becomes another FPGA board, of any family, or a device on its own chip; a processor
  board another of its type (an Arduino Uno a Nano, a Pico a Pico W), or, its program in MicroPython, a board of another
  type that runs it (an ESP32, a micro:bit), its program kept; a microcontroller's bare chip its board, and back (an
  ATmega328P an Arduino Uno, a Nano or a Pro Mini). A device still named after its board or its chip takes the new one's name, its
  folder with it. Its interfaces, cables, wires and constraints
  follow it to the new board, the dialog says first what will change, and one Undo brings it all back
  ([A bench of several devices](bench-devices.md)).

Each change is said in the console, line by line.

A processor board's firmware is no drawing, so a circuit's first device is an FPGA board or a chip.

## Projects made before the starts

They open as they are, what their bench holds: a design and simulation project ("Digital Logic") holds no device, an
FPGA project its one device, an Embedded / SoC or System project of before its devices on its bench (its System
document of before moved onto its bench as it opens). Nothing of what they were is kept: nothing limits what a bench
holds (its Terminal and MQTT broker too).

## For an AI assistant

The MCP server does the same ([Silinx for an AI assistant](ai-mcp.md)): `new_project` takes `start` (`circuit`,
`single`, `multi`; with `circuit`, `circuit_type`, `digital` or `analog`, as `list_examples` does; `mode`, its deprecated alias, `board` and `system`) and a processor board as its `board`; `new_project_from_example` takes `start circuit` for a Circuit
example; `list_examples` gives each example's `starts` (`modes`, their deprecated names: `circuit`, `board`, `system`) and Board Type (its `start` and `board_type` list only those),
and `new_project_from_example` makes a processor board's example on another board of its type (`board`); `edit_circuit` on the bench places a device as the Parts panel does, the project changed with it; `project_info` and `list_projects` give what each project is, its
`start` (`circuit`, `single` or `multi`; `mode`, its deprecated name, `circuit`, `board` or `system`).
