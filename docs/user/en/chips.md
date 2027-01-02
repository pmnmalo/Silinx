# From an FPGA to a chip

A design you wrote for an FPGA board can become a real chip: free tools turn its Verilog into a layout, and
[Tiny Tapeout](https://tinytapeout.com) puts many small designs on one chip. This page says what must change in the
design, how Silinx checks it, and how to export it. Silinx makes the project; the layout is made by other programs.

## What changes

| On an FPGA | On a chip |
|---|---|
| Every register starts at its initial value: the configuration loads it. | A register starts at any value. Only a **reset** sets it, so every register that matters needs one. |
| A counter that starts from 0 can make the reset at power-up. | That counter starts at any value too: the reset must come **from a pin**. |
| Block RAMs, and memories with first contents. | A written memory is made of **flip-flops**: 1 KB takes about 0.31 mm² on SKY130. Its first contents are lost. A ROM is only logic. |
| Clock managers, clock buffers, the FPGA's own parts. | None of them: one clock, from a pin, and what the parts did written in your HDL. |
| The pins the board has. | The pins you are given. Tiny Tapeout has 8 inputs, 8 outputs and 8 that can be either. |
| A mistake costs a new bitstream. | A mistake stays. Simulate the design from its reset, not from its initial values. |

## An example: reaction-chip

**reaction-chip** is a reaction timer written to be a chip: press the button, wait for the lamp, press again, and the
display shows the hundredths of a second you took. New Project offers it under **Circuit**. What to look at in it:

- **No register has an initial value**, and each one is set where `rst` is `'1'`. Its test bench starts with the reset.
- **3 inputs and 9 outputs:** the two digits share the seven segments' pins, and one more pin says which digit is lit. The
  four digits of an FPGA board take 12 pins.
- **Its chance comes from you:** a counter that runs all the time, read when you press, sets the wait. A chip has no other
  source of it here, and a counter with a reset is easy to simulate.
- **Its times are generics**, `TICK` and `REFRESH`, for a 50 MHz clock; the test bench makes them short.

Simulate it, then right-click `reaction` ▸ **Check for a Chip**: it is accepted, and the reset it found is `rst`, active high.
Then take out the line `state  <= IDLE;` of `timer.vhd`'s reset and run the check again: it is refused. The simulation still looks
right, since a VHDL state starts at the first of its names there; on a chip it starts anywhere. Take out `sel   <= '0';` of `display.vhd`'s
reset instead, and the check accepts it, because the simulation shows the fault itself: `digit` stays unknown, and the test
bench says so. Run both.

## Check for a Chip

**Check for a Chip**, in a module's right-click menu, finds the
registers your reset leaves out, an output that looks right in the simulation only because a comparison or a `case` hides such a register, a reset made by counting at power-up, a memory that needs its first contents, and the FPGA's own
parts (`BUFG`, block RAMs, clock managers). It also warns of latches, three-state signals, clocks made by logic and written
memories, which become flip-flops: 1 KB takes about 0.31 mm² on SKY130, an open process.

Each message has its file and line. The check says which input it took as the reset: make sure it is the one you mean.
When it takes several resets to set every register, a warning says what each one sets: hold them all when the chip powers up.
A processor's design takes a few seconds; **Stop** ends the check.
It tries a few power-ups, not all of them, so a design it accepts can still have a fault: simulate it with its reset too.

## A layout with LibreLane

[LibreLane](https://github.com/librelane/librelane) is a free program that turns Verilog into the layout of a chip. *File ▸ Export
Project (.zip)…* with **LibreLane (chip)** gives it one module of your design, whatever you drew or wrote it in: choose the **Top module**, the
**Clock period** and the **Process**. Check for a Chip runs first, and a design with an error makes no file.

When the check cannot finish (it stops after 20 seconds, or its simulation does not run), Silinx does not know whether your reset sets every register. It
says why and asks whether to export all the same. Say yes only if you have looked for the registers your reset leaves out: the project is then marked
**reset not checked**, in its `README.md` and its Verilog, and the tools that make the chip do not find such a register for you.
The same goes for Tiny Tapeout, below.

Unzip it, and in its folder run the command its `README.md` gives: `librelane --pdk sky130A config.json`. You install LibreLane yourself, on
Linux or macOS; Silinx does not run it. A small design takes a few minutes. At the end LibreLane says whether the layout
keeps the process's rules and matches the design.

- **The timing is not met:** give a longer clock period, in `config.json` or in a new export.
- **`PDN-0185`, insufficient width:** the design is only a few gates, too small for the power grid. The README has the two settings to add.

**reaction-chip**, exported so, gave this layout, which keeps the rules (DRC) and matches the design (LVS). The figures are those of one run, on 30 December 2026,
with LibreLane 3.1.1 and the process kit `sky130A`, version `18519922fbe6` of open_pdks: other versions give others.

| Its layout | |
|---|---|
| Size | 100 × 111 µm, about 0.011 mm² |
| Cells | 541, 72 of them flip-flops |
| Clock | 20 ns (50 MHz) met, with 10.5 ns to spare in the slowest case (100 °C, 1.6 V) |

LibreLane warned of 11 signals a little slow to change in that slowest case (0.80 ns, for a limit of 0.75 ns): a warning, not an error.

## A place on a chip with Tiny Tapeout

[Tiny Tapeout](https://tinytapeout.com) makes chips that hold many small designs, one of them yours. **Tiny Tapeout (chip)**, in the same window, writes the
project it takes. Check for a Chip runs first; then you give the title, your name, a description, the size in tiles, the licence and the pin of each port.
Silinx submits nothing: unzip the project, put it in a GitHub repository of yours, and submit it yourself.

- **It becomes public:** Tiny Tapeout publishes the designs it receives, and the licence you give it cannot be withdrawn.
- **You write the datasheet**, `info.md` in its folder `docs`: Silinx leaves its three parts empty.
- **Too many ports:** there are 8 input pins, 8 output pins and 8 that can be either. A display of four digits may not fit.
- **The reset** of your design is on the pin `rst_n`, whatever its level. Silinx looks for the level in the design. When the
  port's name suggests the other one, it asks you to choose the pin; when it is not sure, it proposes one, marked "(level not shown)", and says so. Look in your source: with the wrong level the chip
  never leaves its reset.
