# A bench of several devices: an FPGA and a microcontroller together

[User's guide](README.md)

A project is what its bench holds, and its bench may hold several devices cabled together, designed, simulated and
tried as one: an FPGA module of the project on its board, a microcontroller running its firmware (an Arduino Uno, Nano, Pro Mini (5 V or 3.3 V), Mega 2560 or Leonardo, a SparkFun Pro Micro (5 V or 3.3 V), an Explorer 16/32 with its PIC24,
a Raspberry Pi Pico, an ESP32, an STM32, an MSP430 LaunchPad, a BBC micro:bit: every [processor board](processor-boards.md)), a Zynq board's processor and programmable logic, the parts on the
breadboard between them, a serial terminal, an MQTT broker, joined by UART, GPIO, SPI, I²C and MQTT. Its specification is
[SPECIFICATION.md](../../SPECIFICATION.md); its roadmap is #4695.

![The uart-avr example's bench in its component view: an Arduino Uno and a Basys2 joined by a UART cable](../../images/bench-components.webp)

## A bench of several devices

- **New Project ▸ Multi-device** starts one (it only chooses what the project begins with). The project has no board of
  its own: each FPGA board on its bench has its own module and pins, each microcontroller its firmware. Its Example
  **Empty** (an empty bench) or one of its examples: **uart-avr** (an
  Arduino and the `uart-fpga` example's FPGA cabled by UART), **spi-avr**, **i2c-avr** and **regs-avr** (an Arduino and
  an FPGA over SPI and I²C, the last through a register map), **uart-fpga-pic24** (the Explorer 16/32 and an FPGA),
  **adc-pmod** (a Basys2 reading a Pmod AD1 and a potentiometer on its bench), **adc-xadc** (a Basys 3 reading a potentiometer with its XADC, on its JXADC header), **uart-fpga-pico** (a Pico in
  CircuitPython), **uart-fpga-esp32** (an ESP32 in MicroPython), **uart-fpga-microbit** (a BBC micro:bit in MicroPython), **uart-zynq**, **gpio-zynq**, **regs-zynq**, **irq-zynq** and **crc-zynq** (a Zybo Z7 alone: its
  Cortex-A9's C program and its programmable logic, the second reading a switch and driving an LED over EMIO, the third through
  a register map on AXI4-Lite, the fourth with a function to move into the logic), **uart-two-fpga**
  (a Basys2 sending to a Nexys2 over a UART cable, the UART receiver and the display the project's Library modules,
  `lib/`, one file both boards list in their Modules).
- **The bench** opens in the **Circuit editor** (`bench.circ.json`). Each board and instrument on it is a **device**,
  named by its part's label (`uno`, `fpga`, `term`): its files are in the folder of that name. The other parts on the bench (a breadboard, LEDs, switches, a level shifter, a sensor) are
  wired to the boards' pins as in any circuit.
- **Devices in sub-circuits.** The bench's circuits (at the project's root, in its `src/` or in the Library) may hold
  boards, chips and instruments: their Parts panel offers them, each named as a device, and placed on the bench as a chip
  (a sub-circuit), at any depth, they are devices of the bench as the bench's own are, their cables the bench's. A
  Library circuit (`lib/`) may be placed several times, each placement's devices named after it (`U1_uno`, `U2_uno`, each
  in its folder); one of the project's own once only (the Parts panel no longer offers it, a second one pasted is refused,
  saying to move it to the Library), nor in a Library circuit. A device's circuit (in its folder) holds none: no board, no
  circuit holding devices. A circuit may hold nothing but such sub-circuits (a `rack` of two `station` circuits): it is
  placed as they are, its devices `U1_U1_uno` and `U1_U2_uno`. In the Design pane, a sub-circuit's device's row says where it is: `U1_uno (Arduino Uno, in U1)`
  (`project_info` the same). The bench's Try it runs them with the rest of the bench, through their cables.
