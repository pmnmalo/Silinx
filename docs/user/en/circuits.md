# Circuits on a breadboard

[User's guide](README.md)

![The breadboard-circuit example: 74LS chips wired on a breadboard](../../images/circuit.webp)

A circuit is a drawing of real chips (74xx TTL, 4000 CMOS), switches, buttons, LEDs and displays wired on a
breadboard, as a student builds it on the bench, and simulated live: flip a switch, press a button, and the LEDs show
what the chips do. Resistors, capacitors and potentiometers go on it too, and an oscilloscope shows the waves. Every
detail is in [the reference](circuits-reference.md).

## A first circuit

- **Add Source ▸ Digital Electronic Circuit** makes one, `<name>.circ.json`: a breadboard and its power supply. Its
  **Wizard >** makes a typical setup instead, ready to try: switches and LEDs, a 7-segment display and its decoder,
  a counter with its display and a clock, a 4-bit adder, a gate test bench, a shift register.
- Or start from an example, a new project's Circuit start: **breadboard-circuit** (74LS chips counting a button's presses) or the
  **lock-circuit** example's 74LS175 ([the examples](examples.md)).
- The **Parts** panel holds the library: the breadboards and the supply; switches, buttons, DIP switches, a clock, pull-ups
  and pull-downs; LEDs, 7-segment displays, LED bars; the 74xx and 4000 gates, flip-flops, counters, shift registers,
  decoders, multiplexers, adders and memories; a character LCD, a graphic OLED, sensors, a servo, a keypad, a buzzer;
  the analog parts. A chip placed across the breadboard's channel sits on its holes as on the real one.
- **Wire** draws a wire point by point; it is red to VCC, black to GND and blue otherwise, and its colour can be changed.
  A selected wire's ends and bends can be dragged. **Keep connections** moves the wires with their parts.
- **Several items**: a box dragged on the empty canvas selects every part and wire within it, and Shift (or Ctrl / Cmd) +
  click adds or takes off one; the selection is moved, turned, deleted, copied and pasted together.

## Trying it

**Try it** runs the circuit: a click on a switch flips it, a button is held while the mouse is down, the clock ticks in
real time. Each pin and wire is coloured by its level (0, 1, floating, unknown), the LEDs and displays light, and a logic
probe shows its tip's level. A chip reads its inputs as the real one: a floating 74LS input reads high, a floating 4000
input reads unknown. **Show inside** draws each chip's gates and, on the bench, a board's own chip wired to the board's
LEDs, switches, buttons, display, clock and connectors by the design's constraints (every FPGA board); a double click on
that chip opens I/O Pin Planning, where those wires are changed. A microcontroller board's (the Arduinos, the ESP32s, the Picos, the STM32s, the MSP430s and the Explorer 16/32 first) shows its
microcontroller and the board's own wiring, from each pin to its header's pin, its LED, its reset button, its crystal, its
supply; a double click on it opens the program.

**Check** says in the console what a teacher would point at on the bench: a short circuit, a chip not powered, a
floating input, an open collector output with no pull-up, an LED that can never light, a part that joins nothing (but
an instrument, such as the oscilloscope, may wait on the bench unwired). A click on a message selects the part.

## Analog parts

