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
and another *New Project…* starts from it again. It opens on the example's circuit, its bench; an example with no
circuit opens on its Design Summary.

![New Project: starting from the traffic-fpga example](../../images/new-project.webp)

An example also opens from a link, with nothing to create or import: `…/Silinx/#open=example:gates&view=try` opens
the gates-fpga example in Try it, `#open=example:traffic&top=traffic&view=try` the traffic-fpga example's state diagram;
`view=simulate` runs its test bench, and `view=try` on an HDL top module runs it on its board. A teacher puts such a link on a slide
([a design in a link](features.md#a-design-in-a-link-for-lecture-slides)).

## The Circuit examples

New Project lists them under **Circuit**, by its **Circuit Type**: the six first under Digital, the six
[analog ones](#the-analog-ones) under Analog. A Circuit example starts with no device on its bench. It opens on its bench, a breadboard ready to try: flip its switches, press its
buttons, run its clocks and watch its LEDs and displays (Try it), or simulate it. Four are circuits alone, 74xx chips and
nothing else; two show the project's own modules as chips on the breadboard; six are analog, a few parts and their instruments
([below](#the-analog-ones)).

| Example | What it holds | What it teaches |
|---|---|---|
| **gates-circuit** | a 7404, two 7410 and a 7420 on a breadboard, four switches, an LED | a 4-bit prime-number detector in NAND gates, the gates-fpga example's function |
| **breadboard-circuit** | a 74161 counter, a 74194 shift register, a 7486 and a 7408 on a breadboard | a button synchronised with the clock, its presses counted up to 15 |
| **traffic-circuit** | a state diagram, a truth table, a schematic; its top a chip on the breadboard | the pedestrian crossing: its phases a state machine, its lamps a truth table, its timer a counter of the palette; the project's modules as parts of the bench |
| **blinky-circuit** | a 74161, a 7486 and a 74138 on a breadboard, eight LEDs | a knight rider: a counter, XOR gates and a decoder, the light sweeping back and forth |
| **stopwatch-circuit** | a 7408, two 7490 decade counters, two 7447 decoders and two 7-segment displays | tenths and seconds counted and shown, a switch to run it, a button to clear it |
| **lock-circuit** | a state diagram, a truth table, an ASM chart, a Petri net, schematics, a circuit; its top a chip on the breadboard | the combination lock made of every kind of drawing, wired to its switches, buttons and LEDs |

| **rc-circuit** | a function generator, a 10 kΩ resistor, a 100 nF capacitor, an oscilloscope | an RC's charge and discharge: 63 % of the way after a time constant, 1 ms, a division of the oscilloscope |
| **oscillator-circuit** | a 7414, a 330 Ω resistor, a 1000 µF capacitor, an LED, an oscilloscope | a Schmitt trigger's hysteresis makes an oscillator: the capacitor between its two thresholds, 0.8 V and 1.6 V, the LED blinking 2.3 times a second |
| **debounce-circuit** | a button, a function generator as its chattering contact, a 40106, a 4520 (two counters), LEDs, an oscilloscope | a contact's chatter counted straight, and filtered by an RC and a Schmitt trigger: one count a press |
| **pwm-circuit** | a function generator (a PWM), a 10 kΩ resistor, a 1 µF capacitor, a voltmeter, an oscilloscope | a PWM's mean is its duty cycle: a simple DAC, and its ripple |
| **ladder-circuit** | a 4520 counting a clock, 10 kΩ and 20 kΩ resistors, a voltmeter, an oscilloscope | an R-2R ladder: a 4-bit DAC, its 16 steps a staircase |
| **nightlight-circuit** | a light-dependent resistor, an LM393, a potentiometer, an LED, two voltmeters | a divider and a comparator: the LED on in the dark, the potentiometer its threshold |

traffic-circuit and lock-circuit have no HDL file: their modules are the bench's, each drawing run by its own engine, and
Try it is their simulation (a bench has no HDL test bench). Their `tick` is a second: on the breadboard a 1 Hz clock goes
through a 7474 (`tick_pulse`), whose two flip-flops make each second a pulse of one cycle of the 50 Hz `clk`, so the timers
count it once: each phase of the crossing lasts 4 seconds, and a wrong digit locks the lock out for 3. In MCP `try_it`
steps, hold `tick` at 1 for two cycles of `clk` or more: the pulse comes with the first and is counted by the second.
gates-fpga is the same design on an FPGA board.

### The analog ones

They are solved in volts and in time ([Analog parts](circuits-reference.md#analog-parts-and-the-analogdigital-boundary)):
press **Try it** and read the oscilloscope and the voltmeters, the oscilloscope's keys and cursors working while it runs. Their figures are worked out by
hand in the project's tests, and agree with Silinx's solver and with ngspice.

- **rc-circuit:** the time constant is τ = (R + 50 Ω) × C = 1.005 ms, the generator's 50 Ω in series with R1. In the 5 ms
  of each half period, five time constants, the capacitor gets to within 0.7 % of the end: 4.97 V, then 0.03 V. Change R1 or C1 in
  their Properties and the curve stretches with their product.
- **oscillator-circuit:** the capacitor charges while the output is high (0.147 s) and discharges while it is low (0.289 s):
  a period of 0.436 s, high for a third of it. The halves differ because a 74LS14's input gives current of its own and its high level is 3.4 V, not
  5 V. The LED is lit while the output is high: a second inverter sinks its
  6 mA from + through 470 Ω. A 74LS output may sink 8 mA but source only 0.4 mA, so an LED goes between it and +, not −.
- **debounce-circuit:** **Try it's button does not bounce**, so the button joins the line to a function generator, which opens the
  contact for 1 ms in every 5. It chatters for as long as the button is held; a real contact does so for a few milliseconds
  as it closes and as it opens. The red LEDs count the line's falling edges, the green ones the same line after 10 kΩ,
  1 µF and a Schmitt trigger, both in binary from 0 to 7. The probe on the
  generator's line, `contact_chatter`, says what it stands for. Hold the button for a moment: the green count goes up by one, the
  red one by as many as the contact chattered, 200 a second (going round from 7 to 0). The capacitor stays near 1 V while the
  button is held, under the 40106's 1.9 V. A second RC clears the two counters as the power comes on.
  A real 4520 at 5 V gives an LED only about 1 mA: dimmer than Silinx draws it.
- **pwm-circuit:** 1 kHz, 5 V; turn the generator's duty cycle by its − and +: the mean is 5 V × the duty cycle, 2.5 V at 50 %, and the
  ripple 0.12 V there, the period being a tenth of the 10 ms time constant. A larger capacitor makes the ripple smaller and the answer slower.
- **ladder-circuit:** the output is 5 V × code / 16, 0.31 V a step, up to 4.68 V. The 4520's outputs have 400 Ω of their own, 2 % of
  the 20 kΩ they drive: the steps are within 20 mV of the ideal ones. A real 4520's outputs have more, up to about 800 Ω at 5 V, and its steps may be a few
  per cent off: larger ladder resistors help. A 74LS counter, its high level 3.4 V, would do worse.
- **nightlight-circuit:** it opens at 100 lux, the LED off; turn the light down by its −: at 50 lux it is lit. In the middle of the
  potentiometer it switches at 87 lux, where the LDR's resistance is that of the 2.2 kΩ above it. The LM393's output is open
  collector: it takes the LED's 4.7 mA to − while it is low (680 Ω, as an LM393 is guaranteed to sink only 6 mA), and the 10 kΩ pull-up holds it high while it is off.

**Try it is their simulation**, in the interface and by the MCP server's `try_it` (a step's `after_us` lets the time pass; `ngspice: true`
runs ngspice too, as the Try it bar's **ngspice** does). HDL has no volts: the HDL view of such a circuit is its logic without its
capacitors and its analog parts, rc-circuit's and pwm-circuit's empty, ladder-circuit's and
debounce-circuit's their counters alone (no ladder, no chatter), nightlight-circuit's an LED never lit, oscillator-circuit's an inverter looped on itself, as fast as its delay
and not at the RC's period, so it is not to be simulated,
synthesized nor put on an FPGA. Convert to Schematic says the same: it refuses all but
oscillator-circuit, and warns that that one's capacitor is left out.

## The simulation-only examples

A simulation-only example starts with no device on its bench, as a Circuit example, and holds modules and their test
benches: it is simulated, never built. New Project offers it under **Circuit**; it opens on its first test bench.

| Example | What it holds | What it teaches |
|---|---|---|
| **isqrt-sim** | isqrt-fpga's C function, `src/isqrt.c` (Silinx HLS), and two SystemVerilog test benches: `sim/tb_isqrt_cov.sv` and `sim/tb_isqrt_uvm.sv` | verifying a design as a verification engineer does: a class-based test bench whose random calls go on until its covergroup's bins are all hit ([functional coverage](systemverilog.md#functional-coverage)), and a UVM test bench, an agent and a scoreboard ([UVM](systemverilog.md#a-uvm-test-bench-of-a-c-function)); its verification plan holds both, **Run Regression** runs them |
| **reaction-chip** | a reaction timer in four VHDL files, `src/reaction.vhd` its top, and its test bench, `sim/tb_reaction.vhd` | a design made to be a chip: a reset on every register, no FPGA parts, few pins; checked and exported ([From an FPGA to a chip](chips.md)) |

isqrt-fpga is the same C function on an FPGA board, its root on the display.

## The FPGA examples

Single device projects for an FPGA board, each with its constraints (the board's pins), its test bench and its bitstream
built by the Silinx toolchain. On the board, or in [Try it on the board](emulator.md), the buttons, the switches, the
LEDs and the 4-digit display are the design's.

| Example | What it holds | What it teaches |
|---|---|---|
| **gates-fpga** | a schematic | logic gates on the board: the switches in, two LEDs out |
| **traffic-fpga** | a state diagram, a truth table, VHDL and Verilog | a pedestrian crossing: the cars' green until a pedestrian presses the button, the seconds left to cross on the display |
| **blinky-fpga** | VHDL and Verilog in one design, an ASM chart | the clock divided: a knight rider (over the LEDs the board has, eight at most) or a binary counter on the LEDs, eight speeds set with the buttons (the ASM chart) |
| **pong-fpga** | Verilog | a game for two on the LEDs, the score on the display: buttons debounced, a ball that gets faster |
| **stopwatch-fpga** | VHDL, a block RAM, the multipliers | a stopwatch with up to 1023 laps kept in a block RAM, its digits found by multiplications instead of a divider |
| **clock-fpga** | Verilog | a digital clock set with the buttons, its decimal point blinking every second |
| **vga-fpga** | VHDL, VGA | a picture on a VGA monitor (640x480 at 60 Hz): the sync pulses, eight colour bars and a square moved with the buttons; on a board of an 8, 10 or 12 MHz clock, or of a 27, 32 or 48 MHz one (the iCEBreaker, the iCEstick, the UPduino v3, the GateMate Evaluation Board and the MachXO3LF Starter Kit with their VGA, the Cmod S6, the Cmod A7, the Arty S7, the Elbert V2, the Papilio One, the OrangeCrab, the Tang Nano 9K, 20K and 1K and the Tang Primer 20K with their VGA) the FPGA's PLL, MMCM or DCM makes the pixels' clock, in `vga_clock.vhd` |
| **isqrt-fpga** | C (Silinx HLS), VHDL | a C function made into hardware: the integer square root, its loop a state machine ([C and C++ to hardware](c-to-hdl.md)) |
| **uart-fpga** | VHDL, a UART | serial communication with a terminal, 9600 baud, 8N1: each character received sent back and shown |
| **micro80-fpga** | VHDL, a block RAM, a microprocessor | an Intel 8080 compatible processor (light8080) running a hand-assembled program from its memory: two numbers' product on the display |
| **lock-fpga** | VHDL, Verilog, schematics, a state diagram, a truth table, a Petri net, an ASM chart, C and C++ | a combination lock made of every kind of source at once: the code 2 0 2 6, a penalty after a wrong digit, the alarm after the third |
| **selftest-fpga** | VHDL | the board itself checked: each switch on its LED, every LED and segment lit, then one at a time, the digits counting 0 to F; the buttons choose the test |

On a board that has not all an FPGA example uses (a Tang Nano 20K has no switches and no 7-segment display), the new project's
bench has the missing parts beside the board, wired to its header pins; Try it on the bench shows and uses them.

The Papilio One has no part of its own for them but its clock and its serial port: they are all on its wings, on the pins each design leaves
free. **They are not on the same pins from one example to the next** (LD0 is on A4 in gates-fpga and on A6 in blinky-fpga), so the breadboard is wired again
between two examples; the bench and the constraints file say which pin each part is on. Silinx takes the wings' I/O as at 3.3 V: check the board's jumpers, which set it.
The **Gadget Factory Papilio One + VGA** has a VGA connector on its wing B (B0 to B9: VSYNC, HSYNC, blue, green, red, as on Gadget Factory's LogicStart MegaWing) and
the other parts on the pins left: choose it for vga-fpga, whose picture its bench then shows. A vga-fpga project made for the
Papilio One by an earlier Silinx has a picture 27 % too fast: set its board again in Design Properties, and the FPGA's DCM makes its pixels' clock.

With a board chosen, New Project's *Example:* list says **(shows nothing on this board alone)** after an example whose LEDs,
display and other outputs are all on the board's headers: it works, but nothing is seen until you wire parts to them (its bench
shows which). They are every one but uart-fpga (its serial port) on the Papilio One, and vga-fpga on a board with no VGA connector of its own,
unless you choose the board with its VGA (the ones named "+ VGA" or "+ PmodVGA"); the Papilio One + VGA says it of the same examples but vga-fpga.
On the CrossLink-NX Evaluation Board + VGA, whose clock is slower than the 25 MHz of a pixel, vga-fpga says **(no picture: its 12 MHz clock is slower than a
pixel's)** instead: no part you wire gives it a picture.

They run on every board of the Silinx toolchain: the Basys2-100 / 250, Nexys2-500 / 1200 and
the Spartan-3E Starter Kit (Spartan-3E; the kit's display on its headers J1, J2 and J4, its switches 4 to 7 on its FX2 connector), the Nexys3,
the Atlys, the Mimas V2 and the EDGE Spartan 6 (Spartan-6), the iCEBreaker, the ULX3S (its switches 4 to 7 on its header J1), the OrangeCrab (its display, LEDs, switches and buttons on its Feather headers, its first LEDs its RGB LED; buttons 2 and 3, LEDs 3 to 7, switches 4 to 7 and a serial port on pins that the example leaves free, the others warned), the Colorlight i5 (its LEDs, display, switches and buttons on its extension
board's Pmods), the STEP-MXO2 (its switches 4 to 7 on header pins its LEDs and buttons leave free) and the MachXO3LF Starter Kit, the CrossLink-NX Evaluation Board (on its Raspberry Pi header and its Pmods), the Certus-NX Versa (on its own switches, buttons and UART and its Pmods), the Tang Nano 9K, the Tang Nano 20K, the Tang Nano 4K (on its headers, its keys and its LED; not uart, micro80 nor selftest), the Tang Nano 1K (on its headers, its keys and its RGB LED; not micro80 nor selftest), the Tang Primer 20K (on its Dock's Pmods), the Tang Primer 25K (on its Dock's Pmods and header J3, its first two LEDs the Dock's own), the GateMate evaluation board, the Basys 3 and
the Nexys A7, the Arty A7, the Cmod A7-35T (its display, LEDs and switches on its DIP pins), the Arty S7-50, the Boolean Board and the Urbana, the Zybo Z7, the Arty Z7, the PYNQ-Z1, the PYNQ-Z2 and the Cora Z7, and the Cyclone V's
DE0-CV, DE1-SoC and DE10-Nano ([boards and toolchains](boards.md)). The Spartan-3E Starter Kit, with no 7-segment display, runs gates-fpga only. What a board lacks (a display,
switches) is on its Pmods or its headers, as the constraints say; vga needs a VGA connector (on the iCEBreaker, a PmodVGA). The
iCEBreaker with its PmodVGA has no switches: the examples' first ones are the buttons they leave free, on while held. The
UPduino v3, a DIP module on a breadboard, has the LEDs, switches, buttons and four-digit display on its headers. Its display's decimal point is on the header's pin for LD0, which the examples leave free (their first three LEDs are
the board's RGB LED); in a design of yours without `LED_LOW`, LD0 is there and the point has no pin. On the iCEstick and the UPduino v3 wire the switches and the buttons to GND
(active low): their FPGA has pull-ups only. A project made there by an earlier Silinx reads a switch or a button not wired as on:
use Auto-assign from Board in I/O Pin Planning and set `SW_LOW` and `BTN_LOW` to `true` in its top (gates-fpga has none: make its
project again). On the Tang boards and the GateMate board a header's switch or button with nothing
wired reads as off, but three of the Tang Nano 20K's switches (SW1, SW5, SW6), whose lines its board pulls up. selftest-fpga does not
build on the Tang Nano 4K and 1K (its eight switches: four on their headers). On the
Spartan-3E boards Silinx's tests also build them with Xilinx ISE 14.7, the toolchain's reference, with no warnings, but
micro80-fpga's (XST's on the light8080 core's unused parts) and selftest-fpga's one: XST makes its mode register a state
machine of four one-hot states and trims the fourth (`WARNING:Xst:2677 - Node <mode_3> of sequential type is unconnected`),
harmless.

The examples' sources are in the repository, in [examples/](../../../examples/): each top file's first lines say what
the design does and what each button, switch and LED is.

## The processor boards' examples

Six programs, made for the [processor boards](processor-boards.md) and
named with the board's suffix: `blinky-arduino`, `blinky-pico`, `uart-esp32`… Each has its board, its breadboard and its parts wired on
the bench. The Explorer 16/32 and the PICDEM 2 Plus have the first five, not uart; the PICDEM 4 has blinky, traffic and lock.

| Example | What it teaches |
|---|---|
| **blinky-…** | the LEDs and the time: blinky-fpga's knight rider, in a program |
| **traffic-…** | a state machine in a program: the pedestrian crossing |
| **stopwatch-…** | a time counted and shown while the buttons are read |
| **clock-…** | a clock set with its buttons |
| **lock-…** | the combination lock, its code and its penalty |
| **uart-…** | a serial port: each character received sent back and shown |

## The multi-device examples

A project of several devices, or of a Zynq board's two sides, on one bench ([a bench of several devices](bench-devices.md)):

| Example | On its bench | What it teaches |
|---|---|---|
| **uart-avr** | an Arduino Uno and a Basys2 | a UART between a program and an FPGA |
| **spi-avr** | an Arduino Uno and a Basys2 | an SPI master in a program, its slave in the FPGA |
| **i2c-avr** | an Arduino Uno and a Basys2 | the same over I²C, its address and its pull-ups |
| **regs-avr** | an Arduino Uno and a Basys2 | an FPGA's registers written and read by a program, from one register map |
| **uart-fpga-pic24** | an Explorer 16/32 and an FPGA board | a PIC24's UART and its character LCD |
| **uart-fpga-pico** | a Raspberry Pi Pico (CircuitPython) and an FPGA board | a UART from CircuitPython |
| **uart-fpga-esp32** | an ESP32 DevKitC (MicroPython) and an FPGA board | a UART from MicroPython |
| **uart-fpga-microbit** | a BBC micro:bit v2 (MicroPython) and an FPGA board | a UART from the micro:bit |
| **adc-pmod** | a Basys 2, a Pmod AD1 and a potentiometer | an A/D converter read over SPI |
| **adc-xadc** | a Basys 3 and a potentiometer | an FPGA's own A/D converter, the XADC (built by AMD Vivado) |
| **uart-zynq** | a Zybo Z7 | a Zynq's two sides, its program's serial port |
| **gpio-zynq** | a Zybo Z7 | a pin of the logic driven by the processor |
| **regs-zynq** | a Zybo Z7 | registers in the logic, over AXI4-Lite |
| **irq-zynq** | a Zybo Z7 | an interrupt from the logic to the processor's program |
| **crc-zynq** | a Zybo Z7 | a C function in the processor or in the logic, compared |
| **uart-two-fpga** | a Basys2 and a Nexys2 | two FPGAs over a UART, the modules both use in the Library |

## The guided labs

Four examples come with a guided lab, a step-by-step tutorial opened beside the project (*Project ▸ Guided Labs…*),
each step checked on the project by *Check Step*:

| Lab | Example | Its steps |
|---|---|---|
| First steps | **gates-fpga** | Check Syntax, the simulation, an output added to the schematic, its pin on the board |
| A state machine | **traffic-fpga** | the state diagram, the simulation, a new output of the state machine, the synthesis |
| The clock and the board | **blinky-fpga** | the board, the clock's pin and period, the simulation, twice as fast, Implement Design, the bitstream |
| Try it on the board | **stopwatch-fpga** | Try it on the board, the test bench, the reset moved to SW7, Try it again |

They are in English and Portuguese. A link opens a lab with its example:
`…/Silinx/#open=example:stopwatch&lab=stopwatch-emulator`. A teacher writes labs of their own (*Add Source ▸ Guided
Lab*): see [teaching with Silinx](teaching.md#guided-labs) and [the features](features.md#guided-labs).