- **The Design pane**: the project's row on top is the bench, each board under it with its files (an FPGA board with
  its module's hierarchy, an Arduino with its firmware), and the Library, `lib/`, last. Right-click the project's row for
  **Implement Bench**, **Check Bench** and **Try it** (a device's row does not have them); double-click it to open
  the bench. A board's row opens the bench with that board selected (a double-click, or **Open** in its menu); select it
  for its own processes (an FPGA's Check Syntax, RTL schematic, and Synthesize, Implement Design and Generate
  Programming File on its own board, built in `build/nodes/<id>/`, #5446). Each row's **[Add]** adds a source there: the
  bench's own modules, a device's, the Library's ([Add Source](designing.md)).
- **Place the boards** from the Parts panel's **Boards**: an FPGA board, a [processor board](processor-boards.md), a Zynq board; and from its **Instruments**, a **Terminal**
  (a computer's serial terminal) or an **MQTT Broker**. Its **Chips** place a bare chip as a device of its own: an FPGA
  in one of its packages, or an ATmega328P, an RP2040 or an MSP430G2553, which runs as its board's microcontroller (an
  Arduino Uno's, a Pico's, an MSP-EXP430G2ET's), named after its part. Each placed board is labelled with its device's name, said in the
  console (`uno: a device of the bench, its Arduino Uno (A1, labelled uno)`); change the label in its Properties to rename
  the device, and its folder with it (its choices in Try it Properties and in the Simulation Properties are kept).
  - An **ESP32** runs MicroPython, behavioural: its Python runs in a WebAssembly MicroPython with its `machine`'s Pin,
    UART, Timer, PWM, ADC, SPI and I2C (example **uart-fpga-esp32**); its program is a `.py` of its folder (which imports
    its folder's other `.py` modules, `lib/` too, and reads its data files, as on the board, #6098). Each line of
    the program, and of the modules of its folder, takes 1 µs of the simulation's time. `asyncio` runs too
    (tasks, `sleep`, `gather`, `Event`, `Lock`), its waits the simulation's time. As on the board, GPIO34 to GPIO39 are input
    only.
  - **What an ESP32 does not simulate** (a Pico 2 without its firmware the same): interrupts (`Pin.irq`); a UART's `deinit`,
    `flush`, `txdone`, `sendbreak`; `machine`'s RTC, WDT, Signal, TouchPad, DAC, I2S, SDCard, `deepsleep`, `lightsleep`,
    `reset_cause`, `time_pulse_us` and `mem32`; `time.localtime`, `gmtime` and `mktime`; `asyncio`'s streams; the modules
    `onewire`, `dht`, `ds18x20`, `neopixel`, `esp32`, `bluetooth`, `socket` (and `network` without its MQTT interface). A
    **micro:bit** lacks `run_every`, a pin's `was_touched`, `get_touches` and `set_touch_mode`, `microphone.sound_level_db`
    and the modules `neopixel`, `log`, `power` and `speech`; it has no `asyncio`, nor has the board. A program that uses
    one stops with its name (`machine.RTC: not simulated in Silinx's behavioural ESP32`): the limit is Silinx's, not a
    mistake of the program. The micro:bit's P19 and P20 read 1 with nothing wired, as on the board, which pulls them up
    (4.7 kΩ), whatever pull the program asks for.
  - A **Pico** runs MicroPython's own firmware, which the local server downloads once; what it prints is shown in a
    terminal of its own, its REPL (`import machine; machine.soft_reset()` typed there runs the program again). A Pico in **CircuitPython** (its Properties' Firmware) runs the `code.py` of its
    CIRCUITPY drive, with its folder's other files, as on the board; **Program** copies them to a real Pico's CIRCUITPY
    drive (the example **uart-fpga-pico**). A Pico in **C** (its Properties' Base language) runs its own firmware and has
    no terminal of its own: its `printf` goes out on UART0 (GP0, GP1) at 115200 baud, to the terminal or the device you cable there.
  - A **Pico W**'s (a **Pico 2 W**'s, an **ESP32**'s) **+ MQTT** gives it its MQTT interface, a network's: no cable joins it to the **MQTT Broker**, which
    holds the cables of the boards it joins (drawn dashed in the component view). Its program uses `network` and
    `umqtt.simple` as on the real board. Simulate shows the broker's messages, and a line typed there, `topic message`,
    is published.
- **A board's Properties** (select it) set its device: its **Name** (its folder's), an FPGA's variant and language (its
  **(default)** first: no language of its own, the project's Preferred Language followed, its badge in the Design pane
  saying which), a
  microcontroller's firmware (an Intel HEX, `.hex`, or avr-gcc's `.elf`; an `.elf` in the browser edition needs a
  workspace folder, its storage keeping text files only), and its **interfaces**: **+ UART**, **+ GPIO**, **+ SPI**,
  **+ I²C**, each with its fields (a UART's TX and RX, its baud and frame). **Remove Interface** removes one. A language
  changed makes its drawings' files again in it, one step: **Undo** puts back the device and those files together, and the
  next Undo what you had changed on the bench before.
  Its top module is set by Set as Top Module in the Design pane, its constraints by I/O Pin Planning, and its modules are
  its folder's and the Library's (#7594).
- **Cables join the boards**, in the component view (below): the parts view shows the cables but does not edit them,
  and has **Wire** where the component view has **Cable**. The **Cable** tool: click a board, choose one of its interfaces in the menu, then click
  another board: the cable joins it to that board's interface of the same kind (Esc cancels). A board with no
  interface yet (an FPGA before you add one) shows the kinds it can take instead (**+ UART**, **+ GPIO**…): the one you
  choose is added to it, as its Properties would (Undo takes it off), and the cable goes on from it. A cable is drawn as a
  bundle of wires between the two boards, labelled with its kind and settings (`serial · UART · 9600 8N1`). Selected,
  every wire of it is highlighted. Del deletes it in the component view; in the parts view, Del says to use the component
  view.
- **Components** in the toolbar flips the bench between its parts and wires and its **component view**, the view a
  bench of several devices opens on: each board and instrument a block (its name, its board, its top module or firmware), its
  interfaces its ports, each cable a line between two ports. The other parts are not drawn; the status line counts
  them. A click selects a board or a cable as in the parts view, and the Cable tool joins two blocks. Wires are drawn in
  the parts view only.
- **A cable's wiring**: select a cable and its Properties show what it carries, its two ends and its **Wiring**, pin by
  pin: a row for each wire with its signal (TX, SCK, SDA…), the pin at each end (an FPGA's port and its package pin,
  `rx · J3`, what the board says that pin is in its tip; an Arduino's `D1`), the levels and an arrow towards the input. A
  wire with a 5 V output on a 3.3 V input, or a 3.3 V output a 5 V input may not read, is marked `⚠`, its warning in its tip.
- **A level shifter on a cable**: tick **Level shifter** in the cable's Properties when it goes through one on the real
  bench; Check Bench then compares no levels on it. The Arduino examples have it ticked: untick it to see what the
  check says of an Uno joined straight to an FPGA board.

  ![The uart-avr example's bench in parts and wires, its UART cable selected, its wiring pin by pin](../../images/bench-cable.webp)
- **A Zynq board** (the Zybo Z7, the Arty Z7, the PYNQ-Z1, the PYNQ-Z2, the Cora Z7) is one FPGA device with its two sides: its programmable logic, the device's
  module, and its processing system, a bare-metal C program in the device's `ps/` folder (its Properties' PS program).
  **Compile PS Program** builds it: in the browser edition with clang, nothing to install; with the local server by the
  Arm GNU Toolchain's `arm-none-eabi-gcc`, installed by you. **Run PS Program** loads it over JTAG (the local server's,
  through OpenOCD, installed by you), and Simulate Bench simulates both sides together, the PS's UART on a
  serial terminal.

  The program reaches the board's LEDs, switches, buttons and headers, which are on the programmable logic's pins, by the PS's
  **EMIO lines**: 64 more lines of its GPIO, 0 to 31 its bank 2 and 32 to 63 its bank 3. In the device's Properties, **+ EMIO
  Line** puts one on a pin; the pin gives its direction (an LED's an output, a switch's an input, a header's both ways). Silinx
  writes the logic's top that joins them to the PS, so your module needs no port for them, and a pin takes a line or
  a port of your module, not both. In the program, a line is a bit of `DATA_2` (`0xE000A048`) or `DATA_3` (`0xE000A04C`), an
  output once its bit is set in `DIRM_2` and `OEN_2` (`0xE000A284`, `0xE000A288`; bank 3's at `0xE000A2C4`, `0xE000A2C8`); an input
  is read in `DATA_2_RO` (`0xE000A068`) or `DATA_3_RO` (`0xE000A06C`). The **gpio-zynq** example has LD0 follow SW0.
  A device with a program and EMIO lines needs no module of yours: Silinx builds its logic alone.
  For values wider than a few bits, and registers your module sees, use a **register map** instead.

  ![Simulate Bench on the uart-zynq example: the Zybo Z7's PS says hello on the terminal, the UART's bytes listed](../../images/zynq.webp)
- **Moving a module** (right-click its row ▸ **Move to ▸** another device or the bench, or **Move to Library**; or drag its
  row onto a device's, the bench's or the Library's row) moves its files into that place's folder, its drawing and test
  benches with it, open tabs following them; one Undo puts it back. When its device still instantiates it, Silinx asks
  first: leave a copy there (the copy named `<module>_<place>`), or move it to the Library so that both use it.
- **Deleting a device** (Delete on its row in the Design pane, on its part in the Circuit editor, or the Delete key) takes it
  off the bench and out of the project's hierarchy. When its folder holds sources, a question names them first: they
  leave the project (no longer compiled), but its folder stays on the disk and in the Files view. One Undo brings it all
  back, its top module too; later, Add to Project brings the sources back, and a device placed again with the folder's
  name takes the folder back, its sources and its top module (its folder's one root) with it. The Library's modules are
  not touched. A lone device does the same with its folder: its top module and test bench are unset
  with its sources, and a device placed again on its empty bench brings them back.
- **Changing a device for another board** (Change… on its row in the Design pane or on its part in the Circuit editor, #7604):
  its dialog has New Project's fields (Evaluation Development Board, Family, Device, Package, Speed, Preferred Language), so an
  FPGA board becomes any other FPGA board, of any family (a board of variants, as the Basys2's 100 and 250, by its Device),
  or with None Specified the device itself on its own chip, in the language chosen. Its part takes the new board's place on the bench, where the old
  one was; its interfaces go to the same connectors of the new board (a UART on JA2 and JA3 stays there), else to its first
  free Pmod, else they and their cables are removed; a wire on one of its pins goes to the new board's pin of that name,
  else it is removed. Its constraints are written again in the new board's format, each port on the pin of the same name
  (a connector's, an LED's, a switch's), the others by Auto-assign from Board; the ports left with no pin are listed. Its
  toolchain is the new device's, and a new language makes its drawings' HDL again in it. The dialog says what will change; the console says what was
  done, a warning for what could not be kept. A version of the project is kept first, and one Undo brings it all back. A
  lone board changes the same way (its folder renamed with its board, as Design Properties does). A
  **processor board** changes the same way, its dialog New Project's fields for one (Device Type, Evaluation Development
  Board, a Pico's Python Firmware): another board of its type (an Arduino Uno a Nano or a Pro Mini, or a Mega 2560 or a Leonardo, whose chip needs its program built again, a Pico a Pico W or a Pico 2;
  its program in C, only one of the same processor architecture: not an Uno an Uno R4), or,
  its program in MicroPython, a board of another type that runs it (an ESP32, a micro:bit), the console saying its pins
  differ. Its program is kept; its UARTs, SPI and I²C buses become the new board's of their kind in order, their cables
  following (a Pico's UART0 an ESP32's UART2); its name, when it is its board's default (uno), follows the new board (nano),
  its folder with it. A microcontroller's bare chip (an ATmega328P) changes the same way: into a board of its type (an
  Arduino Uno), and back, each wire on the pin its board names the same (its PB5 the Uno's D13); a chip's default name, its
  part's (atmega328p, xc3s250e), follows the new board or chip as a board's does (#7675). The MCP's `change_device` does
  the same (a chip: board none, its part and package).
- **Check Bench** says its errors and warnings in the console (as it is edited too): a module's port that is no port of
  it, TX and RX crossed, different bauds at the two ends of a cable, a board that joins nothing (no cable
  nor wire reaches it), and an output on an
  input of a lower level, 5 V on 3.3 V or 3.3 V on 1.8 V (an Arduino's TX on an FPGA's RX): a warning that the real board may
  be damaged, and to use a level shifter or a divider; the simulation runs. A processor's pin that takes 5 V
  by its data sheet (a Blue Pill's PB6, a Pico 2's GP1) has no warning: its tip says on what condition it does. The other
  way, a 3.3 V output on a 5 V input, it warns when the data sheets say the input may not read it high (a Basys2's 2.9 V
  on an Uno or a Mega 2560, which need 3 V; a Leonardo needs 1.9 V, and has no warning;
  a PICDEM 2 Plus needs 2 V on RB0 to RB7, 4 V on RD0 to RD7; a PICDEM 4 2 V on RB0 to RB7, 4 V on RA0 to RA7; an Arduino Uno R4 Minima or WiFi 4 V on every pin).
- **GPIO** joins pins one to one: **+ GPIO** on a board adds its interface, its pins (an FPGA's module ports, a bus's
  bit as `led<0>`; an Arduino's D2, A0…) and its direction, then a cable joins it to another board's GPIO with as many
  pins. Its check: two outputs on one wire, two inputs (nothing drives the wire), a pin cabled twice, and the 5 V output
  on a 3.3 V FPGA input. Simulate runs it as a wire, its changes in the link inspector and the waves. When the programs of both
  ends drive one wire, to 0 and to 1, for a millisecond, the run says it, a short circuit over the cable, with both pins: on the
  real boards it could damage them. (On every cable, a UART's and an SPI's too.)
- **SPI** joins an Arduino, the master, to an FPGA, the peripheral: **+ SPI** on the Arduino adds its board's SPI (SCK
  D13, MOSI D11, MISO D12; SS is D10, the program's own pin), **+ SPI** on an FPGA board its module's four ports (found
  by their names: sck, mosi, miso, ss), then a cable joins them. Each end says its SCK rate (at least the program's:
  125000 Hz at SPI_CLOCK_DIV128) and its mode (0 to 3), the same at both. Simulate shows each transfer's bytes, MOSI's
  and MISO's, in the console's lines. The **spi-avr** example: an Arduino sends a count every 47 ms or so, the FPGA shows
  it on its LEDs and answers with the one before plus one, shown on the Arduino's D2..D7.
- **I²C** joins an Arduino, the master, to an FPGA, the peripheral: **+ I²C** on the Arduino adds its board's I²C bus,
  Wire (SCL A5, SDA A4), **+ I²C** on an FPGA board its module's two ports (found by their names: scl, sda), its SDA an
  inout port (`sda <= '0' when pull = '1' else 'Z'`: pulled low or released, never driven high), then a cable joins
  them. Each end says its SCL rate (at least the program's: 100000 Hz with Wire), the same at both. Simulate shows each
  transfer in the console's lines: W or R, the address, the bytes (NACK where one was not acknowledged), and warns of an
  address no peripheral acknowledged. The **i2c-avr** example: an Arduino writes a count every 47 ms or so to the FPGA
  at the address 0x42, shown on its LEDs, then reads the FPGA's switches back, shown on the Arduino's D2..D7.
- **A Pico's SPI and I²C** (the Pico, the Pico W, the Pico 2, the Pico 2 W): **+ SPI** adds SPI0 (SCK GP18, MOSI GP19, MISO GP16; SS GP17, the
  program's own pin), then SPI1 (GP10, GP11, GP8; SS GP9); **+ I²C** adds I2C0 (SCL GP5, SDA GP4), then I2C1 (GP7, GP6):
  MicroPython's default pins, so that `SPI(0, baudrate=125000)` and `I2C(0, freq=100000)` reach the cable, as
  CircuitPython's `busio.SPI(board.GP18, MOSI=board.GP19, MISO=board.GP16)` and `busio.I2C(board.GP5, board.GP4)` do.
- **Parts between the boards**: the boards are drawn as Try it draws them, at the circuit's scale, with their
  real pins (D0…D13, A0…; an FPGA board's Pmod pins JA1…, each with its package pin in its tip; the Explorer 16/32's I/O
  pin access headers J46 and J48, each hole a PIC24 pin: P17 is RA0). A Nano sits across a breadboard's channel, as a Pro Micro and a Pro Mini, whose A4 to
  A7 are inside the board, each for a wire; an ESP32
  DevKitC's two headers 1 inch apart, one on each breadboard. A board's 5V, 3V3 and GND power the breadboard; wire its
  other pins to the bench's LEDs, buttons, switches or sensors, and they are the bench's: an Arduino's both ways, an
  FPGA's the way the port on that pin goes. Check Bench says a pin that is both a cable's and a wire's, and an Arduino's 5 V
  pin on a net with a 3.3 V board's; Simulate runs the bench's parts with the boards, and says each LED (lit at the end, the
  times it lit). **Try it** draws the bench beside the boards: its LEDs light as the run goes, and a click turns a
  switch or presses a button (held while the mouse is down), as on the real bench.

## Register maps

A **register map** (Add Source ▸ **Register Map**, `<name>.regs.json`) declares once the registers an FPGA peripheral
shows the microcontroller, and Silinx generates both sides:

- **the FPGA's module**, named as the map, in VHDL or Verilog (the project's language), its registers behind an SPI
  slave (mode 0) or an I²C slave (at the map's address, SDA an inout port). Its HDL file is made from the map, as a
  drawing's: in the Design pane, the map's row has its **Registers** badge first;
- **the Arduino's header**: the editor's **Header** button writes `<device>/<name>.h` (the bench's first microcontroller's folder), the registers' addresses and a
  `<name>_read_<register>()` and `<name>_write_<register>(v)` for each, through `SPI` or `Wire`;
- **a Python module** in its place, `<device>/<name>.py`, when that microcontroller runs MicroPython or CircuitPython, with the same
  names. The program gives it the bus once; the module's first lines show how, for the device's board. On a Raspberry Pi Pico:

  ```python
  from machine import Pin, SPI
  from pwm_regs import *
  pwm_regs_init(SPI(0, baudrate=PWM_REGS_SPI_HZ), Pin(17, Pin.OUT, value=1))
  pwm_regs_write_duty(128)
  print(pwm_regs_read_count())
  ```

  A map cannot have the name of a module the board already has (`random`, `machine`) nor of the program (`main`, `code`):
  the console says so. Write the **Header** again after changing the device's language.

The editor is a table, a row for each register: its address (a register takes a byte address for each 8 bits, the least
significant byte first), its name, its width (1 to 32 bits), its access (**rw**: written by the program and read back,
an output of the module; **ro**: read only, an input of the module, its logic's; **wo**: written only) and its reset
value; **Strobe** adds an output `<name>_wr`, a pulse of one clock cycle when the register is written. **+ Register**
adds one after the last; the toolbar chooses the bus (SPI, or I²C and its address); **Check** says the problems
(two registers at one address, a name the module uses itself…) in the console. On SPI, a transaction is a command byte
(`R << 7 | address`) and then the data bytes; on I²C, the register's address and then the data, a read after a
repeated START. In **Simulate Bench**, a cable to an FPGA board whose module is made from a map says its accesses in the console's lines:
`write duty = 0xa5`, `read count → 0x0123`, when the run stops (after each SPI and I²C cable's transfers). The
**regs-avr** example shows it: its FPGA module, `pwm_top`, instances the slave of the map `pwm_regs.regs.json`
(`duty`, the PWM of LD0, its bits on LD7..LD1; `count`, the milliseconds since `clear`; `clear`, a strobe); the
Arduino writes `clear` once, then every 47 ms or so writes `duty` with a count and reads `count`, its low byte on
D2..D7.

**An interrupt from a Zynq's PL.** On an AXI4-Lite map (a Zynq's), tick **Interrupt** in the editor's Properties and give **Its port**: a 1-bit
output of your module, high while it asks for the program's attention. Write the **Header** again. The program defines `void <name>_irq(void)`,
called while the output is high, and calls `<name>_irq_enable()` once. That function must make your module lower the output, by writing a
register (a strobe, for example), or it is called again and again. **Compile PS Program** adds the rest to the startup code. Simulate
Bench and Try it run it once **PS program simulated as** is Compiled ARM code (the interrupt reaches the program 1 µs late); with Interpreted C
they refuse, and say so. The **irq-zynq** example has all of it. It was not tried on a real board yet.

The editor's **Try it** tries the map with no board and no HDL (a map of the bench too): its panel below the table shows
each register's value, an ro register's as an input to set (its logic's value); choose **Write** or **Read**, a register
and a value, then **Step**: the console says the accesses and the bytes on the bus (`write duty = 0xa5; SPI: MOSI 0x00
0xa5`, `go_wr pulsed` for a strobe), and the module's outputs follow. **Reset** puts every register back to its reset
value.

**Two people on one map.** A pull, *Merge Branch…* and *Merge Contribution…* merge a map by its registers: those each person
added are all kept, and one that both changed asks whose to keep, Mine or Theirs. When both added a register at the
same address, or over each other's bytes, the other person's moves to the next free address, and the console says it:
`rui: 0x10 → 0x14`. Yours never moves. Then write the **Header** again, and correct any program that uses the old address
by its number. When the map has no free address left, nothing is merged and the console says which register does not fit.

## A function of a Zynq's program in its programmable logic

On a Zynq board (Zybo Z7, Arty Z7, PYNQ-Z1, PYNQ-Z2, Cora Z7), a C function of the program its processors run (the PS) can be moved into the
programmable logic (the PL). Silinx HLS makes its hardware, and the program goes on calling it as before.

- **To the PL:** in the program (`zybo/ps/main.c`), right-click the function and choose **Move Function to the PL**. Its C
  goes to a file of its own, `zybo/gcd.c`, which opens. In the program, the function keeps its name and its arguments,
  and its body becomes a generated driver: it writes the arguments to the hardware's registers, starts it, waits and reads the result.
- **Back to the PS:** right-click the driver, or anywhere in `zybo/gcd.c`, and choose **Move Function Back to the PS**.
  The program has the function again, with the changes you made in `zybo/gcd.c`; that file goes to the trash.

**Try it with the crc-zynq example.** Its program prints the CRC-32 of a text, one byte at a time, by the function `crc_byte`.

1. New Project ▸ Multi-device, example **crc-zynq**. **Simulate Bench**: the terminal shows `CRC-32 of 123456789: CBF43926`,
   the published check value of a CRC-32.
2. Open `zybo/ps/main.c`, right-click `crc_byte` and choose **Compare Function in the PS and the PL**: the console gives the
   figures of its nine calls, explained below, and says that the results are the same.
3. Right-click it again and choose **Move Function to the PL**. `zybo/crc_byte.c` opens, and the program has the driver.
4. **Simulate Bench** again: the terminal shows the same line, its CRC now worked out by the hardware.
5. In `zybo/crc_byte.c`, write `#pragma HLS UNROLL` as the first line inside the loop, save, and compare again: a call
   takes 2 cycles, not 11, as its eight steps are done at once. The results are the same.
6. **Implement** the board, or choose **Move Function Back to the PS**: the program has the function again.

Undo undoes either move, and a version of the project is kept before each. **Simulate Bench** runs the program with the
function's hardware, clock by clock, and **Implement** builds the hardware into the bitstream. The MCP's
`move_function` does the same moves.

**What can be moved.** A function whose arguments and result are integers of 8 to 64 bits (or `bool`), passed by value; the
result may be `void`. It may have arrays of its own. The console says why another function stays, and on which line:
it uses a pointer, a global or a `static` variable, a register, floating point or a struct, or it calls another function.
`long`, `size_t`, plain `char` and an `enum` type are refused too, as they are not the same on both sides: write
`int32_t` or `uint8_t`. An `enum`'s constants may be used. One function a device can be in the PL, for now.

**Comparing the two versions.** Right-click the function, its driver or its HLS source and choose **Compare Function in the
PS and the PL**. The function stays where it is. The console shows, for the calls the program itself makes (in its first 20 ms,
at most 1000 calls, or as many as the hardware's simulation does in 5 seconds; the first line says when there were more):

- **in the PS**, the steps a call takes. They are steps of Silinx's C interpreter, not cycles of a Cortex-A9;
- **in the PL**, the clock cycles a call takes, from start to done. The time the driver takes to write and read the registers is not in them;
- **the hardware**, as Silinx HLS reports it: its latency, states, register bits and multiplier blocks. Implement the
  device to see its LUTs, in the Device Utilization Summary;
- whether each call gave the same result in both.

The two counts are not of the same unit, so do not divide one by the other: only a real board says how much faster one is.
Use them to see how each grows with its inputs, and what an edit or a `#pragma` in the HLS source changes. The MCP's `compare_function` does the same.

**What to know:**

- Where C does not define the result, the two sides may differ. A division by zero, or a shift by the type's width or
  more, stops the simulated program with a message; in the PL the function gives some value and the program goes on.
- The hardware is one, with one set of registers. Do not move a function that an interrupt handler also calls: the
  handler's call would overwrite the arguments of the call it interrupted. Silinx does not check this.
- Simulate Bench runs the function itself clock by clock, but not each signal of the AXI bus between the processor and
  it. The bus's handshake is tested in Silinx's own tests of the generated HDL.

## Simulate Bench

In the **Simulation** tab, the Bench's **Simulate Bench** opens the bench's simulation in a tab of its own (a board's
**Simulate Device** runs that board alone, its cables' other ends said open). An FPGA's test benches are under its row, each run
as when the FPGA is alone in a project:

![The Simulation tab of the uart-avr example with a test bench of its FPGA: Simulate Bench, the Arduino's Simulate Device, the FPGA's test bench run, its waveforms](../../images/bench-tests.webp)

![Simulate Bench: the uart-avr example run, each wire's bytes in the link inspector, the Arduino's registers](../../images/bench-simulate.webp)

**Run 100 ms** (or Run, then Pause) runs the whole bench together: the FPGA boards' modules compiled (Yosys) for the
compiled engine at their board's clock, the Arduino's firmware run by avr8js at 16 MHz, everything in a Web Worker,
deterministic. The console says once what the simulation of its devices leaves out (*uno: not simulated: …*), the whole of
it in each device's **Part Info**, its section Simulation; a program that uses something left out (an Arduino's SPI as a
peripheral, a Pico's second core) is warned when it does. A device still starting when the run ends (a Pico's CircuitPython boots in about 270 ms) is said in the
console, with how long to run to see it started. It shows:

- **the link inspector**: each wire of each cable (a UART cable is two: one each way) with its decoded bytes, their text
  and, on each byte, its time;
- **a terminal** for each terminal device: what it received, and a line typed there sent with Enter;
- **Waves**: the whole bench's waves in the waveform viewer, a scope a device and one for the cables. A processor's pins
  are there each once, as they are on the board (what the program drives, else what reaches the pin: a button, a cable,
  the stimulus), its pins on no cable too, those its program drove (an Arduino alone shows its LED's D13). An FPGA device's
  every output is there too, each bit (its LEDs', its display's, not only those its cables read), and a UART cable's bytes
  beside its line (`serial_uno_byte`: each byte from its start bit to its frame's end), all on one time scale. An assembly program's
  named data (`.dseg` labels on an Arduino, `.bss` ones on the PIC24) are there too, under the processor's `vars`; so are
  a MicroPython program's globals (an ESP32's, a Pico's, a Pico 2's, a micro:bit's): those it changes (assigned more than
  once, `count += 1`, a `for`'s variable, declared `global` in a function; a constant such as `led = Pin(2)` is not one),
  each change at the end of the line that made it; a True or False flag 1 bit, an int 32 bits, another value unknown (x).
  A Pico's program runs with Try it's line hooks for it: it starts as late as in Try it (about 70 ms later than with
  none), and its Simulate run takes about four times as long to compute; each turn of its program's loop
  can take some tens of µs more;
- **the registers** of each processor when the run stops (Pause, the end of Run 100 ms, or a breakpoint): an Arduino's
  r0..r31, SREG, SP and PC, a PIC24's W0..W15, SR and PC, in hexadecimal; and as waves over the whole run, under the
  processor's `regs` in the waves' tree (not rows until you add them; PC left out), up to 500 000 changes a processor,
  unknown (x) after that;
- **breakpoints**: in an Arduino's or a PIC24's assembly program, a click left of a line's number sets a breakpoint (a
  red dot; a second click clears it). The run stops before that line's instruction, the console says where and when (a
  click there opens the line), the registers show. Every device of the bench stops with it, and the run that goes on is
  the one with no stop: the other devices' signals change at the same times;
- **triggers**: **Triggers…** in the simulation's bar stops the run on what the devices say to each other, with no
  breakpoint in a program: a pin's or a cable's rising or falling edge, a byte on a UART cable (`0x41`, `65` or `'A'`; empty:
  any), an SPI transfer's MOSI or MISO, an I²C address or data byte. The console says what was seen and when; **Run**
  goes on to the next. They are kept with the project;
- **the debugger**: while a processor is stopped (at a breakpoint, or by **Pause** while it runs), **Step Into** goes to
  the next line (into a routine it calls), **Step Over** to the next line in this routine (a call run through), **Step
  Out** until the routine returns, **Run to Cursor** to the line where the editor's cursor is, **Run** on to the next
  breakpoint. In Try it, on the bench, the steps are on the Try it bar and the panels below it. The **Call stack** shows the routines entered, the innermost first, each at its line and its callers at
  their calls; the **Memory** shows the data memory's rows that hold its named data and its stack's top, in hexadecimal.
  In an Arduino's sketch (.ino, .c, .cpp) the same, by its C lines, once its **Build** has run (the build keeps what the
  debugger needs): breakpoints left of its lines, the steps from line to line, the call stack by its functions, its
  global variables in the memory. A PIC24's or a dsPIC33's C program (.c) the same, once its **Build** by XC16 has run; its global
  variables are waves too, under the processor's `vars`. An STM32's and a Raspberry Pi Pico's C the same, once its
  **Build** has run.
  In an ESP32's MicroPython program (its .py) the same by its Python lines, with no Build: the call stack by its
  functions, its top level named as its file; its **Variables** panel shows its global variables as Python prints them.
  A Zynq's PS program the same, in Simulate Bench, once its Properties' **PS program simulated as** is Compiled ARM code and
  Compile PS Program has built it; interpreted, its C does not stop at breakpoints, and the console says so.
  Compiled, it shows its **Instructions** too: the processor's own, around the one about to run. **Step Instruction** runs one
  of them. In Simulate Bench a click left of an instruction sets a breakpoint there, for that run only: once the program is
  compiled again its instructions may be elsewhere, so the next run starts without it, and the console says so.
  A Pico's MicroPython the same; a run with a breakpoint in its program (or Try it's, which Pause may stop) starts its
  program a little later and each of its lines takes some microseconds more of the Pico's time (a stop none). A
  CircuitPython program (its code.py) the same.
- **Try it's Pause**: in the bench's Try it, **Pause** also stops the processor where its program is and shows the
  same panels in the side panel (**Debugger**: its registers, its call stack, its memory or its variables) with the
  steps; **Run** goes on in real time. Its call stack holds what was called since Pause.

The devices' warnings (an AVR's byte lost, a framing error) are in the console. The AI assistant does the same with the
MCP server's `edit_circuit` and `check_drawing` on the bench and `simulate` (a bench of several devices; its waves written to
`build/<name>.vcd`).

## Try it a routine

In the code editor of an Arduino's or a PIC24's assembly program, **Try it** (its toolbar) opens the green Try it
panel under the code: choose a routine (one of the program's labels), type its input registers (`r24=200 r22=100`, a
PIC24's `W0=5 W1=0x1F`) and **Call**. The routine is called on the emulated processor until it returns, nothing else to
set up, and the panel says what it did: its cycles, the registers and flags it changed, the memory it wrote (by its
label), the pins it changed. The AI assistant does the same with the MCP server's `try_it`.

In an Arduino's sketch (.ino, .c, .cpp), **Try it** offers the file's functions instead (those whose parameters and result
are numbers: char, int, long, their unsigned forms, bool, byte, float): type its arguments (`200, 100`) and **Call**. The
sketch is built with a caller in place of its `setup()` and `loop()` (they are not run) and the function called after the
Arduino core's start: its result, the global variables and the pins it changed, its cycles. A PIC24's or a dsPIC33's C (.c) the same way,
built by XC16 on the local server (a trusted project's), or in the page in the browser edition. An STM32's and a Raspberry
Pi Pico's C (.c) the same way, built by clang; one that does not return is stopped after 5 000 000 cycles, 40 ms of a
Pico's time.

In a Pico's, an ESP32's or a micro:bit's MicroPython (.py), **Try it** offers the file's functions (its `def`s), their arguments typed as
in Python (`3, [1, 2], "abc"`; a parameter's default shown in the box's hint). The file runs on its board alone, as
Simulate runs it, but for what would run the program rather than set it up (its `while` loops, its
`if __name__ == "__main__":`, a call of its own `main()`), then the function is called: its result (as Python prints it)
or the exception it raised, what it printed, the global variables and the pins it changed, its time in µs. One that does
not return is stopped after 50 ms of the board's time.

### Try it a device

**Try it** runs whatever it is started on. A device's Try it, in its row's menu in the Design pane, runs the device on its
board: an FPGA's top module on its board, a microcontroller's program on its board with its bench. Its tab is titled Try
it. An FPGA runs on the model its **Try it Properties…** choose: **Behavioral Model (RTL)** or one its board's toolchain
makes (Post-Synthesis, Post-Translate, Post-Map, Post-Place & Route), made first when it is not made yet, and made again
when the design changed since. A lone device has the same Try it and Try it Properties… in its row's menu, and the toolbar's Try it runs it too. The Processes have no Try it. A program's routine or function is tried in its code editor, by the editor's own **Try it** (above); a
drawing by its editor's.

Every Try it of a device or of the bench checks the design first: it saves what is open, makes the drawings' code, and
runs **Check Syntax** on each FPGA that runs (its errors in the console and the Errors tab, and nothing runs until they
are fixed). A lone FPGA also needs its pins set ("Pins not set" offers **I/O Pin Planning**) and its
constraints made for its board. While Try it is open, saving a change to the design runs it again (the console says
"Try it: the design changed: run again."), keeping its engine and its rate; a model of the flow (Post-Synthesis…) is
not run again: try it again to update it.
The AI assistant does the same with the MCP server's `try_it`: `device` the device on its board, its `controls` (a
switch, a button, a pin) set at their times and what its board shows; `bench` the whole bench.

## Simulate: a stimulus and its assertions

In the **Simulation** tab, **Simulation Properties…** names a **stimulus file** (`<name>.stim.json`): what happens at
given times (a switch, a button or a free header pin set, text typed into a terminal) and what the run must show then,
its `expect` list:

```json
{ "format": "silinx-stimulus", "version": 1,
  "controls": [{ "node": "uno", "control": "D2", "value": 1, "at_ns": 100000 }],
  "expect": [{ "node": "uno", "pin": "D13", "value": 1, "at_ns": 500000 },
             { "terminal": "pc", "text": "Hello", "at_ns": 20000000 }] }
```

Each assertion is checked when the run reaches its time: a pin's level on the board (0, 1 or `"z"`, floating), or the
text a terminal has received by then. A device or a terminal you rename is renamed in the project's stimulus files too. One that holds is a line in the console (`stimulus: expect[0]: uno.D13 is 1 at
500 µs, as expected`); one that does not is an error that says what it was (`… is 0 at 500 µs, not 1`). Simulate Device
and Simulate Bench run them, and so does the AI assistant's `simulate`, the same way: a program is checked as a test
bench checks a design.

## Try it on the bench

**Try it** on the bench (its toolbar's Try it, or Try it in the Bench's menu) runs the whole bench
on the bench's own drawing: its boards, their devices and the chips on it together. The
boards drawn on the bench light their LEDs and digits as the real ones would; click a board's switch or press its button
there. The status line shows the run's time and its load (the devices and the rate it keeps up with), and the console
its messages (Try it: bench) and, once, what its devices' simulation leaves out, as Simulate Bench's. A lone FPGA's bench runs so too: its board on the bench runs the project's
design, wired to the parts around it. A device with no board (None Specified) is its own chip on the bench: its Try it,
from its row in the Design pane or on the bench, runs the chip with the switches, buttons and LEDs New Project wired to
it, each of its pins the port its constraints place there.
A Terminal on the bench shows its last lines on its screen; click the screen to type a line, which Enter sends (Escape
closes it). A circuit that is not the bench runs its own parts only: its boards run on the bench's Try it.

Try it is the only way to run the bench. A device's **Try it** (its row's, in the Design pane)
runs that device alone in the bench's Try it, in a tab of its own (a processor board with its bench), and **Try it
Properties…** (the bench's row) chooses the devices the bench's Try it runs and each FPGA's model:

![The bench's Try it: the uart-avr example's Arduino Uno and Basys2 running on the bench's drawing, cabled by their UART](../../images/bench-try-it.webp)

- each board is drawn as Silinx draws it (an FPGA board, an Arduino, an ESP32 DevKitC…), side by side;
- **Run** runs them all together in real time, and **Pause** stops them; **Rate** runs them slower, or at **Max
  speed** (as fast as your computer goes), and a bench of one FPGA board at its clock's rates too (100 kHz … 1 Hz);
- the side panel has a box for each FPGA board: its model, its **Engine** (Compiled, or Event-driven for debugging:
  the bench runs again on it) and its timing generics, divided on the event-driven engine;
- an FPGA board's rotary encoder turns with ⟲ / ⟳, its **Power** switch turns it off and on (its design starts again),
  and its serial terminal sends the line you type to its RX pin (Enter or **Send**);
- each FPGA board's box has its **Watch** (add a signal of its design: its value after each run), its **Oscilloscope**
  (on either engine: pick a signal for CH1 or CH2, or a Watch row's CH1 / CH2) and, when its design uses an
  XADC, its **Analog inputs (XADC)**; the project keeps its Watch and its scope;
- click a switch or a button on an FPGA board: its module sees it as on the real board;
- an FPGA board's LEDs and displays light as its module drives them; its LCD shows its text, its VGA monitor the picture
  its module scans out, and its serial terminal what its module sends on the board's serial port (choose the baud rate
  there; the monitor and the terminal on the compiled engine);
- an Arduino's pins show their levels (lit high, dark low, hollow floating) and its LED L lights with D13; an ESP32's
  GPIOs too, along its two headers, each with its silkscreen's name (VP, VN, TX, RX, 23…);
- each serial terminal is in the **Terminals** panel: type a line, Enter sends it;
- a terminal's **Real Board…** joins it to a real board's USB serial port through Web Serial (Chrome and Edge; not
  Safari, nor the iPad): an Arduino's, chosen among its board's USB ids, an Explorer 16/32's USB-UART
  (its MCP2221A, not the PKOB4 that programs it), or an FPGA board's, a Blue Pill's or a Black Pill's USB-UART adapter. The port
  opens at the cable's baud and frame; the terminal shows what the board sends, as the simulation shows it, and the line
  typed goes to the board. **Disconnect** gives the terminal back to the emulation. The MCP server's `serial_terminal`
  does the same on the local server, through arduino-cli's monitor: a device of a project you trust, or a port given alone.

The status line shows the time, the bench's devices and how fast they run against real time: *6 devices: emulation at
0.3× real time*. A bench too heavy for the computer is slowed down, never refused; when it stays below half its rate
for 5 seconds the console says so once (in the browser, Silinx on your computer runs it faster).

### One of the devices its real board

A device of the bench can be its real board while the others are simulated: a real Arduino, with the program it has, talks
to an FPGA whose VHDL has not been synthesized yet.

1. Connect the board by USB, its program already in it (Simulate Bench does not program it).
2. Select it on the bench. In its Properties, choose **In Simulate Bench: Real board**.
3. Run **Simulate Bench**. The browser asks for the board's serial port (Chrome and Edge; not Safari, nor the iPad).

The bench then runs in real time, and the console says how far behind the board it was. The board must be on the bench by
one UART cable: its other pins are not connected to the simulation. A project that came from outside asks for no port until
you trust it. An exercise is always graded with every device simulated, a real board's too.

### An ESP32 with its real firmware, in QEMU

An ESP32 DevKitC or an ESP32-C3-DevKitM-1 of the bench can run its real firmware (ESP-IDF's, Arduino's, MicroPython's own)
with no board: Silinx's local server runs it in Espressif's QEMU. You install that QEMU yourself, once, with ESP-IDF's
tool: `idf_tools.py install qemu-xtensa` for the ESP32, `idf_tools.py install qemu-riscv32` for the ESP32-C3. Take the
release 20261109 or a newer one: the ESP32 can crash in an older one. An ESP32-S3 cannot run so yet. Silinx on the Web has no
QEMU, and it does not run on Windows yet.

1. Make one flash image of your firmware, of 2, 4, 8 or 16 MB (`esptool.py merge_bin` with `--fill-flash-size 4MB`), and copy
   it into the project's folder.
2. Select the board on the bench. In its Properties, choose **In Simulate Bench: In QEMU**, and its **Flash image**.
3. In **Simulation Properties…**, give the run time enough for the firmware to boot: a few seconds, not 100 ms.
4. Run **Simulate Bench**.

Only its UART0 reaches the bench, by its one UART cable, its boot messages too: QEMU does not simulate its pins, its sensors
nor its Wi-Fi. What it is sent while it boots is lost. The bench runs in real time, and a project that came from outside runs
no QEMU until you trust it.

## On the real boards

In the **Implementation** tab, each FPGA has the same processes as when it is alone in a project, under its top module's row:
its Design Summary, its pins, Synthesize with its schematics, Check Syntax and C model, Implement Design with its timing, its power
and its implemented design, Generate Programming File. Each works on that device, and the mark after its name is that device's.

![The Implementation tab of the uart-avr example: the bench's Build Plan, Build All and Program All, the Arduino's Build and Program, the FPGA's processes up to its programming file](../../images/bench-implementation.webp)

**Build All** builds every device not up to date and **Program All** programs every device on
its board (the FPGA devices first); an FPGA device's **Configure Target Device** programs that device alone, and a processor device's **Build** and
**Program** (its **View Memory Report** under Build: its flash and RAM, as an FPGA's utilisation) that one. The local server finds each board by its USB id; an Arduino's firmware is loaded by
arduino-cli's upload. Each board is programmed in turn, what its programmer says in the console as it says it, then a
summary, a line a board: programmed (its file, its programmer, its board), failed and why, or not programmed and why.

In the tree, a device's mark says its build's state: ✓ up to date, ! out of date (a source changed since), no mark when it is not
built; its tip says why. **Build Plan** lists them all in the console. The browser edition has the same Build Plan, Build All
and marks: it builds the devices in the page, one after another, and says why for a device it cannot build (a micro:bit on the
Silinx site, an FPGA only ISE or Vivado implements), the others built all the same. With your projects in the browser's
storage, an FPGA's bitstream is lost when the page is reloaded: build it again, or keep the projects in a folder on the disk.

When two boards of the same kind are connected, each device is programmed on its own board, by its serial number, if the
programming tool can choose a board that way. Some cannot: mspdebug and MSP430Flasher (the MSP430 LaunchPads), and
iMPACT, xc3sprog and openFPGALoader with a USB-Blaster (some FPGA boards). They write to the first board they find, so
Silinx refuses to program while several are connected: connect only that device's board, and program them one at a time.

A firmware file that is damaged (a `.hex` or a `.uf2` cut short, for example by a download that stopped) is refused, with
what is missing: build it or download it again.

An Arduino Uno's, Nano's or Pro Mini's firmware can also be loaded from the browser through **Web Serial** (Chrome and Edge; not
Safari, nor the iPad): its `.hex` (or `.elf`) goes through the board's bootloader (STK500, as the Arduino IDE does), then
is read back and compared. The browser edition always does so (its FPGA devices are programmed over WebUSB, in Chrome and
Edge); with the local server, **Program** of an Arduino whose board it does not see offers **Web Serial…** in its
*Choose the Board* window. An Arduino Mega 2560, a Leonardo and a SparkFun Pro Micro have other bootloaders: they are programmed by the local server, through arduino-cli.

An Arduino Pro Mini has no USB: join a USB-serial adapter of its voltage (5 V, or 3.3 V for the Pro Mini 3.3 V) to its serial header, the adapter's DTR to the board's, and choose
the adapter's port. The console reminds you of it before programming. Silinx finds the adapter, never the board on it.

A Raspberry Pi Pico's, a Pico 2's or an ESP32's MicroPython program is written on its board over MicroPython's raw REPL,
as mpremote does it, with nothing to install: its program (its top) as `main.py`, its folder's other `.py` files at
their places, each read back and compared, then the board restarts its program. The local server opens the board's
serial port through arduino-cli; the browser through Web Serial, the same way as an Arduino's. The board must already
run MicroPython (its firmware put on it once, as its maker says).

A Raspberry Pi Pico's or Pico W's program in **C** is not written on the board by Silinx: **Program** builds it if needed and
downloads its `.uf2` (`pico.uf2`), and you copy it, with no tool to install and no board connected until then:

1. Hold the board's **BOOTSEL** button while you plug in its USB cable. A drive named **RPI-RP2** appears.
2. Copy the `.uf2` to it. The drive goes away and the board starts the program.

The program takes the place of the board's MicroPython or CircuitPython, if it has one: to have it back, copy its own `.uf2`
the same way. With the local server the `.uf2` is also in the project, in the folder's `build/` (`pico/build/pico.uf2`).

An Explorer 16/32's PIC24 is programmed through the board's on-board debugger, its PKOB4, by Microchip's MPLAB IPE: the
local server runs its command line, `ipecmd`, which comes with MPLAB X IDE (Silinx does not install it; it finds it on the
PATH, in MPLAB X's folder, or where `config.json`'s `paths.ipecmd` says). Its PKOB4 is picked by its serial number, so
with two Explorers connected each device is programmed on its own board; the `.hex` is written, verified, and the PIC24
then runs it. A browser cannot reach the PKOB4 (its protocol is Microchip's own), so the browser edition, and the local
server without MPLAB IPE, offer the `.hex` to load with MPLAB IPE yourself. **Identify** tells two Explorers apart:
**Show Sign** has the PKOB4 hold the PIC24 in reset a moment and let it go, so its program starts again (its LEDs and LCD
restart); nothing is written.

## Step by step: the uart-avr example

1. New Project ▸ **Multi-device**, Example **Example: uart-avr**, Finish. Its bench opens in its component view: `uno` (an
   Arduino Uno with `uno/hello.asm`, assembled when it first runs) cabled by `serial` to `fpga` (the `uart` module on a
   Basys2). **Components** shows the two boards as they are on the bench; select the cable for its wiring.
2. In the **Simulation** tab, **Simulate Bench**, then **Run 100 ms**. In the link inspector, `serial_uno` (the Arduino's
   TX to the FPGA's RX) shows `Hello from Arduino!` and `serial_fpga` (the FPGA's TX back) the same text: the FPGA echoes each byte.
3. **Waves**: the Arduino's pins (D0 and D1, and D8 to D13, the port B its program writes), the FPGA's rx and tx, and the
   two wires, over the 100 ms.

The firmware's source is `uno/hello.asm`: it sends its greeting, then shows each byte it receives on port B.
