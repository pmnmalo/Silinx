# The toolchain's architecture

What takes a design to a `.bit` in Silinx: the process, the tools, what is the toolchain and what is not, how a family
fits in, and how a result is checked. Other documents go deeper: [OPEN-TOOLCHAIN.md](OPEN-TOOLCHAIN.md) (how the bit
database is measured, the legal basis), [TOOLCHAIN-SEPARATION.md](TOOLCHAIN-SEPARATION.md) (the package's separation),
[QUALITY.md](QUALITY.md) (size and speed against ISE).

## What is the toolchain

**The toolchain is the package `silinx-fpga`** (`packages/silinx-fpga`): from HDL as flat Verilog, or a Yosys netlist, to
the `.bit`. It works without the IDE, as a library (`runFlow(spec, io)`) and a command line (`silinx-fpga build`). Not
everything on the way from a design to a programmed board is in it:

| Part | Where | Is it the toolchain? |
|---|---|---|
| The drawings (schematic, ASM, FSM, truth table, Petri net, circuit), the C of Silinx HLS: the HDL they generate | `core/`, `web/js/` | No, the IDE: the toolchain receives their HDL |
| The HDL front end: VHDL and Verilog elaborated into one flat Verilog module, the `synthesis translate_off` / `translate_on` sections blanked, the line numbers kept (`core/translate-off.js`, #3901) | `core/synth-front.js`, `core/synth-verilog.js` | No, the IDE, given through `io.frontEnd`; alone, the package reads Verilog only |
| The synthesis's scripts and what Silinx adds around Yosys (state machines, carry chains, LUT resynthesis) | `src/synth-open.js`, `synth-fsm.js`, `carry-chain.js`, `lut-resynth.js` | **Yes** |
| Yosys, nextpnr | npm: `@yowasp/yosys`, `@silinx/nextpnr-himbaechel-*` | Dependencies of the toolchain, in WebAssembly |
| Pack, place, route, timing, power, bitstream | `src/fpga/` | **Yes** |
| The device descriptions and the bit databases | `devices/`, `bitdb/` | **Yes**, its data |
| The steps' order, the families' back ends | `src/open-steps.js`, `open-flow-core.js`, `open-flow-backends.js` | **Yes** |
| The simulation models (post-synthesis to post-route) | `core/flow-models.js` (the iCE40's, ECP5's, Gowin's, GateMate's, Nexus's and 7-series': `core/flow-models-nextpnr.js`, Verilog netlists of their cells, #2299, #4362, #2431, #9212; the 7-series' routed design's sites' cells made UNISIM's again, `core/xc7-routed.js`; the GateMate's and the Nexus's post-synthesis one only), given through `io.simModels` | No, the IDE |
| Running the flow: a process on disk, a Web Worker in memory | `server/open-flow*.js`, `web/js/open-flow-*.js` | No, the IDE's hosts of `runFlow` |
| Programming the board | `core/adept.js`, `core/xcf.js`, `server/programmer*.js` | No, the IDE |
| Xilinx ISE 14.7 | `server/ise.js` runs it; the user installs it | No: another tool, and the open flow's oracle |
| AMD Vivado ML Standard | `server/vivado.js` runs it; the user installs it | No: another tool, the 7-series' vendor flow and the only one of the Kintex-7, the Spartan-7's parts but the XC7S50 and the Zynq-7000's but the XC7Z007S / XC7Z010 / XC7Z020 (#1649, #3895, #4680, #4692, #6842) |

## The process

```text
 drawings, C ──> HDL ──> front end ──> flat Verilog
                                          │
                 ┌────────────────────────▼─────────────────────────┐
                 │ runFlow (silinx-fpga)                            │
                 │                                                  │
                 │ synth      Yosys synth_xilinx        <top>.json  │
                 │ translate  the netlist and the UCF read          │
                 │ map        pack: Silinx's (S6), nextpnr's (S3E)  │
                 │ par        place, route, check       routed.xdl  │
                 │ trce       static timing             timing.txt  │
                 │ bitgen     from the bit database     <top>.bit   │
                 │ prombit    the same, for the PROM    _prom.bit   │
                 └────────────────────────┬─────────────────────────┘
                                          ▼
                              Configure Target Device
```

ISE's flow has the same stages: XST, NGDBuild, MAP, PAR, TRCE, BitGen.

The synthesis reads a memory's `rom_style` and `ram_style` from the HDL (#7065): a VHDL attribute specification on the signal
(its value may be a generic) or a Verilog attribute instance on the memory. `"block"` makes a block RAM. `"distributed"` makes LUT
RAM for a RAM and LUTs for a ROM, as XST does. `"logic"` and `"registers"` make LUTs and flip-flops. A style the device cannot
build is left out with a warning, and Yosys chooses: distributed RAM on an iCE40 or a GW5A, or a block RAM read with no clock.
On the 7-series and the Spartan-6 a ROM in LUTs is mapped apart from the logic around it (#7179, `src/synth-rom.js`): light8080 with its 512 × 32
microcode ROM in LUTs takes 286 LUTs on the 7-series, against 539 mapped as one. Its LUTs are named `<rom>_luts.…`. The
families of 4-input LUTs keep one mapping: apart, the Spartan-3E's ROMs are 2 to 4 levels deeper.

The chain is `OPEN_CHAIN` in `src/open-steps.js`. Optional steps go into it: the simulation models, the pins
(`pin2ucf`), the power estimate (`xpwr`), the FPGA view. The synthesis does not run again while it is up to date.

## The engines

Map and Place & Route have one engine in the application, nextpnr (#2137); a project saved with another
(`impl.engine` `silinx` or `auto`, Process Properties' choice of #2136) moves to it:

| Family | Map | Place & Route |
|---|---|---|
| Spartan-3E | nextpnr packs the design at Place & Route | nextpnr |
| Spartan-6 | nextpnr packs the design into the sites of Silinx's packer (`fpga/s6/`) | nextpnr |

On a Spartan-6, nextpnr's Map is the default since its parity (#3138, #3139, #3140): nextpnr packs Yosys's netlist into the
sites of Silinx's packer and places them, its pads and clocks by its own rules (`fpga/s6/nextpnr-pack.js`); Silinx checks
the sites are the same, then routes with nextpnr. Process Properties' Map (Spartan-6) can still be Silinx (`impl.s6Map`
`silinx`, the MCP tool `set_process_properties`'s `s6_map`): nextpnr then places the sites of Silinx's packer, the pads,
global buffers and the JTAG's BSCANs fixed by Silinx's rules first (the ports without a LOC on bonded pads of their bank's
VCCO, #4950), the rest, the block RAMs and DSPs too, by nextpnr (Silinx's own Spartan-6 placer removed, #4776).

After nextpnr's routing of each of the Spartan-6's three seeds, Silinx routes its critical connections again (#10332,
`fpga/s6/faster-pins.js`), every site where it is: nextpnr routes to the LUT pins it is given (the packer's, A1, A2 … in
order), and a LUT's inputs are interchangeable, some reached sooner than others. Each connection of each clock's slowest path
takes the pin of its LUT, and the route on switches no other net has and the bit database knows, that make the period the
shortest by Silinx's timing; the net that was on the pin takes the one left; the LUT's O6 and O5 equations are rewritten by the
same permutation. A RAM's, a shift register's and a route-through's pins stay, and A6 under an O5. A change is kept only when no clock's
period, path between clocks, path at a pad or hold time is worse than nextpnr's routing left it. Each route is searched towards its
pin, by the least that is left to it from each tile (`fpga/s6/route-bound.js`, #11467), which finds the route a search by delay alone does. The seed kept is the
fastest after this step; the routing check, the timing, the bitstream and the models read its routed design. The figures, by Silinx's
timing and by ISE's trce: [research/s6](../packages/silinx-fpga/research/s6/README.md).

There is no fallback: where nextpnr cannot start (its chip database not downloaded yet, offline) Place & Route fails,
saying so. **nextpnr replaced Silinx's placer and router** (decided in #2131; parity in #2135, #2797; removed in #2137, the
Spartan-3E's placer and router, and #2824, the Spartan-6's router, its placer kept for the sites nextpnr is given fixed:
pads, global buffers, block RAMs, DSPs; their parts other modules use are in `fpga/device-sites.js`, `fpga/place-common.js`,
`fpga/route-check.js`, `fpga/clock-reach.js`). The open synthesis counts the slices as nextpnr packs them (`slice-estimate.js`, #2529). The Post-Map model is written
from nextpnr's packing: its routed design without the routing (#2530).
The micro-architectures live in the fork `pmnmalo/nextpnr-spartan`. What stays Silinx's in any case: the timing, the bitstream
and their data. nextpnr's routed design is converted to XDL (`fpga/nextpnr-xdl.js`), which those steps read.

## The layers

```text
 The IDE          editors, processes, front end, simulation models, programmer
                     │ spec, io
 The orchestrator runFlow: the steps, the log, the report; names no family, no engine
                     │ backendOf(spec.family).mount(ctx)
 The back ends    spartan3e │ spartan6 │ ice40 │ ecp5 │ gowin │ gatemate │ xc7 │ (a new family)
                     │
 The tools        Yosys │ nextpnr │ Silinx's packer (S6, the slice count) │ timing │ bitgen
                     │
 The data         device descriptions │ bit databases
```

### `io`: the outside world

Everything outside the flow comes through `io`, so the same flow runs in Node (files on disk) and in the browser (files
in memory): the sources, the constraints, the device, the bit database, Yosys, nextpnr, the files written, the report.
The list is at the top of `src/open-flow-core.js`. nextpnr is one hook by micro-architecture:
`io.nextpnr.spartan3e`, `io.nextpnr.spartan6`, `io.nextpnr.ice40` (with icepack: `pack(asc)`), `io.nextpnr.xc7` (the 7-series', #3146), `io.nextpnr.ecp5` (with ecppack: `pack(config)`), `io.nextpnr.gowin`, `io.nextpnr.gatemate` (with gmpack: `pack(config)`).

### The back ends

A family is an object (`src/open-flow-backends.js`, #2360):

```js
{
  id: 'spartan3e',
  steps,        // optional: its steps, [{ id, label, needs }], run in this order (#2387); the Xilinx families' when not
                //   given (open-steps.js XILINX_STEPS: ISE's names, the processes' labels)
  mount(ctx),   // { steps: { id: run() }, packed? }: the functions of its steps, with its engines, but the synthesis's and
                //   the simulation models' (runFlow's own); ctx.readNetlist for the step that reads the netlist; the
                //   routed design is the back end's, in its format and file (#2384)
  synth,        // optional: the synthesis, synthesizeVerilog's signature and result: the Xilinx families' synthesizeVerilog
                //   (synth_xilinx and its mappings), another family's scriptSynthesis({ script }) (synth-script.js, #2386);
                //   Yosys's generic synth when not given
  synthName,    // optional: (id, resource) -> the name of a line of the synthesis's report (the Spartan-3E's as XST's)
  constraints,  // optional: the constraints' format { id, read, write } (constraints.js, #2385); UCF when not given
}
```

`registerBackend(backend)` adds a family. A family with no back end is implemented as the Spartan-3E is: the families only ISE
implements never get there, because the server's `openStatus` stops them first.
`test/open-flow-backends.test.js` runs a fake family through the flow and keeps family and engine names out of the orchestrator.

## Adding a family

The plan is in #1953 and #2315. For the open toolchains:

| Family | Synthesis | Place and route | Bitstream | Constraints | Status |
|---|---|---|---|---|---|
| Spartan-3E | `synth_xilinx` | nextpnr | Silinx | UCF | Works, browser and local |
| Spartan-6 | `synth_xilinx` | nextpnr | Silinx | UCF | Works, browser (#2103, #2288) and local |
| iCE40 | `synth_ice40` | nextpnr-ice40 | `icepack` | PCF | Works: local server and browser, nextpnr-ice40 downloaded on first use (#2444); its 12 parts in the interface (#2463), the iCEBreaker board (#2517), the iCEstick (#6637), other boards #2297 |
| ECP5 | `synth_ecp5` | nextpnr-ecp5 | `ecppack`, Project Trellis | LPF | Works: local server and browser, nextpnr-ecp5 downloaded on first use (30 MB); its 10 parts, the ULX3S board and the examples on it (#2302; on its 12F, 25F, 45F and 85F, #8958), the OrangeCrab (#6639); its boards programmed by the local server's openFPGALoader or the browser over WebUSB (the ULX3S's SRAM, #2298; the OrangeCrab's flash through its DFU bootloader, #6639) |
| MachXO2, MachXO3 | `synth_lattice -family xo2` (`xo3` for the MachXO3; `synth_machxo2` is gone from Yosys) | nextpnr-machxo2 | `ecppack`, Project Trellis | LPF | Works: local server and browser, nextpnr-machxo2 downloaded on first use (38 MB); the parts of its two chip databases (the LCMXO2-640UHC and -1200HC/ZE, the LCMXO3L/LF-4300C and -6900C/E), the STEP-MXO2 V1.1 and Lattice's MachXO3LF Starter Kit and the examples on them (#6184); no simulation models yet; its boards programmed by the local server's openFPGALoader or the browser over WebUSB (SRAM, #6200) |
| GateMate | `synth_gatemate -luttree -nomx8` | nextpnr-himbaechel-gatemate | `gmpack`, Project Peppercorn | CCF | Works: local server and browser, downloaded on first use (4 MB); the CCGM1A1 and CCGM1A2, Cologne Chip's evaluation board and the examples on it (#2431); its board not programmed from Silinx (openFPGALoader's); its Post-Synthesis model (Silinx's models of the CC_ cells), no Post-Place & Route one; the CCGM1A2 by router1, slowly, below |
| Gowin | `synth_gowin -nowidelut` | nextpnr-himbaechel-gowin | `gowin_pack`, Silinx's JavaScript port of Apicula's (`src/fpga/gowin/`) | CST | Works: local server and browser, downloaded on first use (32 MB); the GW1NR-9C, the Tang Nano 9K and the examples on it, their `.fs` Apicula's byte for byte (the GW2AR-18C's on the Tang Nano 20K too, #6641, the GW2A-18C's on the Tang Primer 20K and the GW5A-25A's on the Tang Primer 25K, #6642, but its used pins' fuses, #11466, the GW1NSR-4C's on the Tang Nano 4K, #6961, and the GW1NZ-1's on the Tang Nano 1K, #6984, its BANDGAP), the rPLL and the oscillator too (#2303); their boards programmed by the local server's openFPGALoader or the browser over WebUSB (SRAM, #2298; the Tang Primer 25K's GW5A as openFPGALoader loads it, #7043; the Tang Nano 20K's through its BL616, #7134; the Tang Nano 4K and the Tang Nano 1K by openFPGALoader only) |
| Cyclone V | `synth_intel_alm -nodsp` | nextpnr-mistral, `@silinx/nextpnr-mistral` | Mistral's, written by nextpnr-mistral (`.rbf`) | QSF | An experimental family (#5377): local server (beside Intel Quartus Prime), downloaded on first use (66 MB), the browser edition wired but not yet measured (about 2.9 GB of memory); the 5CEBA2 / A4 and the 5CSxA5 / A6, the DE0-CV, the DE1-SoC and the DE10-Nano and the examples on them; no DSP blocks; the `.rbf` not yet checked on a board |
| Xilinx 7-series (Artix-7, Zynq-7000's PL, Spartan-7's XC7S50) | `synth_xilinx` | nextpnr-himbaechel's xilinx, `@silinx/nextpnr-himbaechel-xc7` (#3143) | Silinx, from nextpnr's FASM on Project X-Ray's database (#3144) | XDC | An experimental family (#3146): the Basys 3's XC7A35T and the Nexys A7's XC7A100T (#3145), the Zybo Z7's and the Arty Z7's XC7Z020 / XC7Z010, the PYNQ-Z1's and the PYNQ-Z2's XC7Z020, the Cora Z7's XC7Z010 / XC7Z007S (their programmable logic, the family `zynq`'s back end the 7-series', #4680, #4681, #4682) in the local server (AMD Vivado the default there) and in the browser (#3143: the Basys 3's `.bit` the local server's byte for byte); its timing nextpnr's estimate; every example on these boards, its size and speed below (#3147) |

Done: the routed design is opaque to the orchestrator (#2384); XDL and `open/routed.xdl` are the Xilinx back ends'. The
constraints are one model (`constraints.js`, #2385): the back end says its format, a reader and a writer, UCF by default; the
other formats are #2296. The synthesis is the back end's (#2386): the Xilinx families' `synth_xilinx` with Silinx's mappings,
another family's Yosys script (`scriptSynthesis`), and the report's names (on the
7-series and the Spartan-6 a multiplier's register goes into its DSP when it starts at 0, or at no value, and is reset to 0, as
the DSP's registers do; one with a bit that starts at 1, and the bits an output register resets to 1, stay flip-flops,
`synth-dsp.js`, #9416, #9551); `FAMILY_INFO` needs only a family's name. The steps are the back end's (#2387): its list, each step's label and what it
needs (`orderSteps`), ISE's names for the Xilinx families. A fake family runs in Node and in the browser's worker (#2388,
`web/js/open-flow-worker-io.js`). The iCE40 is the first family on them (#2295, `src/open-flow-ice40.js`): YoWASP's
`@yowasp/nextpnr-ice40` (about 80 MB, every iCE40's chip database) is an optional peer dependency of the package and a development
one of the IDE: the release zip and the published site download it from npm's registry on the first iCE40 run, at
`package-lock.json`'s version and SHA-512, and keep it (`server/nextpnr-ice40-fetch.js`, `web/js/nextpnr-ice40-browser.js`, #2444).
The ECP5 is the second (#2302, `src/open-flow-ecp5.js`, `src/lpf.js`): YoWASP's `@yowasp/nextpnr-ecp5` the same way,
`io.nextpnr.ecp5` with ecppack (`pack(config)`); the families of YoWASP's tools are data in their profiles
(`core/family-profile.js` openFlow: the package, its packer, the browser edition's key) and in the server's `OWN` and `OWN_TOOLS`.
The Gowin is the third (#2303, `src/open-flow-gowin.js`, `src/cst.js`): `@yowasp/nextpnr-himbaechel-gowin`, `io.nextpnr.gowin` with
nextpnr and gowin_pack (`pack(routedJson, family)`: Silinx's port, `src/fpga/gowin/`, on Apicula's database read from the package's
resources: Silinx ships none of Apicula's data; the rPLL and the oscillator ported, `src/fpga/gowin/pll-osc.js`, the I/O logic,
`iologic.js`, the HCLK's dividers, DHCEN, DCS and DQCE, `hclk.js`, the DSPs, `dsp.js` (where Apicula 0.32 is
wrong, not as it: a reset mode left out is synchronous and a `BSEL_MODE` 1, #11456, each register has its own clock and reset, #11457,
#11458, and a parameter may be of any width, #11464: `test/gowin-dsp-registers.test.js`), the differential, MIPI and I3C I/O, `place.js`
(#4333); what the GW1N-9C has not, the other PLLs, DLLDLY, the ADC…, refused by name); a port with no pin is an error (nextpnr-himbaechel-gowin places none), so is what it does not place (`src/gowin-checks.js`, #4352: a
CLKDIV2 not a CLKDIV's only driver, TLVDS_IOBUF; a differential tristate's enable, which it drops, a warning), a
clock's period a comment of the CST given to nextpnr in an SDC (`src/gowin-clocks.js`) and, the fastest one's, as `--freq`: nextpnr
keeps a port's clock on its pad's net, so the SDC names each buffer's output it passes through too (`IBUF`, `BUFG`, `DHCEN`, `DQCE`,
#9929), and each clock is judged at its own period. The I/O departs from Apicula 0.32 in three things: a bank with LVDS or tristate outputs is at their voltage, not at 1.2 V
(#11454: the bank's outputs', else the LVDS standard's; an LVDS output that needs more than its bank's voltage is an error), a pin's drive never depends on
another cell (#11455), and a pin the design uses has no fuse of an unused pin's (#11460: the differential inputs; #11466: every pin of the GW5A, whose `.fs`
is Apicula 0.32's once those fuses are put back;
a drive the GW5A has not at the pin's standard, 24 mA at LVCMOS33, is refused). nextpnr's own chip database is given to it corrected, in memory
(`--chipdb`; `src/fpga/gowin/chipdb-timing.js`, #6847): the generator of YoWASP's 0.11.825 gave the dual-port block RAMs' port B address
checks to the SPX9, four times over (nextpnr's 538fd34, after that package); the dual-port ones have them back and the SPX9 has none.
With another version of the package, or a database without exactly that fault, nextpnr runs on the package's own, and
`test/gowin-chipdb-timing.test.js` fails, so that whoever updates the package sees it: the module goes when the package has 538fd34.
An rPLL's static output divider of 32 has the setting Gowin's tools give it (`SFTDLY`, #11461), and so have the constant byte enables of the
two-port block RAMs of 16 and 18 bits and the GW1NZ-1's single-port and simple two-port ones (#11463; what the latter's seven attributes do is
not known). The reference of these is Apicula's gowin_pack at 2b32dffb (2026-12-22): `test/gowin-vendor-fuses.test.js`.
The GW5A's PLLA (#11459): an output from the input clock (`CLKn_OUT_SEL`), or from it through its divider (`CLKn_IN_SEL`), is so in the
`.fs` (Apicula 0.32 ignores both), in the SDC and in the simulation; output 4's cascade is in the `.fs` alone.
A dual-port block RAM (DPB, DPX9B) with both ports' output registers on, in words under 16 bits, is given to nextpnr with port B's
register made of flip-flops of the fabric (`src/gowin-dual-port.js`, #9864; the GW1N-9C and the GW2A-18C): nextpnr makes them itself there,
port A's too, but gave both ports' the same names and stopped (corrected in its 6458893, after that package; the module goes with it).
The other block RAMs with words under 16 bits are given to it, on the same two chips, as its corrected packer makes them
(`src/gowin-read-enable.js`, #10551): OCE joined to CE, without which some chips lose the word read while the enable is 0 (its b4faf93,
2026-11-26), and the output register of a read port (SDPB) or a ROM made of flip-flops (2dd00aa and b4faf93). On every family, the
address bits a block RAM's port of 16 or 18 bits, or an SDPB's write port of 32 or 36, does not use are tied to 1, not to 0
(`src/gowin-unused-address.js`, #10551; its 188bf1c, 2026-11-30); a RAM the packer would divide into two is divided first, for its halves'
bits. These faults of the chips are nextpnr's authors' finding, on their boards: Silinx's models do not show them, and no board was tried
for Silinx.
An SDPB written in 16 or 32 bits and read in fewer than 16 has its write data moved to the chip's pins (`src/gowin-write-data.js`, #10597):
a port of 16 or 32 bits passes over every ninth data pin, and nextpnr, which numbers the write port's by the read port's width, put its bits
8 and up on the wrong ones, with no message (its 188bf1c still does). The routed design's pins are held to the chip's order for each pair of
widths, and its simulation to the source's; no board was tried.
A single port (SP, SPX9) with nets on its BLKSEL is given to it decoded, on every family but the GW5A (`src/gowin-block-select.js`, #10658):
nextpnr decodes them itself into a LUT that gives CE, but left one or two of its inputs open with contents that need them at 0 (its master
still does, 2026-12-25), and an open input does not read 0 on the chip.
On the GW5A, whose RAMs of 32 and 36 bits nextpnr divides into two only when they are read in the same width, one read in fewer bits is
divided first (`src/gowin-mixed-widths.js`, #10630), a flip-flop and a LUT a bit choosing the half read; one with signals on its BLKSELB is
an error that names it.
A carry chain whose carry in is a signal (`a + b + cin`) begins, in nextpnr's routed design, with an ALU that turns it into a carry; the
pinned package gives that ALU a carry out that also depends on its own carry in, left open. Silinx writes the right LUT in the routed
design (`src/gowin-carry-in.js`, #11824), as nextpnr does since 6030081 (2026-09-13); the module goes when the package has it.
Every LUT is given to it as a LUT4 (`src/gowin-lut-timing.js`, #12073): the pinned package's databases have the delays of the LUT4 alone, and
Yosys also makes LUT1, LUT2 and LUT3, whose paths were left out of the timing, of the placement's and of the routing's. The added inputs are at
0, which nextpnr leaves unconnected: no routing, no other LUT. nextpnr corrected it in its #1850 (2026-10-17); the module goes when the package
has it. The DSP blocks have no delays in nextpnr, its latest version's either (its #1906): a path through a product is still not timed.
The GateMate is the fourth (#2431, `src/open-flow-gatemate.js`, `src/ccf.js`): `@yowasp/nextpnr-himbaechel-gatemate` the same way
(4 MB packed), `io.nextpnr.gatemate` with gmpack (`pack(config)`), the routed design Project Peppercorn's text configuration
(`open/routed.cfg`), the bitstream `<top>.bit`; its constraints Cologne Chip's CCF (`NET` / `Pin_in` / `Pin_out` / `Pin_inout`,
`Loc` and the settings after `|`), a clock's period a comment of it (`# create_clock …`) given to nextpnr in an SDC. Its parts
are the CCGM1A1 and the CCGM1A2 (YoWASP's package has no chip database of the larger ones); the CCGM1A2 is routed by router1
with `--vopt no-cpe-cp`, below. A crash of nextpnr's (a WebAssembly trap with no `ERROR:` line: uart's placement with seeds 1
and 2) is placed and routed again with the next seed, up to three times, each a warning.
The 7-series (#3146, `src/open-flow-xc7.js`) is the first of Silinx's own nextpnr packages on them: `@silinx/nextpnr-himbaechel-xc7` (nextpnr's
xilinx micro-architecture, about 2.8 MB, and a chip database per device beside it, 3.3 MB the xc7a50t's that the xc7a35t takes),
`io.nextpnr.xc7`, and the bitstream from its FASM on Project X-Ray's bit database (`bitdb/xc7/<part>.json.gz`, 0.3 MB the
xc7a35t's). The browser edition publishes them as the Spartan-3E's and the Spartan-6's (#3143): `assets/vendor/nextpnr-xc7/<its
version>/gen|chipdb/` and `assets/<version>/bitdb/xc7/`, a part available where the build found its bit database (the page's
layout `xc7Parts`), fetched into Cache Storage once the page is idle after a project opened, or by the first Implement (#4628); nextpnr routes with router2 as the local server does (about
1.3 GB of the browser's memory for the xc7a35t, its `.bit` the server's), router1 again where router2 stops without an error of
its own, out of memory (`web/js/nextpnr-router-fallback.js`, a warning says so). The XADC has no site in Project X-Ray's bit
database nor in nextpnr's chip databases: a design with one is refused at Place & Route, its cell named (#9252), and is
implemented by Vivado.

Process Properties' Place & Route (7-series) can be the best of 3 seeds (#3825; `impl.xc7Seeds` `3`, the MCP tool
`set_process_properties`'s `xc7_seeds`; off by default): nextpnr places and routes with seeds 1, 2 and 3, the run with the
best Fmax (nextpnr's estimate of the slowest clock) kept, a tie to the lowest seed, a failed seed left out; the log, the
timing report and the report's `par.seeds` say each seed's Fmax and the one kept, and only the kept run's warnings are
given. About 2.7 % more Fmax on the Basys 3's examples (0.780 → 0.801 of Vivado's), for three Place & Routes: the local
server runs them at once in worker threads (`runApart`, on a computer of 8 GB and 4 cores or more), the browser edition one
after another.

Every example builds on the Basys 3 and the Nexys A7 with no warning, each clock at the boards' 100 MHz by nextpnr's
estimate (#3147, `test/open-flow-xc7-server.test.js`, which holds each build to these numbers, measured with nextpnr-xc7
0.3.0, #3875, the stopwatch with the best of 3 seeds, its project's: up to 15 % more LUTs, the registers within 10 %, the
frequency up to 15 % lower). The LUTs are nextpnr's count (each 6LUT and 5LUT, its feed-throughs
included): Vivado counts a LUT site once, about 4–13 % fewer on blinky, vga and micro80 (#3160); Vivado's numbers on
every example are below.

| Example | Basys 3: LUTs | registers | MHz | Nexys A7: LUTs | registers | MHz |
|---|---|---|---|---|---|---|
| gates | 1 | 0 | – | 1 | 0 | – |
| traffic | 79 | 60 | 142.6 | 81 | 60 | 142.6 |
| blinky | 93 | 134 | 158.9 | 93 | 134 | 154.0 |
| pong | 252 | 215 | 102.1 | 251 | 215 | 107.4 |
| stopwatch | 169 | 207 | 101.2 | 170 | 207 | 100.8 |
| clock | 141 | 164 | 132.8 | 141 | 164 | 133.9 |
| vga | 115 | 58 | 136.7 | 115 | 58 | 131.8 |
| isqrt | 69 | 87 | 154.7 | 69 | 87 | 157.9 |
| uart | 105 | 142 | 161.8 | 107 | 142 | 156.3 |
| micro80 | 157 | 187 | 115.4 | 157 | 187 | 106.2 |

Against AMD Vivado ML Standard 2025.2 (#3760, part of #3145: Vivado cannot read nextpnr's FASM, so the Spartan-3E's
byte-identical check does not carry over), each example on both boards is built three ways by
`scripts/xc7-vivado-compare.mjs` (Vivado on the ISE runner's machine, alone, one build after another; weekly, in the
Quality workflow before the ISE comparison, its results pushed to the branch `quality-results` as that one's, #3834): Silinx's open flow;
Vivado's own flow from the HDL, as the application's Vivado flow runs it (the example's settings: Speed, its effort
level); and Silinx's netlist placed and routed by Vivado with no optimisation, then written as a bitstream (Vivado's
DRC and `write_bitstream`'s on Silinx's synthesis, its LUTs counted Vivado's way). `test/xc7-vivado-comparison.test.js`
checks the recorded results (`test/xc7-vivado-comparison.json`): Vivado builds every example with the expected warnings
(those of `test/vivado/examples.test.js`), routed, its clock met, DRC clean; Silinx's netlist passes Vivado's DRC and
`write_bitstream`, its clock met, the same registers; the open flow's LUTs and frequency within bounds of Vivado's; and
this table is the results'. The LUTs: the LUT sites with logic (Vivado's count), Silinx's with nextpnr's feed-throughs
in parentheses (#3160).

What it shows (Vivado 2025.2, the examples together; the open flow's columns with nextpnr-xc7 0.3.0, #3875): Silinx's open
flow takes fewer LUTs than Vivado does (1,181 against 1,267 on the Basys 3; up to 1.3 times on pong, 0.5 times on micro80),
and about half as many again in feed-throughs; Silinx's synthesis placed by Vivado takes 1,162. nextpnr's frequency
estimate, its delays fitted to Vivado's (#3516) and the DSP48E1 timed, is 0.7–0.95 times Vivado's timing of the same
netlist (nextpnr's placement less compact than Vivado's), 0.74 times Vivado's own flow's (the geometric mean): every
example still meets the boards' 100 MHz on it, stopwatch with the best of 3 seeds, but micro80 since its ROM's upper half is timed
(#12094, #12095). With nextpnr-xc7 0.1.2 it was 1.2–1.75
times Vivado's on the same netlist, stopwatch's 2.2 times (its DSP48E1s not timed). Vivado accepts every netlist of
Silinx's: no DRC error, one net with no routable load (RTSTAT-10, a warning), its bitstream written. Two netlist details
the comparison handles: a port of one bit (`btn(0 downto 0)`) is a scalar in Silinx's netlist, its pin named so in the
XDC Vivado reads; and Silinx's `.bit` was not compressed where the board's XDC asks for it (BITSTREAM.GENERAL.COMPRESS),
Vivado's is: it is now, in Vivado's packets (#3876, about 300 KB on the Basys 3, as Vivado's).

The Zynq-7000's XC7Z007S (#4692) has no database of its own: it is the XC7Z010's die, so nextpnr takes the XC7Z010's chip
database, the bitstream its bit database under the XC7Z007S's name and ID code (0x03723093), and the flow holds a design to
the part's own counts (DS190), its block RAMs and DSPs before Place & Route
(`packages/silinx-fpga/src/fpga/xc7/die.js`). That it is the same die is openXC7's comparison of the two in Vivado 2024.1
(prjxray-db's pull request 29: the same frame data, tiles, sites and pins, no site barred, a bitstream the same but for the ID code) and
U-Boot's one length for both parts' bitstreams, 16,669,920 bits. Silinx's own check of it, Vivado's `.bit` of stopwatch for
the Cora Z7-07S against Silinx's (`test/vivado/xc7z007s.test.js`: the ID code, the length, the frames, the pins), is in the weekly Vivado
tests and has not run yet; no board has been tried.

The Spartan-7's XC7S50 (#6842, nextpnr-xc7 0.6.0: the Arty S7-50, the Boolean, the Urbana, every example with lock) is
compared the same way: Silinx's open flow takes 1,185–1,258 LUTs against Vivado's 1,356–1,420, its netlist placed by
Vivado 1,190–1,245; nextpnr's estimate is 0.75–0.93 times Vivado's timing of the same netlist on the -1 (0.83 and 0.78
times Vivado's own flow's), slightly above it on the Arty S7's 12 MHz clock (Vivado's placement for 12 MHz), and
0.74–0.89 times on the Urbana's -2 (0.72 times Vivado's own flow's), whose chip database's -2 delays are the -1's divided
by 1.168, Vivado's -2 on the same netlists 1.168 times its -1 on the geometric mean (#7111, nextpnr-xc7 0.7.0: 0.64–0.75
before, the -2 timed with the -1's delays). On stopwatch Vivado advises only on its DSP48E1s' attributes (AVAL-4, REQP-31); RealDigital's XDC does
not compress the `.bit` (the part's whole, 2.2 MB, both flows').

<!-- xc7-vivado-comparison: begin (scripts/xc7-vivado-compare.mjs --update) -->
| Board | Example | LUTs: Silinx (+ feed-throughs) | LUTs: Silinx's netlist in Vivado | LUTs: Vivado | Registers: Silinx / Vivado | Slices: Silinx / Vivado | MHz: Silinx | MHz: Silinx's netlist in Vivado | MHz: Vivado | Vivado's DRC on Silinx's netlist | Vivado's write_cfgmem on Silinx's .bit |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Basys 3 | gates-fpga | 1 (+0) | 1 | 1 | 0 / 0 | 1 / 1 | – | – | – | clean | – |
| Basys 3 | traffic-fpga | 79 (+16) | 85 | 75 | 60 / 60 | 38 / 28 | 143 | 187 | 174 | RTSTAT-10 | – |
| Basys 3 | blinky-fpga | 93 (+84) | 95 | 99 | 134 / 134 | 76 / 55 | 159 | 194 | 220 | RTSTAT-10 | – |
| Basys 3 | pong-fpga | 252 (+137) | 245 | 198 | 215 / 215 | 143 / 109 | 102 | 132 | 143 | RTSTAT-10 | – |
| Basys 3 | stopwatch-fpga | 169 (+132) | 162 | 143 | 207 / 195 | 128 / 90 | 101 | 107 | 124 | DPIP-1, DPOP-1, DPOP-2, RTSTAT-10, AVAL-4 | – |
| Basys 3 | clock-fpga | 141 (+142) | 128 | 118 | 164 / 164 | 120 / 75 | 133 | 160 | 199 | RTSTAT-10 | – |
| Basys 3 | vga-fpga | 115 (+46) | 110 | 134 | 58 / 63 | 58 / 49 | 137 | 157 | 163 | RTSTAT-10 | – |
| Basys 3 | isqrt-fpga | 69 (+28) | 66 | 57 | 87 / 88 | 67 / 33 | 155 | 203 | 269 | RTSTAT-10 | – |
| Basys 3 | uart-fpga | 105 (+41) | 116 | 135 | 142 / 150 | 76 / 66 | 162 | 195 | 222 | RTSTAT-10 | – |
| Basys 3 | micro80-fpga | 157 (+53) | 154 | 307 | 187 / 216 | 103 / 118 | 115 | 129 | 136 | RTSTAT-10 | – |
| Nexys A7 | gates-fpga | 1 (+0) | 1 | 1 | 0 / 0 | 1 / 1 | – | – | – | clean | – |
| Nexys A7 | traffic-fpga | 81 (+15) | 85 | 75 | 60 / 60 | 43 / 29 | 143 | 170 | 195 | RTSTAT-10 | – |
| Nexys A7 | blinky-fpga | 93 (+87) | 95 | 99 | 134 / 134 | 82 / 52 | 154 | 185 | 232 | RTSTAT-10 | – |
| Nexys A7 | pong-fpga | 251 (+141) | 245 | 198 | 215 / 215 | 146 / 101 | 107 | 127 | 153 | RTSTAT-10 | – |
| Nexys A7 | stopwatch-fpga | 170 (+133) | 161 | 143 | 207 / 195 | 135 / 82 | 101 | 109 | 121 | DPIP-1, DPOP-1, DPOP-2, RTSTAT-10, AVAL-4 | – |
| Nexys A7 | clock-fpga | 141 (+136) | 129 | 117 | 164 / 164 | 112 / 71 | 134 | 158 | 206 | RTSTAT-10 | – |
| Nexys A7 | vga-fpga | 115 (+49) | 110 | 134 | 58 / 63 | 62 / 43 | 132 | 155 | 170 | RTSTAT-10 | – |
| Nexys A7 | isqrt-fpga | 69 (+29) | 67 | 56 | 87 / 88 | 58 / 32 | 158 | 223 | 218 | RTSTAT-10 | – |
| Nexys A7 | uart-fpga | 107 (+41) | 117 | 135 | 142 / 150 | 81 / 58 | 156 | 194 | 199 | RTSTAT-10 | – |
| Nexys A7 | micro80-fpga | 157 (+51) | 154 | 307 | 187 / 216 | 96 / 112 | 106 | 123 | 133 | RTSTAT-10 | – |
| Arty S7-50 | gates-fpga | 1 (+0) | 1 | 1 | 0 / 0 | 1 / 1 | – | – | – | clean | ok |
| Arty S7-50 | traffic-fpga | 69 (+12) | 75 | 70 | 54 / 54 | 32 / 31 | 128 | 161 | 154 | RTSTAT-10 | ok |
| Arty S7-50 | blinky-fpga | 76 (+49) | 83 | 85 | 90 / 90 | 54 / 39 | 192 | 230 | 250 | RTSTAT-10 | ok |
| Arty S7-50 | pong-fpga | 216 (+120) | 216 | 218 | 236 / 236 | 133 / 101 | 121 | 134 | 166 | RTSTAT-10 | ok |
| Arty S7-50 | stopwatch-fpga | 161 (+109) | 158 | 137 | 190 / 179 | 111 / 81 | 150 | 154 | 168 | RTSTAT-10, AVAL-4, REQP-31 | ok |
| Arty S7-50 | clock-fpga | 132 (+120) | 125 | 116 | 146 / 146 | 98 / 65 | 147 | 146 | 183 | RTSTAT-10 | ok |
| Arty S7-50 | vga-fpga | 115 (+46) | 107 | 131 | 56 / 61 | 64 / 46 | 146 | 141 | 160 | RTSTAT-10 | ok |
| Arty S7-50 | isqrt-fpga | 64 (+27) | 63 | 56 | 84 / 85 | 45 / 32 | 203 | 229 | 233 | RTSTAT-10 | ok |
| Arty S7-50 | uart-fpga | 94 (+39) | 105 | 102 | 130 / 138 | 64 / 49 | 182 | 194 | 210 | RTSTAT-10 | ok |
| Arty S7-50 | micro80-fpga | 154 (+45) | 150 | 306 | 181 / 210 | 95 / 110 | 110 | 113 | 127 | RTSTAT-10 | ok |
| Arty S7-50 | lock-fpga | 99 (+69) | 104 | 130 | 149 / 154 | 82 / 65 | 143 | 161 | 179 | RTSTAT-10 | ok |
| Boolean | gates-fpga | 1 (+0) | 1 | 1 | 0 / 0 | 1 / 1 | – | – | – | clean | ok |
| Boolean | traffic-fpga | 74 (+30) | 81 | 75 | 60 / 60 | 39 / 33 | 144 | 164 | 177 | RTSTAT-10 | ok |
| Boolean | blinky-fpga | 79 (+57) | 85 | 87 | 96 / 96 | 53 / 45 | 187 | 200 | 233 | RTSTAT-10 | ok |
| Boolean | pong-fpga | 244 (+132) | 227 | 240 | 266 / 266 | 136 / 116 | 126 | 167 | 181 | RTSTAT-10 | ok |
| Boolean | stopwatch-fpga | 163 (+134) | 164 | 144 | 208 / 197 | 120 / 94 | 157 | 179 | 163 | RTSTAT-10, AVAL-4, REQP-31 | ok |
| Boolean | clock-fpga | 146 (+136) | 132 | 118 | 164 / 164 | 113 / 73 | 141 | 167 | 199 | RTSTAT-10 | ok |
| Boolean | vga-fpga | 117 (+44) | 111 | 135 | 58 / 63 | 63 / 49 | 132 | 177 | 169 | RTSTAT-10 | ok |
| Boolean | isqrt-fpga | 67 (+28) | 65 | 57 | 87 / 88 | 56 / 32 | 189 | 230 | 261 | RTSTAT-10 | ok |
| Boolean | uart-fpga | 104 (+44) | 114 | 135 | 142 / 150 | 69 / 63 | 164 | 198 | 205 | RTSTAT-10 | ok |
| Boolean | micro80-fpga | 154 (+45) | 154 | 307 | 187 / 216 | 91 / 111 | 106 | 121 | 129 | RTSTAT-10 | ok |
| Boolean | lock-fpga | 105 (+75) | 103 | 117 | 161 / 166 | 85 / 65 | 143 | 191 | 202 | RTSTAT-10 | ok |
| Urbana | gates-fpga | 1 (+0) | 1 | 1 | 0 / 0 | 1 / 1 | – | – | – | clean | ok |
| Urbana | traffic-fpga | 74 (+29) | 81 | 73 | 60 / 60 | 43 / 27 | 157 | 204 | 210 | RTSTAT-10 | ok |
| Urbana | blinky-fpga | 79 (+53) | 85 | 86 | 96 / 96 | 53 / 42 | 224 | 262 | 307 | RTSTAT-10 | ok |
| Urbana | pong-fpga | 244 (+125) | 228 | 240 | 266 / 266 | 128 / 122 | 135 | 184 | 217 | RTSTAT-10 | ok |
| Urbana | stopwatch-fpga | 163 (+135) | 163 | 144 | 208 / 197 | 114 / 86 | 192 | 216 | 229 | RTSTAT-10, AVAL-4, REQP-31 | ok |
| Urbana | clock-fpga | 146 (+129) | 135 | 118 | 164 / 164 | 105 / 78 | 169 | 202 | 256 | RTSTAT-10 | ok |
| Urbana | vga-fpga | 116 (+44) | 110 | 135 | 58 / 63 | 63 / 50 | 157 | 192 | 211 | RTSTAT-10 | ok |
| Urbana | isqrt-fpga | 66 (+29) | 65 | 57 | 87 / 88 | 63 / 28 | 219 | 252 | 308 | RTSTAT-10 | ok |
| Urbana | uart-fpga | 105 (+41) | 115 | 135 | 142 / 150 | 66 / 57 | 178 | 232 | 273 | RTSTAT-10 | ok |
| Urbana | micro80-fpga | 153 (+34) | 154 | 306 | 187 / 216 | 95 / 113 | 129 | 148 | 155 | RTSTAT-10 | ok |
| Urbana | lock-fpga | 106 (+76) | 105 | 116 | 161 / 166 | 79 / 69 | 164 | 191 | 231 | RTSTAT-10 | ok |
<!-- xc7-vivado-comparison: end -->

These ratios compare nextpnr's estimate of its own placement with Vivado's timing of Vivado's placement: they mix the two
placements' quality with the two timing models'. How far nextpnr's estimate is from Vivado's on the **same** placed and routed
design is measured apart (#9216): `scripts/xc7-timing-vivado.mjs --routed` gives Vivado nextpnr's own cells, not the
synthesis's (nextpnr splits a carry chain and packs it again at other bits, adds LUTs that pass a signal to it, and permutes
the LUTs' inputs: each LUT's pins are locked as it chose them, `LOCK_PINS`), fixes their placement (as `--placement` does,
#3803), then each net's routing as nextpnr routed it (its PIPs as Vivado's `FIXED_ROUTE`, the nodes found from Project X-Ray's
tile wires, the net from its driver's site pin), lets `route_design` route only what nextpnr's routing could not give (the
constants' nets, a carry chain's from slice to slice, a LUT RAM's, a route through a LUT or a flip-flop, a net with a cell
Vivado did not place where nextpnr did, a route Vivado refuses: counted, Vivado's own errors printed), and times the result:
its Fmax and nextpnr's critical path of each clock between the same two cells, against nextpnr's estimate of that very run
(seed 1, not the application's best of seeds). The boards: those above, the Arty A7's -35 and -100, the Cmod A7-35T, the Zybo
Z7's and the Arty Z7's -10 and -20. Its numbers go to `packages/silinx-fpga/research/xc7/vivado-timing.json` (each design's
`nextpnrRouting`), checked by `test/xc7-timing-routed.test.js`, which skips until they are recorded; until then the 7-series'
timing remains nextpnr's estimate, its error on its own designs not yet measured. The weekly Vivado tests measure it
(`test/vivado/estimate.test.js`: blinky on the Basys 3 first, the others only when Vivado keeps nextpnr's routes there), the
numbers in the run's artifact `xc7-routed-timing`, until they are recorded.

How closely a delay per wire class can follow Vivado's routing at all, from the Basys 3's recorded connections (8,300, on
Vivado's own routes, #3516): fitted on every example together, it is within 6 % of Vivado's summed delay on each clocked
example (0.96 on micro80 to 1.06 on clock; 1.01 on all), and 95–150 ps (rms) off on a connection of 0.8–0.95 ns. So an
estimate much further than that from Vivado's on nextpnr's own routes is not the wire classes' limit, but nextpnr's RC
model of them or its paths' other parts.

The MachXO2 and the MachXO3 are families of the Silinx toolchain (#6184, `src/open-flow-machxo2.js`): Yosys's `synth_lattice
-family xo2` (`xo3`), nextpnr-machxo2 and ecppack from YoWASP's `@yowasp/nextpnr-machxo2` (an optional dependency, downloaded on
first use, 38 MB), their constraints LPF. Their parts are those of its two chip databases, the 1200 and the 6900 dies, with the
packages nextpnr-machxo2 takes of each (every part, package and speed tried on 0.11.825): the LCMXO2-640UHC (TG144), the
-1200HC (SG32, TG100, TG144, MG132) and -1200ZE (UWG25 too); the LCMXO3L/LF-6900C (BG256, BG324, BG400), the LCMXO3LF-6900E
(MG256, MG324) and the LCMXO3L/LF-4300C (BG400). Two boards: STEP's STEP-MXO2 V1.1 (LCMXO2-1200HC-4MG132C, its 25 MHz on C1; the
examples' LEDs, 4 switches, buttons, display and UART on its DIP-40 header's GPIOs; isqrt's and micro80's sw<4..7> warned) and
Lattice's MachXO3LF Starter Kit (LCMXO3LF-6900C-5BG256C, or the MachXO3L kit's LCMXO3L-6900C; the FT2232H's 12 MHz on C8; the
examples' LEDs, switches, buttons and UART on its header J6, the display on J8), each with a `-vga` board. Every example builds on
both, and on the MachXO3L kit's part too (#8958) (`test/examples-machxo2.test.js`, `MACHXO_TARGETS`), seed 1, the board's clock met; no warnings but the STEP-MXO2's switches:

| Example | STEP-MXO2: LUTs of 1280, IOs | MHz (25 asked) | MachXO3LF Starter Kit: LUTs of 6864, IOs | MHz (12 asked) |
|---|---|---|---|---|
| gates | 1, 6 | – | 1, 6 | – |
| traffic | 158, 24 | 62 | 154, 24 | 89 |
| blinky | 223, 27 | 111 | 221, 27 | 101 |
| pong | 594, 27 | 82 | 525, 27 | 84 |
| stopwatch | 946, 26 | 58 | 875, 26 | 85 |
| clock | 398, 27 | 97 | 368, 27 | 123 |
| vga | 484, 16 | 69 | 484, 16 | 70 |
| isqrt | 128, 23 | 117 | 125, 23 | 120 |
| uart | 242, 24 | 106 | 232, 24 | 122 |
| micro80 | 322, 29 | 62 | 328, 29 | 67 |
| lock | 339, 28 | 37 | 330, 28 | 41 |

No simulation models yet (Silinx has no models of the family's cells: CCU2D, DP8KC, OSCH…). The boards are programmed by
*Configure Target Device* (#6200): the .bit loaded into the FPGA's SRAM by the local server's openFPGALoader (`-b machXO3SK`,
the kit's FT2232H; `-b step-mxo2_v1.1`, the STEP-FT232H module on the STEP-MXO2's JTAG header P3) or by the browser over WebUSB
(the same FTDI chips' MPSSE, `core/lattice-sram.js`: Lattice's sysCONFIG, ISC_ENABLE, ISC_ERASE, LSC_INIT_ADDRESS,
LSC_BITSTREAM_BURST, ISC_DISABLE, as the ECP5's), the .bit's part and IDCODE (Project Trellis's) checked against the project's
first; checked on simulated boards only, neither tried on a real board.

It was measured first (#2302): `scripts/machxo2-measure.mjs` takes each example's flat Verilog
from the Silinx toolchain's synthesis (as a ULX3S project: its clock, 25 MHz) through Yosys's `synth_lattice -family xo2`
(`xo3`), nextpnr-machxo2 and ecppack, both from YoWASP's `@yowasp/nextpnr-machxo2` 0.11.825 (a development dependency,
about 170 MB, every part's chip database), and reads each bitstream back with ecpunpack: packed again, the same bytes.
nextpnr-machxo2 knows the LCMXO2-640UHC and -1200HC/ZE and the LCMXO3L/LF-4300C and -6900C/E, not the larger MachXO2s
(the MachXO2 Breakout Board's LCMXO2-7000HE). The clock is put on a pin (nextpnr-machxo2 cannot route a global clock from a
pin it placed itself, about one design in fifteen by the seed, YosysHQ/nextpnr#1236), the other ports placed by nextpnr.
Every example builds on both parts with no warning (Yosys's, nextpnr's but the ports it placed, ecppack's), with seeds 1 to 5,
its clock at the board's 25 MHz met; the block RAM (DP8KC), the distributed RAM, the global clock buffer (DCCA), the
oscillator (OSCH) and the PLL (EHXPLLJ) placed and packed (`test/machxo2-measure.test.js`). Not tested on a real board.

| Example | Yosys: LUT4 / FF / CCU2D / RAM | LCMXO2-1200HC-4TG100C: LUTs, IOs | MHz (seeds 1–5) | LCMXO3LF-6900C-5BG256C: LUTs | MHz (seeds 1–5) |
|---|---|---|---|---|---|
| gates | 1 / 0 / 0 / – | 1 of 1280, 6 | – | 1 of 6864 | – |
| traffic | 112 / 56 / 20 / – | 162, 24 | 59–88 | 162 | 80–92 |
| blinky | 127 / 132 / 64 / – | 285, 27 | 87–101 | 285 | 101–113 |
| pong | 280 / 199 / 103 / – | 528, 27 | 67–69 | 528 | 74–77 |
| stopwatch | 680 / 235 / 124 / 2 EBR (590 LUT4s for the xo3) | 990, 26 | 43–48 | 894 | 45–52 |
| clock | 191 / 152 / 80 / – | 393, 27 | 78–99 | 393 | 95–113 |
| vga | 144 / 56 / 118 / – | 484, 16 | 68–76 | 484 | 78–83 |
| isqrt | 71 / 85 / 19 / – | 127, 23 | 100–118 | 127 | 121–136 |
| uart | 152 / 134 / 34 / – | 242, 24 | 104–113 | 242 | 120–128 |
| micro80 | 225 / 183 / 32 / 2 DPR16X4, 3 EBR | 323, 29 | 57–64 | 323 | 59–68 |

The LUTs are nextpnr's count after packing (its TRELLIS_COMB, more than Yosys's LUT4s: the carries take two each); the bitstream is the part's whole
configuration, 45,060 bytes on the 1200HC and 191,836 on the 6900C, a block RAM's initial values adding to it (stopwatch
47,392 and 194,168, micro80 48,558 and 195,334). Each build takes 1–4 s.

The Lattice Nexus (#9212: CrossLink-NX, LIFCL; Certus-NX, LFD2NX), two families of the Silinx toolchain, was measured first (phase 0 of
its plan). `scripts/nexus-measure.mjs` takes each example's flat Verilog from the Silinx toolchain's synthesis (as a ULX3S
project: its clock, 25 MHz) through Yosys's `synth_nexus`, nextpnr-nexus and Project Oxide's `prjoxide pack`, the last two
from YoWASP's `@yowasp/nextpnr-nexus` 0.11.825 (a development dependency, 52 MB: nextpnr-nexus, prjoxide with its bit
database built in, and one chip database, the LIFCL dies'). No Silinx build is needed: the browser edition's path would be
the ECP5's, that package downloaded on first use. Its parts (`--list-devices`, every speed 7, 8 and 9, C and I): the
LIFCL-40 (BG400, MG289, SG72, MG121, BG256), the LIFCL-17 (MG121, UWG72, SG72, BG256) and the Certus-NX's LFD2NX-40 (BG256,
BG196, MG121); not the LFD2NX-17 nor the CertusPro-NX. gates builds on every one of their packages. Three things the
measurement handles:

- nextpnr-nexus places no port itself (`Found unconstrained IO …, these are currently unsupported`): each port is given a
  pin of the package, from Project Oxide's database (prjoxide-db's `iodb.json`), clk a primary clock pin, the 3.3 V banks'
  pins first (LVCMOS33; a high-performance bank's LVCMOS18H), each package's 33 pins tried with nextpnr-nexus, which
  refuses a few as not general purpose (the LIFCL-17's and LFD2NX-40's D10 is JTAG_EN). A board's PDC is phase 1.
- Yosys 0.71's `synth_lattice` ties a carry chain's feed-in CCU2's undriven CIN to 0 (`opt_expr -undriven`, a VLO), which
  nextpnr-nexus 0.11.825 refuses (`CCU2 … CIN net … driven by non-CCU2 cell …`); upstream nextpnr cuts that CIN (a
  CCU2 with INIT0 0xFFFF: a don't care) since August 2026, after YoWASP's release, and the measurement does the same on
  the netlist (blinky: 5 cut, vga: 23).
- nextpnr-nexus keeps a PDC's `create_clock` on the port's net, not past its input buffer, and times the design at its
  default 12 MHz: the clock is given as `--freq` too, as the Cyclone V's.

Each bitstream is read back by `prjoxide unpack` and packed again: the same bytes (its FASM is not compared with
nextpnr's line by line: unpack names the routing by other pips and lists the defaults). Every example builds on the three
parts with no warning (Yosys's, nextpnr's, prjoxide's), seeds 1 to 5 (180 builds), the board's 25 MHz met, each bitstream
with its part's IDCODE (0x110f1043 the LIFCL-40, 0x010f0043 the LIFCL-17, 0x310f1043 the LFD2NX-40); the oscillator (OSCA)
and the block RAM (DP16K, in an EBR) placed and packed too (`test/nexus-measure.test.js`). Not tested on a real board, nor
compared with Lattice Radiant.

| Example | Yosys: LUT4 / FF / CCU2 / RAM | LIFCL-40-9BG400C: LUTs, IOs | MHz (seeds 1–5) | LIFCL-17-8BG256C: MHz | LFD2NX-40-8BG256C: MHz |
|---|---|---|---|---|---|
| gates | 1 / 0 / 0 / – | 1 of 32256, 6 | – | – | – |
| traffic | 85 / 56 / 22 / – | 165, 24 | 218–234 | 202–217 | 199–214 |
| blinky | 84 / 92 / 35 / – | 183, 27 | 311–343 | 323–342 | 321–349 |
| pong | 189 / 246 / 118 / – | 526, 27 | 233–260 | 223–238 | 221–237 |
| stopwatch | 154 / 209 / 83 / 1 EBR | 377, 26 | 203–214 | 188–199 | 185–199 |
| clock | 93 / 152 / 90 / – | 351, 27 | 273–293 | 265–275 | 261–273 |
| vga | 60 / 56 / 121 / – | 323, 16 | 261–286 | 230–260 | 231–251 |
| isqrt | 51 / 85 / 18 / – | 106, 23 | 306–368 | 263–312 | 286–330 |
| uart | 105 / 134 / 39 / – | 233, 24 | 334–374 | 309–344 | 316–334 |
| micro80 | 142 / 183 / 37 / 2 DPR16X4, 2 EBR | 314, 29 | 162–171 | 148–161 | 150–166 |
| lock | 100 / 153 / 50 / – | 246, 28 | 277–284 | 226–270 | 252–264 |
| selftest | 81 / 59 / 26 / – | 195, 33 | 308–353 | 292–332 | 301–345 |

The LUTs are nextpnr's count after packing (its OXIDE_COMB, the carries two each); the same on the three parts (the
LIFCL-17's of 13,824). The bitstream is the part's whole configuration, 807,832 bytes on the LIFCL-40 and the LFD2NX-40 and
371,996 on the LIFCL-17, a block RAM's initial values adding to it (stopwatch 810,415, micro80 812,998). Each build takes
3–6 s, about 1.7 GB of memory at most (micro80, the whole process: Silinx's synthesis, Yosys, nextpnr-nexus and prjoxide).
The frequencies are nextpnr-nexus's own estimate, about three times the MachXO2's on the same designs: Radiant's timing
of them is not known.

The Nexus boards are programmed by *Configure Target Device*: the .bit loaded into the FPGA's SRAM by the local server's
openFPGALoader (`-b crosslinknx_evn`, `-b certusnx_versa_evn`; its 1.2.0 lists both boards' memory as working) or by the browser
over WebUSB (their FT2232H, `core/nexus-sram.js`: openFPGALoader's steps, clocks and 1 MHz, the status of 64 bits). The .bit is
read whole first (`core/nexus-bitstream.js`: prjoxide's commands, the CRC-16 after each of its 9,172 frames, its end) and its
IDCODE compared with the project's part: a LIFCL-40 engineering sample (0x010f1043) is refused by its IDCODE. The SPI flash is not
written, though openFPGALoader lists it as working. Checked on simulated boards only, neither tried on a real board.

Their Post-Synthesis model is Yosys's netlist of the Nexus's cells, simulated with Silinx's own models of them
(`packages/silinx-hdl/src/nexus-prims.js`, `nexus-bram.js`, `nexus-dsp.js`; the LUTs, carries and flip-flops natively,
`native-nexus.js`), written from the ports, defaults and behaviour of Yosys's cell library: LUT4, WIDEFN9, INV, CCU2, the flip-flops
FD1P3BX, DX, IX and JX, the memories DPR16X4, DP16K, PDP16K, PDPSC16K and DPSC512K, the multipliers MULT9X9 to MULT36X36, their
pre-adders and accumulators, the I/O cells IB, OB, OBZ and BB, the clock gate DCC and the oscillator OSCA (its frequency
nextpnr-nexus's, 450 MHz / (HF_CLK_DIV + 1)). A cell with no model (PLL, DCS, the DDR and high-speed I/O) is an error that names it, and so
is an option of a cell that is not modelled (a block RAM's output register, its ECC). No timing, and no Post-Place & Route model:
nextpnr-nexus's routed design is made of its own OXIDE_ cells, which Silinx does not model.

The Cyclone V (#5377, `src/open-flow-mistral.js`) is the Silinx toolchain's first Intel family: Yosys's `synth_intel_alm -family cyclonev
-nodsp`, then nextpnr-mistral on the Mistral project's database, its bitstream nextpnr-mistral's own `.rbf` (Mistral writes it). The
package is Silinx's, `@silinx/nextpnr-mistral` (built in WebAssembly by nextpnr-spartan's `mistral.yml`, Mistral at a pinned commit,
its `.rbf` checked against a native build's), downloaded on first use (66 MB: nextpnr 3 MB, Mistral's global data 2.7 MB and the
routing data of two dies, the e50f's 20 MB and the sx120f's 42 MB, the one a part needs read as it runs). Its parts are those dies':
the 5CEBA2 / A4 (the DE0-CV's 5CEBA4F23C7) and the 5CSxA5 / A6 (the DE1-SoC's 5CSEMA5F31C6, the DE10-Nano's 5CSEBA6U23I7); the other
Cyclone V parts, the MAX 10 and the Cyclone IV E are Intel Quartus Prime's alone. On the local server Quartus is an Intel part's
default toolchain, the Silinx toolchain the other choice (Design Properties' synthesis tool); the browser edition has the Silinx
toolchain only, wired as the other families' (the worker's \`io.nextpnr.cyclone5\`) but not yet run in a browser: the sx120f's
nextpnr takes about 2.9 GB, near what a browser's WebAssembly gives. Its constraints are the QSF's pins
(`set_location_assignment`), a clock's period a comment of it given to nextpnr in an SDC and as `--freq`, the fastest clock's
(nextpnr-mistral leaves the SDC's clock on the port's net, not past its clock buffer), each clock reported against its own
period (#9313). Of a pin's I/O settings nextpnr-mistral takes, since 0.3.0 (#9320), its `WEAK_PULL_UP_RESISTOR`, an `IO_STANDARD` of
3.3-V LVTTL (the default) or 3.3-V LVCMOS, and an output's `CURRENT_STRENGTH_NEW` at them: 4, 8 or 16 mA (the default) at LVTTL, 2 mA
at LVCMOS. Their bits are Mistral's table's, and those Quartus wrote in seven published projects (their QSF and their `.rbf` or
`.sof`, four of them for the DE10-Nano's part): the pull-up of 485 pins and the drive of 427 outputs, none different. No project
covers `16MA` or, at LVCMOS, `2MA` written out (given the bits of no current asked), nor 8 mA on a pin of the processor's (HPS);
none was measured on a board. Place & Route warns, port by port, of each other `IO_STANDARD` or current, the pin built at the default, and of each other instance assignment (`SLEW_RATE`…),
which changes nothing (#9310, #9312); an assignment to a whole bus (`-to led`) or a pattern (`-to led[*]`) is one to each of its bits (#9311); any
other line it does not read is a warning but `set_global_assignment` (Quartus's project settings); a clock on a name that is
no port of the design is a warning and constrains nothing (#9314). A port with no pin is an error said before nextpnr-mistral
runs, all such ports named, the ones the design does not use too: it places none itself and stops on the first (#9652). So uart-fpga's
`rx`, on a header pin, has the weak pull-up it asks for, and the examples build on the three boards with no warning. Two
limits of nextpnr-mistral's: no DSP blocks (`MISTRAL_MUL18X18` has no place: `-nodsp` puts the multipliers in the logic, the
stopwatch's three among them), and a PLL, Quartus's `altera_pll`, on the three boards' parts alone (the DE10-Nano's since its
0.2.0, the DE0-CV's and the DE1-SoC's since 0.4.0, their settings compared with those of bitstreams Quartus made, #9219): the
synthesis keeps the cell (Yosys has it as a black box), nextpnr-mistral puts it on an FPLL its reference pin reaches and its
outputs on global clock buffers, each reported against the frequency the PLL makes (`Clock u_clk.outclk[0]: … MHz (met, 100 MHz
asked)`; the SDC keeps only the input's clock); on another part, or at frequencies whose settings were not measured against
Quartus, Place & Route stops with nextpnr-mistral's message and what to do. The outputs of a PLL it routes depend on its
reference's pin (#9614, `cyclone5-pll-pins.js`, measured by building from each): on the DE10-Nano's part 4 from V11, V12, E11
and D12, 8 from Y13, Y15, W21 and Y24; on the DE1-SoC's 4 from AF14 and K14, 8 from AA16 and Y26; on the DE0-CV's 8 from its
four clocks (M9, H13, E10, V15); of the 9 Quartus Prime takes (each output needs a counter that reaches a free global clock
multiplexer); more used is an error before the place and route, and the Clocking Wizard and `clock_manager` say it when the
project's toolchain is Silinx's. Mistral is DeanoC/mistral's since 0.2.0: upstream's, with a LAB's clock select and clock
inversion fields put where they are (Ravenslofty/mistral#24, #9218). The `.rbf` is not yet checked on a board nor against
Quartus's (a different
bitstream of the same design): the examples' check is that each builds, at the board's pins, its clock met.

The Cyclone V's small arrays (#10492, `cyclone5-mlab.js`): an MLAB, 32 words of 20 bits read asynchronously, starts at 0 in Silinx's
bitstream, whatever the design's start values, since nextpnr-mistral writes its contents so. An array that starts all at 0 (integers
from 0, a declared `(others => x"00")`) or unknown goes into MLABs. One that starts otherwise and would have fitted them is made of
flip-flops, with a warning that names it, its bits and its reason, and says how to avoid it: a start at 0, no start value, or, from 512
bits, a read into a register on the clock edge, which an M10K takes with its start values.

Every example builds on the three boards with no warning, its clock at the boards' 50 MHz met by nextpnr's estimate
(`test/examples-cyclone5.test.js`; nextpnr-mistral 0.4.0, seed 1; each build 4–16 s on an Apple
M-series laptop, about 2.9 GB of memory at most, the sx120f's). The ALUTs and flip-flops are Yosys's count; the `.rbf` is
2,632,660 bytes on the e50f and 7,007,204 on the sx120f.

| Example | DE0-CV: ALUTs | flip-flops | MHz | DE1-SoC: ALUTs | flip-flops | MHz | DE10-Nano: ALUTs | flip-flops | MHz |
|---|---|---|---|---|---|---|---|---|---|
| gates | 1 | 0 | – | 1 | 0 | – | 1 | 0 | – |
| traffic | 136 | 58 | 159.9 | 136 | 58 | 173.9 | 136 | 58 | 123.5 |
| blinky | 178 | 94 | 139.5 | 178 | 94 | 173.1 | 178 | 94 | 188.9 |
| pong | 515 | 256 | 126.0 | 515 | 256 | 131.3 | 515 | 256 | 123.0 |
| stopwatch | 530 | 219 | 129.0 | 530 | 219 | 125.2 | 530 | 219 | 111.0 |
| clock | 331 | 158 | 136.9 | 331 | 158 | 143.6 | 331 | 158 | 163.1 |
| vga | 319 | 61 | 102.9 | 319 | 61 | 126.4 | 319 | 61 | 120.6 |
| isqrt | 104 | 86 | 164.6 | 104 | 86 | 208.5 | 104 | 86 | 189.6 |
| uart | 197 | 138 | 182.7 | 197 | 138 | 203.5 | 197 | 138 | 190.2 |
| micro80 | 266 | 187 | 127.4 | 266 | 187 | 124.7 | 266 | 187 | 140.1 |
| lock | 246 | 157 | 122.8 | 246 | 157 | 147.9 | 246 | 157 | 136.5 |
| selftest | 143 | 61 | 123.5 | 143 | 61 | 171.1 | 143 | 61 | 191.2 |

The GateMate (#2431), Cologne Chip's, a family of the Silinx toolchain too, was measured first. `scripts/gatemate-measure.mjs` takes the
same flat Verilog (the ULX3S's, 25 MHz) through Yosys's `synth_gatemate`, nextpnr-himbaechel's gatemate and Project
Peppercorn's gmpack, all three in WebAssembly: Yosys from `@yowasp/yosys`, the other two (and gmunpack) from YoWASP's
`@yowasp/nextpnr-himbaechel-gatemate` 0.11.825 (a development dependency, 35 MB, the CCGM1A1's and CCGM1A2's chip databases;
none for the CCGM1A4 and larger). In the browser the path would be the Gowin's: that package downloaded on first use, the
bitstream packed by its gmpack. Yosys 0.70 is newer than nextpnr 0.11: `synth_gatemate` is asked for `-luttree` (LUT trees,
nextpnr's mapping; without it CC_LUT3/CC_LUT4, which nextpnr refuses) and `-nomx8` (nextpnr refuses CC_MX8). The clock is put
on the GateMate A1 Evaluation Board's clock pin, IO_SB_A8 (its own oscillator is 10 MHz: the 25 MHz asked here is the
ULX3S's), the other ports placed by nextpnr. Each bitstream is read back by gmunpack and compared with the configuration
nextpnr wrote, setting by setting (a tile nextpnr writes with only zeros is left out of the read back, so the bitstream
packed again from it is not always the same bytes), and packed again (`test/gatemate-measure.test.js`: gates and blinky).

On the CCGM1A1 every example builds with seed 1 with no warning (but the ports nextpnr placed, and Yosys's on micro80's
memory: `Resizing cell port micro80_top.memory.0.0.B_DO from 10 bits to 20 bits.`), its clock at 25 MHz met. With seeds 1
to 5, of 55 builds: nextpnr crashed once (vga, seed 5: `memory access out of bounds`, a WebAssembly trap); gmunpack crashed
on two bitstreams with block RAM (micro80 seed 1, stopwatch seed 2: the same trap), the bitstream packed; and in five builds one
flip-flop's initial value (`FF_INIT 10`, one or two of 9,000 to 17,000 settings) was not read back: either gmpack or
gmunpack is wrong there, which only a real board or Cologne Chip's own tools (#2301) can tell. On the CCGM1A2 (two dies)
nextpnr's router2 throws on every design, even one AND gate: its routing state for every wire of the chip takes 2.3 GB on
the CCGM1A1 for that gate, and twice as much on the CCGM1A2, past WebAssembly's 4 GiB, and the `std::bad_alloc` is not caught
(a `WebAssembly.Exception`, no message). router1 routes it, but its routes through a CPE's CP lines write a word twice
(`Trying to add value to already assigned word CPE2.C_SEL_P`, traffic); with `--vopt no-cpe-cp` they build: gates, blinky
(72 s) and pong (693 s, 49.8 MHz) measured. That is what Silinx runs on the CCGM1A2 (#2431): router1, `no-cpe-cp`. Not tested
on a real board, nor compared with Cologne Chip's place and route.

| Example | Yosys: LUT / MX / FF / ADDF / BRAM | CCGM1A1: CPE LTs, FFs, IOs, RAM halves (seed 1) | MHz (seeds 1–5) | Bitstream bytes (seeds 1–5) | Run time |
|---|---|---|---|---|---|
| gates | 3 / 1 / 0 / 0 / 0 | 5 of 40960, 0, 6, 0 | – | 797–1334 | 2–3 s |
| traffic | 177 / 22 / 56 / 38 / 0 | 195, 56, 24, 0 | 41–50 | 15330–16231 | 3–4 s |
| blinky | 205 / 53 / 92 / 103 / 0 | 298, 92, 27, 0 | 74–84 | 22122–28612 | 4 s |
| pong | 388 / 27 / 199 / 213 / 0 | 506, 199, 27, 0 | 46–49 | 31907–34228 | 6 s |
| stopwatch | 344 / 55 / 235 / 180 / 1 (3 CC_MULT) | 869, 235, 26, 1 | 38–40 | 71554–82571 | 7–8 s |
| clock | 352 / 26 / 152 / 180 / 0 | 506, 152, 27, 0 | 49–65 | 31672–34173 | 5–6 s |
| vga | 163 / 23 / 56 / 241 / 0 | 241, 56, 16, 0 | 64–68 (seed 5 crashed) | 25667–29727 | 4–5 s |
| isqrt | 157 / 30 / 85 / 49 / 0 | 258, 85, 23, 0 | 69–74 | 15953–19442 | 3–4 s |
| uart | 221 / 33 / 134 / 66 / 0 | 312, 134, 24, 0 | 72–86 | 19053–21834 | 4–5 s |
| micro80 | 395 / 94 / 340 / 65 / 2 | 826, 340, 29, 2 | 38–45 | 70128–87633 | 7–8 s |

The CPE LTs and FFs are nextpnr's count after packing, by half CPE (40,960 halves on the CCGM1A1's 20,480 CPEs). The bitstream is not the part's whole configuration, only the
tiles used, so it grows with the design. The run time is Yosys, nextpnr, gmpack and gmunpack, on WebAssembly in Node.js.
Slower than the MachXO2 on the same designs (pong 46–49 MHz against 67–77): a first measure, on nextpnr's own timing model,
not Cologne Chip's.

The Cyclone V (#5377), Intel's, is measured as far as the open tools reach in WebAssembly: its synthesis. Its boards are
Silinx's since #5376 (an experimental family, no flow yet). `scripts/cyclonev-measure.mjs` takes the same flat Verilog (the
ULX3S's) through Yosys's `synth_intel_alm -family cyclonev`, in the Silinx toolchain's own `@yowasp/yosys`, onto the Cyclone
V's cells: the ALMs' adaptive LUTs (`MISTRAL_ALUT*`, their carry chains `MISTRAL_ALUT_ARITH`), the flip-flops, the MLABs and
M10Ks, the DSPs (`test/cyclonev-measure.test.js`: gates and blinky). Every example maps with no warning:

| Example | ALUTs / carry / FFs | MLAB / M10K / DSP | I/O |
|---|---|---|---|
| gates | 1 / 0 / 0 | 0 / 0 / 0 | 6 |
| traffic | 134 / 40 / 56 | 0 / 0 / 0 | 24 |
| blinky | 173 / 77 / 92 | 0 / 0 / 0 | 27 |
| pong | 478 / 229 / 246 | 0 / 0 / 0 | 27 |
| stopwatch | 333 / 161 / 209 | 0 / 2 / 3 | 26 |
| clock | 311 / 176 / 152 | 0 / 0 / 0 | 27 |
| vga | 315 / 248 / 61 | 0 / 0 / 0 | 16 |
| isqrt | 96 / 38 / 85 | 0 / 0 / 0 | 23 |
| uart | 192 / 70 / 134 | 0 / 0 / 0 | 24 |
| micro80 | 259 / 59 / 185 | 8 / 3 / 0 | 29 |
| lock | 246 / 100 / 171 | 0 / 0 / 0 | 28 |

The place and route and the bitstream are not measured: nextpnr's Mistral back end (nextpnr-mistral, which links Mistral's
library: its chip database and its .rbf) has no WebAssembly build (YoWASP publishes none, unlike nextpnr-ice40, -ecp5 and
himbaechel's gowin and gatemate) and none is installed here. That build is the next step: nextpnr-mistral built for
WebAssembly as the Spartan-3E's, Spartan-6's and 7-series' are (`@silinx/nextpnr-…`), Mistral's database of the 5CEBA4,
5CSEMA5 and 5CSEBA6 in it; then the family's back end, as the GateMate's.

**The I/O attributes of nextpnr's families** (#9383, #9384): an attribute (I/O standard, pull, drive, slew) given to a whole bus (`led`)
or to a pattern (`led[*]`) is each of its bits', the last statement on a port winning, on the 7-series, ECP5, MachXO2 / MachXO3, Nexus,
Gowin and GateMate. A pin given to several ports is not applied, and a pattern that matches no port changes nothing: each is a warning
of Place & Route. On the 7-series a port's PULLTYPE, DRIVE and SLEW reach the bitstream; a drive nextpnr does not write (24 mA on
LVCMOS33) is a warning and the pin keeps its default. An LVCMOS33 output at 12 mA, the default, has the drive bits Vivado gives it, since
nextpnr's fork 0.8.0 (#9385; those of 8 mA before).

**The Spartan-3E's I/O standards and drives** (#9718): its bit database has outputs and inouts at LVCMOS33, LVTTL and LVCMOS25, inputs at
LVCMOS18, LVCMOS15 and LVCMOS12 too, and drives of 2, 4, 6, 8, 12 and 16 mA (LVCMOS25: up to 12). Another is said by its port, with those
there are, before the placement: an error when the run makes the bitstream, a warning when it stops at Place & Route.
The Spartan-6's outputs (#10865) have ISE's bits for each standard and drive together (`fpga/s6/pad-drives.js`), as ISE's strength of a pad is not
the drive's change added to the standard's; what ISE has not in the pad's bank (LVCMOS15 above 8 mA and LVCMOS12 above 6 mA in banks 0 and 2, their
default of 12 mA too) is said the same way, with the bank.

**The Spartan-6's tri-state and bidirectional pins** (#10755) build on the four boards, an output with an enable and an open drain read back
(an I²C bus's SDA) alike, since nextpnr's package 0.8.0, whose chip databases have the switches to a pad's T, with ISE's bits on every pad of
the three dies (`bitdb/s6/s6-pips-flow.json`). A pad's data and its enable are two nets through the pad's one OLOGIC2 (D1 -> OQ and
T1 -> TQ), which the routing check takes. In the timing report a path to a pad's enable is an output's as one to its data: the pad's own
delay is the same (trce's Tiotp and Tioop), by I/O standard, drive and slew, and the wires to T are timed as ISE's.

**Constraints that change nothing are said** (#9400 to #9405), each a warning naming the port, the clock or the command: an XDC command
Silinx does not read (a `set_property -dict` keeps the properties it knows; a line ending in a backslash goes on in the next); on the
Nexus, `DRIVE`, `OPENDRAIN` and the other keys of `ldc_set_port` nextpnr-nexus does not write; a clock on a name that is no port of the
design, on the Nexus, Gowin and GateMate as on the others; a UCF's `INPUT_JITTER` (its period and duty cycle, `HIGH 50%` or `HIGH 8 ns`,
are read) and a PERIOD derived from another. On the Nexus each clock is judged against its own period, though nextpnr's one target is the
fastest. On the 7-series one pin given to two ports is an error that names them.

**The timing verdict of nextpnr's families** (#9372, #9373): a clock is judged against the constraint nextpnr gives its net, the
constraints file's or the one it derives (a PLL's, an oscillator's or a divider's output at its own frequency), the same in
Place & Route's log, the timing step, `open/timing.txt` and the Design Summary. nextpnr's own target of a clock nothing
constrains (12 MHz, or its `--freq`) is never taken as asked: such a clock has "no constraint", its frequency alone, and with no
constrained clock the verdict is "no clock constraint", not "all constraints met". nextpnr checks each clock alone: the pairs of
clocks with paths between them are named (`Not timed: …`, #9903), in the timing step and `open/timing.txt`, and the verdict is
then that the constraints were met on the paths timed, in the Design Summary and the MCP server's report too, on the Spartans as
on these families. On the 7-series
nextpnr's timing leaves out paths of some blocks (#9916, #9958; `UNTIMED_BLOCKS` in `src/timing-untimed.js`): from the clock to the
output of a LUT used as a shift register or as a RAM, and to an `SRL16E`'s data or a `RAM32M`'s odd data bits; from a `RAMB36E1`'s
outputs, and to its addresses and data (a `RAMB18E1` is timed, its output register with the delay of the output without it, the
longer, and, read more than 18 bits wide, its upper half on the clock that reads it, #12094, below); to and from a `DSP48E1` with any register of its own; to and from the pins' DDR registers and SERDES. The timing step says
how many of each the design has (information, no warning) and that the constraints were met on the paths timed, or that no clock was
timed when the design has no other path; so do the Design Summary and the MCP server's report. nextpnr takes the
upper half of a `RAMB18E1` read more than 18 bits wide (`RAM_MODE` "SDP") as clocked by the RAM's other port; when that port's clock
is tied off, as a ROM's, Silinx counts those paths on the clock that reads the RAM (#12094, `src/xc7-wide-ram.js`): its frequency,
the verdict, the best seed and the paths listed have them. nextpnr's placement and routing do not work on them yet (#12095); with the two ports on two
clocks of the design, the RAM's paths are the pair of clocks said not timed; a write more than 18 bits wide has its upper half checked on
the other port's clock too, which only differs with two clocks. On the 7-series Place & Route
refuses a design with a latch, before nextpnr, which has no place for one (#9964, `src/xc7-latches.js`): the error names each
latch's signal and its place in the sources. On the 7-series a `create_clock` on a name that
is no port of the design is a warning of Place & Route.

**The 7-series' long shift registers** (#10354, `src/xc7-srl.js`): Yosys joins the SRLC32Es of a register with more than 33 stages
between its reads, or of more than 32 read at a variable address, by their Q31, which nextpnr's xilinx does not connect. In the netlist
nextpnr is given (not in the synthesis's, nor its reports), stage 31 is read from a Q at the address 31: the cell's own when nothing
reads it, so a fixed length takes no cell more; else that of a second SRLC32E, one more for each cascade (64 bits read at a variable
address: 1; 128 bits: 3), and Place & Route says how many (information, no warning). A netlist with no Q31 read is given as it is.

**The clocks of the Spartans' timing** (#9892, `src/fpga/timing-clocks.js`): a clock that is another one through LUTs that
only invert or pass it (on a global buffer of its own or not) is that clock, at its other edge when inverted: the paths
between the two are timed, half a period when their edges differ, the delay of its way there as clock skew; the report says
how many clock pins it has and the largest skew. Clocks not from one port with a PERIOD constraint, and a gated clock, are
not timed against each other: the timing step names each such pair (`Not timed: …`, information, no warning), and then says
that the constraints were met on the paths timed, never "All constraints were met.". A constant is no clock (the clock of a
block RAM's unused port, tied to 0), and a clock only Yosys names (`$abc$…`) is said by its port (`clockNamer`). The logic
analyzer's own pair, its clock and JTAG's (`silinx_tck`, a net of the wrapper's: a design's own clock named `tck` is said as
any other, #10097), is in `timing.txt` alone (`besideCapture`): its core's crossing is safe (#9936), its flags read in order
while their routes differ by less than two JTAG clocks. On the Spartan-3E a flip-flop's, a LUT RAM's and a shift register's
clock on the falling edge is the slice's own inversion (`lowerControlInverters`), a block RAM's the block's (`CLKAINV`,
`CLKBINV`, #9904), no LUT; each port of a block RAM is timed by its own clock and its own edge.

**A pad with no measured delay** (#10898, `src/fpga/timing-pads.js`): on the Spartans a pad of an I/O standard ISE's delays were never
measured for (on the Spartan-3E also an output at LVCMOS18, LVCMOS15 or LVCMOS12) is timed with LVCMOS25's, which may be shorter.
The timing step warns of each such standard with its pads, when a path of the report goes through one, and so does `open/timing.txt`;
when an OFFSET counts one, its own pad or its clock's, the verdict says how many constraints do, never "All constraints were met.",
in the Design Summary and the MCP server's report too. A Spartan-6 drive above those measured takes the highest one's delay, the longer: no warning.

**The Spartan-6's clocks** (#9905, `src/fpga/s6/clock-netlist.js`, `clock-lines.js`): before Map an inverter on the clock of a
LUT RAM, a shift register, a block RAM's port (whose clock pin then sets none of its bits: they are the rising edge's), a
flip-flop or a latch becomes its site's own inversion, no LUT; and what reads a
clock as data (a LUT, a pin) reads it from the pad's input buffer, before the global one, since of the 16 global clock lines only
0 to 7 have a switch to a LUT's inputs. A LUT RAM's read and write and a shift register's output, cascade output (MC31), data, address and write
enable are timed (`memArcs`) with the delays ISE's trce gives them at each speed grade (`packages/silinx-fpga/research/s6/mem-arcs6.mjs`, #10392),
and nextpnr routes with them too (#11073). So is the carry chain (`carry` in the models): by stage and by the slice's
tile, a flip-flop's setup in the arcs that end at it (`packages/silinx-fpga/research/s6/carry-arcs6.mjs`, #10432). A wire that passes over a
column of block RAMs, of DSP48A1s or of the clocks is longer than the same wire over slices, by the column and by the wire's class
(single, double, quad): the analysis counts it from where the route's switches are (`src/fpga/s6/wire-columns.js`, #10540), at each speed
grade; nextpnr, which has one delay a wire, does not, and the step that routes the critical connections again (#10332) does.
The clock's uncertainty is trce's (#10699, `clock.uncertainty` in the models): 0.035 ns in a path between registers, 0.025 at a pad, none in a component's own limit
or a hold check; the timing report has it on a line of its own. The bit database lacks the bits of some switches
of the clock network, which nextpnr's chip database then leaves out: a line may reach a part of the device only (`lineMisses`), so
a clock input without a LOC takes a clock pin whose line reaches most of it; and neither the logic nor a pad that is no clock pin
has a way to a global buffer, so a clock made by the logic (gated, divided) is refused, with the reason and what to write instead.

**The Spartan-6's carry inputs** (#11904, `src/fpga/s6/pack.js`): a carry stage's constant data input comes from its position's O5; beside
a LUT of six inputs O5 is not free, and it comes by the bypass input (AX to DX), which Map keeps for it: a flip-flop fed from
elsewhere goes to another position. A chain's carry in takes AX; where the first stage's data input then has no way in, the LUT of
six inputs goes to another slice and its output passes through the position's. nextpnr's packer has neither rule, so a design that
needs one of them has Silinx's Map and nextpnr places its sites, as one whose LUT RAMs differ by their clock's edge alone (#9905).

**The Spartan-6's sums registered apart** (#11934, `src/fpga/s6/pack.js`): a carry's sum goes straight to its position's own flip-flop. When
that one is taken (by a register of the LUT that selects the carry: `p <= not a; s <= -a;`) or the sum has a second register, the sum leaves the
slice by the multiplexed output (AMUX to DMUX). The position's second flip-flop leaves by the same output, so Map puts none there.
nextpnr's packer does not have the rule: such a design has Silinx's Map and nextpnr places its sites, as above.

**The Spartan-6's route-through names** (#12017, `src/fpga/s6/xdl.js`): a LUT that only passes a signal on is named after it (`<signal>_rt`,
`<signal>_rt5`). A second one of the same signal in a slice has its position's letter too (`<signal>_rt5C`): ISE's `xdl -xdl2ncd` refuses a
slice with a name given twice.

**The Spartan-6's F7 multiplexers in nextpnr** (#11906, `src/fpga/s6/f7-loops.js`): nextpnr's packer times an F7 from all of its slice's LUTs and
bypass inputs, not from its own two LUTs and its select. When logic from its output comes back to the slice, nextpnr sees a combinational
loop the design does not have, and stops. Place & Route looks for such a loop first, and gives the design Silinx's Map, whose sites
nextpnr places. A combinational loop of the design's own still stops it.

**The Spartan-6's DSP48A1s** (#10414, `src/fpga/s6/dsp-netlist.js`): an instantiated one's registers left out by the source take
Xilinx's defaults (`A0REG` and `B0REG` 0, the others 1), and `PCIN` and `CARRYIN` left open or at 0 get no net, as only the
DSP48A1 below has a wire to them. Map refuses, saying what to use instead: a cascade from one DSP48A1 to another (`PCOUT` to `PCIN`,
`CARRYOUT` to `CARRYIN`: not implemented, #10487), a `PCIN` or a `CARRYIN` driven by the logic or read with nothing on it, and
`PCOUT`, `CARRYOUT` or `BCOUT` taken to the logic.

**A DSP48A1's timing** (#10488, `src/fpga/s6/dsp-arcs.js`): its delays go by the registers it has and by its operation (the
multiplier, the pre-adder, both inputs of the post-adder: `OPMODE`'s constant bits, the slowest operation where a bit is a signal),
measured by ISE at -3 and -2. The least period between two registers inside it counts in the design's period and in its lower
bounds, as ISE's component switching limits. With `MREG` and `PREG` off and `OPMODEREG` on, the path from the input registers
through the multiplier to `P` counts too, which ISE's report leaves out: the period is then longer than ISE's.

**A Spartan-6 block RAM's settings** (#10413, `src/fpga/s6/xdl.js`): every one is written in the XDL; a parameter the source leaves
out is Xilinx's default (a port's width 0, the port unused; `EN_RSTRAM` TRUE, `RST_PRIORITY` CE, `RSTTYPE` SYNC, `WRITE_MODE`
WRITE_FIRST, `RAM_MODE` TDP), as in the simulator.

And around the flow, one issue each: the boards and examples (#2297), the primitives' simulation models
(#2299), the reports (#2300). In the interface: the device profile (#2310), the tool descriptor (#2311), personalities (#2312).

Vendor tools (ISE, Vivado, Quartus) are another kind of back end: they run a whole flow externally and give reports and a
`.bit`. They share the tool descriptor with the open flows, not an implementation.

## How a result is checked

- **ISE is the oracle of the Spartan-3E and the Spartan-6** (`npm run check:open-flow`). ISE converts the same `routed.xdl` and runs its DRC:
  no error, no warning, and its `.bit` is byte-identical to Silinx's. This proves the bitstream and that the routing is legal; it does
  not compare our placement with PAR's. Size and speed against XST are the weekly quality comparison.
- **The examples are the test designs** on every device of `TARGETS`.
- **The 7-series' checks** (#3145; `npm run check:xc7`, `scripts/check-xc7.mjs`). Vivado reads no FASM and cannot rebuild
  a `.bit` offline, so a byte-identical `.bit` is not the oracle there; each build is checked instead:
  - with no Vivado (`packages/silinx-fpga/src/fpga/xc7/check.js`): its frames are the ones Project X-Ray's `fasm2frames`
    makes of nextpnr's FASM; the round trip (the `.bit` read back into features, compared with the FASM by bits, not by
    names): no bit lost, none stray; its pins: each port's IOB at its XDC pin, with its direction and its IO standard, and
    no other IOB configured (the package's pins in the bit database, from Project X-Ray's `package_pins.csv`);
  - with Vivado (`--vivado`: `scripts/xc7-vivado-compare.mjs`, #3760): Silinx's netlist placed,
    routed and written as a bitstream by Vivado, through its DRC and `write_bitstream`; its resources and timing within
    the margins `test/xc7-vivado-comparison.test.js` holds of Vivado's own flow and of Vivado's timing of the same
    netlist (above); and Silinx's own `.bit` read by Vivado's `write_cfgmem` as a flash image, its format checked.

  Left out: Project X-Ray's `fasm2bels` (the placement rebuilt as a Vivado design, its DRC) and the board test (#1830).
  **Apicula is Gowin's**: every
  example's `.fs` is Apicula 0.32's byte for byte (`test/examples-gowin.test.js`). A block RAM's initial values are written
  whichever `INIT_RAM_xx` are given, where Apicula 0.32 writes none without `INIT_RAM_00` (#11453, `test/gowin-bsram-init.test.js`).
- **The iCE40 and the ECP5 are proved by three checks** (#2301, `npm run check:lattice-flow`, `scripts/check-lattice-flow.mjs`), each
  example built on the family's board (the iCEBreaker, the ULX3S) as the application builds it:
  - the timing: nextpnr's static timing of the routed design meets the board's clock. IceStorm's `icetime` is not in YoWASP's
    packages, so nextpnr's own timing analysis is the one there is;
  - the bitstream: read back by IceStorm's `iceunpack` / Trellis's `ecpunpack` and packed again by `icepack` / `ecppack`, the same
    bytes;
  - the behaviour: the Post-Place & Route model, nextpnr's routed design of the design synthesized with the test bench's generics,
    simulated with Silinx's models of the family's cells (written from Yosys's `cells_sim.v`, #2299), runs the example's own
    test bench as the project's RTL does: the same log, line for line, with no warning (vga's test bench, written for its own
    board's clock, fails on the RTL and on the model alike on these boards').

  The examples' post-synthesis and post-route models are unit tests too (`ice40-netlist`, `ecp5-netlist`, `ice40-routed`,
  `ecp5-routed`). Runs on real boards (#1830) are the fourth proof, by hand. Neither check compares the results with a vendor's
  tools (iCEcube2, Diamond): they prove that the bitstream is the routed design and that the routed design behaves as the
  design does, not that it is as small or as fast as theirs.
- **The other families** (the MachXO2, the GateMate, the families on trial) have no such check yet.
