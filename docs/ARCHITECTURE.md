# Silinx's architecture

How Silinx is built, as a whole: the editions, the layers, and each part with its files and the documents that go
deeper. For the toolchain alone (from a design to a `.bit`), read [TOOLCHAIN.md](TOOLCHAIN.md); for where to start
changing the code, [ONBOARDING.md](../ONBOARDING.md); for the rules, [CLAUDE.md](../CLAUDE.md).

## One program, two hosts

Silinx is one web application. The same pages and the same `core/` modules run in two hosts:

| Edition | Host | The projects | Runs ISE | Programs the board |
|---|---|---|---|---|
| **Local server** (`npm start`, `bin/silinx.js serve`) | Node: `server/server.js` serves the pages and a REST API | Folders on disk, `~/Silinx-projects` ([PROJECT.md](PROJECT.md)) | Yes (Docker, SSH or native: `server/toolchain.js`) | Through local tools (`server/programmer.js`) or WebUSB |
| **Browser edition**: one file (`dist/Silinx.html`) and the site, installable as an app | The browser alone: no server | The browser's storage or a folder the user picks (`web/js/project-store.js`) | No | WebUSB (`core/adept.js`, `core/xcf.js`, `core/ftdi-ice40.js`, `core/ftdi-jtag.js`, `core/ft231x-jtag.js`: `core/usb-program.js`) |

The interface does not know which host it has: it talks to `web/js/api.js` (the server's REST API) or `web/js/api-local.js`
(the same interface, in the browser). `scripts/build-standalone.mjs` bundles the pages, `core/`, the examples and the
WebAssembly tools into the single file; `scripts/pwa.mjs` adds the site's service worker (`web/js/sw.js`).

## The layers

```text
 The interface    web/js/   one interface (Silinx); the Design pane, the editors, the processes,
                            SSim, the bench and its Try it, the pin planner, iMPACT, the
                            FPGA view; Portuguese
                     │ api.js (the server) │ api-local.js (the browser)
 The hosts        server/   projects on disk, jobs, ISE's flow, the Silinx flow in a process, the bench's devices
                            implemented, programmers, MCP
                  browser   projects in its storage, Web Workers (Yosys, the flow, the emulator, the bench)
                     │
 The core         core/     isomorphic (no DOM, no Node APIs): the drawings, Silinx HLS, the emulator's engines, the
                            simulation models, the bench (its model, scheduler, devices' adapters, cables'
                            decoders), programming over WebUSB
                     │
 The front end    packages/silinx-hdl    VHDL and Verilog: parsers, elaboration, simulator, flat Verilog
 The toolchain    packages/silinx-fpga   synthesis to bitstream (TOOLCHAIN.md)
 The emulator     packages/silinx-pic24  the PIC24's emulator, Silinx's own (MIT, #5480)
 The emulator     packages/silinx-cortexm  the Cortex-M3/M4's emulator, Silinx's own (MIT, #6647)
 The emulator     packages/silinx-cortexa  the Cortex-A9's emulator, Silinx's own (MIT, #4690; no board uses it yet)
 The emulator     packages/silinx-msp430  the MSP430's emulator, Silinx's own (MIT, #6648; no board uses it yet)
 The emulator     packages/silinx-riscv  the RISC-V emulator and the ESP32-C3 on it, Silinx's own (MIT, #9232)
 The compiler     packages/silinx-avr-gcc  avr-gcc in WebAssembly, an Arduino sketch's build (#5934)
 The compiler     packages/silinx-msp430-gcc  TI's msp430-gcc in WebAssembly, a LaunchPad's C build (#6648; not used yet)
 The compiler     packages/silinx-xc16  XC16 in WebAssembly from its GPL source, a PIC24's C build on Silinx's runtime (#7812; not used yet)
 The compiler     packages/silinx-mips-gcc  GCC for the PIC32MX360F512L in WebAssembly, on Silinx's own runtime and picolibc: a PIC32's C build (#11103)
 The relay        packages/silinx-relay-cloudflare  live sharing's relay on Cloudflare
                     │
 Outside tools    Yosys and nextpnr (WebAssembly, npm) │ AMD Vivado, Intel Quartus Prime (the user's) │ programmers (openFPGALoader…)
```

`core/` is the heart: everything a design is (its sources, its drawings, its meaning) is computed there, the same in
Node, in a page and in a Web Worker, and tested in Node.

## The parts

### The project and the Design pane

A project is a folder with `silinx.json`: its sources, its top, its device and board, its constraints, its properties
([PROJECT.md](PROJECT.md); `server/projects.js` on disk, `web/js/project-store.js` in the browser; `web/js/project.js`
opens and closes it). It has no kind nor profile since #7925: it is what its bench holds (the next part); its kind of before, as kept, was an FPGA project or a design and simulation project, with no board, no flow and no
HDL shown (`core/project-start.js`, `core/project-devices.js`, `web/js/design-only.js`; New Project's first page, `web/js/project-start-step.js`, #5041, and, since #6906, what the project's bench holds (`core/bench-shape.js`,
`web/js/bench-shape-ui.js`), #6182, #3780, #3891). A new project is empty, its top added as any module (#5786: no Top-Level Source Type). The Design pane shows one row per module: a drawing is the module's base and its HDL file is always
generated from it (CLAUDE.md), an empty drawing's too, in every target language (#7839: an empty state machine's
entity or module of its ports, `core/hdl-emit-fsm.js emptyMachine`; in a CPU node its C or MicroPython): a cache of the drawing, checked by hashes (#5872, `core/hdl-cache.js`: its last line,
`silinx-sync`, holds the drawing's hash and its own text's; `core/drawing-sync.js checkDrawings` at a project's opening,
on the folder's changes and before every flow, the drawing winning and an HDL file edited by hand kept in a version; a
CPU node's drawing's C or MicroPython the same, its line a `//` or `#` comment, #7647;
a module's symbol records its interface's hash, `core/symbol-sync.js`). ISE's project files are read and written too (`server/xise.js`, ISE's schematics:
`core/isesch.js`).

