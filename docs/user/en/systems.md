# Systems: an FPGA and a microcontroller together

[User's guide](README.md)

A **System project** is a system of FPGA and microcontroller nodes linked together, designed and simulated as one:
an FPGA module of the project on its board, a microcontroller running its firmware (an Arduino Uno or Nano, an
Explorer 16/32 with its PIC24, a Raspberry Pi Pico or Pico W, an ESP32 DevKitC), a Zynq board's processor and
programmable logic, a circuit between the boards, a serial terminal, an MQTT broker, joined by UART, GPIO, SPI, I²C and
MQTT links. Its design is in [SYSTEMS.md](../../SYSTEMS.md); its roadmap is #4695.

## A System project

- **New Project ▸ System.** It has no board of its own: each FPGA node of its System names its board and pins, each
  microcontroller its firmware. Start from **Empty** (its System, `<name>.sys.json`, with no node yet) or from one of
  its examples: **uart-avr** (an Arduino and the `uart-fpga` example's FPGA linked by UART), **spi-avr**, **i2c-avr** and
  **regs-avr** (an Arduino and an FPGA over SPI and I²C, the last through a register map), **uart-fpga-pic24** (the
  Explorer 16/32 and an FPGA), **adc-pmod** (a Basys2 reading a Pmod AD1 and a potentiometer, a circuit node),
  **uart-fpga-pico** (a Pico in CircuitPython), **uart-fpga-esp32** (an ESP32 in MicroPython), **uart-zynq** and
  **regs-zynq** (a Zybo Z7 alone: its Cortex-A9's C program and its programmable logic, the second through a register
  map on AXI4-Lite).
- **A Zynq board** (the Zybo Z7, the Arty Z7) is one FPGA node with its two sides: its programmable logic, the node's
  module, and its processing system, a bare-metal C program in the node's `ps/` folder. **Compile PS Program** builds it
  with the Arm GNU Toolchain's `arm-none-eabi-gcc` (installed by you, with the local server), **Run PS Program** loads it
  over JTAG, and Try it simulates both sides together, the PS's UART on a serial terminal.
- **A System as the top of an FPGA project**: **Set as Top Module** on a System (`.sys.json`, in the Files view) makes
  the project a System project, that System its top; its board is kept. **Set as Top Module** on one of its modules makes it an FPGA project
  again, on the board of the FPGA node that runs that module (else the board it had).
- **Its System** is its top, shown in the Design pane as `<name> [System]`, each of its nodes a branch under it (#5414): an
  FPGA node with its board and its module's hierarchy, an Arduino with its board and its firmware, a circuit node with
  its drawing, a terminal. Selecting a node shows its processes (View/Edit Bench; an FPGA node's Check Syntax, RTL
  schematic, and Synthesize, Implement Design and Generate Programming File on its own board, built in
  `build/nodes/<id>/`, #5446); the System's row has View/Edit, Check, Emulate and Implement Bench (every FPGA node). It opens
  in the **System editor**: the tools place an FPGA node, an Arduino Uno or Nano, an Explorer 16/32, a Raspberry Pi
  **Pico**, a **Pico W** or an **ESP32** DevKitC (in MicroPython, the ESP32 behavioural, its Python run in a WebAssembly MicroPython with its `machine`'s Pin, UART, Timer, PWM, ADC, SPI and I2C: example **uart-fpga-esp32**; its program a `.py` of its folder (which imports its folder's other `.py` modules, `lib/` too, and reads its data files, as on the board, #6098), run on MicroPython's own firmware, which the local server
  downloads once; what it prints is shown in a terminal of its own, its REPL; a Pico in CircuitPython, its Properties'
  Firmware: its program the `code.py` of its CIRCUITPY drive, with its folder's other files, as on the board; Program
  Node copies them to a real Pico's CIRCUITPY drive; the example **uart-fpga-pico**), an **MQTT Broker** (a Pico W's MQTT
  interface linked to it: its program uses `network` and `umqtt.simple` as on the real board; Try it shows the broker's
  messages, and a line typed there, `topic message`, is published), a serial terminal; **Link** joins two
  interfaces of one kind (a click on one, then on the other); the Properties panel sets a node's module, board and pins,
  a microcontroller's board and firmware (an Intel HEX, `.hex`, or avr-gcc's `.elf`; an `.elf` in the browser edition
  needs a workspace folder, its storage keeping text files only), an interface's TX and RX ports, baud and frame.
- **Its check** says its errors and warnings in the console as it is edited, and Check writes them in the Console: a
  module's port that is no port of it, TX and RX crossed, different bauds at the two ends of a link, a node that joins
  nothing, and a 5 V output on a 3.3 V FPGA input (an Arduino's TX on an FPGA's RX: on the real boards, a level shifter
  or a divider).
- **GPIO links** join pins one to one: **+ GPIO** on a node adds its interface, its pins (an FPGA node's module ports,
  a bus's bit as `led<0>`; an Arduino's D2, A0…) and its direction in the Properties panel, then **Link** joins it to
  another node's GPIO with as many pins. Its check: two outputs on one wire, two inputs (nothing drives the wire), a pin
  linked twice, and the 5 V output on a 3.3 V FPGA input. Try it runs it as a wire, its changes in the link inspector
  and the waves.
- **SPI links** join an Arduino, the master, to an FPGA, the peripheral: **+ SPI** on the Arduino adds its board's SPI
  (SCK D13, MOSI D11, MISO D12; SS is D10, the program's own pin), **+ SPI** on an FPGA node its module's four ports
  (found by their names: sck, mosi, miso, ss), then **Link** joins them. Each end says its SCK rate (at least the
  program's: 125000 Hz at SPI_CLOCK_DIV128) and its mode (0 to 3), the same at both. Try it shows each transfer's bytes,
  MOSI's and MISO's, in the console's lines. The **spi-avr** example: an Arduino sends a count every 47 ms or so, the FPGA
  shows it on its LEDs and answers with the one before plus one, shown on the Arduino's D2..D7.
- **I²C links** join an Arduino, the master, to an FPGA, the peripheral: **+ I²C** on the Arduino adds its board's I²C
  bus, Wire (SCL A5, SDA A4), **+ I²C** on an FPGA node its module's two ports (found by their names: scl, sda), its SDA
  an inout port (`sda <= '0' when pull = '1' else 'Z'`: pulled low or released, never driven high), then **Link** joins
  them. Each end says its SCL rate (at least the program's: 100000 Hz with Wire), the same at both. Try it shows each
  transfer in the console's lines: W or R, the address, the bytes (NACK where one was not acknowledged), and warns of an
  address no peripheral acknowledged. The **i2c-avr** example: an Arduino writes a count every 47 ms or so to the FPGA
  at the address 0x42, shown on its LEDs, then reads the FPGA's switches back, shown on the Arduino's D2..D7.
- **Wiring** in the System editor's toolbar shows each link pin by pin: the two boards facing each other, a row for
  each wire with its signal (TX, SCK, SDA…), the pin at each end (an FPGA's port and its package pin, `rx · J3`; an
  Arduino's `D1`), the levels and an arrow towards the input. A wire with a 5 V output on a 3.3 V input is orange, its
  warning its tip, as are an FPGA pin's place on its board (`UART RX on a PmodUSBUART in JA…`). The view is read
  only: the links are edited in the System view; a click on a wire selects its link. Wiring again goes back.
- **The boards in a circuit**: the Circuit editor's Parts panel has **Boards**, the Arduino Uno and Nano, the ESP32 DevKitC
  (its two headers 1 inch apart: one on each breadboard), the Explorer 16/32 (its I/O pin access headers J46 and J48,
  each hole a PIC24 pin: P17 is RA0), the Basys2 and
  the Nexys2, with their real pins (D0…D13, A0…; an FPGA board's Pmod pins JA1…, each with its package pin in its tip),
  each drawn as the emulators draw it, at the circuit's scale, its pins where its headers' and Pmods' are. A Nano sits across a breadboard's channel. A board's 5V, 3V3 and GND power the breadboard; its other pins are its
  program's or its design's, driven once the circuit is a node of the System (alone, in Try it, they drive nothing).
- **A circuit between the boards**: **Circuit** in the System editor's toolbar adds a circuit node, a circuit of the
  project (its Properties' Circuit). Label each board in the circuit with its node's id (an Uno labelled `uno` is the
  node uno): the pins the circuit wires are then the System's links, an Arduino's both ways, an FPGA's the way the port
  on that pin goes. Check says a board that names no node, a pin that is also a link's, and a 5 V Arduino pin on a
  3.3 V FPGA input; Try it runs the circuit with the boards, and says each LED (lit at the end, the times it lit).
  **Emulate** draws the circuit beside the boards: its LEDs light as the run goes, and a click turns a switch or
  presses a button (held while the mouse is down), as on the bench.

## Register maps

A **register map** (Add Source ▸ **Register Map**, `<name>.regs.json`) declares once the registers an FPGA peripheral
shows the Arduino, and Silinx generates both sides:

- **the FPGA's module**, named as the map, in VHDL or Verilog (the project's language), its registers behind an SPI
  slave (mode 0) or an I²C slave (at the map's address, SDA an inout port). Its HDL file is made from the map, as a
  drawing's: in the Design pane, the map's row has its **Registers** badge first;
- **the Arduino's header**: the editor's **Header** button writes `<node>/<name>.h` (the System's first microcontroller's folder), the registers' addresses and a
  `<name>_read_<register>()` and `<name>_write_<register>(v)` for each, through `SPI` or `Wire`.

The editor is a table, a row for each register: its address (a register takes a byte address for each 8 bits, the least
significant byte first), its name, its width (1 to 32 bits), its access (**rw**: written by the program and read back,
an output of the module; **ro**: read only, an input of the module, its logic's; **wo**: written only) and its reset
value; **Strobe** adds an output `<name>_wr`, a pulse of one clock cycle when the register is written. **+ Register**
adds one after the last; the toolbar chooses the bus (SPI, or I²C and its address); **Check** says the problems
(two registers at one address, a name the module uses itself…) in the console. On SPI, a transaction is a command byte
(`R << 7 | address`) and then the data bytes; on I²C, the register's address and then the data, a read after a
repeated START. In **Try it**, a link to an FPGA node made from a map says its accesses in the console's lines:
`write duty = 0xa5`, `read count → 0x0123`, when the run stops (after each SPI and I²C link's transfers). The
**regs-avr** example shows it: its FPGA module, `pwm_top`, instances the slave of the map `pwm_regs.regs.json`
(`duty`, the PWM of LD0, its bits on LD7..LD1; `count`, the milliseconds since `clear`; `clear`, a strobe); the
Arduino writes `clear` once, then every 47 ms or so writes `duty` with a count and reads `count`, its low byte on
D2..D7.

## Try it

**Try it** in the System editor's toolbar opens its simulation view under the canvas, the green Try it panel. **Run 100 ms** (or Run, then
Pause) runs the whole System together: the FPGA nodes' modules compiled (Yosys) for the compiled engine at their board's
clock, the Arduino's firmware run by avr8js at 16 MHz, everything in a Web Worker, deterministic. It shows:

- **the link inspector**: each wire of each link (a UART link is two: one each way) with its decoded bytes, their text
  and, on each byte, its time;
- **a terminal** for each terminal node: what it received, and a line typed there sent with Enter;
- **Waves**: the whole System's waves in the waveform viewer, a scope a node and one for the links. A processor's pins
  are there each once, as they are on the board (what the program drives, else what reaches the pin: a button, a link,
  the stimulus), its unlinked pins too, those its program drove (an Arduino alone shows its LED's D13). An assembly program's
  named data (`.dseg` labels on an Arduino, `.bss` ones on the PIC24) are there too, under the processor's `vars`;
- **the registers** of each processor when the run stops (Pause, the end of Run 100 ms, or a breakpoint): an Arduino's
  r0..r31, SREG, SP and PC, a PIC24's W0..W15, SR and PC, in hexadecimal;
- **breakpoints**: in an Arduino's or a PIC24's assembly program, a click left of a line's number sets a breakpoint (a
  red dot; a second click clears it). The run stops before that line's instruction, the console says where and when (a
  click there opens the line), the registers show;
- **the debugger**: while a processor is stopped (at a breakpoint, or by **Pause** while it runs), **Step Into** goes to
  the next line (into a routine it calls), **Step Over** to the next line in this routine (a call run through), **Step
  Out** until the routine returns, **Run to Cursor** to the line where the editor's cursor is, **Run** on to the next
  breakpoint. The **Call stack** shows the routines entered, the innermost first, each at its line and its callers at
  their calls; the **Memory** shows the data memory's rows that hold its named data and its stack's top, in hexadecimal.
  In an Arduino's sketch (.ino, .c, .cpp) the same, by its C lines, once its **Build** has run (the build keeps what the
  debugger needs): breakpoints left of its lines, the steps from line to line, the call stack by its functions, its
  global variables in the memory.
  In an ESP32's MicroPython program (its .py) the same by its Python lines, with no Build: the call stack by its
  functions, its top level named as its file; its **Variables** panel shows its global variables as Python prints them.
  A Pico's MicroPython is not debugged yet.
- **Emulate's Pause**: in the System Emulator, **Pause** also stops the processor where its program is and shows the
  same panels in the side panel (**Debugger**: its registers, its call stack, its memory or its variables) with the
  steps; **Run** goes on in real time. Its call stack holds what was called since Pause.

The nodes' warnings (an AVR's byte lost, a framing error) are in the console. The AI assistant does the same with the
MCP server's `edit_circuit` and `check_drawing` on the bench and `simulate` (a System project's System; its waves written to
`build/<name>.vcd`).

## Try it a routine

In the code editor of an Arduino's or a PIC24's assembly program, **Try it** (its toolbar) opens the green Try it
panel under the code: choose a routine (one of the program's labels), type its input registers (`r24=200 r22=100`, a
PIC24's `W0=5 W1=0x1F`) and **Call**. The routine is called on the emulated processor until it returns, nothing else to
set up, and the panel says what it did: its cycles, the registers and flags it changed, the memory it wrote (by its
label), the pins it changed. The AI assistant does the same with the MCP server's `try_routine`.

In an Arduino's sketch (.ino, .c, .cpp), **Try it** offers the file's functions instead (those whose parameters and result
are numbers: char, int, long, their unsigned forms, bool, byte, float): type its arguments (`200, 100`) and **Call**. The
sketch is built with a caller in place of its `setup()` and `loop()` (they are not run) and the function called after the
Arduino core's start: its result, the global variables and the pins it changed, its cycles. A PIC24's C is not yet.

In a Pico's or an ESP32's MicroPython (.py), **Try it** offers the file's functions (its `def`s), their arguments typed as
in Python (`3, [1, 2], "abc"`; a parameter's default shown in the box's hint). The file runs on its board alone, as
Simulate runs it, but for what would run the program rather than set it up (its `while` loops, its
`if __name__ == "__main__":`, a call of its own `main()`), then the function is called: its result (as Python prints it)
or the exception it raised, what it printed, the global variables and the pins it changed, its time in µs. One that does
not return is stopped after 50 ms of the board's time.

## Simulate: a stimulus and its assertions

In the **Simulate** task, **Simulation Properties…** names a **stimulus file** (`<name>.stim.json`): what happens at
given times (a switch, a button or a free header pin set, text typed into a terminal) and what the run must show then,
its `expect` list:

```json
{ "format": "silinx-stimulus", "version": 1,
  "controls": [{ "node": "uno", "control": "D2", "value": 1, "at_ns": 100000 }],
  "expect": [{ "node": "uno", "pin": "D13", "value": 1, "at_ns": 500000 },
             { "terminal": "pc", "text": "Hello", "at_ns": 20000000 }] }
```

Each assertion is checked when the run reaches its time: a pin's level on the board (0, 1 or `"z"`, floating), or the
text a terminal has received by then. One that holds is a line in the console (`stimulus: expect[0]: uno.D13 is 1 at
500 µs, as expected`); one that does not is an error that says what it was (`… is 0 at 500 µs, not 1`). Simulate Node
and Simulate Bench run them, and so does the AI assistant's `simulate`, the same way: a program is checked as a test
bench checks a design.

## Emulate

**Emulate** in the System editor's toolbar (or **Emulate Bench** in the System row's menu in the Design pane) opens
the System Emulator in a tab of its own:
- each FPGA node's board is drawn as the Board Emulator draws it, and an Arduino or an ESP32 DevKitC as Silinx draws it, side by side;
- **Run** runs them all together in real time, and **Pause** stops them;
- click a switch or a button on an FPGA board: its module sees it as on the real board;
- an FPGA board's LEDs and displays light as its module drives them;
- an Arduino's pins show their levels (lit high, dark low, hollow floating) and its LED L lights with D13; an ESP32's
  GPIOs too, along its two headers, each with its silkscreen's name (VP, VN, TX, RX, 23…);
- each serial terminal is in the **Terminals** panel: type a line, Enter sends it.
- a terminal's **Real Board…** joins it to a real board's USB serial port through Web Serial (Chrome and Edge; not
  Safari, nor the iPad): an Arduino's, chosen among its board's USB ids, or an FPGA board's USB-UART adapter. The port
  opens at the link's baud and frame; the terminal shows what the board sends, as the simulation shows it, and the line
  typed goes to the board. **Disconnect** gives the terminal back to the emulation. The MCP server's `serial_terminal`
  does the same on the local server, through arduino-cli's monitor.

The status line shows the time and how fast the boards run against real time.

## On the real boards

In the **Implement** task, **Build All** builds every node not up to date and **Program All** programs every node on
its board (the FPGA nodes first); an FPGA node's **Program Node** that node alone, and a processor node's **Build** and
**Program** (its **View Memory Report** under Build: its flash and RAM, as an FPGA's utilisation) that one. The local server finds each board by its USB id; an Arduino's firmware is loaded by
arduino-cli's upload.

An Arduino Uno's or Nano's firmware can also be loaded from the browser through **Web Serial** (Chrome and Edge; not
Safari, nor the iPad): its `.hex` (or `.elf`) goes through the board's bootloader (STK500, as the Arduino IDE does), then
is read back and compared. The browser edition always does so (its FPGA nodes are programmed by the local server for
now); with the local server, **Program** of an Arduino whose board it does not see offers **Web Serial…** in its
*Choose the Board* window.

## Try it: the uart-avr example

1. New Project ▸ **System**, Start from **Example: uart-avr**, Finish. Its System opens: `uno` (an Arduino Uno with
   `uno/hello.hex`) linked by `serial` to `fpga` (the `uart` module on a Basys2).
2. **Try it**, then **Run 100 ms**. In the link inspector, `serial_uno` (the Arduino's TX to the FPGA's RX) shows
   `Hello from Arduino!` and `serial_fpga` (the FPGA's TX back) the same text: the FPGA echoes each byte.
3. **Waves**: the Arduino's pins (D0 and D1, and D8 to D13, the port B its program writes), the FPGA's rx and tx, and the
   two wires, over the 100 ms.

The firmware's source is `uno/hello.asm`: it sends its greeting, then shows each byte it receives on port B.
