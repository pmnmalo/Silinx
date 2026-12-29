# Try it on the board

[User's guide](README.md)

Try it runs the design on a drawing of the real board, wired by its constraints: flip the switches,
press the buttons, and watch the LEDs, the 7-segment displays and the VGA monitor, at the board's real speed. No
board needed, and nothing to install: it works in the browser, on a tablet too. On a phone the board is fitted to the
screen's width, and its switches and buttons are repeated under it, large enough for a finger. A processor board
runs on its own drawing, with its bench ([processor boards](processor-boards.md)), and a bench's boards side by side
([a bench of several devices](bench-devices.md#try-it-on-the-bench)).

![The stopwatch-fpga example on an emulated Basys2](../../images/emulator-basys2.webp)

**Try it** in the device's row's menu (or the toolbar's Try it) runs the project's top module on its board, in the same view as a bench's Try it (a
bench of one board): Try it is the one way to run a design on its board, the same for a board alone and for every
board of a bench. It checks the design first (Check Syntax, the pins) and runs it again when you save a change. The
board opens in the *Design* task, beside your sources; its messages are in the console there. The Try it bar under the
bench holds **Run** / **Pause**, **Step** (one clock cycle of the FPGA), **Power cycle** (back to time 0) and the
**Rate** against real time (real time, the fastest it can, or slower). Below the bar, each FPGA has its box (its model,
its engine, its Watch, oscilloscope and analog inputs), and a processor board its USB serial terminal.

## Boards

The Basys2, Nexys2, Nexys3, Atlys, Basys 3, Nexys A7, Arty A7, Cmod A7 (its RGB LED too), Spartan-3E Starter Kit, iCEBreaker, iCEstick, UPduino v3, ULX3S, OrangeCrab (its RGB LED and its button too), Colorlight i5, STEP-MXO2, MachXO3LF Starter Kit, CrossLink-NX Evaluation Board, Certus-NX Versa, Tang Nano 9K, Tang Nano 20K, Tang Nano 4K, Tang Nano 1K, Tang Primer 20K, Tang Primer 25K, Zybo Z7,
Arty Z7, PYNQ-Z1, PYNQ-Z2, Cora Z7, Arty S7, RealDigital's Boolean Board and Urbana (both their 4-digit displays, DISP2 a design's `seg_d1`, `dp_d1` and `an_d1`), EDGE Spartan 6, the GateMate evaluation board and Terasic's boards (among others) are drawn as they are, their PCB's colour included. On the Zybo Z7, the Arty Z7, the PYNQ-Z1, the PYNQ-Z2 and the Cora Z7 the processing system's parts (the MIO LED and
buttons, PS-SRST) are drawn but not emulated. On Terasic's boards the LEDs, slide switches, KEYs, 7-segment displays (one
port each, not multiplexed, #6762) and the DE2-115's character LCD (its 8-bit bus) are emulated, not the processor
systems' parts. What an example needs and such a board lacks (the Zybo Z7's, the Arty Z7's,
the PYNQ boards', the Cora Z7's and the Arty S7's 4-digit display, LEDs and switches past their own), which the constraints put on its Pmods, is not
drawn for you: place the bench's own parts (LEDs, switches, a display) and wire them to the Pmod pins the constraints
give.

A board's own LEDs light by what the design drives on their pins, whatever its ports are called. The Tang Nano 20K's six,
LED0 to LED5 on pins 15 to 20, light when their pin is low. An example's first six LEDs are these, its last two are on header J5 (pins 51 and 48), and
its display's digit enables are on J5 too (pins 42, 41, 56 and 54). In I/O Pin Planning's Board Resources its own LEDs are
under **LEDs**; those you add on J5 are under **LEDs on J5 (a breadboard)**.

The Tang Nano 4K's LED, on pin 10, lights while the pin is high; the Tang Nano 1K's RGB LED (red on pin 9, green on 11, blue on
10) lights each colour while its pin is low. They are an example's first LEDs, `led[0]` on the 4K and `led[0]` to `led[2]` on the 1K; its other
LEDs are on a header. A project made by an earlier Silinx keeps its pins: its display drives these LEDs' pins, the 4K's with its decimal point, whose LED is lit while
the point is off, and the 1K's with its digit enables AN0 to AN2.

| A Nexys3 and its VGA monitor (the vga-fpga example) | An iCEBreaker and the display wired to its Pmods (the clock-fpga example) |
|---|---|
| ![The vga-fpga example on an emulated Nexys3](../../images/emulator-nexys3.webp) | ![The clock-fpga example on an emulated iCEBreaker, its four digits wired on the bench](../../images/emulator-icebreaker.webp) |

## What it shows

- The LEDs, the multiplexed 7-segment display (its persistence of vision), the switches and buttons; the LEDs and
  displays wired to the board on the bench are shown in the same way.
- The board on the bench's drawing, fitted to the room the Try it panel leaves when it first opens, then zoomed and
  panned as any drawing. The Try it panel scrolls to its last box.
- A **VGA monitor**: the 640×480 picture the design scans out, its sync timing measured and what is wrong with it
  said, in the board's box under the Try it bar, with its **serial terminal** when the board has one.
- A board's **character LCD** (the Spartan-3E and Spartan-3A Starter Kits', the DE2-115's) shows its text on the
  board's drawing.
- A **watch list** of internal signals, and the clock rate, real time or slower. Each signal is named from the top,
  without the top's own name (`led`, `u_u1.q`; its whole path in its tip).
- Two engines: the design **compiled** (tens of millions of cycles per second), or the **event-driven** simulation of
  the HDL, to debug.
- An **oscilloscope** (#5383): two channels, each a one-bit signal of the design or a vector's bit (a port, an internal
  signal: `tick`, `led(0)`) at the board's 3.3 V, with the circuits' oscilloscope's time base (from 10 ns a division),
  scale, trigger, cursors and measurements (frequency, period, duty cycle, Vpp, mean); a channel's waveform recorded
  from when it is chosen. On either engine: the compiled one samples its channels after each rising edge of the clock
  (exact for the design's clocked signals), as its channels' tips say.
- **Analog inputs (XADC)** (#5385): a 7-series design that instantiates the XADC gets a box of its own below the Try it bar, its die
  temperature (°C) and an analog input's voltage (VP / VN or VAUX0..15, 0 to 1 V, as a potentiometer on the Basys 3's
  JXADC), set while it runs and kept through a power cycle, on either engine (#9252). The MCP server's `simulate` sets the same values with its forces
  (the XADC instance's `temp_mc`, `vp_mv`, `vaux6_mv`…, in thousandths). On the bench, a circuit wired to the board's analog header sets its channel
  itself (#9268): a potentiometer's wiper on JXADC1 is VAUX6, VAUXP − VAUXN from 0 to 1 V, and the box no longer sets
  that channel.

## Watching a signal on the oscilloscope

1. Put a signal on a channel, either way:
   - in the oscilloscope's box, its **CH1: pick a signal…** or **CH2: pick a signal…** list: every one-bit signal of
     the design and every bit of a vector, by its name from the top (`tick`, `led(0)`);
   - in the **Watch**, add the signal (**Add a signal to watch…**), then its row's **CH1** or **CH2** (a one-bit
     signal's row).
2. The scope names each channel's signal at the top of its case, in its probe's colour (**CH1 tick**), and measures it
   under its screen. Turn its time base (**HORIZONTAL** − / +) down to the signal's period: 100 ns a division for a
   12.5 MHz clock.

The Watch's signals and the oscilloscope's channels and settings are kept in the project (`emulator` in its
`silinx.json`, for each top module) and come back when Try it runs again; a signal no longer in the design
is left out, as the console says. The MCP server's `set_process_properties` sets them too (its `emulator`: `{ watch,
scope: { ch1, ch2, tdiv, vdiv, source, level, edge, mode } }`), and its `try_it` measures them: `scopes: { basys2:
{ ch1: 'an(0)', tdiv: 0.001 } }` says at the end "basys2's oscilloscope: CH1 an(0) f 250 Hz, T 4 ms, D 75 %, Vpp 3.3 V,
Vavg …".

## Pressing the buttons

A button clicked (or tapped) stays down, lit, until the design has run with it as long as a real press, a tenth of a
second of the board's time, so that a design's debouncer takes it when Try it runs slower than real time; never
longer than a second, though: the event-driven engine, far slower, lets it go after a second, and a debounced design
then needs the button held down longer (Shift+click). A click made while
Try it is paused is kept in the same way: the button stays down, and the design takes the press once it runs
again (*Run*). **Shift+click** holds a button down until it is Shift+clicked again; *Power cycle* lets
every button go.

An FPGA, alone or on a bench of several devices, can also run what the tools built (the post-synthesis to post-place &
route models, chosen in *Try it Properties…*), to see that the synthesized design still does what the HDL said. For a
board alone, *Try it Properties…* is in its row's menu in the Design pane; its built models can be simulated as waveforms
too (*Simulate Post-… Model*).

Next: [Boards and toolchains](boards.md). In detail: [the features](features.md).