### The bench: the general case

Every project is what its bench holds (roadmap #5416, done; the general model: roadmap #5479; #7925: no System, no kind
of project; [SPECIFICATION.md](SPECIFICATION.md#the-general-model)): a graph of typed devices (an FPGA, a CPU board, a
microcontroller, a SoC, a digital or an analog circuit, a terminal, an instrument, a network) joined by typed cables (a
digital pin, a transaction bus, a memory-mapped bus, an analog signal, a network): no device, one, or several
(`core/project-devices.js`; the profiles of #5440 removed, #7925 A3). The bench is `bench.circ.json`, read by the engine
as its devices and cables (`core/bench-doc.js`, the model of `core/bench-doc.js`, the engine's names kept for now,
#7926; #6590; a System document of before, `<name>.sys.json`, migrated onto it, #6477); a lone device is one device
like any other (#7200), named by its folder (`basys2`), where its files are, a project with no device's own modules a
`design` one (`core/project-bench-model.js`, `core/project-device-info.js`).

Where each part sits, what exists today and what is planned (its phase and issue):

| Part | `core/` | `server/` | `web/js/` | Status |
|---|---|---|---|---|
| The model: the bench, its edits and check | `bench-doc.js`, `bench-edit.js`, `system-check*.js`, `project-devices.js`, `project-bench-model.js`, `project-device-info.js` | `mcp-bench.js` (`check_drawing` on the bench, `edit_circuit`; `check_system` and `edit_system` removed, #7925) | the bench in `circuit-editor.js` (`circuit-node-props.js`, `circuit-device-ifaces.js`), `bench-open.js` (Check Bench); the System editor removed, #6678 | exists |
| The scheduler: ps time, windows bounded by the cables' lookahead | `bench-sim.js`, `bench-build.js`, `bench-run.js`, `bench-host.js` | `mcp-bench-sim.js` (`simulate`) | `bench-worker.js`, `bench-sim-view.js`, `bench-waves-view.js` | exists |
| **The device contract** (`run(t1, inputEvents)`) | `bench-contract.js` (the contract, `ContractNode`, `StimulusNode`), `bench-ports.js` (the typed ports); each engine's adapter: `bench-sim-compiled.js`, `bench-sim-event.js`, `system-sim-avr*.js`, `bench-sim-circuit.js`, `bench-sim-terminal.js` | — | — | exists as the scheduler's interface; formalised (typed ports and levels, lookahead, save / restore): phase 2, #5485 |
| **The cable kinds** | `bench-links.js` (the kinds as types, their protocols and lookahead); pins and transaction buses: the adapters above, the decoders `bench-decode.js`, `uart.js`; the register map `regmap*.js` (a memory-mapped bus's both sides) | — | `regmap-editor.js` | GPIO, UART, SPI, I²C exist; the kinds formalised: #5485; AXI on the Zynq: #5412; analog: #5387; networks: #4695's phase 4 |
| The engines | FPGA: `compiled-sim.js`, `simulator.js`; AVR: avr8js (npm) and `avr-firmware.js`; circuit: `circuit-sim.js` | — | the bench's Try it: `bench-emu-view.js`, `emulator-arduino.js` (core: `bench-emu.js`) | exist; RP2040 (`bench-sim-rp2040.js`) and ESP32 (`bench-sim-esp32.js`, MicroPython in WebAssembly): #5494, #5495; **the PIC24's emulator**: phase 1, #5480, #5481, its node #5484 |
| **The synchronous reactive model and its generators** (FSM, ASM, Petri net, truth table → C, MicroPython; a HAL per target) | a model and one generator per language, beside `view-hdl.js` | — | the drawings' generated code shown as their HDL is | planned: phase 2, C for the Arduino #5486, MicroPython #5487 |
| Devices as folders, the Design pane grouped by device | `bench-layout.js` (each node's folder, its paths, its base language), `project-device-info.js` | `projects.js` | `app.js`'s Design pane | the nodes' branches exist (#5414); the layout and each node's base language (#5488); the folders used: #5488 |
| **Per-device toolchains** | — | FPGA: the three flows, a node at a time (`bench-implement.js`, `bench-fpga-project.js` in core); XC16: `toolchain.js`'s way, found and run | `bench-implement-ui.js`, `bench-processes.js` | FPGA nodes exist (#5446); avr-gcc / arduino-cli: #4695's phase 5; XC16: phase 1, #5482; XC16 in WebAssembly: an experiment, #5491 |
| **Per-device programmers** and the plan (Program All, Program Device) | the plan; WebUSB JTAG (`usb-program.js`); Web Serial's STK500 / raw REPL | `programmer.js`; a PICkit through MPLAB IPE | `impact.js`; the bench's rows | FPGA exists; the plan, Web Serial, the PICkit: phase 2, #5489 (with #4695's phase 3) |

- **The PIC24 emulator** is Silinx's own in JS (#5480): a monorepo package of its own, `packages/silinx-pic24`, as
  `silinx-fpga` is (its own changelog and npm releases, importing nothing from `core/` or `web/`), under the MIT
  licence (decided, Pedro, 2026-11-24). Its adapter sits in `core/` (`bench-sim-pic24.js`; the dsPIC33's `bench-sim-dspic33.js`, the PIC16F877A's `bench-sim-pic16.js` and the PIC32MX's `bench-sim-pic32.js`, #5506) as the other engines'
  adapters do, behind the node contract.
- **The dsPIC33's core** (#5506) is the PIC24's with the DSP engine, an entry of that package (`silinx-pic24/dspic`) that the
  PIC24's modules do not load; the bench loads it when a design has one (`core/bench-sim-dspic33.js`).
- **The PIC16 C compiler** is Silinx's own in JS too (#10325), an entry of that package (`silinx-pic24/pic16-cc`) that the
  emulator does not load, under its MIT licence (decided, Pedro, 2026-12-24). The Build of a PIC16 device loads it
  on first use (`core/pic16-device-build.js`), in the page and on the local server.
- **The PIC32MX's emulator** (#5506) is an entry of that package too (`silinx-pic24/pic32`): a MIPS32 core of Silinx's own, not
  QEMU, so that it runs in the browser, and the PIC32MX360F512L's peripherals around it; the bench loads it when a design has one (`core/bench-sim-pic32.js`).
- **XC16** is the user's (proprietary, as ISE is): the local server runs it; in the browser alone the student gives a
  `.hex`. Built from its GPL source for WebAssembly (`cc1`, `as`, `ld` with Emscripten and a driver of Silinx's own,
  as Yosys is) it would run in the browser too: an experiment first (#5491), a phase of its own if it succeeds.
- **The MCP server** gets a tool for every new node kind and action (#2674), in `server/mcp-bench*.js` and the tool's own module.

### The drawings

Each kind of drawing has its model in `core/` and its editor in `web/js/`; `core/view-hdl.js` gives the HDL of any of
them, and `web/js/drawings.js` keeps a drawing and its HDL module in step.

| Drawing | Model | Editor |
|---|---|---|
| Schematic | `core/schdoc.js`; from HDL: `core/hdl-to-sch.js` | `web/js/sch-editor.js` |
| ASM chart | `core/asm.js`; from HDL: `core/asm-from-hdl.js` | `web/js/asm-editor.js` |
| State diagram (FSM) | `core/fsm.js` | `web/js/fsm-editor.js` |
| Truth table, Boolean algebra | `core/logic.js` | `web/js/truthtable.js` |
| Petri net | `core/petri.js` | `web/js/petri-editor.js` |
| Circuit (chips on a breadboard) | `core/circuit.js`; simulation, check, HDL, digital model: `core/circuit-*.js` | `web/js/circuit-editor.js` |
| Handwriting (expressions, tables, schematics) | `core/ink/` | `web/js/ink-dialog.js` and its siblings |

### The HDL front end

The front end is a package of this repository, `packages/silinx-hdl` (#1710): its modules are in its `src/`, and
core/'s old paths re-export those that something but a test still imports by them (some named below; a new module needs none, #11032, #11683). VHDL and Verilog are parsed into one intermediate representation
(`core/vhdl/parser.js`, `core/verilog/parser.js`,
[IR.md](IR.md)), compiled into a library and elaborated into an instance hierarchy with bound, executable expressions
(`core/compile.js`, `core/elaborate.js`). On it: Check Syntax and the lint (`core/lint.js`, `core/lint-design.js`; the types of
VHDL's expressions, `core/vhdl-types.js`, by `core/lint-vhdl-types.js`), quick
fixes and renames (`core/quickfix.js`, `core/rename.js`), the editor (`web/js/editor.js`, CodeMirror). For the synthesis,
the elaborated design is written as one flat Verilog module (`core/synth-verilog.js`, `core/synth-front.js`): the
toolchain receives that, and reads no VHDL itself.

### Simulation

- **The simulator**: event-driven, with delta cycles, VHDL and Verilog in one design (`core/simulator.js`,
  `core/interp.js`); its window is SSim, as ISim's (`web/js/isim.js`). The Test Bench Wizard writes self-checking test
  benches (`core/testbench.js`).
  The processes are run by an interpreter, but for a design's plain connections (a signal, a constant bit or a constant slice copied
  to another: a netlist's cells to its nets), which run directly (`packages/silinx-hdl/src/sim-direct.js`, #9262) with the
  same events, in the same delta cycles and the same order, and for the VHDL processes that wait on their signals, which run
  on plain JavaScript numbers (`packages/silinx-hdl/src/sim-fast.js`, #10578), closures made once from the process and no code
  generated: a run that meets anything else (an unknown or weak value, one out of its range, a report, a failed assertion)
  is undone and made again by the interpreter, whose results, messages and counts it always has. A statement, an expression
  or a field of one that `sim-fast.js` does not know leaves its process to the interpreter: what the interpreter learns to
  read is added to its `KNOWN` once the closures do the same. A function's closures are made again for each call of it, so a
  process whose functions, calling others, would need more than 5000 of them is the interpreter's too; so is a statement whose
  expressions, or the statements in it, nest more than 100 levels (a sum of thousands of terms), which would overflow the stack
  (#11920). While a debugger has a
  breakpoint or a step, and with coverage, the interpreter runs them all. The closures are made when a simulation starts, which
  takes up to about 1 ms in the first one of a page, more than a very short one (1 µs) gains; it is accepted for the long ones,
  two to four times faster (the examples' test benches, in the browser). Making them later, after some runs of each process, was
  tried and only moves that cost to a longer simulation.
  `SILINX_SIM_INTERPRET=1` (in the browser's console, `globalThis.SILINX_SIM_INTERPRET = true` before the
  simulation starts) runs everything by the interpreter, to tell whether a problem is theirs; in code, `new Simulator(design,
  { numbers: false })` leaves out the plain numbers alone.
  A zero-delay loop stops the simulation with *delta cycle limit (…) exceeded … combinational loop?*: after 10,000 delta
  cycles at one time, or, for Verilog's blocking and continuous assignments, which take effect within a delta cycle, after
  1,000,000 rounds of processes woken in one (#9586).
- **The simulation models** after each step, post-synthesis to post-route, from either flow (`core/flow-models.js`):
  netgen-style netlists of the device's primitives (`core/unisim.js`, evaluated natively by `packages/silinx-hdl/src/native.js`) and, after
  routing, their delays (`core/sdf.js`).
- **Try it**: the design running on a picture of its board, its switches, buttons, LEDs, displays and VGA monitor
  (`core/emulate.js`, `core/bench-emu.js`, `web/js/bench-emu-view.js`, #8051), on a compiled
  cycle simulator (`core/compiled-sim.js`) in a Web Worker of its own (`web/js/bench-worker.js`), or on the event-driven
  one.

### Implementation: three flows

The processes (`web/js/processes.js`, `web/js/implement.js`) run the project's flow, chosen in Toolchain Settings, and
the Design Summary (`web/js/summary.js`) shows its reports, as ISE's do:

- **The Silinx toolchain**, `packages/silinx-fpga`: Yosys, then nextpnr's pack, place and route (Silinx's packer
  first on the Spartan-6), Silinx's timing and bitstream, with no Xilinx software. The server runs it in a process of its own (`server/open-flow.js`), the browser in
  a Web Worker (`web/js/open-flow-worker.js`), both through `core/flow-ide.js` (the toolchain with the IDE's front end
  and simulation models). Everything about it: [TOOLCHAIN.md](TOOLCHAIN.md).
- **Xilinx ISE 14.7**, no toolchain of the user's since #6940: the tests' oracle (XST, NGDBuild, MAP, PAR, TRCE, BitGen,
  run by `server/ise.js` in a Docker image, over SSH or natively, `server/toolchain.js`), and, if the user installs it,
  the description of a Spartan-3E or Spartan-6 device Silinx does not ship (`xdl -report`) and iMPACT. Local server only.
- **AMD Vivado ML Standard**, which the user installs too: a batch Tcl flow run by `server/vivado.js` in the same ways,
  the 7-series' vendor flow: the Artix-7, the Zynq-7000's XC7Z007S / XC7Z010 / XC7Z020 (their programmable logic) and the Spartan-7's
  XC7S50 besides the open flow, the Kintex-7 and the other Spartan-7 and Zynq-7000 parts only through it (#1649, #3895, #4680,
  #4692, #6842). Local server only.

ISE is also the open flow's oracle: the same routed design converted by ISE, a clean DRC and a byte-identical `.bit`
([OPEN-TOOLCHAIN.md](OPEN-TOOLCHAIN.md), [QUALITY.md](QUALITY.md)). The FPGA view (`web/js/fpgaview.js`) and the
technology view (`core/techview.js`) show the results.

### Silinx HLS

A C or C++ function as a design source: parsed (`core/c-parse.js`), scheduled against the clock (`core/c-schedule.js`)
and written as VHDL or Verilog with the ports Vitis HLS gives it; its C is its base, as a drawing is, and co-simulated
against its HDL (`core/c-cosim.js`). The other way, a design's C model (`core/hdl-c.js`). The source language, the
pragmas and how it is checked: [c-to-hdl.md](c-to-hdl.md).

### Constraints, boards and programming

The boards' pins, clocks and peripherals are in `core/boards.js` (with `core/boards-vivado.js`, `boards-ice40.js`, `boards-ulx3s.js`,
`boards-tangnano9k.js`; `server/boards.js` re-exports it, #3541), the parts in `server/devices.js`; the pin planner
(`web/js/pinplanner.js`) and Check Constraints write the UCF. iMPACT's window (`web/js/impact.js`) programs the FPGA
and the board's Platform Flash: in the browser over WebUSB, with Silinx's own JTAG for the Digilent Adept boards
(`core/adept.js`, `core/xcf.js`); on the server, also through local programmers (`server/programmer.js`).

### The interface

- **One interface**, the Silinx one, organised around a lab session's tasks (`web/js/tasks.js`); the ISE style one,
  laid out as ISE's, was retired (#6331). The registry of interfaces stays (`web/js/silinx.js`): another one is an id
  there, its style sheet under `html[data-ui="<id>"]` over the base ones, and a value of the UI tests' matrix
  (`SILINX_UI_INTERFACE`).
- **Portuguese**: every label has its translation (`web/js/i18n.js`), which a test checks.
- **Narrow screens and tablets**: `web/js/narrow.js`; the pen and touch work in the editors and the handwriting pads.
- **The messages** of every process in one console (`web/js/messages.js`).

### Around the application

- **The command line**: `bin/silinx.js` (serve, check, simulate, constraints, grade, classroom, the toolchain's
  settings, the MCP server); the toolchain's own:
  `packages/silinx-fpga/bin/silinx-fpga.js`.
- **An MCP server** for an AI assistant on the projects of the workspace (`server/mcp.js`); what it changes in a project open in the
  interface the local server tells the page (`server/project-watch.js`, `web/js/project-watch.js`, #2843).
  Its parity with the interface (#2674) is checked: the menu bar's actions in `core/mcp-parity.js` (#4751), the context
  menus' (the Design pane's rows, the bench's parts) and a device's Properties fields in `core/mcp-parity-context.js`
  (#7729), the editors' toolbars and ⋮ menus, the Processes trees, the Parts panel and the Files page's menus in
  `core/mcp-parity-surfaces.js` (#8616), with the editors' right-click menus (a schematic's symbol, a truth table's
  columns, SSim's, I/O Pin Planning's pins, the bench's Cable) and the register map's, the Symbol Editor's, I/O Pin
  Planning's and the FPGA View's toolbars (#8949, `test/ui/mcp-parity-menus.test.js`), each with its tools, or why it has none, or the issue of its tool still missing;
  their UI tests walk the interface and fail on an item not there.
- **A project shared live**: `core/collab-*.js` (a run's console sent as the lines added: `core/collab-added.js`, #10139),
  the relay `server/collab-relay.js`, the page's `web/js/collab-*.js`;
  several at once, a class's: `core/collab-class.js`, its page `web/js/collab-class-page.js` (`#class`, #9238), the MCP's `server/mcp-collab-class.js`.
- **Git and GitHub**: `server/git.js` on the server, `core/git-rest.js` (GitHub's REST API) in the browser; short
  links as gists (`core/gist-link.js`).
- **Open in VS Code**: `server/open-editor.js` (#4017).
- **Security**: the pages' Content-Security-Policy (`server/csp.js`), the paths kept inside a project
  (`server/paths.js`), the server on this computer only unless asked ([SECURITY.md](../SECURITY.md)).

## How it is checked

- **Unit tests** (`test/*.test.js`, node:test) on `core/`, the server and the toolchain; **UI tests** (`test/ui/`) on a
  headless Chrome (`test/ui/harness.js`), Firefox and WebKit.
- **The examples are the test designs** (`examples/`, `test/examples-lib.mjs`): each runs on every board of the
  Silinx toolchain (`TARGETS`; the Spartan-3E Starter Kit's `S3E_KIT_TARGETS`, their display on its headers, #8997; the iCEBreaker's and the UPduino v3's `ICE40_TARGETS`, the ULX3S's (its four sizes) and the OrangeCrab's `ECP5_TARGETS`, the Tang Nano 9K's, Tang Nano 4K's, Tang Nano 1K's, Tang Primer 20K's and Tang Primer 25K's
  `GOWIN_TARGETS`, the CrossLink-NX's and Certus-NX's `NEXUS_TARGETS`, the 7-series' `XC7_TARGETS`), and by Vivado on its boards (`VIVADO_TARGETS`); the Spartan-3E's also build with ISE with no warnings (but micro80's XST warnings on the light8080 core, #2544, and selftest's Xst:2677 on `mode_3`, XST's trim of its one-hot mode register, #8431).
- **The oracles**: ISE 14.7 for the toolchain (bitstream, DRC) and XST's Spartan-3E behaviour for the language; the C
  itself for Silinx HLS, Vitis HLS for its ports and interfaces; planned, MPLAB X's simulator for the PIC24 emulator
  (the same `.hex`, traces compared, #5483) and the official XC16 for an XC16 built for WebAssembly (the same `.hex`,
  #5491).
- CI runs at a release and nightly on `main` when it changed (#3423); a pull request runs the tests of the modules it changes (CLAUDE.md).
