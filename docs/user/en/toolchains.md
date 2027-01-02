# The toolchains

[User's guide](README.md) · English

The reference: the Silinx toolchain, AMD Vivado and Intel Quartus Prime, and programming the board. In short:
[Boards and toolchains](boards.md).

## Synthesis and bitstreams (the Silinx toolchain)

The Xilinx families are implemented by the Silinx toolchain, with no Xilinx tool. Silinx no longer synthesizes with Xilinx
ISE 14.7 (XST): a project that chose XST builds with the Silinx toolchain, its console saying so when it opens, and a device
only XST implemented (the Spartan-3, the Spartan-3A, the Virtex-4, -5 and -6, the Spartan-6's -T parts) is for design and
simulation, with no implementation.

**The Silinx toolchain:** the synthesis (*Synthesize - Yosys*)
synthesizes any design with Yosys compiled to WebAssembly, in parallel Web Workers. Its *Optimization* (Process Properties) is **Fast**, **Area** or
**Speed**. Fast, the default of a new project, maps the design once and Place & Route makes one placement: the quickest build. Area also synthesizes as Speed does and keeps the smaller netlist (by slices, then LUTs), with one placement. Speed tries the mappings for speed, its state machines of 8 states or more one-hot, and keeps the
fastest; Place & Route makes several placements and keeps the fastest (by nextpnr on the Spartan-3E 32 for a design of up to
100 slices, eight up to 500, four up to 2000, two above). On the iCE40, the ECP5 and the Gowin, where the three Optimizations synthesize alike, Speed places and routes with ten of nextpnr's
seeds and keeps the fastest (four for a design of over 2000 cells, two over 8000): 5 to 8 % faster on average on the examples than Fast, their
whole implementation about 15 to 20 s instead of 4; the console and the timing report give each seed's frequency. These three families have a fourth Optimization, **Maximum**: Speed with up to 40 seeds,
for five minutes at most (a large design still gets the seeds Speed gives it), about 2 % faster than Speed on average on the examples and no smaller; where the five
minutes end it, the number of seeds tried depends on the computer's speed and load, so the same design can come out different on another computer or from one run to the next; the console says how many were tried. On the Spartan-6, Place & Route makes three placements at every Optimization, routes the connections of each one's slowest paths again on the pins of their LUTs that are reached soonest (a LUT's inputs are interchangeable: its equation is written for the pins it gets, and it computes the same function, #10332), and keeps the fastest (a period about 16 % shorter on average by ISE's timing, on eight designs): no clock and no path at a pad slower by Silinx's timing; the console gives the period before and after. A project made before these three is Fast (its Speed and Normal). Implement Design and Generate Programming File do not
synthesize again while the synthesis is up to date (the design's sources, top, device and Optimization
unchanged). For the **Basys2-100 and Basys2-250
(XC3S100E / XC3S250E-CP132), the Nexys2-500 and Nexys2-1200 (XC3S500E / XC3S1200E-FG320) and the Pano Logic G1 (XC3S1600E-FG320)**
Silinx also places and routes (nextpnr) and writes the bitstream: the device descriptions ship with
Silinx, and the bitstreams it writes for the tested designs are byte for byte those ISE's bitgen writes for the same routing (ISE's DRC finds no error in them). The same holds in the
local server for the Spartan-6 boards, the **Nexys3, the Atlys, the Mimas V2 and the EDGE Spartan 6** (XC6SLX16 / XC6SLX45-CSG324,
XC6SLX9-2CSG324, XC6SLX9-2TQG144; the Atlys's seven-segment display and VGA on its VHDCI connector; the Mimas V2's display has three
digits, a fourth's enable on a header pin), and in the browser edition (#2103, #7337, #7364). The Mimas V2 is programmed over
its USB by Numato's MimasV2Config, which writes its SPI flash: *Generate Programming File* writes the flash's
bitstream as a binary too (`build/<top>_prom.bin`, StartUpClk Cclk, byte for byte ISE's `bitgen -g Binary:yes`), and the
console's last line says how to program it (#6956). The toolchain
is the project's: its device offers the toolchains that implement it (*Project ▸ Design Properties ▸ Toolchain*, or
*This project* in *Tools ▸ Toolchain Settings*, with the project's programmer and cable, in the Silinx application; the
browser edition, whose only toolchain is the Silinx one, has no Toolchain Settings: *About Silinx* lists the families it
implements), and the Silinx toolchain is a new
project's on these boards, so students need nothing else for them; a device the Silinx toolchain does not implement (the
Spartan-3, the Virtex-5…) has no implementation (design and simulation only). The
usual processes then run Silinx's own flow on this machine: *Synthesize - Yosys* (Yosys),
*Translate* and *Map* (the netlist and the constraints read, then packed into slices and I/O
sites: by nextpnr on the Spartan-3E, by Silinx on the Spartan-6), *Place & Route* (nextpnr's placement and routing, checked against
the bit database's routing switches, static timing against the UCF's PERIOD constraints), *Generate Programming File* (`build/<top>.bit`, and
`build/<top>_prom.bit` for the PROM), with the same console, process icons, Stop and *Design
Summary* (utilization, timing) as with ISE; *Configure Target Device* programs the board as usual
and *View Implemented Design (FPGA)* shows the routed design; *Back-annotate Pin Locations* adds the
pads the placer chose to the UCF and *View Technology Schematic* draws the netlist of its synthesis
(Yosys's LUTs, flip-flops, carry chains, block RAMs…, by instance of the design); *Generate
Post-Synthesis Simulation Model* writes that netlist as a VHDL model of UNISIM primitives (and in
Verilog), synthesized with the generics the test bench gives the design (its integers and its booleans,
as the levels of the buttons, switches and digit enables an example's test bench drives and reads), for *Simulate
Post-Synthesis Model*; *Generate Post-Translate* and *Post-Map Simulation Model* write, as ISE's
netgen does, models of SIMPRIM primitives in VHDL and Verilog: the translated netlist, and the packed
design with each slice as the elements its configuration uses (LUTs, F5 / FX multiplexers, the carry
chain, flip-flops or latches with their inverters), the pads, clock buffers, block RAMs, multipliers
and DCMs (functional, no timing); *Generate Post-Place & Route Simulation Model* writes the routed
design so, and its timing as an SDF file (`build/netgen/par/<top>_timesim.sdf`: every connection's
delay and every element's, from the static timing, within 1.2 % of ISE's on the same routing), which
*Simulate Post-Place & Route Model* applies (the delays, the glitches a gate filters, the setup
checks reported as timing violations); *Generate Text Power Report* writes an estimate of the design's power
(`build/<top>.pwr`, laid out as XPower's report and said to be an estimate): the device's static
power and the dynamic power of the routed design's clocks, logic, signals and I/Os at the switching
rates of XPower's vectorless estimate, with coefficients fitted to XPower 14.7 on the examples
(there its total is within 10 % of XPower's in 22 of 28 builds, and 32 % over at worst, stopwatch-fpga on
the Basys2-100; its dynamic power alone is 0.4 to 3.8 times XPower's;
`node scripts/measure-power.mjs --compare`). No process needs ISE. Besides logic, carry chains, wide multiplexers and flip-flops it takes block
RAMs, multipliers, distributed RAMs, shift registers (SRL16) and DCMs (any DCM site, more than one
per design, each clock output on a global buffer its dedicated path reaches; `INST "u" LOC =
"DCM_X1Y0"` picks the site, `u1/u` inside an instance). On the 7-series and the Spartan-6 a multiplier takes the registers around it
into its DSP block when they start at 0, or at no value, and are reset to 0; one that starts at another value stays in flip-flops,
as do the bits of its output register reset to 1: the design does what its source says, with a longer path. A design the Silinx toolchain cannot implement yet (a feature not in the bit
database, a net it cannot route) fails with the list of what is missing. The supported devices' descriptions and bit databases ship with Silinx: the Silinx toolchain
needs no ISE at all (the Spartan-3E Starter Kit's XC3S500E-FG320 is the Nexys2-500's chip and
package). Developers can build another package's description from an ISE
(`packages/silinx-fpga/research/s3e-route/build-device.mjs`, into `~/.silinx/devices/`) once its pads are in the bit
database. The open
toolchain also takes **the Spartan-6 boards (Nexys3, Atlys, Mimas V2, EDGE Spartan 6)** in the local server, to a bitstream ISE's bitgen
writes byte for byte for the same routing (in the browser edition too, #2103: [docs/OPEN-TOOLCHAIN.md](../../OPEN-TOOLCHAIN.md)). From the command line: `node packages/silinx-fpga/research/s3e-route/open-flow.mjs <project
folder> <out folder>`.
Beyond Xilinx, it takes **the 1BitSquared iCEBreaker** (Lattice iCE40UP5K-SG48): Yosys's `synth_ice40`,
nextpnr-ice40 and icepack, to `build/<top>.bin`, its pins written as a PCF (programmed into its SPI flash from Silinx: over WebUSB in the browser, or with openFPGALoader locally, #2298).
The examples run on it with their seven-segment display and switches on its Pmods 1A and 1B, and LEDs 5 to 7 on P1B2 to P1B4 while the design does not use
switches 1 to 3, as uart does not (take a PmodSWT off then, #10934); vga on the
**1BitSquared iCEBreaker + PmodVGA**, a Digilent PmodVGA in those Pmods. It takes **the Lattice iCEstick** too
(iCE40HX1K-TQ144, #6637): every example fits its 1280 LUTs, its switches on its header J1, its buttons (both
active low, wired to GND) and the display's anodes on J3, the display's segments on its Pmod; vga on the **Lattice iCEstick + VGA** (the colours on the Pmod, the syncs
on J3). Its `.bin` goes into its SPI flash through its FT2232H, as the iCEBreaker's. It takes **the tinyVision.ai UPduino v3** too (v3.0 and
v3.1, the same iCE40UP5K-SG48 on a DIP-48 module for a breadboard, #6638): its RGB LED, its 12 MHz oscillator (on pin 20 once
its OSC jumper is shorted) and its FT232H's UART; its header J3 has GND on pin 7 and the 12 MHz output on pin 8, two names that the first
boards' silkscreen has exchanged (the maker's errata, #10722); the examples' LEDs, switches and buttons (active low, wired to GND) and their four-digit display (its decimal point on LD0's pin, there while the design leaves it free) on its headers, a breadboard; vga on the **tinyVision.ai UPduino v3 + VGA** (its VGA on J2's 19 to 24 and J3's 9 to 12, where the display was). Its SPI flash is programmed over its FT232H, as the iCEBreaker's.

On the Spartan-6 the Silinx toolchain needs every clock to come in by a clock pin (GCLK): a clock made by the design's own logic, gated
(`clk and enable`) or divided (a counter's bit), stops Place & Route with a message that names it. Clock everything with the board's
clock and use an enable instead: `if rising_edge(clk) then if enable = '1' then …`, `always @(posedge clk) if (enable) …`. Both edges
of a clock can be used, by flip-flops, LUT RAMs and block RAMs alike.

Known limit: the Silinx toolchain does not synthesize an instance whose `inout` is connected to one bit or a
slice of a bus (`pad u (d, en, io[0]);`), an `IOBUF`'s `IO` too: *expression 'resx' not supported by synthesis* (#10874).
Connect it to a whole bus or to a one-bit port, or write the tri-state in the language, bit by bit, in a generate loop too:
`assign io[i] = en ? q[i] : 1'bz;`. On the Spartan-6 none of these routes (above).

An `inout` port that your design only reads (`ps2c <= 'Z';`, as many PS/2 receivers have it) is built as an input.

A bit of a port in the constraints file is the one with that index in your source, whatever range the port is declared of:
`led<0>` is `led(0)` of a `std_logic_vector(0 to 7)` too, and a port `(7 downto 4)` has `led<4>` to `led<7>`.

With nextpnr (every family here but the Spartans), the timing report judges each clock against its own constraint: the one of
your constraints file, or, for a PLL's or an oscillator's output, its own frequency; two clocks of different periods, each at its
own. A clock you give no constraint shows its
frequency and "no constraint"; when no clock has one, the Design Summary says "No clock constraint".

On the 7-series, an experimental family (#3146), it takes **the Digilent Basys 3** (XC7A35T-CPG236), **the Digilent
Nexys A7** (XC7A100T-CSG324, #3145), **the Digilent Arty A7-35 / 100** (XC7A35T / XC7A100T-CSG324, #6635) and **the Digilent Cmod A7-35** (its -35T, XC7A35T-CPG236,
the Basys 3's part, #6636; the Cmod A7-15's XC7A15T has no Project X-Ray database: AMD Vivado's alone, the only toolchain its Synthesis Tool offers, #8943): in the local server when Silinx is the project's synthesis tool (AMD Vivado is the
default there), and in the browser edition (#3143: about 6.5 MB downloaded on the first run, then kept; the Basys 3's `.bit`
the local server's byte for byte): Yosys's `synth_xilinx`, nextpnr-himbaechel's xilinx
micro-architecture, and the `.bit` written from nextpnr's FASM on Project X-Ray's database; its timing is nextpnr's estimate,
with delays fitted to Vivado's and conservative against its timing (0.7–0.95 times its Fmax on the same netlist, #3875). Every
example builds on them with no warning, its clock at the board's 100 MHz (#3147; stopwatch with the best of 3 seeds), but micro80,
which reaches 96–99.8 MHz on nextpnr's estimate on the 100 MHz boards and says so (#12095), and
runs on them in Try it. Process Properties ▸ *Place & Route (7-series)*: *Best of 3 seeds (router2)* (off
by default, one seed) has nextpnr route it three times and keeps the fastest: about 3 % more Fmax for three times the
time (#3825). The `.bit` is compressed when the XDC sets `BITSTREAM.GENERAL.COMPRESS`, as the boards' do: about 300 KB
instead of 2.19 MB on the Basys 3 (#3876). The Zynq-7000's programmable logic goes the same way on **the Digilent
Zybo Z7-20 / 10** (XC7Z020 / XC7Z010-CLG400, #4680), AMD Vivado still the local server's default; its processing system,
the Cortex-A9, runs a bare-metal C program (below). Every example builds on both with no warning, its clock at the board's 125 MHz,
but micro80, which reaches 91–100 MHz on nextpnr's estimate (#4877, #12094; Vivado meets 125 MHz on it) and says so. So does
**the Digilent Arty Z7-20 / 10** (#4682; its programmable logic, the same parts), its examples' display and extra switches
on its Pmods and its shield header, micro80 and pong below 125 MHz there (95–124 MHz), and
**the Digilent PYNQ-Z1** and **the TUL PYNQ-Z2** (#4692), their XC7Z020 and the examples' pins the Arty Z7-20's: the same builds; and **the Digilent Cora Z7-10** and **Cora Z7-07S** (#4692), with the examples' display, switches and LEDs past its two RGB ones on its Pmods and its shield header.
The Z7-07S's XC7Z007S is the XC7Z010's die with one ARM core and fewer resources: it is built with the XC7Z010's databases, its `.bit`
under its own ID code, and a design that takes more than its 14,400 LUTs, 28,800 registers, 50 block RAMs (36 Kb) or 66 DSPs is
refused, saying what it takes too many of. No bitstream of AMD Vivado's and no board has confirmed the XC7Z007S's yet. The Spartan-7's XC7S50 (CSGA324,
-1 and -2, #6842) goes the same way on **the Digilent Arty S7-50** (its 12 MHz oscillator, the examples' display, LEDs
and switches on its Pmods), the **RealDigital Boolean Board** and the **RealDigital Urbana** (their 100 MHz clock, their
own display; the Urbana's switches, buttons and display at 2.5 V), AMD Vivado still the local server's default: every
example builds on the three with no warning.

On these **Zynq-7000 boards** (#4679):

- **The programmable logic** (the PL), as an Artix-7's: the examples, the Silinx toolchain in the
  local server and the browser (the XC7Z010's and XC7Z020's bit and chip databases, #4680; the XC7Z007S by the XC7Z010's, #4692), AMD Vivado on the local
  server. *Configure Target Device* loads the `.bit` over JTAG: the chain is the processing system's ARM DAP (IDCODE
  0x4BA00477, IR 4) then the PL's TAP, which iMPACT's view and openFPGALoader find (#4683). Try it draws the boards as they are, the examples' display, LEDs and switches on a breadboard on their Pmods (#4684, #5641).
- **The processing system** (the PS, the Cortex-A9): a bare-metal C program in the device's `ps/` folder, set up by
  Silinx's own `ps7_init` (the clocks, the pins). **Compile PS Program** builds it, in the browser too; **Run PS Program**
  loads it over JTAG, on the local server, through OpenOCD, which you install. Configure the programmable logic first: *Run PS
  Program* then connects the two sides. If you configure it after the program, run the program again; the console says so,
  with a warning when the program uses the programmable logic. This connection was not seen on a real board yet. A register map on AXI4-Lite joins it to the
  programmable logic, and Simulate and Try it run both sides together, its UART on a serial terminal (the examples
  `uart-zynq` and `regs-zynq`; [a bench of several devices](bench-devices.md)).
- **The program's memory:** the on-chip memory's 192 KB, or, on the Arty Z7, the Cora Z7 and the PYNQ-Z2, the board's DDR (the device's
  Properties, *PS program's memory*): compile the program again after changing it. *Run PS Program* sets the DDR up, trains it
  and tries it before it loads the program, and says so if it does not work. **It was not tried on a real board yet.**
- **Started from an SD card:** *Compile PS Program* also makes a boot image, `BOOT.bin`, in the project's
  `build/nodes/<device>/ps/out/` (in the browser, *Download BOOT.bin*). Copy it to the root of a microSD card whose first partition
  is FAT (its other files stay), eject the card properly, set the board's boot jumper to SD and turn the board on: the program starts with no computer. The image
  also configures the programmable logic when the device's bitstream is up to date: run *Generate Programming File* first, then
  *Compile PS Program*; after a change to the design, run both again and copy the file again. If the program uses the
  programmable logic and the bitstream is missing, out of date or too large, a warning says so, and the program would find nothing there. The program and
  the bitstream, packed, must fit together in 192 KB, even for a program that runs in the DDR: roughly 2,500 LUTs beside
  a small program, less with much block RAM filled; the examples take 2 to 16 KB.
  If the clocks, the programmable logic or the DDR do not start, the program does not either, and nothing is said. A wrong or damaged `BOOT.bin` may start nothing, or
  a broken program; Silinx's part of it changes nothing that lasts on the board (not its flash, not its fuses), so the way back
  is the jumper on JTAG, or the card taken out, and the board turned off and on. What your own program does is its own. **It was not tried on a real board yet.**
- **From Python, with PYNQ:** on a board that runs [PYNQ](https://github.com/Xilinx/PYNQ) (its makers publish images for the PYNQ-Z1 and the PYNQ-Z2),
  a design with a PS–PL register map can be used from a Jupyter notebook instead of a C program. Run *Generate Programming
  File*, then **Write PYNQ Overlay**: it writes four files in the project's `build/nodes/<device>/pynq/` (in the browser, a zip to
  download): the bitstream, its description (`.hwh`), a Python driver and a starter notebook. Copy the four into one
  folder of the board's Jupyter and open the notebook: `load()` configures the programmable logic, and each register has its `read_…()`
  and `write_…(value)`. The PS's C program is not used, and a function moved to the programmable logic, the EMIO lines and the
  register map's interrupt are not described to PYNQ: the notebook reads and writes the registers, and is not interrupted.
  It was tried with PYNQ 2.7's and 3.0.1's own Python on a computer, memory in place of the board: they read the registers, their addresses and
  the clock as the design has them, and the driver and the notebook run. **Neither the bitstream nor the driver has run on a real board yet.**
- **What is not there yet:** the DDR of the Zybo Z7 and the PYNQ-Z1, a boot image with a bitstream
  larger than the 192 KB hold (#4692), and debugging the program on the board (#4691).
- **Timing:** the boards' clock is 125 MHz (the Ethernet PHY's); micro80 (its light8080 core) and pong on the Arty Z7 and the PYNQ boards
  are below it by nextpnr's estimate and say so (#4877, #3803); Vivado meets it.
It takes **the Radiona ULX3S-12f / 25f / 45f / 85f** too (Lattice ECP5, LFE5U in CABGA381): Yosys's `synth_ecp5`, nextpnr-ecp5
and ecppack (Project Trellis), to `build/<top>.bit`, its pins written as an LPF, loaded into the FPGA by *Configure Target Device* (the
local server's openFPGALoader -b ulx3s, or the browser over WebUSB, #2298). The examples run on it with their seven-segment display and their switches 4 to 7 (gp8, gn8, gp9, gn9; the first four its DIP switch) on its GPIO header J1; vga on the
**ULX3S + VGA-12f / 25f / 45f / 85f** (the Radiona ULX3S + VGA), a VGA connector on that header.
It takes **the GsD OrangeCrab** too (Good Stuff Department's Feather board, an LFE5U-25F in csfBGA285 at speed 8, #6639):
the same flow, its pins from its examples' constraints. The examples run on it with their display, LEDs, switches and buttons on
its Feather headers' 20 pins (a breadboard): LD0, LD1, SW0..SW3, BTN0, BTN1, the 4-digit display; the first LEDs of an example are its RGB LED. Buttons 2 and 3, LEDs 3 to 7,
switches 4 to 7 and a serial port for a USB-UART adapter (`rx` on 0, `tx` on 1: its USB goes to the FPGA) are on pins that others of these have, each there only
while the design leaves its pins free (#10934): traffic and isqrt have all they use. With an LED on MISO, SCL or SDA, plug in no FeatherWing that uses that pin: it would
drive the same line, or take the LED's changes for a bus. The ports with no pin (led<3..7> of most examples) are warned; vga on the **GsD OrangeCrab + VGA**,
whose header has room for LEDs 3 to 7 too (1, 6, 5, SCL and SDA, active low: no I2C FeatherWing there with them, #10934), and, while
the design does not use LEDs 4 to 6, for switches 1 to 3 on their pins (gates).
*Configure Target Device* writes the `.bit` into its SPI flash through its DFU bootloader (hold its button while plugging it in):
the local server's openFPGALoader -b orangecrab, or the browser over WebUSB (DFU).

It takes **the Colorlight i5** too (#6640: the i5 v7.0 module, an LFE5U-25F in CABGA381, in its usual extension board), the
same flow; its pins from LiteX's board file. The examples run on it with their LEDs on its extension board's Pmod P5 and
their display, switches, buttons and VGA on its other Pmods (P2..P6), each pin said in the constraints; the module's own LED
D2 (active low) is left to your designs. It is loaded into the FPGA by *Configure Target Device* on the local server
(openFPGALoader -b colorlight-i5, over the extension board's DAPLink), not from the browser.
It takes **the STEP-MXO2 V1.1** (Lattice MachXO2, LCMXO2-1200HC in csBGA132) and **the MachXO3LF Starter Kit-lf / l** (Lattice
MachXO3, LCMXO3LF-6900C or, on the MachXO3L kit, LCMXO3L-6900C in caBGA256) too: Yosys's `synth_lattice`, nextpnr-machxo2 and
ecppack (Project Trellis), to `build/<top>.bit`, their pins written as an LPF (#6184). The examples run on them with their LEDs,
switches, buttons and display on their headers (the STEP-MXO2's switches 4 to 7 on the pins of the header's LD0, LD1, BTN0 and BTN1, there only while
the design does not use those, as the examples do not, #10932); vga on the **STEP-MXO2 V1.1 + VGA** and
the **MachXO3LF Starter Kit + VGA-lf / l**. No simulation models yet. *Configure Target Device* loads the `.bit` into the FPGA's
SRAM: the local server's openFPGALoader (`-b machXO3SK`, `-b step-mxo2_v1.1`) or the browser over WebUSB (#6200), through the
kit's FT2232H or the STEP-MXO2's STEP-FT232H module on its JTAG header.
It takes **the Lattice CrossLink-NX Evaluation Board** (CrossLink-NX, LIFCL-40-9BG400C) too, and the CrossLink-NX's and the
Certus-NX's other parts on a bare chip (the LIFCL-17 and LIFCL-40, the LFD2NX-40): Yosys's `synth_lattice`, nextpnr-nexus and
prjoxide (Project Oxide), YoWASP's package downloaded on first use (7 MB), to `build/<top>.bit`, the pins written as a PDC, Lattice
Radiant's constraints (#9212). The examples run on it with their LEDs, switches and buttons on its Raspberry Pi header (in a top
with the level generics, its own D3..D16, DIP switch and buttons PB0, PB1 and GSRN first, active low), their display and UART on
its Pmods; vga on the **Lattice CrossLink-NX Evaluation Board + VGA** (its VGA on PMOD0 and PMOD1; the other
examples' display on PMOD2 and JP5, #10933). *Generate Post-Synthesis
Simulation Model* writes Yosys's netlist, simulated with Silinx's own models of the Nexus's cells, on both families (no Post-Place & Route
model; a cell Silinx has no model of, as the PLL, is an error that names it). *Configure
Target Device* loads the `.bit` into the FPGA's SRAM, until the board is powered off, through the board's FT2232H: the local
server's openFPGALoader (`-b crosslinknx_evn`) or the browser over WebUSB; not verified on a board. The file is read whole first:
one cut short or damaged, or for another device, is not sent; the first boards' engineering samples have another IDCODE, and are
refused. Its SPI flash is not written from Silinx.
It takes **the Lattice Certus-NX Versa Evaluation Board** (Certus-NX, LFD2NX-40-8BG256C) the same way, at its 25 MHz (#9212). The
examples run on it with their buttons on its PUSHBUTTON1…3 and CAM_RST, their switches SW0…SW3 on its DIP switch SW10 and
SW4…SW7 on PMOD1's pins 7…10 (all active low, pulled up), their LEDs on PMOD2 (in a top with `LED_LOW`, its own D18…D25), their
four-digit display on PMOD0 and PMOD1 and their UART on its USB's; its own digit D36 is a design's port `hex0` (A…G, the point,
active low); vga on the **Lattice Certus-NX Versa Evaluation Board + VGA** (its VGA on PMOD0 and PMOD1's pins 1 and 2). Programmed
as the CrossLink-NX's board (`-b certusnx_versa_evn`).
It takes **the Sipeed Tang Nano 9K** too (Gowin GW1NR-9C): Yosys's `synth_gowin`, nextpnr-himbaechel-gowin (Project Apicula)
and gowin_pack, Silinx's JavaScript port of Apicula's (its `.fs` Apicula 0.32's on the examples but for what a later Apicula corrects, such as the inputs' clamp), to `build/<top>.fs`,
its pins written as a CST, loaded into the FPGA by *Configure Target Device* (the local server's openFPGALoader -b tangnano9k, or the browser over WebUSB, #2298). The examples run on it with
their first six LEDs its own, the last two, their switches, buttons and display on its headers (every port needs a pin there); vga on the **Sipeed Tang Nano 9K + VGA**,
where the other examples run too, their display on J7's other pins and pin 37 of J6 (#10933): leave the HDMI, the two LCD connectors and the
memory card's slot empty with it, whose lines these are.
Its header J7's pins 79 to 86 are at 1.8 V, as its own LEDs and buttons (the FPGA's bank 3); its other header pins are at 3.3 V. The
7-segment display's segments CB to CG, DP and AN0, and on the VGA board all the VGA but R0 and VSYNC, are on those: a part made for 3.3 V
needs a level shifter there.
On every Gowin but the Primer 25K's, the inputs have their PCI clamp on, as with Gowin's own tools (Silinx left it off before): never drive an
input above its bank's voltage. `PCI_CLAMP=OFF` on the port's `IO_PORT` line of the CST turns it off.
On every Gowin, wide functions are made of LUT4s, not of its MUX2_LUT5 to LUT8 multiplexers: smaller circuits, and on most of the
examples faster ones; a design whose slowest path is a very wide multiplexer (64 inputs) is slower so.
nextpnr did not check the timing of a dual-port block RAM's second address; as Silinx runs it, it does (#6847). A design with a
dual-port memory may now report a lower clock frequency than it did, or a timing violation that was hidden before: the design has not
changed, the report was wrong.
It takes **the Sipeed Tang Nano 20K** too (Gowin GW2AR-18C, #6641), the same way (its `.fs` as the Tang Nano 9K's):
the examples' first six LEDs are its own LED0…LED5, the last two on its header J5; their switches are on J5 (the last on J6), their
display's segments on J6 and its anodes on J5 (pins 42, 41, 56 and 54), BTN0 and BTN1 its S1 and S2; vga on the **Sipeed Tang Nano 20K + VGA** (its VGA on J6's 1 to 5 and 8 to 10 and J5's 5 and 6; its LCD connector, HDMI and memory card's slot left empty; no display). Programming it (openFPGALoader -b tangnano20k) is not verified yet.

It takes **the Sipeed Tang Primer 20K** too (Gowin GW2A-18C, its SoM on its Dock, #6642): the same tools (its `.fs` as the
Tang Nano 9K's), loaded by openFPGALoader -b tangprimer20k or the browser over WebUSB (the Dock's BL702). The examples run
on it with their LEDs, switches, buttons and display on the Dock's four Pmods; vga on the **Sipeed Tang Primer 20K + VGA**.

And **the Sipeed Tang Primer 25K** (Gowin GW5A-25A, its SoM on its Dock, #6642): the same tools (its `.fs` Apicula 0.32's
on the examples but for the used pins, which have their own settings alone, #11466; gowin_pack's port of the GW5A, #6864), loaded by openFPGALoader -b tangprimer25k (the Dock's BL616; not from the
browser). The examples run on it with their first two LEDs the Dock's own (#9792) and the others on its Pmod J4, their switches on J5, their buttons and display on J6 and
its header J3; vga on the **Sipeed Tang Primer 25K + VGA**, where the other examples' display is on
J3's pins 7 to 10 and 15 to 22 (#10933; no SDRAM module on J3 with it). The Dock's
two LEDs are on the FPGA's READY and DONE pins, which its `.fs` makes I/O pins: that a design lights them is not verified on a board yet.

And **the Sipeed Tang Nano 4K** (Gowin GW1NSR-4C, #6961): the same tools (its `.fs` as the Tang Nano 9K's), loaded
by openFPGALoader -b tangnano4k (the board's BL702; not from the browser). Its banks are at 1.8 V (the left header's pins, the keys),
2.5 V (the HDMI's pins) and 3.3 V, and its constraints give each pin its bank's I/O standard. The examples run on it with their display
on its header P7 (its DP on P6's pin 1), their LEDs (the first one the board's own, #9792, the others on P6), four switches, BTN2 and BTN3 on P6, BTN0 and BTN1 its keys KEY1
and KEY2 (active low); vga on the **Sipeed Tang Nano 4K + VGA**; isqrt's switches 4 to 7 on the pins of its LD4 to
LD7, there only while the design does not use those LEDs (#10932); not micro80 nor selftest (8 switches and 8 LEDs), nor uart (the board has no
UART; the + VGA board has pins for a USB-UART adapter, P7's 14 and 15, for a design of yours: the examples' display has none there, so they do not build). Programming it is not verified yet.

And **the Sipeed Tang Nano 1K** (Gowin GW1NZ-1, #6984): the same tools (its `.fs` as the Tang Nano 9K's), loaded
by openFPGALoader -b tangnano1k (the board's BL702; not from the browser). The GW1NZ-1 has no DSP (Yosys puts the multipliers in the
logic) and 1152 LUTs. The examples run on it with their first three LEDs the board's RGB LED (#9792), the others and four switches on its header P5, their display, BTN2 and BTN3 on P4,
the display's AN0..AN2 on P5's pins 1 to 3, BTN0 and BTN1 its keys A and B (active
low); vga on the **Sipeed Tang Nano 1K + VGA**; isqrt's switches 4 to 7 on the pins of its
LD4 to LD7, and uart's `rx` and `tx`, for a USB-UART adapter, on those of its SW2 and SW3, each there only while the design does not
use the LEDs or the switches on them (#10932); not micro80 nor selftest (8 switches and 8 LEDs); the + VGA board has eight switches and pins for a USB-UART adapter on P5, for a design of yours: the examples' display has none there, so they do not build. Programming it is not verified yet.
It takes **the Cologne Chip GateMate FPGA Evaluation Board** too (Cologne Chip GateMate CCGM1A1): Yosys's `synth_gatemate`,
nextpnr-himbaechel-gatemate and gmpack (Project Peppercorn), to `build/<top>.bit`, its pins written as a CCF, its Post-Synthesis
model simulated with Silinx's models of the GateMate's cells (#2431). The examples
run on it with their LEDs, switches and buttons on its headers and their display on its Pmods; vga on the
**Cologne Chip GateMate FPGA Evaluation Board + VGA**. Silinx does not program it: openFPGALoader (`-b gatemate_evb_jtag`) loads the `.bit`, outside Silinx
(not in the browser). The CCGM1A2 (two dies) builds too, slowly (nextpnr's router1: pong in about 12 minutes); no board of it here.
On the Cyclone V, an experimental family (#5377), it takes **the Terasic DE0-CV** (5CEBA4F23C7), **the Terasic DE1-SoC** and
**the Terasic DE10-Nano** (5CSEMA5F31C6 / 5CSEBA6U23I7, their FPGA side) when Silinx is the project's synthesis tool (Intel
Quartus Prime is the default): Yosys's `synth_intel_alm`, nextpnr-mistral (Project Mistral's database, about 65 MB, downloaded on
its first use) to `build/<top>.rbf`, loaded into the FPGA by *Configure Target Device* through the board's USB-Blaster
(#5379). Every example builds on the three boards with no warning, its clock at the board's 50 MHz; the multipliers are made
of logic (nextpnr-mistral has no place for the DSP blocks yet). A PLL, the Clocking Wizard's `altera_pll`, is made on the
three boards' parts. How many of a PLL's outputs it routes depends on the pin of its reference: on the DE0-CV 8 from each
of its clocks; on the DE1-SoC 8 from `clock2_50` (PIN_AA16) and `clock3_50` (PIN_Y26), 4 from `clk` (PIN_AF14) and
`clock4_50` (PIN_K14); on the DE10-Nano 8 from `fpga_clk2_50` (PIN_Y13), 4 from `clk` (PIN_V11) and `fpga_clk3_50`
(PIN_E11); with more used, Place & Route stops before it starts, naming the PLL, the pin and the number (Quartus Prime
takes 9). A phase shift or a duty cycle other than 50 %, in an `altera_pll` written by hand, is simulated but stops Place
& Route too. A pin takes its
`WEAK_PULL_UP_RESISTOR`, an `IO_STANDARD` of 3.3-V LVTTL (the default) or 3.3-V LVCMOS and, an output, a `CURRENT_STRENGTH_NEW` of
4, 8 or 16 mA (LVTTL) or 2 mA (LVCMOS), given to a pin, a whole bus or a pattern: Place & Route warns of any other of them, of another
assignment to a pin (`SLEW_RATE`…), of a line it does not read and of a clock on a name the design
does not have; each clock is judged against its own period. An output with an enable (`assign y = en ? a : 1'bz`, an `inout` that the design
drives at times) is not made: Place & Route stops before it starts, naming the ports (Quartus Prime makes them). Every port of the top needs a pin, one the design does not use too:
Place & Route stops before it starts, naming those that have none.
How its circuits compare with ISE's (size and speed on the open-source designs of the design corpus):
[docs/QUALITY.md](../../QUALITY.md). How it is developed, and what may be shipped: [docs/OPEN-TOOLCHAIN.md](../../OPEN-TOOLCHAIN.md);
what is planned: the [issues](https://github.com/pmnmalo/Silinx/issues).

### Xilinx ISE: a device's description, iMPACT

Xilinx ISE 14.7 is no toolchain of Silinx's. It is still used, if you have it, to build the description of a Spartan-3E or
Spartan-6 device Silinx does not ship (`xdl -report`, into `~/.silinx/devices/`) and to run iMPACT; AMD Vivado and Intel
Quartus Prime share its Docker and SSH settings. On Windows, macOS (Intel / Apple Silicon) and Linux, build a private Docker image
once with the kit in [`docker/ise/`](../../../docker/ise/README.md), from your own installer and WebPACK
license (ISE itself may not be redistributed):

```bash
docker/ise/build-ise-image.sh --installer ~/Downloads/Xilinx_ISE_DS_Lin_14.7_1015_1.tar --license ~/Downloads/Xilinx.lic
```

On Windows use `docker\ise\build-ise-image.ps1`. The script checks the installer and x86-64
emulation, builds `xilinx/ise:14.7`, proves the license with a test synthesis and configures
Silinx. The image keeps only what a command-line flow needs (ISE drops from ~18 GB to ~3 GB, all
device families kept); `--full` keeps the complete install and `--families "spartan3e spartan6"`
keeps only some families.

How ISE runs on this computer (*Tools ▸ Toolchain Settings ▸ Installed tools ▸ Xilinx ISE runs*):

| Mode | Description |
|---|---|
| `local` | ISE installed on this machine (Linux/Windows); `settings64.sh` is detected |
| `docker` | an x86-64 image with ISE 14.7 at `/opt/Xilinx/14.7/ISE_DS` (Silinx never pulls images) |
| `ssh` | another machine, over SSH with key-based authentication: with ISE installed (Linux), or with the ISE Docker image (*Docker image on the remote host*), e.g. an Intel Mac, where ISE runs natively instead of emulated as on Apple Silicon |

Only the folder it works in is mounted in the container (at `/work`); no X11 or `$HOME` mount is needed.

## The Artix-7 boards with AMD Vivado

The Basys 3, the Nexys A7, the Arty A7 and the Cmod A7 (Artix-7, an experimental family) are synthesized, implemented and made into a bitstream by
**AMD Vivado ML Standard 2025.2** (free for these parts): a batch Tcl flow
(`build/run.tcl`: `synth_design`, `opt_design`, `place_design`, `route_design`, `write_bitstream`) with the board's
XDC, its utilization, timing summary and design rule check in the Design Summary, its warnings in the console. It runs
in a mode of its own, `vivado` in `~/.silinx/config.json` (`PUT /api/toolchain`):

```json
{ "vivado": { "mode": "docker", "image": "xilinx/vitis-hls:2025.2", "settings": "" } }
```

- `docker`: an x86-64 image with Vivado under `/tools/Xilinx` (`scripts/vitis-hls-image/` makes one); `ssh`: on the
  ssh host of the ISE settings, in that image there (or with Vivado installed there when `image` is empty); `local`:
  Vivado on this Linux or Windows machine (`settings`: its `settings64.sh`, else found).
- Under x86 emulation (an Apple-silicon Mac) an example takes 2 to 10 minutes from synthesis to bitstream.
- The board is programmed with openFPGALoader (`-b basys3`). Vivado runs on the local server only, not in the browser.

The other 7-series families of Vivado ML Standard are Vivado's too (#3895): the **Spartan-7** (XC7S6 to XC7S100; the
Digilent **Arty S7**-50 and -25, RealDigital's **Boolean Board** and **Urbana**: #6643; the XC7S50 the Silinx toolchain's
too, above, #6842), the **Zynq-7000** (XC7Z007S to XC7Z030; the Digilent **Zybo Z7**-20 / -10 and **Arty
Z7**-20 / -10: their programmable logic, the .bit over JTAG, and their processing system's program, above; the XC7Z007S, XC7Z010 and XC7Z020
the Silinx toolchain's too, above) and the **Kintex-7** (XC7K70T, XC7K160T; no board). The Kintex-7's and the other
Spartan-7 and Zynq-7000 parts' Synthesis Tool is Vivado alone. The examples' display, LEDs and switches these boards
lack are on their Pmods. The Virtex-7, no free edition's, is not among the devices.

## The Intel boards with Intel Quartus Prime

Terasic's **DE10-Lite** (MAX 10), **DE0-Nano** and **DE2-115** (Cyclone IV E), **DE0-CV**, **DE1-SoC** and **DE10-Nano**
(Cyclone V; the SoC boards' FPGA side only), each an experimental family, are built by **Intel Quartus Prime Lite**
(free; #5378), which you install yourself, on the local server: `build/<top>.qpf`, `<top>.qsf` (the device, the
sources, the project's QSF pins), `<top>.sdc` (the clocks of the QSF's `# create_clock` lines) and `run.sh`
(`quartus_map`, `quartus_fit`, `quartus_sta`, `quartus_asm`). Its mode is `quartus` in `~/.silinx/config.json`:

```json
{ "quartus": { "mode": "local", "image": "", "path": "" } }
```

- `local`: Quartus on this Linux or Windows machine (`quartus_sh` on PATH, or `path` its `quartus/bin`, which only the
  file sets, or its usual installation folders); `docker`: an x86-64 image with Quartus; `ssh`: on the ssh host of the
  ISE settings. Quartus does not run on macOS.
- The Design Summary shows Quartus's utilization (ALMs or logic elements, registers, pins, memory), its worst slack and
  Fmax per clock, its warnings.
- *Generate Programming File* makes the `.sof`, then the file the board is loaded with (#5379): `<top>.rbf` for the
  Cyclone IV and V, `<top>.svf` for the MAX 10. *Configure Target Device ▸ Program FPGA* loads it into the FPGA's SRAM
  with **openFPGALoader** through the board's on-board USB-Blaster (`-c usb-blaster`; the DE1-SoC's and DE10-Nano's
  USB-Blaster II, `-c usb-blasterII`, needs its firmware, Quartus's `blaster_6810.hex`, which Silinx finds in a local
  Quartus). The configuration flash (the MAX 10's own, the EPCS) is written with Quartus's programmer.
- The examples run on every DE board (#5380): their switches, LEDs and KEYs the board's own, their 4-digit display (its
  segments and digit enables) on the GPIO header, the board's HEX displays not used yet.
- In the browser edition these boards have their pins and constraints (QSF) only.

## Programming the board

Programming loads the `.bit` into the FPGA's configuration SRAM (volatile). In the browser it goes
over USB (WebUSB: Chrome or Edge on a computer, Chrome on an Android tablet), with no tool; running
Silinx locally, the supported tools are Digilent Adept (`djtgcfg`), ISE iMPACT, xc3sprog,
openFPGALoader and **adepttool**.

**Basys2 on macOS**: Digilent Adept is not available for macOS; use *adepttool* (open source,
the Basys2's on-board USB), which Silinx uses automatically when `djtgcfg` is not installed:

```bash
brew install libusb python
./scripts/install-adepttool.sh     # installs into ~/.silinx/adepttool (own virtualenv)
```

The script applies `scripts/adepttool-silinx.patch` (claims the USB interface, required on macOS,
takes the board's USB endpoints from the board, and adds the XC3S250E/500E/1200E/1600E IDCODEs). If you
installed adepttool before and use a board other than the Basys2, run the script again: Silinx says so in
the console. Tested on a real Basys2-250: JTAG scan
(XCF02S + XC3S250E) and programming with DONE.

### Platform Flash PROM: boot at power-up

On the **iMPACT** page, select the PROM in the JTAG chain (Basys2: XCF02S) for *Program PROM*
(erase → write → verify), *Verify*, *Erase*, *Back up PROM* (saved in `build/prom-backup/`) and
*Reload FPGA from PROM*. The image is `build/<top>_prom.bit`, generated with `StartUpClk:CCLK` by
*Generate Programming File*. To boot from flash at power-up, set the mode jumper to **ROM**
(Basys2: JP3). Uses `scripts/xcf_prog.py` (adepttool) over the board's USB; the browser edition does
the same over WebUSB (`core/xcf.js`, Chrome / Edge, Chrome on Android), its backup downloaded as `prom-<date>.bin`.

### SPI flash behind the FPGA: the EDGE Spartan 6

The EDGE Spartan 6's W25Q80DV SPI flash is not a JTAG device of its own: the iMPACT page shows it after the FPGA
(*SPI flash · behind the FPGA*); selected, *Program Flash* writes `build/<top>_prom.bit` into it, verified unless *Verify
after programming* is unticked, with openFPGALoader through the FPGA's SPI-over-JTAG bridge over the board's USB
(`openFPGALoader -c ft2232 --fpga-part xc6slx9tqg144 -f --verify`, #7480). The FPGA loads it at every power-up (its mode
pins are fixed to Master SPI). Running Silinx locally only; writing is all openFPGALoader does there (no verify, erase,
back-up or reload of its own). Checked on a real board: programmed, verified and booted after a power cycle (#7148).

openFPGALoader writes the flash through a small bitstream of its own, `spiOverJtag_xc6slx9tqg144.bit.gz`, which
`make install` puts in its share folder (`/usr/local/share/openFPGALoader/`). An openFPGALoader built from source and
not installed cannot open it (`Error: fail to open …/spiOverJtag_xc6slx9tqg144.bit.gz`): *Program Flash* then fails
with the console line *ERROR: openFPGALoader's spiOverJtag bitstreams were not found: install openFPGALoader (make
install), or set OPENFPGALOADER_SOJ_DIR to its spiOverJtag/ folder before starting Silinx* (#7922). Either fixes it:
`sudo make install` in its build folder, or `OPENFPGALOADER_SOJ_DIR=<openFPGALoader's source>/spiOverJtag` set in the
environment Silinx starts from.

