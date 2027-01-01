# Circuits on a breadboard: the reference

[User's guide](README.md) · [Circuits, the guide](circuits.md)

![The breadboard-circuit example: 74LS chips wired on a breadboard](../../images/circuit.webp)

A circuit is a drawing of real integrated circuits (74xx TTL, 4000 CMOS), switches, buttons, LEDs and displays, wired
on breadboards or without one, as a student builds it on the bench, and simulated live: a click on a switch, and the
LEDs show what the chips do. A circuit of chips alone is **digital**: a wire carries a logic level, and the power
supply is a pair of logic levels (VCC is 1, GND is 0); its analog parts (resistors, capacitors, potentiometers, sensors,
the oscilloscope) are solved as voltages and currents, met by the logic at the chips' pins
([Analog parts](#analog-parts-and-the-analogdigital-boundary)). Wokwi, Tinkercad
Circuits and Java Breadboard inspired it; its look, its parts' drawings and its format are Silinx's own.

The umbrella issue is #3897; each phase has an issue of its own (#3898 to #3902).

## The document

- A circuit is one file, `<name>.circ.json`: the bench's (the project's own bench, or a sub-circuit of it), the
  Library's, never an FPGA's (a project with no device: its circuits the bench's own modules) (#8042, [A circuit and the FPGA](#a-circuit-and-the-fpga)). Add Source ▸ **Digital Electronic Circuit** (second in its list, #4061) makes one: a half breadboard and its
  power supply, on its top rails, the top rails joined to the bottom ones (+ to +, − to −, #4929), or, by its **Wizard >** (the Digital Electronic Circuit Wizard, `core/circuit-templates.js`), a typical
  setup: N breadboards (half or full) and a supply, their rails joined; a breadboard with N switches (`sw[k]`) and M
  LEDs (`led[k]`) (no empty one, #4161: Add Source itself makes a breadboard and its supply); or, on a full
  breadboard, chips already placed, powered and wired, ready to try (#4164, `core/circuit-assemblies.js`): a 7-segment
  display (a 7447 or a 7448), a counter with display (a 7490 or a 74161, a clock of 1 to 50 Hz, a button `rst`), a
  4-bit adder (a 7483 or a 74283), a gate test bench (7400, 7402, 7404, 7408, 7432, 7486), a comparator (7485), a
  decoder or multiplexer (74138, 74151), a shift register (74164, 74194: buttons `clk` and `clr`, a switch `din`) and
  flip-flops (7474); on a bench with no device a circuit can be the project's top module, kept in the bench's `module`
  (#7925: Set as Top Module).
- **It is a module**, as every Silinx drawing: its **logic switches** and **buttons** are its inputs, its **LEDs**,
  each **7-segment display**'s segment and each **LED bar**'s light its outputs, named by their labels. A circuit of the
  bench has no HDL file and no target language (#8219, `core/bench-hdl.js`): it runs by its own engine, its HDL made in
  memory where a flow reads it (`core/drawn-sources.js`); a Library circuit has its HDL file, generated from it
  ([The generated HDL](#the-generated-hdl)). The Design pane shows
  its row as every drawing's: `[Circuit]` first (it opens the drawing), then `[Schematic]` (#4069, as a Boolean
  algebra's: a read-only schematic generated from the circuit, its HDL in its logic form, the gate ICs' gates as gates,
  the other ICs as blocks, following the circuit; `core/circuit-sch.js`, the MCP's `related_view` schematic),
  and, for a Library circuit only, its HDL's `[VHDL-93]` (or `[VHDL-2008]`) / `[Verilog]` last; a circuit of the bench
  has no language badge (#8219).
- **The canvas** is a grid of 0.1 inch steps (the breadboard's pitch): every pin, hole and wire end is on a grid point.
  A part is placed on a breadboard or anywhere beside it; nothing needs a breadboard. A part picked in the Parts panel is
  drawn grey under the pointer until the click that places it, and that preview is gone once it is placed or another tool
  is picked; a wire being drawn, or a cable's first end, goes the same way when the tool is changed (#9081).
- **Connectivity is geometric**, as on the bench: a pin that lands on a breadboard's hole is in that hole; a wire's end
  joins the hole, the pin or the other wires' ends on its point. Two wires that cross without an end in common are not
  joined.
- **Moving and turning** (#4059, #4065): a breadboard moved or turned carries the parts plugged into it (a pin in one of
  its holes) and the wires between them; with **Keep connections** (the toolbar's, as the schematic's: remembered, on by
  default) the ends of the other wires on the moved pins and holes follow them, not ticked they stay where they are. Every
  part turns a quarter clockwise (R, Ctrl+R, the toolbar's Rotate) or anticlockwise (Shift+R), a breadboard and a board too,
  drawn turned whole with its labels upright (#4114). **Mirrored** (#8554, as the schematic's symbols): a part is flipped
  horizontally (Ctrl+M, the toolbar's Mirror Horizontal) or vertically (Mirror Vertical) about its pin 1, its drawing, its
  pins and the wires' ends on them with it (Keep connections), its texts kept readable; a board, a shield, a breadboard and
  a bench's instrument turn but are never mirrored, as on a real bench (a board flipped over would lie on its parts): their
  mirror buttons are disabled, their menu has none, and a mirror asked of them (a selection holding one too) is refused,
  said in the console. The part's menu has Rotate, Rotate Left, Mirror Horizontal and Mirror Vertical; its Properties its
  Rotation (0°, 90°, 180°, 270°) and Mirrored, each changed as those commands do. One Undo each. **Cut, Copy and Paste** (#4066) copy the
  selected part (a breadboard with the parts on it and the wires between them), pasted 2 steps right and down, new ids
  given, a label another part has left out. On the bench, a **board pasted** is a device of its own (#11299): its name the
  original's with the next number (`basys2_2`), its folder with its own copies of the original's sources, constraints and
  program, so that a change in one is not the other's; the Library's modules stay shared, and what was built is built again. The console names
  the files copied, and one Undo takes them away with the board.
- **A selection of several items** (#7518, as the schematic's): with the Select tool a box dragged on the empty canvas
  selects every part and wire all within it (the view panned by Space, the middle button, two fingers or the trackpad);
  Shift, Ctrl or Cmd + click adds or takes off one item, a click on one of them selects it alone. Dragged by any of its
  items, it moves together: the wires between its parts and the selected ones whole, a wire to a part not moved following
  its end (Keep connections). Delete, R and Shift+R (a quarter about its first part's pin 1), Ctrl+M and Mirror Vertical
  (about the same pin, #8554), Cut, Copy and Paste act on all of it,
  one Undo each; the Properties say how many items are selected. The MCP's `edit_circuit` does the same with `ids`
  (`move { ids, by: [dx, dy] }`, `rotate`, `mirror`, `copy`, `delete { ids }`).
- **Templates…** (#7056, the toolbar's): a typical setup inserted into the circuit or the bench, below what it holds,
  each part a new id, undone as one edit: a breadboard and its supply with its rails joined (1 to 4 boards, half or
  full), switches and LEDs, or an assembly of ICs wired to its switches, LEDs and display (a 7-segment display, a counter,
  an adder, a gate test bench, a comparator, a decoder or multiplexer, a shift register, flip-flops), each with its
  parameters: the Digital Electronic Circuit Wizard's list (`core/circuit-templates.js` CIRCUIT_TEMPLATES, where a new
  one is added for both). A part the circuit cannot hold (a board, a shield or an instrument off the bench, #6809) is
  refused as a paste is. The MCP's `edit_circuit` does it with the operation `template { template, params }`.
- **Show inside** (#4060, the toolbar's, remembered): each breadboard's strips drawn under its holes (each column's a–e
  and f–j, each power rail), each gate IC's gates in its body (IEC boxes, &, ≥1, =1, 1, a bubble on an inverting one)
  joined to its pins, so that a circuit is easier to wire. An IC with no gates (#4508, `core/circuit-inside-blocks.js`)
  as its datasheet's connection diagram too: a dual or quad flip-flop, latch or decoder a box a unit beside its pins (the
  7474's two D flip-flops), another IC one box over its body; each pin's line into its box, its name inside (IEC: 1D, C1,
  S, R, and the box's qualifier CTR, SRG, RG, X/Y, MUX, Σ, COMP), a clock's ▷, a bubble on an active-low input. The
  latches whose units share an enable (#4934, `core/circuit-inside-drawn.js`: the 7475, 7477, 74375) as their datasheets
  draw them: a box a latch (D, G, Q, Q̅), each pair's enable a line between the two boxes, a dot, into both. A
  KiCad part that behaves as a library IC is drawn as it. A 4023, 4025, 4073 or 4075
  (#4505), whose first gate takes 1C from the upper row past its output 1Y, has that gate in the body's middle and 1C's
  line over it, crossing 1Y's once as the circuit's wires cross (Wire crossings: a hop-over or plain, never a dot); the
  ICs with a crossing inside are listed by name (`CROSSING_ICS`, `core/circuit-inside-cross.js`). A three-state IC
  (#4505, `core/circuit-inside-tri.js`): a buffer whose input and output are on one row flat beside them (the 74125's,
  74367's), one across the body standing between its rows (the 74244's, a transceiver's two directions side by side);
  each enable's bus into its buffers' sides, a bubble where it is active low, a dot where a line branches (one pin's T),
  its crossings of the data lines as the wires cross, never a dot; enables combined by a gate as the datasheet draws
  it (the 74365's and 74540's G1̅ and G2̅ by a NOR, the 74245's DIR and OE̅ by an AND and a NOR), its output the bus. An
  AND-OR-INVERT (7451, 74LS54, 7455, #4498) as its datasheet draws it: each term's AND beside its pins, turned toward
  the body's middle, feeding the NOR that faces its output pin.
  A board on the bench (#8225, `web/js/circuit-draw-board-chip.js`, `core/board-chip-wiring.js`, `core/board-chip-route.js`;
  the boards drawn so `BOARD_CHIP`'s, a family's file each, `core/board-chip-<family>.js`, the others as before: the
  Spartan-3E boards, the Basys2, the Nexys2, the Spartan-3E Starter Kit and the Papilio One, `core/board-chip-s3.js`;
  the Spartan-6 boards, the Nexys3, the Atlys, the Mimas V2, the Cmod S6 and the EDGE Spartan 6, `core/board-chip-s6.js`;
  the iCE40 boards, the iCEBreaker, the UPduino and the iCEstick (#8365), `core/board-chip-ice40.js`; the ECP5 boards, the ULX3S, the
  OrangeCrab and the Colorlight i5, `core/board-chip-ecp5.js`; the Gowin boards, the Tang Nano 9K, 20K, 4K and 1K and the
  Tang Primer 20K and 25K Docks, `core/board-chip-gowin.js`; the 7-series boards, the Basys 3, the Nexys A7, the Arty A7,
  the Cmod A7, the Arty S7, the Zybo Z7, the Arty Z7, the PYNQ-Z1, the PYNQ-Z2, the Cora Z7, the Boolean and the Urbana, `core/board-chip-xc7.js`; the others, the
  Spartan-3 Starter Board, the Spartan-3A Starter Kit, the Elbert V2, the STEP MXO2, the MachXO3LF Starter Kit, the
  CrossLink-NX Evaluation Board, the Certus-NX Versa and the GateMate evaluation board, `core/board-chip-other.js`; the Terasic boards, the DE10-Lite, the DE0-CV, the DE0-Nano, the
  DE1-SoC, the DE10-Nano and the DE2-115, `core/board-chip-intel.js`; a board's -vga variant by its drawing's) shows its own chip: its FPGA (the
  project's device, a Basys2-100's XC3S100E) in its real package over the drawing's chip, at the board's scale (the
  Basys2's CP132: its 14 × 14 balls, those a port is on lit, its marking and its reference IC3 above it); a connection
  point on each of the board's I/O, filled where a port of the design is, hollow where none is: each LED's and switch's
  beside it, each button's on its top, the display's segment lines CA–DP on its left edge and each digit's anode on its
  top, MCLK at its clock jumper, UCLK at its socket, the VGA connector's and the PS/2 connector's pins on their edges, a
  connector's pin (a Pmod's) on its pad (the Nexys2's alike, its clocks at its oscillator and its socket IC12; the
  Starter Kit's VGA, PS/2 and RS-232 connectors' pins on their bodies, its LCD's RS, R/W, E and DB4–DB7 on its top edge,
  its knob's A, B and push, its StrataFlash's chip enable, its three clocks; the Papilio One's clock at its oscillator,
  its USB serial chip's RX and TX, its wings' pins on their pads; the Nexys3's VHDC and the Atlys's VHDCI connectors' pins
  down their edges, the Atlys's display on its VHDCI module, the Mimas V2's headers P6–P9 on their pads, the EDGE Spartan
  6's LCD header, ADC, DAC, buzzer, Wi-Fi and Bluetooth modules; a button enclosed by others reached through the gaps
  between them, as the iCEBreaker's middle LEDs of its cross; a row of LEDs and of switches under a cross of buttons or
  displays reached down a channel between them, each on a lane of its own, those right of it and those left of it the
  farthest first (the Basys 3's, the Nexys A7's, the Boolean's, the Urbana's); a board with no oscillator drawn its clock's
  point by its chip (the Arty's, the Zybo's, the Boolean's, the Urbana's); the Arduino shield's pins on their header's pads
  (the Arty A7's, the Arty Z7's, the PYNQ boards', the Cora Z7's), the PYNQ-Z2's Raspberry Pi header's on its pins, the Cmod A7's Pmod on its pads; the Spartan-3A Starter Kit's knob on its top, its LCD's
  pins on its header's pads, its FX2 connector's on its pads; the MachXO boards' and the GateMate's onboard LEDs, keys and
  switches by their own points, the GateMate's banks' pins on their connectors' pads; the Terasic boards' HEX displays' segments, wired one by one, on each
  digit's top edge, from lanes of their own over the displays, their VGA connectors' pins on their bodies' edges, the
  DE2-115's LCD's pins on its header's pads, its RS-232 and PS/2 connectors' and its SMA clocks', the DE0-Nano's LEDs reached
  from the chip's top down a channel left of it; a part the drawing names by its pin (the iCEBreaker's
  LEDG_N and LEDR_N, the UPduino's and the OrangeCrab's RGB LEDs, the Colorlight i5's D2, the Tang boards' LEDs, keys and DIP switch; the OrangeCrab's reset at J2's
  RST pad) by that pin's resource; a QFP's leads on its body's edges; every I/O a point,
  `test/board-chip-wiring.test.js` checks it); and a wire from each pin a port is on to its point, by the device's constraints
  as I/O Pin Planning sets them: horizontal and vertical lines out of the chip's side toward the point, in lanes (the
  nearest points the innermost), an input's cyan, an output's orange, a connector's pin's green, each with its tip
  (`led<0>: M5 → LED0`). The wires are read only: none is the circuit's, none is selected, moved or deleted; they change
  in I/O Pin Planning alone, and the drawing follows its constraints file when it changes (saved, or changed on disk). A
  double click on the chip opens its device's I/O Pin Planning on the Design page (that FPGA device's), in a read-only editor and in Try it too. The MCP's `check_drawing` of a bench with `inside` says
  it, a line a board after the signals' (`Inside basys2 (Digilent Basys2): XC3S250E CP132, its pins wired to the board's
  I/O: B8 → MCLK (clk), …; 35 of the board's I/O with no port`), and gives each board's chip, I/O and wires in its data
  (`inside`).
  A microcontroller board on the bench (#8225, `core/board-chip-mcu.js`, `web/js/circuit-draw-mcu-chip.js`; every one but the
  PICDEM 2 Plus, the PICDEM 4 and the BBC micro:bit v2: `MCU_CHIP`'s) shows its microcontroller in its real package over the drawing's chip (the
  Uno's ATmega328P PDIP-28, its pin 1 at its bottom row's left; the Nano's TQFP-32, its four sides from pin 1 counter-
  clockwise; the Pro Mini's, turned 45 degrees as on the board, as the Pro Micro's ATmega32U4, a QFN-44; the Mega's ATmega2560 TQFP-100, its wires to D22…D53 between the double header's pads; the Leonardo's ATmega32U4 a TQFP-44), and the board's fixed wiring: a wire from each pin to each header pin and part the board ties it to (PD0 to
  D0 and, on the Uno, its USB serial chip 16U2; PB5 to D13 and the LED L; PC6 to RESET and the reset button; PB6 and PB7
  to the crystal, its point by the chip where the drawing has none; PC4 and PC5 to A4, A5 and, on the Uno, SDA and SCL; the
  supply to 5V and GND), each pin's wire out of the chip by its pin's side and never across it, horizontal and vertical,
  a header pin's green, the supply's red, the LED's orange, an input's cyan, each with its tip (`PB5 → D13`); the Uno's
  rows reached down channels each side of the chip (D0–D8 right of it, A0–A5 left of it). An ESP32 board's chip is its
  module (the ESP32-WROOM-32, the ESP32-C3-MINI-1, the ESP32-S3-WROOM-1: its shield hides the ESP32), its pads numbered
  as Espressif's datasheets, turned as the board has it (its antenna on the left: the datasheet's left side along its
  bottom), its middle's ground pads not drawn; its wiring each pad to its header's pin (IO4 to GPIO4, RXD0 to the board's
  RX; the XIAOs' are their bare chips, under their shields; the ESP32-C3 SuperMini's its bare ESP32-C3FN4, with its crystal and its LED; the Arduino Nano ESP32's its NORA-W106 module, with its flash, its crystal and its LEDs; the D1 mini's its bare ESP8266EX, with its flash, its crystal and its CH340C; the NodeMCU's its ESP-12E module; the Nano 33 BLE Rev2's its NINA-B306), EN to the reset button, the boot pin (IO0, the C3's IO9) to BOOT, UART0 to the USB serial chip, the RGB LED (the
  C3's IO8, the S3's IO38), the S3's IO19 and IO20 to its USB socket, 3V3 to the regulator; its wires close to the
  headers sharing lanes where their runs do not overlap. A pin's point among a header's pins of its name (a GND's) is the
  nearest beyond its side of the chip; a point behind the chip is reached round its nearer end. A Pico's RP2040 is its
  QFN-56 (its exposed pad, its ground, not drawn): each GPIO to its header pin, RUN, ADC_VREF, 3V3 (its I/O's and its regulator's input, VREG_VIN), the crystal, the flash
  on its QSPI pins and BOOTSEL on QSPI_SS, the USB socket, the SWD pads; a Pico's GP25 to its LED, GP24 and GP29 to its
  VBUS and VSYS senses, GP23 to its regulator; a Pico W's GP23, GP24, GP25 and GP29 to its wireless chip CYW43439. A Pico
  2's (and a Pico 2 W's) RP2350A is its QFN-60, its pins as Raspberry Pi's RP2350 datasheet numbers them, wired as the
  Pico's (the Pico W's): its SWD pin SWDIO, its regulator's input, its OTP's and its flash's supplies the 3V3's, GP23 to its
  RT6154; its core's supply (DVDD) and its regulator's inductor and feedback the chip's own, not drawn. An
  STM32 board's STM32 is its LQFP (the Nucleos' STM32F401RE's and STM32F446RE's 64 pins, the Blue Pill's STM32F103C8's 48; the Black Pill's STM32F411CE its
  UFQFPN, 48), its pins as ST's
  datasheets number them: each port pin to its header pin (the Nucleo's morpho connectors, which carry every one; its
  Arduino headers not wired again), its supply and reset to theirs; the Nucleo's LD2 (PA5), B1 (PC13), B2 (its reset), its
  crystal X2 (PC14, PC15), its ST-LINK's virtual COM port (PA2, PA3) and SWD (PA13, PA14) (PA2 or PA3 wired on CN10: a
  warning, once a pin, as on the board as shipped they reach only the ST-LINK: SB62 and SB63 are to be closed, SB13 and SB14
  opened, #9774); the Blue Pill's PC13 LED, its
  reset button, its 8 MHz crystal (PD0, PD1), its BOOT0 and BOOT1 (PB2) jumpers, its SWD header, its USB socket (PA11,
  PA12); the Black Pill's C13 LED, its NRST, BOOT0 and KEY (PA0) buttons, its 25 MHz crystal (PH0, PH1), its SWD header, its
  USB-C socket (PA11, PA12). A LaunchPad's MSP430 (the G2ET's MSP430G2553 in its DIP-20 socket, the FR2433's MSP430FR2433 in its VQFN-24),
  its pins as TI's datasheets number them: each port pin to its header pin, its supply to 3V3 and GND; its LEDs' jumpers
  (the G2ET's D1, D2 and RGB D3, the FR2433's LED1 and LED2), its buttons (S1; the FR2433's S2), its 32 kHz crystal, the
  reset button and the eZ-FET's J101 (the back-channel UART, Spy-Bi-Wire on RST and TEST). The Explorer 16/32's PIM's
  PIC24FJ1024GB610, its TQFP-100 as Microchip's datasheet numbers its pins: each device pin to the I/O pin access headers'
  pins the PIM puts it on, MCLR on its pin 13 and the MCLR button, its supplies to VDD_PIM and GND; the LEDs D3-D10, the
  buttons S3-S6, R6, the TC1047A, the MCP2221A's UART, the crystal Y3, the 25LC256 and its CS jumper J27, the LCD (the
  mikroBUS sockets, the Pmod footprints and the USB jumpers not wired). The wires are the board's: drawn
  whatever the program does, none selected, moved or deleted. A double click on the chip opens the program (its device's:
  the sketch, `core/device-try.js`). The MCP's `check_drawing` with `inside` says it, a line a board (`Inside uno (Arduino
  Uno): ATMEGA328P PDIP28, its pins wired by the board: PC6 → RESET, RESET button; PD0 → D0, 16U2 TX; …`), and gives each
  board's chip, pins and wires in its data.
- **An FPGA board's own I/O are pins** (#8931, the maintainer's rule, 2026-12-18; `core/circuit-boards.js` `ioPins`): each
  I/O that Show inside gives a point (its LEDs, switches, buttons, its display's segment lines and anodes, its clocks, its
  VGA's, PS/2's and serial port's pins: a resource's pin of its description that no connector's pin is) is a pin of the
  board's part, always drawn, Show inside on or off: exactly on its part's own pin (#9079, the maintainer's rule,
  2026-12-19), its point on the board (Show inside's gold point: an LED's, a switch's and a button's lead, a display's
  segment line and anode, a connector's pin, the oscillator's socket, the clock jumper), off the grid (to a hundredth of its
  step), with no second pin and no lead; drawn smaller where its part's pins are closer than a pin (an RGB LED's three
  legs on the Cmod A7, the STEP-MXO2, the OrangeCrab), each still its own; its tip the part's pin's (`F1 pin 41 (LED0)`),
  named as Show inside names it (LED0, SW3, BTN0, MCLK, SEG0, AN3, VGA_HSYNC), numbered after the board's connectors'
  pins. A wire's end is on it, off the grid too: the editor puts a wire's end on such a pin within half a step of the
  pointer (drawing a wire, dragging its end), `edit_circuit` by its name (`F1.LED0`) or its point; an orthogonal wire goes
  from the grid point nearest it. A saved circuit's wire on such a pin before #9079 ends on the grid point the pin was on
  then (the nearest one no other pin of the board took): reading the circuit moves that end onto the pin, unless another
  pin is on that point, and its route is drawn again. The points are the drawings' own, coded into `BOARD_IO`
  (`core/board-io-table.js`, loaded after the page's start-up, #8992) by `node scripts/board-io-points.mjs`
  (`test/board-io-pins.test.js` checks they are the drawings'). A wire ends on such a pin as on
  a connector's: an oscilloscope, a logic probe, an LED or any part on LED0 sees the design's `led<0>`; a net of
  instruments alone on an output reads it. A pin on a design's input is driven by the board's own control, as on the real
  board (#8971, the maintainer's decision, 2026-12-19): trying the bench, a probe or a scope on BTN0 or SW0 reads the
  level the board gives the design's input as its button or switch is clicked on its drawing (an active-low button's 1
  released), and one on MCLK its oscillator's ticks at the board's frequency (a 50 MHz clock on the circuit slows the run
  as a 50 MHz clock part does); an LED on it lights by it. Such a pin is on the board:
  never in a breadboard's hole under it (a module board on a breadboard, the Cmod A7's LEDs). Check (and Check Bench)
  says a design's output, or a board's own input pin (its control drives it), on a net that a part's output, the supply or
  another of them drives, with the nets' own messages (`Short circuit: fpga LED1 and S2 out drive one net (a short whenever
  they differ)`, `Short circuit: fpga LED1 drives the supply's − rail`, `Short circuit: fpga BTN0 and S1 out drive one net (a
  short whenever they differ)`, `fpga` the board's name), and Try it refuses to run it: a part never drives a board's own input, its control does.
  Show inside still draws the chip, its
  pins and the constraints' wires to each I/O's point. A microcontroller board's pins are its headers' already: it has no
  such pins. Trying the bench, a click on a control goes through its I/O's pin and lead to the control. The MCP's
  `edit_circuit` wires to them by name (`F1.LED0`), `circuit_parts` lists them.
- **How the wires are drawn** (#4064, #4080, the ⋮ menu, as the schematic's, `core/wire-style.js`): **Wires**, Direct (a
  straight line from point to point, the circuit's default), Orthogonal (horizontal and vertical segments) or Curved (a
  smooth curve through its bends, as a jumper wire), the circuit's `wireStyle` (`orthogonal`, `curved`; Direct not
  written) saved with it, an edit; and **Wire crossings** (#4101, a
  choice as the schematic's, remembered): **Hop-overs** (the default: a small arc where a wire crosses one drawn before
  it without joining it) or **Plain crossings** (the wires straight across each other); `core/circuit-wires.js`. The look
  only: the connections are the same.
- **Drawing a wire** (#4083, as the schematic's): a click on A (a pin or a hole), then on B, and the wire is made in the
  circuit's style; the clicks between them the points it goes through. Direct: straight; Curved: a curve through them, a
  sag between two points, as a jumper wire; Orthogonal: routed in horizontal and vertical segments by the schematic's
  router (`core/schpath.js`, `core/circuit-route.js`), never over another part's pin nor into an IC, along no other wire,
  over the breadboards' holes only where it must (around the board where it can), the clicks its waypoints; shown so
  while it is drawn; a pin boxed in by its neighbours and the other wires gets a straight leg, said in the console.
- **The editor** (`web/js/circuit-editor.js` and its `circuit-*.js` modules) follows docs/UI-GUIDELINES.md, as the Petri
  net's: the toolbar (select, wire, **Components** (a bench of several devices': its boards and instruments), rotate, Mirror
  Horizontal and Mirror Vertical (#8554), delete, **Templates…**, then the zoom, Keep connections and Show inside, then Check and Try it, and at its right ☰ Parts, ☰ Properties (a narrow
  screen's) and the ⋮ menu; while trying it, Try it's panel below the canvas, as every editor's, its Reset and its ✕, #4067, #8138; printed
  by the main toolbar's Print), the **Parts** panel on the left (#4062, as the schematic's Symbols: a search, the parts by
  category, each folded or open, each part with its drawing, an IC's the schematic's symbol of its gate or its block; a
  click on a part, then on the drawing; foldable, over the canvas behind ☰ Parts on a narrow screen), the Properties side
  panel on the right, foldable, over the canvas behind ☰ Properties on a narrow screen: the selected part's label,
  colour, pinout and Part info, a switch's position as saved (a DIP switch's levers), a clock's frequency; the circuit's name (a
  Library circuit's HDL language in its Source Properties, as every drawing's, #4240: Project Preferred Language, VHDL-93,
  VHDL-2008, Verilog or SystemVerilog; a circuit of the bench has none, #8219); the status line (its counts, `core/circuit.js`
  circuitCounts: "2 IC(s) · 3 input(s) · 2 display(s) · 15 wire(s)"; while simulating, "t = 24 ns"); every message in the console.

## The parts library

Each part is a description in `core/circuit-parts.js` (the ICs' tables: `core/circuit-ics.js`): its pins (number, name,
direction: in, out, open collector, power, passive, weak, not connected), its inputs (a level, a momentary button, a
clock), its contacts (two pins joined while an input is on or off), its pulls, its lamps (an anode and a cathode), its
logic and its timing. One description serves the editor, the simulation, the checks, the
generated HDL and the MCP server.

| Category | Parts | Phase |
|---|---|---|
| Breadboards | half (30 columns), full (63 columns); two power rails on each side, a rail hole in every column (`core/circuit-parts.js` breadboardHoles: 420 holes on the half, 882 on the full, where a real one has 400 and 830, its rails in groups of five) | 1 (half), 2 (full) |
| Power | supply (+5 V and GND terminals: logic 1 and 0) | 1 |
| Boards (#5215, a bench of several devices) | Every board Silinx runs (`list_devices`: the microcontroller boards, among them the Arduino Uno, Nano and Nano 33 BLE Rev2 (the Nanos a DIP-30 across the channel), Pro Mini (a DIP-24 across the channel, its A4 to A7 inside it, off the holes, for a wire), SparkFun Pro Micro (a DIP-24 too), Mega 2560 and Leonardo (its ICSP header's pins too: its SPI is on no other), the ESP32 DevKitC and DevKit V1 (their headers 1 inch apart, one on each of two breadboards), the XIAO ESP32C3 and ESP32S3 (a DIP-14 across the channel), the ESP32-C3 SuperMini (a DIP-16 across it), the Arduino Nano ESP32 (a DIP-30 across it), the LOLIN D1 mini, the NodeMCU, the Explorer 16/32 (its J46 and J48, each hole a PIC24 pin; with its dsPIC33 or its PIC32 module, that device's), the PICDEM 2 Plus (its ports' headers) and the PICDEM 4 (its prototype area's column J15), and the FPGA boards, among them the Digilent Basys2 and Nexys2 (their Pmod connectors, each pin with its package pin)): their real pins, their 5V, 3V3 and GND powering the breadboard (logic 1 and 0); their other pins a System's ([bench-devices.md](bench-devices.md)). Beside them the bench's instruments, a terminal and an MQTT broker (`terminal`, `mqtt-broker`) | — |
| Chips (#7658, a bench of several devices) | Every FPGA the toolchains support, in each of its packages (`list_devices`'s devices: the XC3S250E CP132, an iCE40, an ECP5…), drawn as the chip seen from above; folded at first, found by a search on its part; placed on a bench, a device of its own named after its part (`xc3s250e`), with its row in the Design pane, whether the bench holds other devices or none. Then the microcontrollers' chips (#7662): an ATmega328P (PDIP-28), an RP2040 (QFN-56), an MSP430G2553 (PDIP-20), their pins their datasheets' (PD0, GPIO0, P1.0), each run as its board's (an Uno's, a Pico's, a G2ET LaunchPad's: its language, its firmware, its build, its emulator), each pin its board's pin (PB5 the Uno's D13); their supply, crystal and reset pins not simulated | — |
| Shields (#6321) | Multi-function Shield: placed on an Arduino Uno (dropped near one, it goes onto it; moving the Uno moves it), its pins the Uno's header's, joined with no wire. LEDs D1–D4 on D13, D12, D11, D10 (lit at 0); buttons S1–S3 on A1, A2, A3 (pulled up, 0 while pressed); the buzzer on D3 (sounding at 0); a four-digit display on two 74HC595s (data D8, clock D7, latch D4: the segments' byte, active low, then the digits' select, bits 0–3), its digits seen with the eye's persistence and said as text in a run (`SH1 shows \|12.34\|`); a potentiometer on A0, drawn (its reading waits for the Uno's ADC) | — |
| Inputs | logic switch (a slide switch giving 0 or 1, as a trainer kit's), push button (SPST, momentary) | 1 |
| | SPDT slide switch (break before make), DIP switch (4 / 8), pull-up and pull-down (weak 1 / weak 0), clock source (its frequency, 0.1 to 50 Hz, ticking in real time; up to 200 MHz beside an FPGA, its clock) | 2 |
| Outputs | LED (anode, cathode; its colour) | 1 |
| | 7-segment display (common cathode and common anode, with its point), LED bar (10) | 2 |
| | character LCD 16×2 (HD44780, #5330): its 16 pins in a row (VSS, VDD, V0, RS, RW, E, D0..D7, A, K), its controller simulated (a write on E's falling edge, RS a command or a character, 8-bit or 4-bit mode as LiquidCrystal drives it, the cursor and display shifts), its two lines drawn on its glass; off until its program turns it on; its RW tied to GND (reads are not simulated). In the HDL an instance of its own entity, simulation only, that reports its lines after each write (`LCD1 \|Hello …\|`), in VHDL and in Verilog | 5 |
| | graphic OLED 128×64 (SSD1306 on I²C, #5336): its 4 pins as the common module's (GND, VCC, SCL, SDA), its I²C peripheral at 0x3C (each byte acknowledged, SDA pulled low; a read not simulated) and its controller simulated (the control byte, the addressing modes, the column and page addresses, the charge pump, remap, COM scan, inverse), its 128×64 pixels drawn as they light; SCL and SDA each need a pull-up (the check says so). In the HDL an instance of its own entity, simulation only, that reports what it shows after each STOP (`OLED1 on 14 0 0 0 0 0 0 0`), in VHDL and in Verilog | 5 |
| | servo SG90 (PWM, #5347), in the Outputs: its 3 wires (GND, VCC, its signal), each pulse measured (0.5 ms 0°, 2.5 ms 180°, every 20 ms), its arm drawn moving to the angle at its speed (60° in 0.1 s); a pulse or a period that is no servo's said. Driven by an Arduino's PWM or an FPGA's through a circuit. In the HDL an instance of its own entity, simulation only, saying each angle its pulses ask for (`M1 to 135`) | 5 |
| | temperature sensor LM75 (I²C, #5342), in the Inputs: a DIP-8 (SDA, SCL, OS, GND, A2, A1, A0, VCC), its I²C peripheral at 0x48 + A2..A0 read and written (the pointer; the temperature, 9 bits, 0.5 °C; the configuration; THYST and TOS), its OS output (open drain) in comparator or interrupt mode; its temperature set while trying it (its − and +, its Properties' Temperature, the bench's Try it, the MCP's controls). In the HDL an instance of its own entity, simulation only, answering with its saved temperature and saying each byte it sends (`U1 sends 25`) | 5 |
| | 4×4 matrix keypad (#5364), in the Inputs: a membrane keypad (1 2 3 A / 4 5 6 B / 7 8 9 C / * 0 # D), its ribbon's 8 pins (R1..R4, C1..C4); each key joins its row to its column while pressed (held while the mouse is down in Try it; two keys at once, and a real keypad's ghosting); each key an input of the HDL (KP1_1 … KP1_star, KP1_hash, KP1_D); scanned by a program through the bench's own circuit (its rows driven low one at a time, its columns pulled up and read) | Systems |
| | Rotary encoder (#5451), in the Inputs: a KY-040 module, its pins CLK (A), DT (B), SW, + and GND; turning it joins CLK and DT to GND in quadrature (A first clockwise), 20 detents a turn, its pull-ups holding them high; its knob pushes SW to GND (no pull-up: the program's). In Try it, ↺ and ↻ turn it a detent and the knob is pushed; try_it turns it by its id (+n, −n). Its turns and its switch are inputs of the HDL | 5 |
| | Ultrasonic range sensor HC-SR04 (#5456), in the Inputs: its pins VCC, Trig, Echo and GND; a pulse of 10 µs or more on Trig and, about 0.46 ms after it ends, Echo is at 1 for 58 µs a centimetre of the object's distance (2 to 400 cm; 38 ms out of its range); a shorter trigger is said. The distance is its Properties' Distance (cm), and while trying it the − and + between its cans (5 cm a click); in Try it the simulated time follows the real one, so a trigger made by hand lasts what it lasted. try_it sets it by its id (`US1: 120`) and lets time pass with a step's `after_us`; a bench's simulate takes it as a control (`value`, cm); the bench's Try it draws its − and +. Not a port of the HDL | 5 |
| | Motion sensor PIR HC-SR501 (#5463), in the Inputs: its pins VCC, OUT and GND; someone moving in front of it (its input, an input of the HDL named after the part: press and hold its dome while trying it) sets OUT to 1 for its hold time (its Properties' Hold time, 3 to 300 s). Retriggering (its jumper at H, by default), OUT stays at 1 while they move and for its hold time after; single (L), it falls after its hold time from the rise. Then it is blind for 2.5 s. In Try it its times are real ones. try_it sets it by its id (`PIR1: 1`) and lets time pass with a step's `after_us`; edit_circuit sets `hold` and `retrigger`; a bench's simulate takes it as a control (`on`). Its minute of warming up at power-on is not simulated | 5 |
| | Temperature and humidity sensors DHT11 and DHT22 (#5470), in the Inputs: their pins VCC, DATA, NC and GND, DATA open drain (put a pull-up on it); the one-wire protocol: the host holds DATA low (18 ms or more for a DHT11, 1 ms or more for a DHT22) and releases it, and 30 µs later the sensor answers 80 µs low, 80 µs high, then 40 bits (50 µs low, then high 26 µs for a 0, 70 µs for a 1): the humidity, the temperature (a DHT22 in tenths, a negative one its top bit) and their checksum. At most once a second (DHT11) or every 2 s (DHT22), also after power-on; a start too short or a read too soon is said in the console and not answered. Their temperature and humidity are set while trying them (the − and + on the case) and saved in their Properties; a button from DATA to GND makes a start by hand. try_it sets them as `DHT1.temp` and `DHT1.hum`, a bench's simulate takes them as controls; edit_circuit sets `temp` and `hum`. Not ports of the HDL | 5 |
| | Buzzer (#5454), in the Outputs: an active buzzer, its + and −; its + at 1 (its − at 0) it sounds at its own tone (about 2.3 kHz), a square wave on its + (an Arduino's tone(), a PWM, an FPGA's divider) at that wave's frequency; at 0 silent. In Try it its waves and its tone are drawn; try_it says its tone. Not a port of the HDL | 5 |
| | Stepper motor 28BYJ-48 on its ULN2003 board (#5476), in the Outputs: its pins IN1 to IN4 (a coil each, A to D, its LED lit while it is on) and the board's GND and VCC; in the order A, AB, B, BC, C, CD, D, DA (half steps) or A, B, C, D (full steps) the shaft turns clockwise, the other way anticlockwise, 4096 half steps a turn (its gearbox), at most one every 1 ms; a jump it cannot follow (the opposite coil) or a step too soon is said in the console and not followed. Try it draws its LEDs, its shaft's arm and its angle (the simulated time follows the real one); try_it and a bench's simulate say its steps and angle; its HDL says where it stops (`M1 at 512 half steps`). Not a port of the HDL | 5 |
| | SD card module (#5477), in the Outputs: its pins GND, VCC, MISO, MOSI, SCK and CS, a 32 MB SDHC card in it, on SPI mode 0 (MISO released while CS is high). After 74 clocks or more with CS high it answers the SD protocol's commands a library sends: CMD0, CMD8, CMD55 + ACMD41 (idle, then ready), CMD58, CMD16, CMD13, CMD17 (a 512-byte block read, its CRC16) and CMD24 (a block written), by block number; CMD0's and CMD8's CRC7 are checked; anything else is an illegal command. Its blocks are empty at first and keep what is written while trying it; the module shows its state, the blocks written and its last access. try_it and a bench's simulate say its state and each block written with its first bytes; its HDL says what it does (`SD1 ready`, `SD1 wrote block 5`, `SD1 read block 5`) and keeps 4 blocks. Not a port of the HDL | 5 |
| Gates (74xx, as the 74LS) | 7400 NAND, 7404 NOT, 7408 AND, 7432 OR, 7486 XOR | 1 |
| | 7402 NOR, 7410 / 7411 / 7420 / 7427 / 7430 (3, 4, 8 inputs), 7414 (Schmitt NOT), 7401 / 7403 / 7405 / 7406 (open collector) | 2 |
| Gates (4000) | 4001, 4011, 4030 / 4070, 4069, 4071, 4081 | 2 |
| Gates (more, #4397) | 7407 (buffer), 7409 / 7412 / 7415 / 7422 / 7426 / 7433 / 7438 / 74136 (open collector), 7413 / 74132 (Schmitt NAND), 7421 (AND4), 7428 / 7437 / 7440 (buffers), 74133 (13-input NAND, DIP-16), 74386 (XOR), 7451 / 7454 (as the 74LS54) / 7455 (AND-OR-INVERT); 4002, 4012, 4023, 4025, 4072, 4073, 4075 (3 and 4 inputs), 4049 / 4050 (inverting and non-inverting buffers, DIP-16), 4077 (XNOR); 40106 (Schmitt NOT, #9236) | 2 |
| Level shifters (#9236) | 4009 / 4010 (inverting and non-inverting, VDD for their inputs, VCC for their outputs), 4504 (VCC for its inputs, VDD for its outputs; its SELECT sets its inputs' thresholds, not its logic). Each has two supply pins beside its VSS and works while both are on the supply's +: with one open, Check Circuit says which and its outputs are released, in Try it and in the HDL | 2 |
| Three-state buffers (#4397) | 74125 / 74126 (quad, an enable each, active low / high), 74240 / 74241 / 74244 (octal, two groups), 74365 / 74366 (hex, common enables), 74367 / 74368 (hex, 4 and 2), 74540 / 74541 (octal, flow-through): off, an output is Z, a net's other drivers or its pull then; the transceivers 74242 (inverting) / 74243 (GAB̅ A to B, GBA B to A) and 74245 (DIR, OE̅), their A and B pins inputs and outputs at once. Three-state outputs on one net are a bus; with a plain output, Check warns of a short while one is enabled (#4409) | 2 |
| Flip-flops, latches and registers (#4397, written once in VHDL) | 7473, 74107 (J-K, clear), 74113 (J-K, preset), 7478, 74114 (J-K, preset, common clock and clear), 74109 (J-K̅, rising edge), 4013 (D) and 4027 (J-K) (set and reset active high); 7475, 7477, 74375 (D latches), 74279 (S̅-R̅ latches); 74174, 74175, 74273 (D registers, clear), 74377, 74378, 74379 (D registers, enable); 74173 (4-bit D register), 74373, 74573 (D latches), 74374, 74574 (D registers), their outputs three-state. Each is a VHDL model of the chip, run live in Try it; the circuit's HDL instantiates it, its Verilog translated by Silinx (`core/circuit-model-ics.js`, `core/circuit-hdl-core.js`) | 3 |
| Counters (#4397, written once in VHDL) | 74160, 74162 (synchronous decade; clear asynchronous, synchronous), 74168, 74169 (synchronous up/down, decade and binary), 74190 (the 74191's decade), 74192 (the 74193's decade); 74196, 74197 (presettable ripple, decade and binary), 74290 and 74293 (the 7490 and the 7493 on another pinout), 74390, 74393 (dual ripple, decade and binary), 7492 (divide by 12); 74590 (8-bit counter and output register, three-state outputs); 748154 (the 74LV8154, #9236: two 16-bit counters and their register, read a byte at a time: its outputs on while any one of its four enables is low, X while two are); 74469 (#9236: 8-bit up/down, synchronous load, three-state outputs, its CBO̅ low at the last count while its CBI̅ is; DIP-24 0.3 inch wide); 4020, 4040 (14- and 12-stage binary ripple), 4022 (octal counter, 8 decoded outputs), 4029 (presettable up/down, binary or decade), 4510 (presettable up/down decade), 4518, 4520 (dual up, decade and binary); 4033 (decade, its digit on 7 segments, ripple blanking and lamp test, #9236), 4060 (the 4020's stages, #9236: its oscillator's inverters drive φO and φO̅, a clock drives φI̅; an RC or a crystal does not oscillate). Each a VHDL model of the chip, its count numeric_std's, run live in Try it, its Verilog translated by Silinx (`core/circuit-model-counters.js`); an asynchronous load is transparent, its outputs following its data while it is held (#8297, in Verilog too since #9692), a ripple counter's stages count together | 3 |
| Shift registers (#4397, written once in VHDL) | 7491 (8-bit serial in, serial out), 7495 (4-bit, shift right or load, its two clocks gated by MODE), 74166 (8-bit parallel in, serial out, clock inhibit), 74195 (4-bit parallel access, J-K̅ serial input), 74295 (4-bit, shift right or load, three-state outputs), 74594 (8-bit, output register with clear), 74596 (the 74595 with open-collector outputs), 4021 (8-stage, asynchronous parallel load). Each a VHDL model of the chip, run live in Try it, its Verilog translated by Silinx (`core/circuit-model-shift.js`). The 74299 and 74323, their I/O pins bidirectional, are drawn only (#4485) | 3 |
| Decoders, display drivers and encoders (#4397, written once in VHDL) | 7442, 74145 (BCD to decimal, active low; open collector), 4028 (active high); 74137, 74237 (3-to-8, address latches; outputs low, high), 74238 (the 74138, outputs high), 74154 (4-to-16, DIP-24 0.6 inch wide), 74155, 74156 (dual 2-to-4; open collector); 7446, 7449 (BCD to 7 segments, open collector; the 7449 active high), 74246, 74247, 74248 (with tails on 6 and 9; their BI̅/RBO̅ its RBO̅ output only), 74249 (the 74248, its segments open collectors, #9236), 4543 (latched, phase input for an LCD), 4056 (latched, L, H, P, A, − and blank for 10 to 15, DF IN inverting its segments for an LCD; its VSS and its VEE both on the supply's −, #9236); 74147, 74148 (priority encoders), 74348 (its A̅ three-state, enabled while its GS̅ is low). Each a VHDL model of the chip, its logic sums of products, its Verilog translated by Silinx (`core/circuit-model-decoders.js`); in the Parts panel's MSI group. KiCad's 74LS48 is the 7448 (its segments pulled up inside, open collectors for KiCad) | 3 |
| Multiplexers, arithmetic, parity, comparators (#4397, written once in VHDL) | 74158 (quad 2-to-1, inverting), 74257, 74258 (quad 2-to-1, three-state; inverting), 74251 (8-to-1, Y and W three-state), 74253, 74352, 74353 (dual 4-to-1: three-state, an enable each section; inverting; both), 74298 (quad 2-to-1 with storage, falling edge), 74398, 74399 (rising edge, #9236; the 74398 with Q and Q̅); 74181 (4-bit ALU, its 32 functions; Cn and Cn+4 active low, P̅ and G̅ for the 74182), 74182 (look-ahead carry generator), 74280 (9-bit parity), 74688 (8-bit identity comparator). Each a VHDL model of the chip, its Verilog translated by Silinx (`core/circuit-model-mux.js`); in the Parts panel's MSI group. | 3 |
| Keypad encoder (#9237, written once in VHDL) | 74923 (the MM74C923, 20 keys): its columns X1–X4, open drain, go low one at a time, a step each rising edge of OSC; a key joins its column to a row, Y1–Y5, pulled up inside the chip; down for four periods of OSC, its code (4 × row + column) goes to A–E, three-state, and DA goes high; let go for four, DA goes low, the code kept; a second key waits for the first. Its clock goes on OSC (10 kHz at most): a capacitor on it does not oscillate, and KBM's, the real chip's debounce time, is not read | 3 |
| Memories and storage (#4397, written once in VHDL) | 74670, 74170 (4 × 4 register files: words written as latches while GW̅ is low, read while GR̅ is; three-state, open-collector outputs), 74259 (8-bit addressable latch), 74256 (dual 4-bit), 74395 (4-bit shift register, three-state outputs, falling edge). Each a VHDL model of the chip, its Verilog translated by Silinx (`core/circuit-model-memory.js`). Drawn only: the 74322 (its I/O pins bidirectional, #4485) and the 74385 (KiCad's symbol gives two of its outputs as inputs, #9236) | 3 |
| Analog and bus switches (#9237) | 4016, 4066 (four switches, each on while its control is 1), 4051 (8 to 1), 4052 (twice 4 to 1), 4053 (three times 2 to 1; all off while INH is 1), 14529 (twice 4 to 1, each on while its strobe is 1), 743861 (the 74CBT3861: ten switches, on while OE̅ is 0). Each switch is a contact its control pins close, an ideal one: on, it joins its two pins either way, with no on-resistance; off, it joins nothing. An analog level is not carried: digital use (`core/circuit-model-switches.js`). Drawn only: the 4047 and 74LS629 (they oscillate by themselves) and the 4046 (a phase-locked loop) | 3 |
| Monostables (#9237, written once in VHDL) | 74121, 74221 (not retriggerable), 74122, 74123, 74HC123 (74HCT123 too), 74AHCT123, 4098, 4528 (14528 too), 4538 (14538 too; retriggerable). An edge of its inputs starts a pulse on Q (and Q̅), as long as the circuit's own resistor and capacitor make it, by its data sheet's formula (**Monostables' pulses**, below). (`core/circuit-model-monostables.js`, `core/circuit-pulse.js`) | 3 |
| MSI | 7447 / 7448, 4511 (BCD to 7 segments), 74138 / 74139 (decoders), 74151 / 74153 / 74157 (multiplexers), 7483 / 74283 (adders), 7485 (comparator) | 3 |
| Sequential | 7474, 7476, 74112 (flip-flops), 7490 / 7493 / 74161 / 74163 / 74191 / 74193 (counters), 74164 / 74165 / 74194 / 74595 (shift registers), 4017 | 3 |

**Real pinouts:** a 14-pin DIP's pin 1 is at its lower left with its notch on the left, pins 1 to 7 left to right
along its lower row, 8 to 14 right to left along its upper row, VCC on 14 and GND on 7 (the 7400 family's; each part
says its own). The 7400, 7408, 7432 and 7486 share one pinout (1A 1, 1B 2, 1Y 3, 2A 4, 2B 5, 2Y 6, 3Y 8, 3A 9, 3B 10,
4Y 11, 4A 12, 4B 13); the 7404's six inverters are 1A 1, 1Y 2, …, 4Y 8, 4A 9, 5Y 10, 5A 11, 6Y 12, 6A 13. The 7402's
outputs come first (1Y 1, 1A 2, 1B 3, …). Each part's pinout is shown in its Properties and on hover over a pin; under it,
its **Part info** (#4126): what the part does, an IC's chip, family, package, supply pins, logic (1Y = NAND(1A, 1B)…),
typical delay, open-collector outputs and how an input left open reads (a TTL input 1, a CMOS one X); each pin's role;
a level shifter's two supplies, and which of its sides each is for (#9236).

**Part Info** (#8289) is a part's datasheet, as Symbol Info is a schematic symbol's: **Part Info…** in a part's menu (a
right-click on it on the canvas, in a read-only circuit too) and in a part's row of the Parts panel (a right-click; a part
package's ⋮ menu) opens it in a dialog over the editor. It shows what the part is (its title, its kind, what it does); its
chip, family and package; its pins, each one's number, name, direction and function (a gate IC's pin, which gate's input,
output or enable; another IC's by its name: clock, clear, preset, data, enable, load, active low with its bar); its
function (a gate IC's logic, and its first gate's truth table, computed from its gates; another IC's what it does, simulated
by its model); its supply and electrical notes (its supply pins, its logic family's typical levels: 74LS VCC 5 V ± 5 %,
VIH ≥ 2.0 V, VIL ≤ 0.8 V, VOH ≥ 2.7 V, VOL ≤ 0.5 V; 4000 VDD 3 V to 15 V, VIH ≥ 70 % and VIL ≤ 30 % of VDD; its typical
delay, open-collector or three-state outputs, Schmitt-trigger inputs, how an input left open reads); a board's chip (its
device and package, its FPGA family) with Show inside's wiring, each package pin to the board's I/O it drives or reads (a
microcontroller board's, its fixed wiring); a device's **Simulation** (#5499: what Silinx models of a board, a chip or an
instrument, what it approximates and what it does not simulate, for each engine it can run on: an FPGA's compiled and
event-driven ones, a Pico's MicroPython, CircuitPython and C); and its datasheets, where the part's data has them: a KiCad part's link, an
FPGA family's document (Xilinx DS312…). No link is made up for a part whose data has none. A sequential IC (a flip-flop, a
latch, a counter, a shift register, a register, a register file) shows its datasheet's **function table** instead
(`core/ic-tables.js`): its inputs' levels (1, 0, X, ↑ and ↓ edges) and what its outputs do (a level, Q0 held, toggle, a
data input copied, count up or down, shift right or left, Z off), for one section of a dual or quad IC, with notes for what
the table does not say; each row is checked against the IC's own model by simulation (`test/ic-tables.test.js`). A
combinational MSI IC's (a decoder, a multiplexer, an ALU) is not given yet (its function line and its pins). The MCP's
`part_info` gives the same.

Every 4000 quad 2-input gate shares the 4001's pinout (1A 1, 1B 2, 1Y 3, 2Y 4, 2A 5, 2B 6, VSS 7, 3A 8, 3B 9, 3Y 10, 4Y 11,
4A 12, 4B 13, VDD 14), not the 7400's. The 7410, 7411 and 7427: 1A 1, 1B 2, 2A 3, 2B 4, 2C 5, 2Y 6, 3Y 8, 3A 9, 3B 10,
3C 11, 1Y 12, 1C 13; the 7420's pins 3 and 11 and the 7430's 9, 10 and 13 are not connected. A 7-segment display's pins
are e 1, d 2, COM 3, c 4, DP 5, b 6, a 7, COM 8, f 9, g 10 (its two commons joined inside), its rows 0.6 inch apart; an
LED bar's anodes are 1 to 10 and its cathodes 20 to 11.

**The MSI ICs** (`core/circuit-msi.js`) are described by their pins (an active low pin's name barred, as its datasheet's,
its port `<name>_n`), a model (its outputs from its inputs) and their HDL bodies, written into one wrapper (the inputs read
as a 74LS reads them, an unknown input making every output X, the outputs after the IC's delay, open collector ones a 0
or nothing). The 7447 drives a common anode display (open collector, active low), the 7448 a common cathode one (its
outputs modelled as totem pole, its pull-ups inside); their BI̅/RBO̅ pin is an input (BI̅), RBO̅ not modelled. The 7483's
VCC is pin 5 and its GND pin 12.

**The sequential ICs** (`core/circuit-seq.js`: the 7474, 7476, 74112, 7490, 7493, 74161, 74163, 74191, 74193, 74164,
74165, 74194, 74595, 4511 and 4017) are written three times the same way, in the clocked style a synthesis tool reads: the
engine's processes, each run when an input of its sensitivity changes (an asynchronous control first, else its clock's
edge, from 0 to 1 or 1 to 0), and their VHDL processes and Verilog always blocks; their registers are unknown (X) at
power-on, until a clear, a load or a clock makes them known. An asynchronous load (the 74165's SH/LD̅, the 74191's and the
74193's LOAD̅, and the 4021's, the 74190's, 74192's, 74196's, 74197's, the 4029's and 4510's) is transparent, as on the
chips: the outputs follow the data inputs while it is held (#8297); and releasing one of two asynchronous controls both
active (a 7474's PRE̅ and CLR̅, the 7490's R0 and R9, the 74193's CLR and LOAD̅: not stable on the chips) gives the one
still active: in the engine, in VHDL and in Verilog alike (#9692, #9741). The 74193 counts on the rising edge of UP and
DOWN ANDed, as the 74192: up on a rising edge of UP while DOWN is high, down on a rising edge of DOWN while UP is high, whichever clock fell last (#8296); the 4017
on CLK's rising edge only (not on CLK INH's falling edge). Their generated HDL is clean of Check Syntax's warnings, the few the chips' own structure raises (a
clock read through the IC's input, a latch, a clock used as data) silenced with their reason (`silinx: ignore`).

**Timing:** a part has its typical propagation delay (the 74LS datasheets': 7400, 7402, 7404, 7408, 7410, 7411, 7420,
7427: 10 ns; 7430, 7486: 12 ns; 7432: 14 ns; 7414, 7406: 15 ns; the open collector 7401, 7403, 7405: 17 ns; the 4000s
at 5 V: 4069 45 ns, 4001, 4011, 4071, 4081 60 ns, 4030 100 ns, 4070 140 ns), one value for both edges. The delays are inertial (a pulse shorter than the delay does not get through),
as VHDL's `after` and Verilog's `#` on a continuous assignment, so the live simulation and the generated HDL agree.

## The project's modules

Every module of the project is a part of the Circuit editor (#6839, `core/circuit-modules.js`): its Parts panel's first
group, **Project modules**, has a row for each module (an HDL file's, a state diagram's, an ASM chart's, a Petri net's, a
truth table's, a schematic's, another circuit's), its tip naming its file; never the project's bench, which is the
project itself, not a module: no circuit nor schematic holds it (placing one is refused, and a circuit holding one
already is Check Circuit's error, #7780). The part is a chip of its own, a DIP: its
inputs on its bottom row (pin 1 on its left), its outputs on its top row, a pin a bit (a vector port's bits each a pin,
`seg[6]` … `seg[0]`, its declaration's order), its name on its body. It is made again whenever the project's sources
change, so that it follows its module's ports; a module with an `inout` port has none. It is modelled by its module, as a
KiCad part modelled by one (below): the circuit's HDL instantiates it (a vector port's bits one by one in VHDL,
`seg(6) => …`; joined in Verilog, `.seg({…})`), Try it runs it live, and Check Circuit checks it against the module. A
drawing's module is a chip whether its HDL is a file or not (#8219): a drawing of the bench has no HDL file, its HDL made in
memory for the chip, its Check and its pins with generics, as Check Syntax and Simulate make it, in the interface and
the MCP server alike (`core/drawn-sources.js`), the same chip, run with the same outputs, as from its file. A
state diagram's, an ASM chart's, a truth table's or a Petri net's chip is an *virtual chip* (#7194): Try it runs it by the
drawing's own engine, the one its Simulate panel steps (a table: the expression its results show; a net: its clock step),
as its HDL would run (its state from its reset state, its next one on its clock pin's rising edge, its reset
synchronous or not as the diagram says); its clock and reset are pins wired on the bench like any other, nothing
driving them for it. A schematic's chip is run by the schematic's own Try it engine (#8219), the one its Try it sheet
runs: the schematic elaborated in memory with its palette's symbols and its module symbols' modules (their HDL, a file's
or made in memory), its inputs unknown until its pins say them, as an HDL chip's; a drawing that cannot run by its engine
(a schematic's errors or a module symbol whose module is nowhere, a state diagram or an ASM chart with generics, a
diagram with no states) is run by its HDL when it is a device's or the Library's (its HDL file), and refused when it is
the bench's, which has no HDL (#8219, `core/circuit-live-model.js` withDrawingModels): Check Circuit says why, for example
*U2 (seqn): its module seqn cannot run in Try it: its generics: a drawing of the bench runs by its own engine, which takes
none, and has no HDL (#8219)*, and its pins drive nothing; so is a chip with parameters of a bench's drawing whose
engine takes none (*…: its parameters: a drawing of the bench runs by its own engine, which takes none, and has no HDL
(#8219)*). A module's chip with generics (or Verilog parameters) takes them as its instance's own
(#7194): its Properties list them, each an integer (empty: its default), and `edit_circuit`'s `set` sets `generics`; its pins
are its module's ports with them (a counter's `N=8` its eight bits), Try it runs it with them and the circuit's HDL writes
them as its generic map. A
circuit cannot hold its own module: Check Circuit says *U2 (lab): a circuit cannot hold its own module*, nor hold itself
through other circuits, at any depth: *U1 (b): a circuit cannot hold itself: a → b → c → a*. Another circuit's chip
is a sub-circuit (#7195): Try it runs it by the circuit simulation itself (its switches, buttons and clocks its inputs,
its LEDs its outputs), its own chips the same way, to any depth, no HDL needed for it; the Design pane shows its rows to
any depth. A circuit with no input nor output is a chip only when it holds a device (a board, a chip, an instrument), itself
or through its sub-circuits at any depth (#7772). A C or C++ source's module is no chip of a bench nor of a circuit (it is built for a microcontroller, or
by Silinx HLS): the Parts panel leaves it out and `edit_circuit` refuses it. The MCP's
`circuit_parts` lists the project's modules (`module:<name>`, its file) and `edit_circuit` places one. When several places have a
module of one name (#11308), the chip is the bench's own, else the Library's; when only devices have it, several of them, the chip
is not placed, neither from the Parts panel nor by a paste or `edit_circuit`: *'gate' is a module of aa and of bb: a chip on
the bench could not say whose it is. Rename this one, or move it to the bench (its row's Move to ▸)*.

### Implement in…

A virtual chip of the project's bench (a chip of one of its modules, #7196, #7418) can be moved into one of the bench's devices: select it, and its side panel's
**Implement in** lists the devices; **Implement** moves it. The chip and the wires on its pins leave the bench; in an
FPGA, each of its ports goes on the package pin of the board's pin its wire reached, written into the device's
constraints file (wire each of the chip's pins to one of the board's pins first: a pin wired to none is refused,
named); the module moves into the device as Move to ▸ moves it (#7724): its files into the device's folder, one the
bench still uses asked about first (a copy `<module>_<device>` left, or the Library instead), a Library module listed in
the device's Modules; a microcontroller gets the module's file in its folder, its drawing
with it, its code made in the device's language. A drawing goes into any device that takes its kind (a register map only into an
FPGA, #10556); a hand-written VHDL or Verilog module only into an FPGA. The device's top is not changed: instantiate the module in it. One **Undo** puts it all
back: the chip and its wires, the module's files and the constraints file. The MCP's `implement_in` does the same.

The Project modules group lists the project's own modules alone (#7488, `core/circuit-modules.js` moduleParts): a
schematic's palette block's module (a counter, an adder drawn from the palette, its HDL Silinx's, made for its symbol)
and the levels its symbol is built of (INC2, HA…) are no parts (#7052 had listed them); `circuit_parts` the same.

## A device as its own chip

A device with no board is on its bench as its own chip (#6840): `chip:<part>-<package>`
(`chip:xc3s250e-pq208`), drawn by its package seen from above, black, marked as the real chip's top (its maker, its part,
its package) with its pin 1's dot. A QFP or a QFN (PQ208, TQ144, VQ100, SG48) has its pins on its four sides, pin 1 at
its left side's top, numbered counter-clockwise (a Xilinx package's `P1`…, another's `1`…), its metal leads out of its
body; a BGA (CP132, FT256, FG320, CSG324) has its ball grid, its rows lettered (`A`…, no I, O, Q, S, X, Z) and its
columns numbered, a CP132's middle 8 by 8 empty, an FG320's four middle balls (#8212). An Intel package, named inside the part's ordering code
(the 5CEBA4F23C7's F23, a 484-ball FBGA 22 by 22; the 10M50DAF484C7G's F484), is a ball grid too, its balls named as
Quartus names them (`PIN_A8`…) and its kind in Part info (#6876); the MCP's `set_design_properties` takes such an ordering
code as its part. Its pins are one step of the grid apart, so that a
wire reaches each (the package's own pitch is not on the 0.1 inch grid). It is the bench's FPGA as a board is, on the bench and its circuits alone (#7716):
placed on a bench with no device it is that bench's device (#6906); taken off, the project is what its bench then holds, a circuit with no device left (its folder kept, its sources out of the project, asked first, #7588; #7925). In Try it (#8049) it runs the project's top module: each of its
pins wired on the bench is the port its constraints place on it, an input read from the circuit, an output driving it,
as a board's header pins are; which are supplies is not said (the packages' pinouts are the makers' tables), and a
chip is not implemented on a bench of several devices yet. Its pins show the design's signals (#8070), in design and in Try it alike: at each
pin its device's constraints place a port on, that port (`led<1>`, `sw<0>`) in Try it's board's yellow, outlined, a
QFP's out of its lead along it (its top and bottom sides' upright), a BGA's small under its ball (a long name cut, the whole
one in its tip); drawn again when its constraints change (`web/js/circuit-draw-chip.js`, `core/bench-signals.js`). The MCP's
`check_drawing` of the bench says them first (`Signals at fpga (XC3S250E CP132): led<0> at M5, …`). The MCP's `circuit_parts` lists the Chips group's chips (`chip:<part>-<package>`, the FPGAs' and the
microcontrollers') in one line of its list, finds them by `query` (`xc3s250e`, `atmega328p`, `msp430 pdip20`) and
describes one by its `type` (#7730).

## KiCad parts

A project's own parts are KiCad's (#4278, #4280): the symbol libraries of its `parts/` folder (a `.kicad_sym`, or a
`.kicad_symdir` folder of one symbol per file, KiCad 6 to 10) and their footprints (`parts/<library>.pretty/*.kicad_mod`).
They stay as KiCad wrote them, with their licence and authors: Silinx stores nothing converted and reads them again
(`core/kicad-sym.js`, `core/kicad-mod.js`, `core/circuit-kicad.js`) whenever it reads a circuit. A part is named by its
library and its symbol: `parts/ttl.kicad_sym#74HC00`. KiCad's parts have no logic, so a symbol gets its behaviour this way:

- **as an IC of the library**, when its part number is one (SN74LS00N, 74HC00, DM7400N, CD4011BE, HEF4071BP: the 7400,
  the 4011; the 74 and 4000 series' prefixes, families' letters and packages' suffixes) or its property `Silinx.Model`
  names one, and its pins are that IC's, pin by pin (numbers and directions; a passive or unspecified pin fits any). It
  is then that IC (its logic, its delay, its pins' places, its HDL entity), under its own number and datasheet.
  `Silinx.Family` (`ttl`, `cmos`) makes its inputs read as that family's (an entity of its own in the HDL). A part
  number whose pins are not the IC's is drawn only, with a warning;
- **as the library's LED, slide switch or push button** (#4349), when `Silinx.Model` says `led`, `spdt` or `button`, or
  its symbol says so: an LED (LED in its name, keywords or description) with two pins named A and K (or anode and
  cathode), a slide switch SPDT (not a relay) with three pins in a line, a push button (push button, tactile, momentary)
  with two pins. Its pins are matched by their names (SparkFun's LED has its cathode as pin 1, Silinx's its anode), a
  button's by their numbers, a switch's by their places (the middle one its common). It keeps its footprint's places
  and drawing. In Try it the LED lights in its own colour (Red, Green in its value), and the switch and the button are
  clicked. Check and the HDL treat them as the library's. A symbol like an LED whose pins are not one's is drawn only,
  with a note;
- **drawn only**, any other symbol: its pins on its footprint's places (a `.kicad_mod` of the project, else its
  footprint's name: `DIP-14_W7.62mm`, `PinHeader_1x04_P2.54mm`; else a DIP filter, `DIP*W7.62mm*` or KiCad's `DIP?16*`, its rows 7.62 mm apart up to 20 pins, #4397), turned as a DIP lies on
  the breadboard. It is not simulated and its pins drive nothing: Check Circuit warns *U2 (TEST-SENSOR) is drawn only: it is
  not simulated and its pins drive nothing*, and its HDL leaves it out.

- **modelled by a module of the project** (#4283, `core/circuit-kicad-hdl.js`), when its property `Silinx.HDL` names a
  VHDL entity or a Verilog module of the project (it comes before a part number). The module's ports are the part's
  pins: by their names (`A` → `a`, `~{EN}` → `en_n`), or as `Silinx.Ports` maps them (`1=a, 2=y`). Its supply pins are
  no ports, and a bidirectional or passive pin is refused. The circuit's generated HDL instantiates the module for the
  part, in its simulation's model and in its digital one, so that the circuit's HDL simulates and synthesizes with it.
  Check Circuit, given the project's modules, refuses a module missing, a port without a pin, a pin without a port, a
  direction or a width that differ. **Try it runs it** (#4284, `core/circuit-live-model.js`): each such part has a copy
  of its module of its own in Silinx's HDL simulator (as the schematic's Try it runs its modules). The levels of its
  input pins are forced on the module's input ports, the module runs a step (50 ns of its own time), and its output
  ports' levels drive the part's output pins after its delay (10 ns). Its registers keep their state from one step to the
  next. A module that cannot run (its elaboration's errors, a `$finish` or a failure as it starts) is said by Check
  Circuit and `try_it`, for example *U1 (TEST-INV): its module test_inv cannot run in Try it: its simulation
  stopped (finish)*, and its pins then drive nothing. The live run and the generated HDL's simulation agree vector by
  vector (the tests), and a flip costs about what a 7404's does.

A symbol with no through-hole footprint (an SMD package, none at all) is no part, its reason said; `Silinx.Footprint`
gives it one its file has not (its breakout's pin header). `Silinx.Pins` (`9 output, 10 output`, #9236) gives pins the
electrical type of their datasheet where the symbol's is wrong; the symbol's own pins stay as they are. `Silinx.Source`, `Silinx.Author` and `Silinx.Licence` say
where it comes from. These properties are written in the symbols themselves (`core/kicad-edit.js`, only their text
changes), which KiCad keeps: the file stays valid in both programs. A power symbol (VCC, GND) is no part: a circuit has
its supply. Silinx's own library stays as it is, in JavaScript: its behaviour is code (#4290).

**In the editor** (#4281): the Parts panel lists the project's KiCad parts last, under *KiCad parts (project)*, by their
part number and description (searched by them too; an IC's drawing its gate's or block's, a part drawn only its own). On
the canvas a part that behaves as an IC is drawn as one, named by its part number (`U1  74HC00`). A part drawn only is
drawn as its footprint's drawing shows it from above, to scale (#4315): its F.Fab layer (F.SilkS when it has none), its
body's outline and the marks on it, an LED's body in its colour (a SparkFun red LED is a round red body). A part whose
footprint is known by its name only (a DIP, a pin header) has a dashed body round its pins. Its name goes over the body
when it fits, else above it. Why one of KiCad's logic ICs is drawn only is in its Part info
(#9236, `core/kicad-drawn-why.js`): the plain 7454, whose symbol has its output on pin 6 and TI's datasheet on pin 8;
the 74LS293, the 74LS290's set inputs on pins it leaves not
connected; the 74LS385, two of its adders' sums given as inputs, two as outputs; the 4046, 4047
and 74LS629, analog or oscillating by themselves (#9237). The library's own 7454 and 74293 behave. The 4060 and 74HC4060 have their oscillator's
outputs (pins 9 and 10) as inputs in KiCad's symbols: the catalogue's correct those two types, so they behave; read from
KiCad's library itself they are drawn only. Its Part info adds its KiCad symbol and file, its part number, its datasheet (a link), its footprint, its
source, author and licence. **Import KiCad Part…** (the Parts panel's KiCad catalogue section, not in a read-only editor) takes a `.kicad_sym` or a
`.kicad_mod`. A library's symbols are listed with what each one is (*As the 7400 (by its part number)*, *Drawn only (not
simulated)*, *Not a part* and why, in its tip), which follows as each one's Model, Family and Footprint are set; its
source, author and licence are given once. The import is the MCP's `import_part` (`core/kicad-import.js`): a file there
already is replaced only when confirmed, and each symbol is said in the console. On a server, each call (an MCP tool, an HTTP
request) has its own project's parts (`server/parts-scope.js`, #4294).

**KiCad's libraries** (#4285): **Browse KiCad Libraries…** (the Parts panel's KiCad catalogue section, on the local server) lists KiCad's own symbol
libraries (74xx and 4xxx of KiCad 9.0.9.1: 242 and 47 of their parts behave as Silinx's ICs, `core/kicad-catalogue-data.js`) and the library packages of the
KiCad Plugin and Content Manager's official index, each one's version, licence and size before it is fetched. A library
picked is fetched, and what its symbol libraries hold is said (their parts as ICs of the library, drawn only, the symbols
that are no part). Those ticked are imported into `parts/` with the footprints their symbols name, their source, author
and licence written in them. A browser alone cannot fetch them (repository.kicad.org and GitHub's release files send no
CORS header), so the local server does (`server/kicad-libraries.js`):
- from an allowed list of hosts only, over HTTPS, each redirect checked the same way, at most 96 MB;
- a package is read only once its SHA-256 is the index's, KiCad's own libraries by a SHA-256 pinned in `core/kicad-pcm.js`;
- of a package's zip only its `symbols/` and `footprints/` are inflated, with no path out of it;
- the index and the libraries fetched are kept in Silinx's configuration folder (`kicad/`). The index is fetched again
  after a day, and the one kept is used offline.

**The KiCad catalogue** (#4305): the Parts panel's last group, *KiCad catalogue*, folded at first and opened by a
search, lists KiCad parts by their part number, not by their library. It covers KiCad 9.0.9.1's 74xx and 4xxx (298 on their DIPs: their 289
parts that behave as Silinx's ICs, and those drawn only, #4397), KiCad's own basic parts (#4385: an LED, a resistor,
capacitors, a diode, a potentiometer, the 2N3904, 2N3906, BC547 and BC557, the 7805, a DIP switch, a 7-segment display,
each with a through-hole footprint Silinx picks for it, written as its `Silinx.Footprint` when it is imported) and
SparkFun's v10.0.0 parts on the 0.1 inch grid, and the Arduino boards that plug into a breadboard (#4394: the
Nano, Micro, Mini, MKR and Nicla sockets of the KiCad Library for Arduino Modules v4.2.0, CC-BY-SA-4.0, drawn only: the
boards Silinx runs are its own, in the Boards group). A board's footprint whose pads are named by its pins (A0, 5V, D13) places
its pins from its first named pad. A pad within 0.1 mm of the grid is on it, as a lead bends that much
(KiCad's capacitors are 2.50 and 5.00 mm apart).
Silinx hosts none of their files: the catalogue (`core/kicad-catalogue-data.js`, written by `scripts/kicad-catalogue.mjs`,
run again to follow a new version) holds where each part is (its library file's URL and SHA-256, its footprint's), what
it is in Silinx and the symbols it extends. It also holds each SparkFun footprint's drawing, rounded to the grid, so a
row's preview is the part as it will be drawn (#4346): an LED round and in its colour, a relay's box, a header's strip,
a part drawn only on a DIP a DIP's body (CC-BY-4.0, SparkFun's; THIRD-PARTY-NOTICES.md). KiCad's own footprints are
CC-BY-SA-4.0, as are the Arduino modules', and a collection of their parts would be ShareAlike, so no drawing of them is kept: their previews are a
box round their pads until they are imported. A click imports the part: only its symbol (and those it extends), each
into a file of its own as KiCad 10's folders hold them (`parts/74xx.kicad_symdir/74HC00.kicad_sym`), with its footprint
beside it and its origin written in it. Every file is checked against its SHA-256, and a file there already with the
same text is kept. The local server fetches the catalogue's files only (kept for offline use; `SILINX_KICAD_OFFLINE`
fetches nothing). The browser's edition alone fetches from a host that sends CORS headers (SparkFun's on GitHub, KiCad's
through GitLab's API, which serves the same files), and the others say that they need the server.

Each row says what the part is (#4495): its part number in bold, then its function, on a second line when the panel is
narrow. A part that behaves as an IC of Silinx's library shows that IC's title. Any other shows its KiCad symbol's
Description, shortened by one rule (`shortFunction`, `core/part-function.js`): the packages, ratings, families and notes
left out ("DIP-16/SOIC-16", "0.2A Ic", "CMOS", "obsolete"), a sentence's case, at most 64 characters. Only that function
is kept (`core/kicad-catalogue-functions.js`, written by the same script), none of the libraries' text. The search
finds a part by its function too ("inverter", "flip-flop", "multiplexer"), its case and accents aside; a project's own
KiCad parts are shown and found the same way. In Portuguese, a KiCad function is translated by a small vocabulary of
the logic ICs' words, applied by rule (`functionPt`: "Quad 2-input NAND gate" → "Quatro portas NAND de 2 entradas",
"Dual retriggerable monostable" → "Dois monoestáveis redisparáveis"); one with a word outside it stays in English.
The MCP's `part_libraries` (with `catalogue`) and `circuit_parts` return the function and search by it (`query`).

Import KiCad Part… also takes a PCM package's `.zip` downloaded by hand and a `.kicad_symdir` folder.

**Exports** (#4282, `core/kicad-export.js`), in the editor's ⋮ menu, under KiCad:
- **Export ICs as KiCad Symbols…** writes the library's ICs (all of them, the dialog saying how many, or this circuit's) as a `.kicad_sym` at KiCad 9's file
  version, generator `silinx`. A gate IC has a unit per gate and a unit of its supply pins; an MSI or sequential IC has
  one unit. The pins sit on the 2.54 mm grid (inputs on the left, outputs on the right, the supply above and below), an
  active low one named `~{CLR}`. The footprint is KiCad's `Package_DIP:DIP-n_W7.62mm`, with `Silinx.Model` and
  `Silinx.Family` in the properties. Silinx reads every one of them back as that IC, by its `Silinx.Model` and by its
  part number alone.
- **Export Parts as KiCad Package…** writes the project's KiCad parts (its `parts/` folder), and, when chosen, the
  library's ICs or all its parts, as a KiCad PCM package: a `.zip` with `metadata.json` (the PCM schema's required fields:
  identifier, name, description, author, licence, version), `symbols/` and `footprints/`. It installs in KiCad, or
  imports into another Silinx project.

**Silinx's library in KiCad's format** (#4290): every part of the library with pins but those KiCad has its own of or that
are no part of a schematic (`core/kicad-export.js` EXPORTED_PARTS: not the breadboards, which are the board itself, the
boards, the bench's instruments, the shield, the character LCD, the OLED, the LM75, the servo, the keypad, the rotary
encoder, the buzzer, the stepper, the SD card, the ultrasonic, PIR and DHT sensors, the analog parts and the meters) as a symbol of `symbols/Silinx.kicad_sym`. The ICs are written as above. Each other part is named
`Silinx_<type>` (`Silinx_led`, `Silinx_seg7-cc`), has one unit and carries `Silinx.Model` (its type). A display, an LED
bar or a DIP switch has KiCad's DIP footprint; every other part has a footprint of Silinx's
(`footprints/Silinx.pretty/Silinx_<type>.kicad_mod`, KiCad 9's file version), its pads where its pins sit on the 0.1 inch
grid. Read back, every part keeps its pins in the same places. The ICs, the LED, the push button and the slide switch
behave as the library's. The supply, the logic switch, the clock, the pulls, the DIP switches, the displays, the LED bar
and the probe are drawn only, and the import says so (a KiCad part does not behave as them yet, #4452). The library is
generated from the parts' descriptions at each export and is not kept as a file in the repository, so it is always the
running version's library.

The MCP's
`part_libraries` lists the libraries and what one holds, and `import_part` takes `library` (an identifier), a `.zip` or a
folder, with `libraries` to choose among them.

## The wiring

- **A wire** goes from a grid point to a grid point, with bends; its colour is the student's (red, black, and others).
  A new wire is red when it joins VCC (an IC's VCC or VDD pin, the supply's +, a + rail, or what they are joined to), black
  when it joins GND (GND, VSS, −), blue otherwise (#4932, #4933); its Properties' Colour changes it.
  The Wire tool draws it point by point (a click on each bend, a double click or a click on a pin or hole to end it).
  A selected wire shows its handles (#4930, #4931): drag an end to another hole, pin or grid point and the wire
  reconnects there; drag a bend to move it, a segment's middle to add a bend there, or double-click a bend to remove it.
  The MCP's edit_circuit does the same with its `reconnect` and `reshape` operations.
- **A breadboard's strips:** each column's five holes a–e are one strip, its five holes f–j another; the channel
  between e and f separates them, and a DIP IC straddles it. Each power rail (top +, top −, bottom +, bottom −) is one
  strip along its length (a full breadboard's rails split in the middle, as many real ones: phase 2).
- **The nets:** the strips, the wires and the pins on the same point are joined into nets (`core/circuit-net.js`). A
  closed switch or a pressed button joins its two nets while closed.

## The simulation

- **The engine** (`core/circuit-sim.js`) is an event-driven simulation of the nets with the parts' delays, in
  nanoseconds. Each net's level is resolved from its drivers by strength: a strong 0 or 1 (an output, the supply, a
  logic switch), a weak 0 or 1 (a pull-up or pull-down, phase 2), or nothing (Z). Two strong drivers of opposite levels
  are a short circuit: the net is X.
- **An IC reads its inputs as the real one:** a floating 74LS input reads high, a floating 4000 input reads X; one the chip pulls up inside (the
  MM74C923's rows, #9237) reads high, and Check Circuit does not warn of it.
- **Monostables' pulses (#9237):** a pulse's length is K × R × C, K the chip's data sheet's (0.7 the 74121's and 74221's; 0.33 the
  74122's and 74123's from 1 µF, by their data sheet's figure below it; 0.45 the 74HC123's; 1 the 74AHCT123's and 4538's; 0.5 the
  4098's; 0.32 the 4528's, at 5 V). R is what the resistors, potentiometers, LDRs and thermistors between its Rext/Cext pin and
  the supply's + come to, in series and in parallel (the 74121's and 74122's own Rint, when it is wired); C the capacitors
  between its Cext and Rext/Cext pins (or from Rext/Cext to the supply's −, where Cext is the chip's ground: the 74122, 74123, 4098, 4528, 4538). A potentiometer turned while the circuit runs changes the next pulse. A
  retriggerable one starts its whole length again at each trigger, but one that comes too early (the first 0.22 ns per pF of
  the 74122 and 74123, the first 0.3 of the 74AHCT123's pulse); the 74121 and 74221 ignore them all until the pulse ends.
  With no resistor or no capacitor, or a value or a length its data sheet does not take, nothing is guessed: Check Circuit
  says which, and the outputs read X. While the circuit runs, a pulse started without a length ends as soon as it has one.
  In the circuit's HDL the lengths are its instance's generics, in the simulation's
  model; synthesis has no pulse (Q 0, Q̅ 1), and Check Circuit says so in a device's circuit.
- **Open collector outputs** drive a 0 or nothing: several on one net are a wired AND, which a pull-up makes 1 while
  they are all off (with none, the check warns: the net floats). A resistor to the supply's +, or a chain of them, is a
  pull-up too.
- **Contacts:** a button, a slide switch (its common to A while off, to B while on) and a DIP switch's levers join two
  nets while closed. Open collector lines joined by closed contacts (two keys of a keypad's row, #9945) are a wired AND: low
  while any of them is; outputs driven both ways (totem pole ones) at opposite levels fight, a short circuit.
- **A chip's switches** (a 4066's, a 4051's…, #9237) join two nets while their control pins are at their levels, the
  chip's delay after they change: either way, and through several in series. All of them off, their nets float, or keep
  their pull's level; the chip not powered, they are off. While a control is unknown, a net only such a switch would
  drive is X. Two nets driven to opposite levels and joined are a short circuit: X, as two outputs on one net.
- **The clock source** is an input like a switch, which Try it flips in real time at its frequency (0.1 to 50 Hz; above that, an FPGA's own clock, below): the
  gates' nanoseconds settle between its ticks. In a circuit that keeps time (an oscilloscope, an analog part, a sensor that
  measures time) it flips at its own instants of the simulated time (#11090): on a slow computer the whole circuit runs slower,
  and an oscilloscope still reads the clock's own frequency. Try it's panel says its name and frequency on a row of its own,
  Clocks, with no level (#11163).
- **A clock source beside an FPGA** (#11163), its chip or its board, goes up to 200 MHz (`50 MHz`, `50M` or `50000000`). Above
  50 Hz it is the clock of the FPGA whose pin it is wired to: the design runs at that frequency, as from a board's
  oscillator, and its edges are not events of the circuit. With another part on its wire (an LED, an IC) each edge is one, and
  the bench runs far slower than real time: Check and Try it warn. They warn too when the source's frequency is not the one
  the design is written for (its generic `CLK_HZ`): at 50 Hz, a design written for 50 MHz runs a million times too slowly.
- **At power-on** every IC's output is unknown (X) until its inputs make it known, as in the generated HDL: a latch is X
  until it is set or reset, and a ring of inverters with no gate stays X (a gated one, a NAND enabled by a switch,
  starts from a known level and oscillates once enabled).
- **An IC is powered** when its VCC pin's net is 1 and its GND pin's net is 0; an unpowered IC drives nothing (its
  outputs float).
- **Live:** Try it starts it (its bar's Reset starts it again from time 0, its ✕ or Esc ends it); a click on a logic switch flips it, a press on a button holds it while pressed (a long
  press on a touch screen), on the drawing or by its button in Try it's panel (#8214); the simulation runs until the circuit is quiet. The LEDs light, each pin and wire is
  coloured by its level (0, 1, Z, X), the status line says the simulated time. A circuit still changing after 1 µs of
  simulated time (a ring oscillator, a latch's race) is said to oscillate, in the console, its oscillating nets marked.
- **The logic probe** shows its tip's level while trying it (H, L, open, X); it is no port of the HDL, but the net it
  watches is a signal of it (one only a probe watches declared with its reason, no warning).
- **The waveforms** (#4068) are those of the circuit's simulation, as every module's: a Library circuit's by Simulate of
  a test bench of it (the Test Bench Wizard's, or one written by hand) in SSim; a circuit of the bench has no HDL test
  bench (#8219: a test bench of it is refused, *… is a module of the bench, which has no HDL test bench: it is simulated by
  Try it*), its simulation Try it's; the editor has no waveforms of its own.
- **SSim:** a Library circuit's HDL is simulated as any module's (its test bench, the waveforms); the unit tests check
  that the live engine and the HDL simulated by Silinx agree.

## Analog parts and the analog/digital boundary

The **Analog** group of the Parts panel (#5382): a resistor, a capacitor, a potentiometer (a trimmer, its ends 1 and 3,
its wiper W), a light-dependent resistor (GL5528), an NTC thermistor (10 kΩ, B 3950), a diode (1N4148) and a voltmeter.
A resistor's resistance and a capacitor's capacitance are set in their Properties, written as `4.7k`, `4k7`, `100n` or
`2.2u`; a potentiometer's position, an LDR's light and a thermistor's temperature are set while trying the circuit (their
− and +) and saved in their Properties.

- **A circuit with an analog part is solved as a circuit too** (`core/analog-mna.js`, a modified-nodal-analysis solver,
  DC and in time): its nets that an analog part or an LED touches are analog nodes; the others stay logic as before. A
  circuit with no analog part is the logic it always was (its LEDs lit by their levels).
  Six examples, rc-circuit the first, show it ([the analog ones](examples.md#the-analog-ones)).
- **The boundary at the pins:** an output drives its levels through its output resistance (a 74LS output's 1 is 3.4 V
  through about 70 Ω, its 0 through 30 Ω; a 4000's 5 V and 0 V through 400 Ω; a switch, a clock, a board's pin 25 Ω; a
  pull-up 10 kΩ; the supply 0.05 Ω); an input reads its node's voltage against its thresholds: a 74LS input 0 under
  0.8 V, 1 over 2.0 V and X between them, a 4000's 1.5 V and 3.5 V. A Schmitt-trigger input (the 7414, the 74132)
  switches at 1.6 V rising and 0.8 V falling, its hysteresis between them. A 74LS input sources its own current (1.5 V
  through 4 kΩ): open it reads high, and a 10 kΩ pull-down is too large to make it 0 (it reads X), 1 kΩ is not. A node
  that nothing drives through the parts floats (Z).
- **An LED is a diode of its colour** (red 1.9 V, yellow 2.0 V, green 2.1 V, blue and white 3.1 V at 20 mA): lit by its
  current, as bright as it (its current in its tip). More than 30 mA is said once in the console: a current-limiting
  resistor is missing, with its value from 5 V.
- **In time:** the capacitors charge between the logic's events, the solver stepping them while they move (a step aims
  at 50 mV, smaller near an input's threshold: a crossing is found within a millivolt; a function generator's square wave
  takes 200 steps a period at least, a sine or a triangle 50, so that a scope measures a small ripple too; above 5 kHz a
  square's steps may be as long as 1 µs, and a scope times a small ripple's crossings to that). A 7414 with a resistor from its
  output to its input and a capacitor to GND oscillates at the period its exponentials give; a button with an RC and a
  Schmitt trigger is debounced. Try it runs an analog circuit in real time.
- **On a device's analog input** (#9268): a board's ADC pin wired to the circuit reads the net's voltage. This covers an
  Uno's A0…A5, a Pico's GP26…GP28, an ESP32's ADC pins, a micro:bit's P0…P4 and P10, an STM32's PA0…PA7, PB0, PB1 and
  PC0…PC5, an MSP430's P1.0…P1.7, a PIC24's RB0…RB15, and the Basys 3's JXADC, its XADC's VAUXP and VAUXN. Its ADC
  converts the voltage against its own reference: `analogRead()`, `ADC.read_u16()`, `read_analog()`, the XADC's codes.
  The circuit sends the voltage when it moves by a millivolt or more, at most once a microsecond. A pin with no circuit
  on it reads its level, 0 V or its supply, as before.
- **The voltmeter** shows its + lead's voltage against its COM lead's, to the millivolt; on a circuit with no analog part,
  a net's level as the volts of what drives it.
- **In the HDL:** a resistor from a supply's rail is a pull-up or a pull-down of its other net, one between two other
  nets joins them (its driven side copied to the other); capacitors, diodes and the voltmeter are not in it.
- **The MCP server:** edit_circuit's set takes `ohms`, `farads`, `pos`, `lux` and a thermistor's `temp`;
  try_it sets a potentiometer's position, an LDR's light and a thermistor's temperature by its id, says each
  voltmeter's reading and each LED's current (mA), and `after_us` lets the capacitors charge (a step's change is read
  at once, the capacitors holding their voltage); circuit_parts lists each part's values and what it senses.

## The oscilloscope

The **Oscilloscope** of the Analog group (#5383): two probes, CH1 and CH2, each the voltage of the net its lead touches
against GND (a logic net's at its levels' volts, an analog net's solved), drawn against time while trying the circuit,
on a screen of 10 × 8 divisions. Its front panel is a bench scope's (#6803, #8799): HORIZONTAL and the trigger's level
on the first row, the trigger's source, slope and mode on the second, then a row a channel: its key (CH1, CH2), its
VERTICAL scale and its POSITION.

- **Its time base:** 10 ns to 1 s a division, between its − and +.
- **Each channel (#8799):** its scale, 10 mV to 5 V a division, between its − and + (CH2's CH1's until it is set); on or
  off by its key, lit while it is on (off, no trace and nothing measured); its position, its 0 V from 0 to 8 divisions
  above the screen's bottom (two at first), half a division by its ▼ and ▲, marked at the screen's left with its number.
- **Its trigger:** its source (CH1 or CH2), its edge (↑ rising, ↓ falling) and its level (− and +, 0.1 V, from −20 to
  20 V), marked on the screen on its source's scale; its mode: AUTO shows the last screen even with no trigger, NORMAL
  waits for one ("Waiting for the trigger"), SINGLE keeps the first screen it triggered on (a key's click arms it again).
- **Its cursors:** a click on its screen sets cursor A, a second B: their Δt and 1/Δt, each channel's volts at them.
- **Its measurements,** each channel's over the screen: its frequency f, its period T, its duty cycle D, its Vpp, its
  mean Vavg (core/scope.js: the period between rising crossings of the middle, the rise and fall times 10 % to 90 %).
- **Its settings** are saved in its Properties, and its keys set them on the bench (#8799): each click an edit of the
  part, undone by Undo, as a Properties' field; a key at its range's end changes nothing. Try it starts from them; while
  trying it (the circuit's, or the bench's whole run with its devices) its keys change the run's view alone, at once,
  and the part's settings come back once it stops. A circuit with an oscilloscope runs in real time (a tenth of a second
  at a time: slower than real time rather than falling behind).
- **On a board's pin a cable takes too (#8806):** a probe on the bench may read a board's output that a cable carries
  (an FPGA's UART TX, its cable to a terminal): the cable and the probe both see it. On a pin the cable drives (an RX,
  #8844) a probe may read too, when its wire leads only to meters and probes (an oscilloscope, a voltmeter, a logic
  probe): it shows what the cable sends. Any other part on that net (a button, a resistor, another board's pin) may drive
  the pin, which the cable drives already: an error of Check Bench.
- **The MCP server:** try_it says each step each scope's measurements over its screen (`; OSC1 CH1 f 790 Hz,
  T 1.27 ms, D 30.2 %, Vpp 3.16 V, Vavg 1.05 V`), with `after_us` to let the time pass; a step's `OSC1.<setting>` or
  `OSC1.key` (`t-up`, `v2-down`, `ch1`, `p1-up`…, its keys' names) changes its view for the run, said on the step's line;
  edit_circuit's set takes `tdiv`, `vdiv`, `vdiv2`, `on1`, `on2`, `pos1`, `pos2`, `source`, `level`, `edge` and `mode`;
  try_it of a bench says each scope's measurements at the end on the circuit's line, `scopes` (`{ OSC1: { on2: false } }`)
  its view for the run; an FPGA's id in `scopes` (`{ basys2: { ch1: 'an(0)', tdiv: 0.001 } }`) its box's oscilloscope,
  on a design's one-bit signals ([the Board Emulator's](emulator.md)).

## A function generator, a comparator, the Pmod DA2 and AD1

From the Analog group too (#5384):

- **A function generator:** a square wave (a PWM: its duty cycle turned while trying it, its − and +), a sine or a
  triangle between its low and high levels at its frequency (0.1 Hz to 1 MHz), on OUT through 50 Ω; its COM is earthed,
  the circuit's GND. Through a resistor into a capacitor, a PWM's mean is its duty cycle times its high level: a simple
  DAC (its ripple the RC's). An LED on a PWM is drawn as bright as its mean current, as the eye sees it.
- **An LM393:** two comparators, each output open collector (a pull-up on it, the Pull-up part or a resistor to +): off
  while IN+ is above IN−, else low. Equal inputs (within 10 µV) give low.
- **The Pmod DA2** (two DAC121S101) and **the Pmod AD1** (two AD7476A), their J1 a Pmod's pins on SPI and their J2 the
  analog pins, as the chips work: the DA2 takes 16 bits while SYNC is low, on SCLK's falling edges, MSB first (2 ignored,
  2 of power-down, the 12 of the code) and sets VOUT = VCC × code / 4096; the AD1 samples A0 and A1 as CS falls and puts
  out 4 zeros and the 12 bits of code = VIN × 4096 / VCC on D0 and D1, one on each of SCK's falling edges. Their VCC is
  their reference: 3.3 V on a board's Pmod connector. While trying, each DAC's code and each ADC's last code are drawn.
- **An R-2R ladder** is built of resistors: its output is the reference times the code over 2ⁿ.
- **The MCP server:** edit_circuit's set takes a generator's `hz`, `vhigh`, `vlow`, `duty` and `wave`; try_it
  sets its duty cycle by its id; circuit_parts lists each part's values, what it senses, its choices and a scope's
  settings.

## ngspice (optional)

Silinx's own solver is the default; ngspice is a second opinion on a circuit's analog side (#5386). While trying an
analog circuit, the Try it bar's **ngspice** simulates the run so far again with ngspice, from time 0, and says in the
console each voltmeter's reading (with Silinx's beside it) and each oscilloscope channel's range.

- **One way.** The digital outputs (an IC's, a board's pin, a DAC's) go into ngspice's netlist as they were in Silinx's
  run: each a source of its volts through its resistance, piecewise linear in time. ngspice computes the analog
  waveforms that follow; nothing it computes changes the digital side. The console says so at each run.
- The netlist starts from the capacitors' voltages as the run had them (UIC), not from a DC operating point. A switch or
  a wire that changed while running: ngspice runs on the connections as they are at the end, and says so.
  Each node has 1 TΩ to the ground, as in Silinx's own solver, so that no node is without a path to it.
- **Where it runs:** on the local server (`silinx serve`, the app), not in the browser-only editions. ngspice is
  eecircuit-engine 1.9.0 (ngspice in WebAssembly), downloaded from npm the first time (about 11 MB, its SHA-256 checked)
  and kept in `~/.silinx/ngspice/`; Silinx does not ship it. Its licences are in THIRD-PARTY-NOTICES.md (its wrapper
  MIT; ngspice Modified BSD, with its KLU solver and numparam under the LGPL).
- **The MCP server:** try_it's `ngspice: true` runs the circuit's steps, then ngspice on them, and answers
  the same lines and, in its data, each voltmeter (ngspice's and Silinx's) and each scope channel (its minimum,
  maximum and last value).

## The checks

A circuit's Check (and every change, as the other drawings') says in the console, a click on a message selecting the
part or wire:

- **errors:** a circuit or a bus whose names cannot be ports: a bus with a bit missing, with inputs and outputs mixed, or with
  another port's name; a circuit that holds its own module, or itself through other circuits; a short circuit (two outputs, or the supply's two terminals, driving opposite levels on one net: the parts
  named; an open collector output with a totem pole one, or on the + rail; a contact joining the supply's + and − while
  closed); an IC not powered or powered the wrong way (its VCC and GND pins' nets); an output driving a supply rail; two
  parts on the same holes (a shield's pins on its board's header pins of the same name are its header, #6321); a label
  used twice or not a valid HDL name;
- **warnings:** an IC input floating (and what it reads: "U1 pin 1 (1A) is floating: a 74LS input reads high", "… a
  CMOS input reads X"; or while a contact is open: "floats while S1 is off"); an open collector output with no pull-up
  (nor a resistor, or a chain of them, to the supply's +); a chip's switch joining two driven nets while it is on (a short
  whenever they differ; its joining the supply's + and − is an error, #9237); an I²C part's SCL or SDA with no pull-up, the same two ways;
  an LED that can never light (its anode and cathode on the same net, or reversed between the rails), a display's
  common on the wrong rail; a shield on no board it fits; a part or a wire end
  that joins nothing (not an instrument, the oscilloscope, the function generator, the voltmeter or the logic probe, while none
  of its leads touches anything: it waits on the bench, #12125); a 3-state output on a net something else drives; a part with a supply of its own (an LCD, a servo, a sensor, an
  SD card…) not powered, or with a signal it needs driven by nothing; the LCD's RW not on GND; a KiCad part drawn only; a pin a
  microcontroller reads as it starts held at the level that keeps its program from running (#10123); a Nucleo's pin that reaches
  only the ST-LINK until its solder bridges are changed; a design's port on another kind's part of its board (#8356); an IC whose gates are partly unused is not warned (their inputs unwired are the bench's habit),
  but their outputs are left out of the HDL.

A guided lab's step checks a circuit the same way (#3901, `core/circuit-check-project.js`): its check `{ "check": "drawing",
"path": "src/half_adder.circ.json" }` passes when the circuit has no error and exactly the warnings the step lists
(`"warnings"`, each a text or a `/regex/`; none when not given), the project's KiCad parts and modules among its parts.

## The generated HDL

A Library circuit's HDL file (VHDL or Verilog, the circuit's language) is one module named after the circuit; a circuit
of the bench has none (#8219), the same HDL made in memory where a flow reads it (`core/drawn-sources.js`):

- its ports: an input per logic switch, slide switch, button and clock (`'1'` while on, pressed or high), per DIP switch's
  lever (`<label>_1` …); an output per LED, per display's segment (`<label>_a` … `<label>_g`, `<label>_dp`) and per LED
  bar's light (`<label>_1` …), `'1'` while lit;
- its nets: one signal each (`std_logic`, resolved, in VHDL; a `wire` in Verilog), the supply's as constants;
- each IC an instance of its own entity, written in the same file and named after the circuit (`<circuit>_sn74ls00`,
  so that two circuits of a project never define the same entity), its gates with their delays and its inputs read as
  the real chip reads them (`'Z'` as `'1'` for a 74LS);
- a contact (a button, a slide switch, a DIP lever): an assignment copying its strongly driven side's net to its other
  side while closed, `'Z'` while open; one between two strongly driven nets is an error of the check. A net that open
  collector lines reach through contacts of their own (#9945) is resolved as a chip's switches' nets are: from the lines' own
  drivers, a line released giving nothing (`oc1`… a line only such a net reads), then from the pulls, its own and the lines';
- a chip's switches (#9237): each one's state a signal, its chip's delay after its controls; a net they reach is resolved
  from its own drivers and from those of every net its closed switches lead to, in series too, a path ending at the
  supply's rails. A three-state transceiver's pin on such a net has no HDL, which an error says (Try it runs it);
- a pulled net (a pull-up or -down): its strong drivers on `<net>_d`, the net `<net>_d`'s level, or the pull's while
  `<net>_d` is `'Z'`: written so, not as `'H'` / `'L'`, the same in both languages (to VHDL's `=` an `'H'` is
  not a `'1'`, #11184);
- an open collector output: a `'0'` or `'Z'`; a 4000's input reads `'Z'` as `'X'` (`to_x01`);
- a lamp (an LED, a segment, a light): its output is `to_x01(anode) = '1' and to_x01(cathode) = '0'`.

A Library circuit's file is regenerated as every drawing's (on save, after an edit through the MCP server), with its
header "generated from …, do not edit"; a circuit of the bench writes none (`core/drawing-sync.js`). The HDL does not
flow back into the circuit.

## A circuit and the FPGA

A circuit is never a source of an FPGA (#8042, the maintainer's; it replaces #3901's circuit as an FPGA project's top): it
is the bench's own modules' (its own, or a sub-circuit placed on it as a chip, a project with no device's circuits
too) or the Library's. Add Source does
not offer *Digital Electronic Circuit* on an FPGA, and every other way a circuit would go into an FPGA's folder is
refused with the source guard's message, the interface's and the MCP's alike (`basys2/src/c.circ.json: a circuit is not
a source of an FPGA: it takes …`): Move to ▸ and a row dragged, Import Files, Add to Project, Rename and Duplicate,
Implement in… of a bench's circuit chip, and the MCP's `new_source`, `write_file`, `add_to_project`, `move_module`,
`import_source`, `rename_file` and `implement_in`. A project made before, with a circuit in an FPGA's folder, opens with
a warning saying how to fix it, `… (left as it is: move it to the bench (its row's Move to ▸ Bench), or remove it from the
project)`; until it is moved, its HDL is built with the FPGA's, as follows.

A circuit's HDL file holds two models of it, one for the simulation and one for synthesis:

- **the simulation's model**, as above (the chips' delays, `'Z'`, `'X'`, the power), behind
  `-- synthesis translate_off` … `-- synthesis translate_on`: XST skips it, and so does the Silinx toolchain's front end
  (`core/translate-off.js`, `flowFrontEnd` of `core/synth-front.js`: those lines blanked, the others where they were, so
  that the messages keep the file's line numbers);
- **the digital model** (`core/circuit-digital.js`), which synthesis builds: each net one expression, no `'Z'`, no
  delay, no power. A gate is inlined (only those whose output is read); an MSI or sequential IC is an instance of its
  entity's `digital` architecture (`core/circuit-hdl-ics.js`), its registers flip-flops of the FPGA; open collector
  outputs on one net are ANDed; a contact gives its strong side's level while closed, open collector lines each through a contact of
  its own the AND of the closed ones (#9945), else the net's default (a chip's switch the same, by its
  controls' levels, #9237); the
  default is the pull's level (a resistor from the supply's rail one too), else its driven side's level through a series
  resistor (#9671), else `'1'` where an IC's input reads the net (a floating 74LS input reads high), else
  `'0'` (an LED on an open line is dark); a three-state output (a 74595's) gives its level while enabled, else the net's
  default; a lamp is its anode and not its cathode; a module chip's vector output is a signal a bit (#9678). The switches' and the clock's nets are their ports themselves, so
  that synthesis names the clock's net after its port, as the constraints do.

In VHDL each entity has its `digital` architecture first and the simulation's (an IC's `model`, the top's `circuit`)
last, inside the fence: the simulator binds the last one analysed, synthesis sees only the first. In Verilog a module
has one body, chosen by `` `ifdef SILINX_SIM_<NAME> `` (the simulation's) `` `else `` (the digital one): the
`` `define `` is the fenced line, so the simulator defines it and synthesis does not. A gate IC is only in the simulation's model (its gates are inlined).

**Buses.** A single port's label `name[k]` is bit `k` of the vector port `name`: `led[0]` … `led[5]` make
`led : out std_logic_vector(5 downto 0)` (`output [5:0] led`), so the board's pin assignment (*I/O Pin Planning*, New
Project, the UCF) matches them by name as every example's `led`, `sw`, `btn`, `clk`. The check refuses a bus with a bit
missing (its bits 0 to its last), one with inputs and outputs, one named as a scalar port, and a bus's bit on a part of
several ports (a DIP switch, a display: their ports are `<label>_<k>`).

**The example** `breadboard-circuit` (its bench): 74LS chips on a full breadboard, a button's presses counted by a
74161 on LD3..LD0, up to 15 (the button synchronised by a 74194 shift register, its four stages on LD4..LD7, its
rising edge `QB and (QB xor QC)` by a 7486 and a 7408, whose other gates stop the count at the 74161's RCO), SW0 clearing
them. Its FPGA version, breadboard-fpga, was removed with #8042 (#8041).

What differs on the FPGA, for a project made before #8042 whose FPGA still holds a circuit:

- the clock is the board's (50 MHz on the Basys2), not the circuit's clock source's rate; a button is not debounced
  by the board (synchronise it with a clocked chip, as the example does);
- a flip-flop with both an asynchronous preset and an asynchronous clear (7474, 7476, 74112) is built with the controls
  the circuit uses (#3975): one tied high (to the supply's +, or left open) is left out of its digital model (the
  chip's generics `USE_PRE1`, `USE_CLR1`… false on its instance, the generated HDL's), so that a preset tied high gives a
  flip-flop with a clear only; one whose preset and clear are both driven makes the open synthesis warn ("Complex async
  reset", Yosys); the 74161, 74163, 74164 and 74194 have a clear only; in Verilog a simulation of the digital model gives
  the one still low when both are low and one is released (#9741), what is built being the synthesis's;
- a board whose buttons or switches are active low (the Mimas V2) reads them inverted: a circuit has no generics
  (`core/board-generics.js`) to turn them;
- the power and the shorts are the simulation's only: a circuit with errors has no HDL.

## Convert to Schematic

*Convert to Schematic* makes a new schematic that does what a circuit's logic does (#3901, `core/circuit-to-sch.js`): in the
menu of the circuit's row of the Design pane (the project's row, for the bench of a project with no device), and the MCP's
`convert_drawing` to `schematic`, with the same messages. The circuit stays as it is, and is still no source of an FPGA (#8042):
the schematic is a module of its own, `<circuit>_sch` (`_sch2`… when that name is taken), not linked to it, written beside it:
in the bench's `src/`, never in an FPGA's folder, or in the Library for a Library circuit, its HDL file generated there. It is
all written or nothing is.

- **An IC with gates** is its gates, one palette symbol each (a 7400's NAND2, named `U1_1`…); only those an LED or a display
  depends on are drawn. An AND-OR-INVERT is its AND and NOR gates, more than four inputs a tree of gates.
- **An IC the palette has** is its symbol: flip-flops, decoders, multiplexers and adders, an active low input or output with
  an inverter. A flip-flop starts at 0; one whose preset and clear are both used is a module, for the chip's own answer to both.
- **Any other IC** (a counter, a shift register, a display's decoder) is a module symbol, `sn74ls161`, its HDL written
  beside the schematic from the IC's model, in the project's language for new HDL, once for all of its kind: a new IC of the library needs
  nothing more. A file already there with the same text is used; another one keeps its name, and this one is `sn74ls161_2`.
- **A module's chip**, a sub-circuit's too, is its module's symbol; a bus joined or split by the palette's bus symbols.
- **Switches, buttons and clocks** are input markers and **LEDs and displays** output markers, with the names of the circuit's
  ports: 1 while on or pressed, 1 while lit. The supply is VCC and GND; a contact passes its driven side's level
  while closed; a pull (one inside a chip too, the MM74C923's rows), or a resistor from the supply, is the level of a net while nothing drives it; a series resistor is a wire.
- **Open collector outputs** on one net are a wired AND, their lines joined by contacts too, those of the closed ones (#9945); **three-state outputs** a multiplexer of their enables (all of them
  active, or any of them where the chip's do so, the 74LV8154's), their buffer alone when it is always on; the net's pull is its level while none is on.

Move to ▸ takes the schematic to an FPGA (#8236): its HDL file is generated there, in the FPGA's language, and its ICs' modules
stay where they are, compiled from there; Move to ▸ takes each of them too, if wished.

Nothing is dropped in silence. The console's **warnings** (`WARNING: Convert to Schematic: …`): a floating input, or one that floats
while its contacts are open, read high (VCC, as a 74LS input does; the warning says so when a CMOS input, which reads X, is on it); an IC no LED or display depends on; a part with no logic (a capacitor, a
probe, an instrument), the schematic being the circuit's logic without it. The conversion is **refused**, nothing written, for a
circuit with Check Circuit's errors, with no LED or display, or whose logic reads what a schematic cannot say: an analog or a
sensor's output, a board's pin, contacts in series (one to a net with nothing else on it, a slide switch's throw left open, joins
nothing and is left out, #10126), a contact on an open collector's line, a transceiver whose direction or
enable is not fixed, a chip whose contacts its own pins close (an analog switch), a monostable (its resistor and capacitor time its pulse), a chip whose module is not in the
project. A circuit whose devices are only in its sub-circuits has no LED or display of its own: refused too.

## The MCP server

What the interface does, the MCP server does (CLAUDE.md, #2674):

- `new_source` type `circuit` (a half breadboard and its supply, or the wizard's setup: `template` boards, io,
  seg7, counter, adder, gates, comparator, decoder, shift or flipflop (an unknown one, `empty` too, refused naming the
  valid ones, #4161), `template_params`: a chip, a display, a clock's frequency);
- `part_info` (#8289): a part's datasheet, as Part Info shows it (a device's simulation notes too, #5499): by its type, or a part of a circuit of the project by its
  label or id;
- `circuit_parts`: the library, a part's pins, its logic and delay; one part's Part info too; with a project, its KiCad
  parts (as which IC, or drawn only; their file, source and licence) and the symbols that are no part, with why;
- `part_libraries`: KiCad's own and the KiCad PCM's libraries (searched), and what one holds; with `catalogue`, the
  KiCad catalogue's parts;
- `export_part`: the library's ICs as a `.kicad_sym`, or a PCM package's `.zip` of a project's KiCad parts and/or the
  library's ICs or parts (`parts`, `all_parts`: Silinx's library in KiCad's format, #4290), in the exchange folder;
- `import_part`: a `.kicad_sym` or `.kicad_mod` of the exchange folder (or a PCM package's `.zip`, a `.kicad_symdir`
  folder, a library of `part_libraries`, a catalogue's `part`: its one symbol) copied into the project's `parts/`, the Silinx
  properties given written in its symbols (a symbol's model, family and footprint; its source, author and licence),
  each symbol said;
- `new_part` and `edit_part`: a part package made, changed (the whole package given again, its id the same) or removed, in
  the project's `parts/` or the user's library, with the checks of New Part… and Edit Part…. An id already there is refused by
  `new_part`;
- `edit_circuit`: operations on a circuit: add a part (on a breadboard's hole, `bb1.f10`, or at a grid point), move,
  rotate (a breadboard with its parts; `by: -1` anticlockwise; `keep: false`, the editor's Keep connections off), mirror
  (`mirror { id, vertical, keep }`, #8554: horizontally, or top and bottom; a board, a shield, a breadboard refused), copy (the editor's Copy and
  Paste), wires (direct, orthogonal or curved, the editor's ⋮ Wires), delete, wire two points (holes, pins `U1.3`, `S1.out`, grid points; in the circuit's style, routed when orthogonal, #4083), set a part's label (a bus's bit,
  `led[0]`) or colour, a wire's colour; on a bench of several devices a communication cable between two boards (`cable`,
  its end `reconnect`ed, its route `reshape`d) and a board's `interface` added, changed or removed; a `template` inserted
  (Templates…);
- `implement_in` (a virtual chip of the bench moved into one of its devices) and `related_view` (a circuit's schematic);
- `convert_drawing` to `schematic`: Convert to Schematic, its warnings in the answer;
- `check_drawing`: the circuit's check (its errors and warnings, as the console's);
- `try_it`: a sequence of steps, each setting switches and buttons and running until quiet (or a given time),
  answering the LEDs, the nets asked for, the time and the warnings (a short, an oscillation); with `ngspice: true`, an
  analog circuit's run again by ngspice (#5386);
- `read_file` / `write_file` for the JSON itself, a Library circuit's HDL regenerated after a write (a circuit of the
  bench has none, #8219).

## The file format

```json
{
  "format": "silinx-circuit", "version": 1,
  "name": "half_adder", "lang": "vhdl",
  "parts": [
    { "id": "bb1", "type": "breadboard-half", "x": 0, "y": 0 },
    { "id": "P1", "type": "supply", "x": -6, "y": 2 },
    { "id": "U1", "type": "7486", "x": 10, "y": 13, "rot": 0 },
    { "id": "S1", "type": "logic-switch", "x": -4, "y": 20, "label": "a", "on": false },
    { "id": "D1", "type": "led", "x": 30, "y": 4, "rot": 1, "mirror": true, "label": "s", "color": "red" }
  ],
  "wires": [
    { "id": "w1", "points": [[-4, 18], [-4, 16], [10, 16]], "color": "yellow" }
  ],
  "generatedFile": "lib/half_adder.vhd"
}
```

Coordinates are grid steps (0.1 inch). A part's `x`, `y` is its pin 1's point (a breadboard's: its hole a1's), `rot` its
quarter turns clockwise, `mirror: true` a mirrored part's (#8554: flipped along its own x axis about pin 1, then turned, as
a schematic symbol's `mirror`; absent when not, a file without it as before; never a board's, a shield's nor a
breadboard's); the part's other pins follow from its description. `on` is a switch's position as saved (the simulation
starts there). `pinout: 2` is a Basys 3's, a Nexys A7's (#9710), a Zybo Z7's, an Arty Z7's, A7's or S7's, a Nexys 3's,
an Atlys's (#10440), a Nexys2's (#10497), a CrossLink-NX Evaluation Board's (#10762) or a Tang Primer 20K's (#10727)
whose Pmods' pins are where the board has them, and a Papilio One's whose wings' are (#10720), a MachXO3LF Starter Kit's
whose J8's are (#10763), and an UPduino v3's whose J3's GND is (its pin 7, #10722), and an iCEBreaker's (with its PmodVGA too) whose PMOD1B's
pins and own I/O are (#10723, #10724): Silinx writes it, and
moves the wires' ends of a circuit without it, saved before, onto their pins as it reads it (the UPduino's, in a
breadboard: the wires in the other holes of its GND's column too, to the column beside it, when no other part has a pin in either
and no wire ends in the new one; else they stay, and its GND there is to be wired again); a circuit written by hand
with the pins' places of now has it. A board's own I/O whose place moved when its drawing was corrected (the Nexys2's,
the Basys2's UCLK, #10498; the Elbert V2's, #10721; the Mimas V2's, #10538; the Cmod S6's, #10748; the CrossLink-NX Evaluation Board's, #10762) needs no mark: a saved wire that ends where the I/O was moves onto it as the circuit is
read; the Papilio One's, the MachXO3LF Starter Kit's and the Tang Primer 20K's (its DIP switch) and the
iCEBreaker's, moved with their headers' pins, move by their mark. `generatedFile` is a Library circuit's HDL file only (a circuit of the bench has none, #8219). The reader
(`core/circuit.js`) keeps the fields it knows and drops the others; besides those above, the circuit's `standard` (its VHDL
standard), `wireStyle` (when not Direct), `description`, `spiHz`, `system`, `module` (a bench with no device: its top
module, #7925) and `cables` (a bench's communication cables, #6328), and a part's own settings: a module's chip's
`generics`, a clock's `hz`, a sensor's values (`temp`, `hum`, `cm`, `lux`, `pos`, `duty`), an analog part's (`ohms`, `farads`, a
generator's `hz`, `vhigh`, `vlow` and its wave), the PIR's `hold` and `retrigger`, the oscilloscope's settings and a
board's or an instrument's device settings. The file is plain JSON. Silinx's drawing
merge takes it (#4203, `core/drawing-merge.js`): two versions merged object by object, never as text.

## The phases

1. **The first slice** (#3898): first the model, the simulation, the checks, the HDL and the MCP tools (`core/circuit*.js`,
   `server/mcp-circuit.js`), then the document and its editor (a followed shared project shows it read-only; its live
   editing in a shared project came with phase 4), the half breadboard, the supply, the logic switch and the push
   button, the LED, the 7400, 7404, 7408, 7432 and 7486; the nets, the checks, the live simulation with delays, the
   generated HDL (VHDL and Verilog), the Design pane's row, Add Source, the MCP tools; Portuguese.
2. **More parts:** the full breadboard, the SPDT and DIP switches, pull-up and pull-down, the clock source (a
   simulation in real time, slowed), 7-segment displays and the LED bar, the other 74xx gates, open collector outputs,
   the 4000 gates.
3. **MSI and sequential ICs:** decoders, multiplexers, adders, comparators, flip-flops, counters, shift registers; a
   logic probe.
4. **The circuit in the rest of Silinx:** a circuit as an FPGA project's top (4a, #3901: the two models, the buses; no
   longer a source of an FPGA since #8042); Convert to Schematic (#3901, done); edited live in a shared project and its git merge (#4203, done); guided
   labs (a step that checks a circuit, #3901, done); grading; print and export as SVG.
5. **Sensors, actuators and displays** (digital interfaces, each with its protocol simulated): a rotary encoder, a
   keypad matrix, a buzzer, a servo (PWM), a stepper and its driver, an ultrasonic range sensor, a PIR sensor, a
   temperature and humidity sensor, a character LCD (HD44780, parallel), a graphic OLED (I²C / SPI), an SD card (SPI).