The Parts panel's **Analog** group adds a resistor, a capacitor, a potentiometer, a light-dependent resistor, a
thermistor, a diode and a voltmeter. A circuit with one of them is solved as voltages and currents where they are, and
as logic levels elsewhere: a chip's output drives its node through its own resistance, an input reads its node's voltage
against its thresholds, an LED lights with its current (more than 30 mA is said: a resistor is missing). A capacitor
charges in time, so a 7414 with a resistor and a capacitor oscillates and a button with an RC is debounced. A
potentiometer, an LDR's light and a thermistor's temperature are turned while trying it. Wired to a board's analog
input (an Arduino's A0, a Pico's GP26, a Basys 3's JXADC…), the net's voltage is what the board's ADC converts.

![An analog circuit tried: an RC oscillator on the oscilloscope, a potentiometer, an LED and a voltmeter](../../images/analog.webp)

The group has instruments too:

- **the oscilloscope**: two channels, its time base and scale, its trigger (AUTO, NORMAL, SINGLE), two cursors, and
  each channel's frequency, period, duty cycle, peak-to-peak and mean;
- **a function generator** (a square wave with its duty cycle, a sine, a triangle) and an **LM393** comparator;
- **the Pmod DA2 and AD1**, a DAC and an ADC on SPI, as the chips work.

With Silinx running locally, the Try it bar's **ngspice** runs the same circuit in ngspice, a second opinion on its
analog side, and says each voltmeter's reading beside Silinx's ([ngspice](circuits-reference.md#ngspice-optional)).

## From the bench to the FPGA

A circuit is a module like every drawing: its switches and buttons are its inputs, its LEDs and segments its outputs,
and its VHDL or Verilog, each chip an entity of its own, is made from it. On the bench it has no HDL file and no HDL
test bench: Try it runs it, and its HDL is made in memory where Check Syntax or another circuit's chip reads it.

A circuit belongs on the bench or in the Library, never inside an FPGA's design: Add Source does not
offer *Digital Electronic Circuit* on an FPGA, and moving or importing one into it is refused. A project made before
with a circuit in an FPGA's folder opens with a warning: move it to the bench with its row's **Move to ▸ Bench**
([a circuit and the FPGA](circuits-reference.md#a-circuit-and-the-fpga)).

A virtual chip on the bench (a chip of one of the project's own modules: a state diagram's, a truth table's, a module of yours) can be moved
into a device with **Implement in…** in its side panel: its wires to the board's pins become the device's constraints
([Implement in…](circuits-reference.md#implement-in)). A circuit can hold other circuits as chips, to any depth.

## KiCad

A project's own parts can be KiCad's: the symbol libraries of its `parts/` folder behave as the library's chip of the
same number, or as a module of the project. **Browse KiCad Libraries…** finds parts in KiCad's libraries, and the
library's chips can be exported to KiCad ([KiCad parts](circuits-reference.md#kicad-parts)).

## Parts of your own

A part the library lacks, with its own behaviour, is a **part package**: a small file of data
(`<id>.silinx-part.json`), never code, that Silinx checks before it uses anything of it. It says the part's name and
number, its footprint (a DIP, `DIP-8_W7.62mm`, or a 2.54 mm pin header, `PinHeader_1x04_P2.54mm`), its pins (at
most 64, each `in`, `out`, `inout`, `vcc`, `gnd`, `passive` or `nc`), optionally a drawing of its body (an SVG of
shapes only) and its source, author and licence, and its behaviour:

- **drawn only:** placed and wired, its pins driving nothing;
- **a truth table:** a chip (a DIP with one `vcc` and one `gnd` pin, its `family` `ttl` or `cmos`), its outputs after
  its `delay` (ns) for every combination of its inputs (`-` in a row for either level, at most 10 inputs). It is
  simulated in Try it and Simulate, and the circuit's VHDL and Verilog instantiate an entity written from its table;
- **a state machine** (`"kind": "fsm"`): a chip too, its `clock` and `reset` pins named, its `states` (each one's
  outputs), its `transitions` (from, to, a condition on its input pins: `T & !STOP`) and its `initial` state.
  Silinx's FSM generator writes its VHDL and Verilog, as for a state diagram;
- **a module of HDL** (`"kind": "hdl"`): a chip whose `source` is a VHDL entity or a Verilog module (`language`,
  `module`), its ports its pins' names in lower case, one bit each. It runs in Silinx's own HDL simulator in Try it,
  and the circuit's VHDL or Verilog holds it (translated into the other language when needed). It reads nothing but
  its ports: no system task but `$signed`, `$unsigned`, `$clog2` and `$bits`, no directive but `` `timescale ``, no
  file, no library but `ieee`. Before it is used, it is compiled and run through every combination of its inputs,
  each step within a budget (50 ms, 100 000 events): one that does not compile, fit its pins or settle is refused,
  with the reason.

```json
{
  "format": "silinx-part",
  "version": 1,
  "id": "maj3",
  "name": "Majority of three",
  "number": "MAJ3",
  "footprint": "DIP-8_W7.62mm",
  "family": "ttl",
  "pins": [
    { "n": 1, "name": "A", "dir": "in" },
    { "n": 2, "name": "B", "dir": "in" },
    { "n": 3, "name": "C", "dir": "in" },
    { "n": 4, "name": "GND", "dir": "gnd" },
    { "n": 5, "name": "Y", "dir": "out" },
    { "n": 8, "name": "VCC", "dir": "vcc" }
  ],
  "behaviour": {
    "kind": "table",
    "delay": 20,
    "inputs": ["A", "B", "C"],
    "outputs": ["Y"],
    "rows": [
      ["11-", "1"],
      ["1-1", "1"],
      ["-11", "1"],
      ["00-", "0"],
      ["0-0", "0"],
      ["-00", "0"]
    ]
  }
}
```

A package may add **interactive bits** (`"bits"`), at most 16, each at its place on the body (`"at"`: steps of the
grid from pin 1), bound to its pins with no code: an **LED** (`led`: its anode and cathode pins, its colour), a
**seven-segment display** (`seg7`: its segments' pins a to g, a dot, its common pin, cathode or anode), a **switch** and
a **button** (`switch`, `button`: the pin they drive, one of a part drawn only's outputs: 1 while on or pressed), a
**text display** (`text`: one to three pins, and a text of at most 16 characters for each combination of their levels,
`"texts": { "0": "CLOSED", "1": "OPEN" }`, the first pin first; `?` while one of them is unknown), a **potentiometer** (`pot`: its two ends' pins, its wiper's and
its resistance, 100 Ω to 1 MΩ: an analog input, solved as the library's potentiometer, its position from 0 to 100 %
set by its − and + in Try it and by `try_it`), a **serial display** (`serial`: the input pin it reads as a
UART's, 8N1 at its baud rate, 1200 to 115200, and its size, one or two lines of 8 to 20 characters: what it receives
shown as a small terminal, a line feed a new line, a carriage return the line's start, a form feed a clear screen; from
an Arduino's TX on a bench of several devices, or from `try_it`'s steps a bit at a time, and in its result). They
are the library's own kinds of parts: clicked in Try it, lit by their pins, and the circuit's
inputs and outputs in its HDL (`<label>_<bit>`). A package may also say the **tests** it passes (`"tests"`: at most 256
steps, each setting inputs and bits, `"set"`, then checking outputs, `"expect"`): they run when it is imported and when
the project's parts are read, a step that fails a warning, and its Part info says how many pass.

A project's packages are in its `parts/` folder (`parts/maj3.silinx-part.json`), beside its KiCad parts, and in the
Parts panel's **Project parts**: **Import Part…** copies a package into the project or into your library, **New
Part…** makes one (its id asked: an AND of two to start from) and opens it in the **Part editor**, and a part's **⋮**
menu has **Edit Part…**, **Export Part…**, **Copy Part Link**, **Save to Your Library** and **Remove…**. A part's link
(`#part=…`, its package in the address, as a design's link) opens Silinx on it: the part is shown, and added to your
library or the open project if you choose so. **Parts Catalogue…** lists Silinx's online catalogue of parts
([pmnmalo/silinx-parts](https://github.com/pmnmalo/silinx-parts), where anyone may propose one): search it, pick a part
to see its info, then **Add to Project** or **Save to Your Library**. The catalogue is pinned by each Silinx release, and
each part's file is checked against its index before it is read as any package. The Part editor (a package's file
opened, or Edit Part…) draws its footprint and its pins: a click on a pin selects it, its name and direction in the
Properties panel, with the part's identity (name, number, footprint, family, where it comes from) and its behaviour
(drawn only, or a truth table whose rows are edited, its columns following the pins). **Check** says in the console
what the part lacks; a part is saved only when it passes, as an import checks it. Its toolbar's bit tools (LED,
Display, Slide switch, Button, Text, Potentiometer) place a bit with a click on the part, dragged then to its place, its
fields (its name, its pins, its colour, its texts, its resistance) in the Properties panel; its **Tests** section lists
the steps (`A=1 B=0` set, then expected) with what each got, ✓ or ✗ (the step's outcome in its tip). Its behaviour
may also be a **state machine** (its clock and reset pins, encoding, initial state; its states, each its outputs; its
transitions, each its condition on the input pins) or a **module of HDL** (Verilog or VHDL, its source), each made of
the part's pins to start from and checked as an import checks it (compiled, its ports, run within its budget). **⋮ ▸
Import Drawing…** gives its body an SVG of shapes (rebuilt by the reader; one with a script, a link or text refused).
**Try it** runs the part alone: a click on an input pin changes its level, its outputs show theirs. An AI assistant checks and tries a part the same way (the MCP's `check_drawing` and `try_it` on its file). **⋮ ▸ Edit as
JSON…** edits its text. **Your library** keeps parts outside the projects,
for any of them: in the page, this browser's storage; for an AI assistant, the configuration folder
(`~/.silinx/parts/`). A click on one of its parts copies it into the project and places it, so the project stays
whole. A part's info says how it behaves, its package and its file's SHA-256. A package that does
not pass the check is refused with its reason, and one changed outside Silinx is left out, its reason in the console.
How Silinx keeps a part from outside safe: [SECURITY.md](../../../SECURITY.md#a-part-from-outside-6394).

## For an AI assistant

The MCP server's `circuit_parts`, `edit_circuit` (parts placed, wired, set), `try_it` (a circuit stepped: its
switches, its LEDs, each voltmeter and oscilloscope) and `check_drawing` do the same; `import_part`, `export_part`, `part_libraries` (`user: true`: your library; `packages: true`: the parts catalogue), `new_part`
and `edit_part` import, export, make, change and remove part packages (a part's link too: `export_part` with `link`,
`import_part` with `link`; a catalogue's part: `import_part` with `catalogue_part`)
([Silinx for an AI assistant](ai-mcp.md)).
