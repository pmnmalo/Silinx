# Processor boards: Arduino, PIC24, Raspberry Pi Pico, ESP32

[User's guide](README.md)

![The traffic-pic24 example on the Explorer 16/32, emulated: its LCD and its LEDs](../../images/pic24-board.webp)

A Board project can hold a processor board instead of an FPGA board: the same problem solved in software, its program
written, built, run on an emulated board and loaded into the real one. Its examples are the FPGA examples' designs on
the board's own LEDs, buttons and display, so that a class compares the hardware and the software solutions of the
same problem. The same boards are the microcontroller nodes of a [System](systems.md).

## The boards

| Board | Its program | Built by | Run in Silinx by | Loaded into the board by |
|---|---|---|---|---|
| **Arduino Uno**, **Arduino Nano** | an Arduino sketch (`.ino`, C++), or AVR assembly | Silinx's avr-gcc (Arduino's own avr-gcc 7.3, downloaded once, nothing to install) or arduino-cli; the assembly by Silinx's assembler | avr8js, the ATmega328P at 16 MHz | arduino-cli's upload, or the browser itself over Web Serial (the bootloader's STK500, read back and compared) |
| **Explorer 16/32** (PIC24FJ1024GB610) | C or assembly (`.c`, `.s`, `.asm`), or a `.hex` | Microchip's XC16, installed by you, with the local server | Silinx's own PIC24 emulator (the `silinx-pic24` package), with the board's LCD, LEDs, buttons and potentiometer | a PICkit, with Microchip's MPLAB IPE |
| **Raspberry Pi Pico**, **Pico W** | MicroPython, or CircuitPython (its `code.py`) | nothing to build | rp2040js with MicroPython's or CircuitPython's own firmware, downloaded once | its `.py` files over its REPL; CircuitPython's copied to its CIRCUITPY drive |
| **ESP32 DevKitC** | MicroPython | nothing to build | MicroPython in WebAssembly, with its `machine`'s Pin, UART, Timer, PWM, ADC, SPI and I2C | its `.py` files over its REPL |

A Pico W's program uses `network` and `umqtt.simple` as on the real board: in a System its MQTT reaches an MQTT broker
node. What a program prints is in a terminal of its own, its REPL.

## A project

- **New Project ▸ Board**, its **Board Type** Arduino, PIC24, Raspberry Pi Pico or ESP32, then the board. The project
  starts with a program that blinks the board's LED (an Arduino's in assembly, a Pico's in MicroPython or CircuitPython,
  an ESP32's in MicroPython); the PIC24 starts with none: its row's **New** makes its `main.c` (XC16's starter), an
  assembly `.s` or a header, and **Import** copies a `.c`, `.h`, `.s`, `.asm` or `.hex`.
- **Or an example**, the FPGA examples' designs on the board ([the examples](examples.md)):

| Board | Examples |
|---|---|
| Arduino Uno | blinky-arduino, traffic-arduino, stopwatch-arduino, clock-arduino, lock-arduino (sketches) |
| Explorer 16/32 | blinky-pic24, traffic-pic24, stopwatch-pic24, clock-pic24, lock-pic24 (assembly, each with its `.hex`) |
| Raspberry Pi Pico | blinky-pico, traffic-pico, stopwatch-pico, clock-pico, lock-pico, uart-pico (MicroPython) |
| ESP32 DevKitC | blinky-esp32, traffic-esp32, stopwatch-esp32, clock-esp32, lock-esp32 (MicroPython) |

  The Explorer 16/32's buttons S3..S6 stand for the FPGA boards' buttons and switches (each program's first lines say
  which), its LCD for their display, and lock-pic24's code is set with the potentiometer R6.
- The board's row in the Design pane has **Emulate Node**, **Simulate Node** and **Program Node**; an Arduino's and a PIC24's have
  **Compile Firmware**, its program built into its `.hex`.

## Shields

An Arduino, a Pico or an ESP32 has no buttons, switches or display of its own. Its row's **Add Shield** puts a circuit
around it (`shield/shield.circ.json`: a breadboard, its supply and the board) where buttons, switches, LEDs, 7-segment
displays and an LCD are wired to its pins, as a student builds it ([circuits](circuits.md)); Emulate Node and Simulate
Node then run the board with its shield. The examples' shields carry the FPGA boards' parts: LEDs LD0..LD7, buttons
BTN0..BTN3, switches SW0..SW3 and a 16×2 LCD for their display (the Uno's LEDs on a 74HC595, its twenty pins too few
for them all).

![The blinky-pico example: the Pico and its shield, emulated](../../images/pico-shield.webp)

## Running it

**Emulate Node** draws the board (and its shield) and runs its program in real time: press its buttons, turn its
potentiometer, watch its LEDs and its LCD, type in its terminal. **Simulate Node** runs it for a time in the simulation view:
its terminal, its pins' waves. The emulators run the real program: the AVR's and the PIC24's machine code instruction by instruction, the Pico's
MicroPython or CircuitPython on its own firmware.

## For an AI assistant

The MCP server does the same: `new_project` with a processor board as its `board`, `new_project_from_example` (a
processor board's example on another board of its type with `board`), `edit_system` with `add_shield`, `run_process`
(`firmware`), `simulate`, `program_board` and `serial_terminal` ([Silinx for an AI assistant](ai-mcp.md)).
