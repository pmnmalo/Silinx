# Specification, architecture and documentation review (December 2026)

A review of what Silinx's documents say, against the maintainer's statement of what Silinx is now (#7884) and against
the code, at `main`'s commit `6156563c4` (2026-12-08). Every document was read: the README, CLAUDE.md's introduction,
ONBOARDING.md, `docs/*.md` and the user's guide (`docs/user/en/*.md`); the code was read where a document states a
behaviour, and the device registries were loaded in node to count them. No code and no document but this one was
changed. The changes it proposes are made in phase 2 of #7884, in pull requests of their own, once the maintainer has
read this; what needs the code to change is proposed as issues, for the maintainer to decide.

Contents:

- [Executive summary](#executive-summary)
- [1. The statement, and where the product stands against it](#1-the-statement-and-where-the-product-stands-against-it)
- [2. The documents, one by one](#2-the-documents-one-by-one)
- [3. The device model](#3-the-device-model)
- [4. The changes proposed](#4-the-changes-proposed)
- [5. Issues proposed for the code](#5-issues-proposed-for-the-code)
- [6. Questions for the maintainer](#6-questions-for-the-maintainer)

---

## Executive summary

**Verdict.** The specification (`PROJECT.md`, `SYSTEMS.md`, `UI-GUIDELINES.md`) is mostly true to the code, because
#7841 made every pull request write its change there, but it is an accretion of decisions in issue order, not a
description of the product: none of it opens with what a project is, the bench is explained two hundred lines
into `PROJECT.md`, and `SYSTEMS.md` (2353 lines) is a design log, a roadmap and a specification in one. The **front
documents** (the README, CLAUDE.md's and ONBOARDING.md's introductions, `what-is-silinx.md`, `features.md`,
`getting-started.md`) describe the Silinx of October: "an ISE-like FPGA IDE", "a digital systems lab" whose path ends on
"a real FPGA board". Not one of them names a microcontroller: the README, `what-is-silinx.md`, `features.md` and
`getting-started.md` have no Arduino, PIC24, MSP430, STM32, ESP32 or Pico in them at all.

**Why, partly:** the microcontrollers and the multi-device projects are off in a release (core/build-channel.js:9, removed in #9159,
`SYSTEMS_IN_RELEASE = false`; the user's guide was kept to what the release has). The statement describes the product
with them. How the documents treat what only the development build has is the first decision this review needs
(section 6, question 1).

**The most important findings:**

1. **The positioning** ("an open digital and embedded systems lab", three pillars, the bench always the top, basic to
   complex in one project, AI-ready) is written nowhere. The README's eight cells are close to the pillars but name
   neither the microcontrollers nor the MCP server.
2. **ISE-first and FPGA-first wording** where it is no longer true: CLAUDE.md's "ISE-like FPGA IDE … optionally Xilinx
   ISE 14.7" and "pack, place, route, bitgen" (nextpnr since #2131; ISE no toolchain of the user's since #6940); the
   README's "or Xilinx ISE and AMD Vivado, if installed"; "Project Navigator" as the interface's name; the MCP server's
   own instructions, "FPGA design on its boards (the Spartan-3E's Basys2 and Nexys2 first…)" (`server/mcp.js:76`).
3. **Project modes and profiles** survive in the specification: `ARCHITECTURE.md` and `SYSTEMS.md` say a profile
   "only limits the node kinds its System may hold" (it limits none since #6906's phase 4, core/project-profile.js (removed by #7925 A3));
   `SYSTEMS.md` §"What a project's circuits may hold" still has a Circuit project holding no board; "design and
   simulation project", "System document", "System editor", "Board mode" recur.
4. **Facts gone stale:** `ARCHITECTURE.md` has msp430-gcc and the MSP430 emulator "not used yet" (both used,
   `core/msp430-device-build.js`), the reactive model's C "planned" (done, `core/drawing-code.js`, #7842), "three flows"
   with ISE as one and no Quartus nor any microcontroller build; `toolchains.md` makes Area a new project's
   Optimization (it is Fast, `core/project-defaults.js:14`); `getting-started.md` says the Zynq's Cortex-A9 "is not set
   up yet" and links three README sections that no longer exist; `DEVELOPMENT.md` has the guide in Portuguese and one
   package.
5. **The device model** (section 3): classes and instances exist in the code, but no module says so. A class is which
   table a board is in (`BOARDS` or `MCU_BOARDS`), refined by an FPGA's family or a microcontroller's `arch`; its
   capabilities are in five tables keyed by four different ids (family, arch, node kind, toolchain id); target
   languages are three constants (FPGA, "python", "c"). `core/source-types.js` is the one capability already gathered
   in one place (#7863), and the model for the others.
6. **Two behaviours contradict "any project can hold any of these":** a Circuit project refuses a processor board as
   its first device (`core/bench-shape.js:72`), and refuses an HDL file and hides every HDL badge (the Digital Logic
   profile, core/project-kind.js:96 (gone since #7892), `web/js/design-only.js`), so a circuit's project cannot take a VHDL module
   without first becoming an FPGA's. Both are issues for the maintainer (section 5).

**Proposed:** four documentation pull requests (section 4: the front documents; the specification and the
architecture, with a new `DEVICES.md` for the device classes; the user's guide in two parts) and seven issues
for the code (section 5).

---

## 1. The statement, and where the product stands against it

The statement, point by point, and what the code does today:

| The statement | The code | The documents |
|---|---|---|
| An open digital and embedded systems lab in the browser, nothing to install | Yes; the microcontrollers and multi-device projects in the development build only (`SYSTEMS_IN_RELEASE`) | "digital systems lab", "ISE-like FPGA IDE"; "embedded" in no front document |
| From basic to complex in one project: one opens a project and adds components | Mostly: a device placed on the bench makes a Circuit project a single device's, a second one multi-device (#6906, `core/bench-shape.js`); but a Circuit project refuses a processor board first and refuses HDL | `modes.md` says it well; the README and `what-is-silinx.md` describe a course's path to an FPGA |
| The top of a project is always a circuit, the lab bench | Yes: every project has `bench.circ.json`, the Design pane's top row is the bench's (#6834, #7642) | Said in `PROJECT.md` (l. 228), `UI-GUIDELINES.md`, `designing.md`; not in the README, `what-is-silinx.md`, `circuits.md` |
| Draw it / Run it / Build it | Draw it: every drawing and HDL; Run it: Try it, Simulate, Emulate (Try it taking Emulate's place, #7785, open); Build it: Implement | The interface's four steps (`UI-GUIDELINES.md`, `designing.md`); the pillars nowhere |
| Circuits: ICs, wires, inputs, outputs | Yes: 178 74xx and 4000 chips (`core/circuit-ics.js`), analog parts, instruments | `circuits.md`, `circuits-reference.md`: good; their FPGA-only "from the bench to the FPGA" |
| Devices: FPGAs (~10 families), microcontrollers and their boards | 54 FPGA boards in 21 families (`core/boards*.js`, `core/devices.js`); 15 microcontroller boards in 8 architectures (`MCU_BOARDS`, `core/bench-doc.js`); bare chips of both | The README lists the FPGA boards; no front document a microcontroller |
| Classes, instances, capabilities | Implicit (section 3) | `SYSTEMS.md`'s node tables, incomplete (no STM32, MSP430, micro:bit in them) |
| Several devices linked by communication mechanisms drawn by the user | Yes: cables on the bench, GPIO, UART, SPI, I²C (`core/bench-links.js`); development build | `SYSTEMS.md`, `systems.md` ("an FPGA and a microcontroller together") |
| AI-ready: what the interface does, the MCP server does | Yes, checked by `core/mcp-parity*.js` (#2674, #4751, #7729) | `ai-mcp.md`, CLAUDE.md's rule; not in the README's cells; the MCP's own instructions FPGA-first |

---

## 2. The documents, one by one

Statuses: **current**, **outdated** (true once, no longer), **contradicts** (the statement or the code), **gap**
(something the statement names that it lacks), **structure** (where the text sits or how long it is).

### 2.1 README.md

- **Outdated / gap (l. 3–7):** "A digital systems lab for teaching … to a design running on a real FPGA board": no
  microcontroller, no embedded, no several devices, no bench, no MCP. The positioning line is the statement's first.
- **Contradicts (l. 35–36):** "Xilinx ISE and AMD Vivado, if installed"; l. 59 says Silinx no longer synthesizes with
  XST (#6940). Vivado and Quartus Prime alone.
- **Gap (l. 14–52):** the eight cells (Design your way, Try it, Simulate, Emulated board, Real board, Collaboration,
  Circuits, Teach) read as the pillars once grouped: Draw it (design, circuits), Run it (Try it, simulate, emulate),
  Build it (a real board); the AI cell is missing, and a microcontroller cell.
- **Structure (l. 54–62):** one paragraph of 70 board names, the families still marked as trials inline. A short table by
  class (FPGA families, microcontroller boards) linking `boards.md` reads better.
- **Outdated (l. 62, 91):** "What a project starts with" and "project starts" link `modes.md`: the page's file name is still a mode's.
- **Current:** the licence, the trademarks, the name. `test/docs.test.js` pins some README text (the "Synthesis and
  bitstreams need no Xilinx tool" bullet, "the default mode", the toolchain's label): the rewrite moves those
  assertions with it.

### 2.2 CLAUDE.md's introduction

- **Outdated (l. 3–6):** "an ISE-like FPGA IDE for teaching digital systems (Spartan-3E boards: Basys2, Nexys2; also
  …, and design and simulation projects with no FPGA)", "Yosys WASM, pack, place, route, bitgen", "optionally Xilinx
  ISE 14.7 and AMD Vivado". Should say: the lab, the bench, the classes of devices, the open toolchain (Yosys, nextpnr,
  Silinx's bitstream; the microcontrollers' compilers in WebAssembly), Vivado and Quartus as the user's, ISE the
  tests' oracle only.
- **Contradicts (rules):** it names `docs/CIRCUITS.md` as a specification; that file is a three-line pointer to
  `docs/user/en/circuits-reference.md`. The rule could name the reference itself.
- **Outdated:** "Design pane … none in a design and simulation project, #3891": the term of a project mode; it is a
  Circuit project's (the Digital Logic profile) now.
- The rest (the rules) is outside this review.

### 2.3 ONBOARDING.md

- **Outdated (l. 3–9):** "ISE-like FPGA IDE", a board list stopping at the 7-series; no microcontroller, no packages but
  the FPGA's. The second paragraph (nextpnr, ISE the oracle) is current.
- **Outdated (§4, the map):** "the Project Navigator" (`web/js/`), "the System (docs/SYSTEMS.md): bench-doc.js …",
  `project-profile.js` "the node kinds a project's System allows", `bench-fpga-project.js` "an FPGA node as a project", the
  examples without their `-fpga` suffix (#6180); none of the device registries (`core/boards*.js`, `MCU_BOARDS`,
  `core/bench-kinds.js`, `core/source-types.js`, `core/family-profile.js`) named as such.
- **Outdated (§5):** "a design and simulation project shows no HDL" (a Circuit project's, see 2.2).
- **Current:** the setup, the sessions' rules, the ISE machine, the lessons.

### 2.4 docs/README.md

- **Gap (l. 5):** the user's guide described without circuits, microcontrollers or several devices.
- **Outdated (l. 25):** SYSTEMS.md "(roadmap #4695)", superseded by the bench (#6590, #6906).
- **Gap:** says which documents are the specification nowhere (CLAUDE.md does); `PROJECT.md` "the project model and
  its API" only.

### 2.5 docs/PROJECT.md (the specification: the project)

Mostly **current** against the code; its problems are of structure.

- **Structure:** it opens with a `silinx.json` of format 3 (`"version": 3`, `"profile": "fpga"`, a root `src/`, the
  Spartan-3E Starter board) where the format is 4 and the files are in the device's folder; then 30 bullets in the
  order the issues came, each a paragraph of issue numbers and module names. What a project is (the bench, its
  devices, the Library, the two scopes) comes at l. 209 and 228, after the toolchain and the Zynq's PS clocks.
  Proposed order: what a project is (its bench, always the top; what it holds; the starts); its folder (the root, the
  devices' folders, `lib/`, reserved names); the modules and their two scopes, their moves; the Design pane; the
  sources each device takes (pointing to `DEVICES.md`); then `silinx.json`'s fields, as a reference, one line each;
  then the HTTP API.
- **Outdated:** the `profile` bullet (l. 189–198) is right (it limits nothing) but keeps four profile names and their
  history where the statement has one model; `kind` (version 1) can go to a migrations note.
- **Duplicated** with `SYSTEMS.md` (the project's shape, the device's folders, Change…, Delete): `PROJECT.md` should own
  them, `SYSTEMS.md` link.
- **Gap:** the device classes and their capabilities (only the source kinds are here, l. 68–98).
- **Gap (#7841's note):** the drawing's HDL as a cache checked by hashes (#5872) is in `ARCHITECTURE.md`, not here;
  live sharing's model; part packages. Listed in #7841's follow-ups already; kept in phase 2's scope.

### 2.6 docs/SYSTEMS.md (the specification: the bench, cables, devices' interfaces)

- **Contradicts (l. 72–74, 2340):** a profile "only limits which node kinds its System may hold": none since #6906
  (core/project-profile.js:36-37 (removed by #7925 A3)).
- **Contradicts (l. 1468–1475):** "What a project's circuits may hold" has a Circuit project's circuits holding no
  board, a single device one board and no instrument; `core/mode-parts.js:2-7` says no start refuses a part since
  #6906. l. 1463, "the mode changes keep it (up…, down…)": there is no Change Mode.
- **Contradicts itself:** l. 889–891 (#7642: the project's row is the bench's, no Bench row) against l. 1073, 1191,
  1460 (a Bench row).
- **Outdated:** l. 3–7 "the design of roadmap #4695" and its phases; l. 1820 "the Board Emulator gets a system mode";
  l. 2197–2205 a "Later" table of `emulate_system` and `node_mode` (neither exists; `try_it` covers the first);
  l. 2224–2226, 2326 "one FPGA node built until phase 3" against Implement Bench; the System document and System
  editor in l. 2234–2317.
- **Gap:** the node tables (l. 78–88, 904–910) list the AVR, ESP32, Pico, PIC24 and Zynq, not the STM32, MSP430 and
  micro:bit, which have sections of their own (l. 476, 585, 647).
- **Structure:** 2353 lines of specification, research (the speed table), risks, phases and decisions. Proposed:
  the per-architecture sections (l. 170–815) and the firmware builds (l. 1494–1712) go to `DEVICES.md`, the project's
  shape to `PROJECT.md`, the plans and phases to their issues; `SYSTEMS.md` keeps the bench as a System, cables and
  links, the devices' interfaces, Check, the run (Try it, Simulate, Emulate), the build plan and its MCP tools.
  "Every project is a System" (l. 69, 139) said bench first: the bench is the project's top; its System is the model
  the code runs it by.

### 2.7 docs/CIRCUITS.md → docs/user/en/circuits-reference.md

- `docs/CIRCUITS.md` is a pointer (see 2.2). The reference is **current** for KiCad parts; **gap:** part packages
  (#6394's roadmap, #7841's note 3).

### 2.8 docs/ARCHITECTURE.md

- **Outdated (§ The project):** "Its profile says which node kinds its System may hold … its kind, as kept, is an FPGA
  project or a design and simulation project" (core/project-kind.js (gone since #7892)).
- **Contradicts (§ The System):** "the project kinds are its special cases, its profiles … each only limiting the node
  kinds"; the table's statuses: the reactive model's C and MicroPython "planned" (done: `core/drawing-code.js`,
  #7842), the PIC24's emulator "phase 1", XC16 "an experiment"; the layers' msp430-gcc "not used yet" and the MSP430
  emulator "no board uses it yet" (both used: `core/msp430-device-build.js`, `core/bench-sim-msp430.js`). `silinx-xc16`
  "not used yet" is still right (no module of `core/` or `server/` imports it; #5491 is open).
- **Outdated (§ Implementation: three flows):** ISE counted as a flow; Quartus Prime missing; no microcontroller build
  (`core/bench-plan.js`'s builds: avr-gcc, arduino-cli, avr-asm, xc16, pic24-asm, stm32, msp430).
- **Outdated (§ Constraints, boards and programming):** "write the UCF", the boards in `core/boards.js` alone, iMPACT;
  no constraints registry (`CONSTRAINTS_FORMATS`), no `MCU_BOARDS`, no Web Serial or ST-Link programming.
- **Gap:** no section on devices (section 3's model, as it is and what it lacks); the drawings table has no register
  map and no "a drawing's C or MicroPython" generator.
- **Current:** the two hosts, the layers, the HDL front end, the MCP's parity checks, Silinx HLS.

### 2.9 docs/UI-GUIDELINES.md

- **Current** for the most part (the bench as the top row, the device's menu, the four steps).
- **Outdated:** the Design pane's `[VHDL-93]` / `[VHDL-2008]` "the project's VHDL standard, #6147" (the device's, #7710;
  `web/js/design-only.js` hdlBadge); "a design project", "a design and simulation project shows no HDL"; "a System's
  bench".
- **To follow #7785:** the four steps (Try it, Simulate, Emulate, Implement) lose Emulate when #7785 lands; the pillars
  can then be written as the steps' grouping (Draw it: Design; Run it: Try it, Simulate; Build it: Implement), if the
  maintainer wants the pillars in the interface's rules (question 3).

### 2.10 The toolchain's documents

- **TOOLCHAIN.md:** current, the FPGA toolchain's (`silinx-fpga`); **gap:** nothing describes the microcontrollers'
  toolchains (`silinx-avr-gcc`, `silinx-msp430-gcc`, `silinx-xc16`, the STM32's clang / arm-none-eabi-gcc, the
  emulators `silinx-pic24`, `silinx-cortexm`, `silinx-msp430`) as a whole; `SYSTEMS.md` has them by architecture.
  `DEVICES.md` would.
- **OPEN-TOOLCHAIN.md:** current (its "why" is the Spartan-3E's, as history).
- **TOOLCHAIN-SEPARATION.md:** a finished plan (October 2026); "Silinx's pack, place, route" replaced by nextpnr.
  Could move to `docs/audits/` or `HISTORY.md`.
- **QUALITY.md, IR.md:** current (QUALITY written by its workflow).

### 2.11 docs/DEVELOPMENT.md

- **Outdated:** `toolchain` "show / set the ISE toolchain" (l. 66); the standalone's examples and its browser flow
  "Spartan-3E and Spartan-6 and iCE40" (l. 107–119); the examples "for the Basys2" (l. 131–143); `user/` "in English and
  Portuguese" (l. 145, English only since #6132); the packages: `silinx-fpga` alone (l. 149–153, nine exist); links to
  the `GRADING.md` and `CLASSROOM.md` pointers (l. 68–69).

### 2.12 docs/HISTORY.md

- **Gap:** stops at 2026-11-14: the microcontrollers, the bench and the end of the modes (#6906, #7189), co-design on
  the Zynq, Quartus and the Cyclone V, GateMate, the positioning as a digital and embedded systems lab. l. 74 "as ISE is
  the Spartan-3E's back end": no longer.

### 2.13 The user's guide (docs/user/en/)

| Page | Status | What |
|---|---|---|
| `README.md` | outdated, gap | "digital systems lab"; no microcontroller page; Systems "several boards on a bench"; links `modes.md` |
| `what-is-silinx.md` | outdated, gap | "a real FPGA board"; "works like ISE's Project Navigator, so the course materials still fit" as the reason it exists; "What is in it" with no microcontroller, no several devices, no bench; "ISE and Vivado, where you use them" |
| `features.md` | gap | 645 lines, no microcontroller; "began as the ISE Project Navigator's" first |
| `getting-started.md` | outdated | l. 12 Way 1 "a Basys2 / Nexys2 board"; l. 26 one 300-word line ending "Project modes"; l. 53 the browser toolchain's boards (five); l. 237 "the default mode"; l. 248 the Zynq's Cortex-A9 "not set up yet" (it is: `boards.md` l. 24, `core/zynq-ps-compile.js`); l. 76, 219, 247 link README sections that are gone |
| `modes.md` | current, structure | follows #6906; its file name and title are a mode's; l. 13 lists four microcontrollers, l. 27 seven; l. 29–62, examples by board, belong to `examples.md`; Delete and Change… repeated in `systems.md` |
| `designing.md` | current, in flux | the bench, the devices and the Library well said (l. 65–139), the spine of the guide but placed mid-page; l. 141–156 Try it replaces Emulate (#7785) and still lists Emulate |
| `circuits.md` | gap | does not open with the bench as the project's top; "from the bench to the FPGA" FPGA-only (no Implement in… into a microcontroller); part packages (100 lines) belong to the reference |
| `simulating.md` | gap | HDL alone: a bench, a circuit or a program simulated are not there |
| `emulator.md` | gap | FPGA boards alone |
| `boards.md` | gap | FPGA boards alone; "design and simulation project" (l. 29) |
| `toolchains.md` | contradicts | l. 18: Area "the default of a new project" (Fast, `core/project-defaults.js:14`); no microcontroller toolchain; a leftover "· English" (l. 3) |
| `examples.md` | gap | 6 circuit and 12 FPGA examples documented of about 100 (`examples/`): the microcontroller boards' versions, `i2c-avr`, `regs-zynq`, the multi-device ones |
| `systems.md` | outdated | "an FPGA and a microcontroller together" (several devices, cabled); roadmap #4695; the boards list incomplete (no STM32, MSP430, micro:bit, Pico 2) |
| `projects.md` | current, gap | l. 32–33 export to ISE the one format named; trust described for Vivado, Quartus and programming, not a firmware build |
| `teaching.md`, `classroom.md`, `grading.md` | gap | the course's path stops at micro80; grading takes HDL and drawings (`allow.languages` vhdl, verilog), no program; leftover "· English"; `classroom.md` links "GRADING.md" |
| `verifying.md`, `hls.md` | current | FPGA by their subject; `hls.md` l. 51 isqrt "on the Basys2 or the Nexys2" (every board) |
| `c-to-hdl.md` | structure | its phases and plan (l. 633–653, issue #1532) are a developer's; "· English" |
| `ai-mcp.md` | outdated, structure | "AI-ready" not said first; l. 28–92 one paragraph of every tool; "profile (finer than its mode)", "a System's node"; its setup twice (l. 14–20, 101–110) |
| `live-relay.md`, `faq.md` | current / gap | the FAQ has no microcontroller, circuit or bench question; "Do I need ISE?" lists FPGA boards |

### 2.14 Outside docs/

- **The site:** no landing page in the repository: the Pages site serves the app at its root and the guide under
  `docs/` (`.github/workflows/pages.yml`, `scripts/build-docs-site.mjs`); the app's Start page is its first words.
- **The MCP server's instructions** (`server/mcp.js:76`), what an AI assistant reads first: "a digital systems lab for
  teaching, FPGA design on its boards (the Spartan-3E's Basys2 and Nexys2 first …)". Code, so an issue (section 5).
- `package.json`'s description "digital systems lab"; `web/js/app.js`'s header "(ISE-like)".

---

## 3. The device model

### 3.1 What the code has

**Classes.** No module defines a device class. What decides one:

- **A board is a microcontroller's** if `mcuBoard(id)` finds it in `MCU_BOARDS` (`core/bench-doc.js:95`, `:175`),
  else an FPGA's (`BOARDS`, `core/boards.js:170` and six `boards-*.js`). The test is written at least five times:
  `partNodeKind` (`core/bench-doc.js:367`), `isProcessorBoard` (`core/processor-board.js:41`), `isProcessorDevice`
  (`core/device-change-mcu.js:26`), `isFpgaDevice` (`core/device-change.js:29-31`), `KIND_OF_NODE`
  (`core/device-languages.js:39`).
- **A sub-class** is an FPGA's family (`familyOfPart`'s regexes, `packages/silinx-fpga/src/family.js`) or a
  microcontroller board's `arch` (avr, pic24, stm32, msp430, rp2040, rp2350, esp32, nrf52), with a `type` beside it
  so that the Pico 2 shows as a Pico.
- **Four sets of class ids** coexist: the System's node kinds (`NODE_KINDS`, `core/bench-doc.js:46`: fpga, mcu,
  terminal, circuit, design, broker); the source kinds (`deviceKind`, `core/source-types.js:81`: fpga, design, bench,
  library and the eight archs: places and classes in one list); the languages' kinds (`DEVICE_LANGUAGE_KINDS`,
  `core/device-languages.js:12`: fpga, python, c); the run's kinds (`NODE_KIND_LIST`, `core/bench-kinds.js:66`: fpga,
  `mcu:<arch>` for each architecture, circuit, broker, terminal, design, `zynq-ps`).
- **The Zynq's processing system** is no class: a `ps` field on two FPGA boards (`core/boards-vivado.js`), a run kind
  `zynq-ps`, a source type `ps`.

**Instances** (counted in node at `6156563c4`): 54 FPGA boards in 16 of the 21 families of `FAMILIES`
(`core/devices.js`; 106 parts); 15 microcontroller boards in 8 architectures; bare chips, every FPGA part in a drawable
package and three microcontrollers (`core/chip-parts.js`, `core/mcu-chip-index.js`; a microcontroller chip runs as its
board, `core/mcu-chips.js`); 67 bench parts of boards (`BOARD_PARTS`, `core/circuit-boards.js:663`). The FPGA and the
microcontroller boards have **unrelated shapes**: an FPGA's `resources`, `programmer`, `variants`, provenance; a
microcontroller's `pins` as strings, `uarts` / `spis` / `i2cs`, `langs`, `build`, a `programmer` on the STM32 and
MSP430 alone. The circuits' 178 chips (74xx, 4000) are parts, not devices (`partNodeKind` null), and need not be.

**Capabilities:**

| Capability | Where | Data or code |
|---|---|---|
| The source kinds | `DEVICE_SOURCES`, `DEVICE_IMPORTS` (`core/source-types.js`), one guard (`core/source-guard.js`, #7863) | data, one module, keyed by `deviceKind` |
| Simulation, an FPGA's | one HDL simulator for every family (`packages/silinx-hdl`); post-synthesis models per toolchain (`simModelsOf`, `core/tool-descriptors.js`) | not per device |
| Simulation and emulation, a microcontroller's | `NODE_KIND_LIST` per arch (`core/bench-kinds.js:79-164`, #6183, its `nodeKindOf` throwing on an unknown arch); `EMU_BOARDS` (`core/bench-emu.js`) | data |
| Implementation, an FPGA's | `FAMILY_INFO` (`family.js`), `FAMILY_PROFILES` (10 families, `core/family-profile.js`), `toolchainsFor` (`core/family-profile.js:137`) and `toolOf` (`core/tool-descriptors.js:434`, a nested ternary on the families) | data and two deciding functions |
| Build, a microcontroller's | `mcuEntry` (`core/bench-plan.js:151-200`), `buildOne` (`server/firmware-first.js`): `build` tested (stm32, msp430), then `arch` (pic24), then a hand-written list of the MicroPython archs, the AVR the fall-through | code branches |
| Target languages | an FPGA: the same three for every family, written twice (`LANGUAGES`, `core/preferred-language.js:10`; `DEVICE_LANGUAGE_KINDS.fpga`), chosen per device (`lang`, `vhdlStandard`, #7710); a microcontroller: its board's `langs` (none on the AVR: all), and `NODE_LANGS.mcu` (`core/bench-layout.js:13`) for every arch | constants per class, refined per board for microcontrollers alone |
| Programming | `programmersFor` (`core/family-profile.js:170`), `server/programmer.js`, the microcontrollers' in `system-plan.js` | code |

**Since the November audit's §4** (`2026-11-architecture-audit.md`): the registries agree, checked by
`test/registries-agree.test.js` (#6053); the constraints formats have one registry (`CONSTRAINTS_FORMATS`); the
architectures have one (`core/bench-kinds.js`); the family-name comparisons fell from 22 to 16 in `core/` and 14 to 10
in `server/`. Still open: three family registries (`FAMILIES` 21, `FAMILY_INFO` 22: `virtex7` in the latter alone,
`FAMILY_PROFILES` 10), two board shapes, a resource's role read from its English group label (`core/emulate.js:30`),
about 14 `arch ===` and 20 `build ===` tests in `core/` and `server/`, the MicroPython architectures listed by hand
twice (`core/bench-plan.js:155`, `core/bench-edit.js:422`).

### 3.2 What one device-class model would look like

One module (say a `device-classes.js` in core/), holding each class and what it takes, which every other module asks:

| Class | Sub-classes (refine it) | Sources | Run it (simulate, emulate) | Build it (implement, program) | Target languages |
|---|---|---|---|---|---|
| FPGA | family: Spartan-3E, iCE40, ECP5, Gowin, 7-series… | HDL, drawings, IP, constraints, HLS's C / C++ | the HDL simulator (`silinx-hdl`), the Board Emulator | the Silinx toolchain, Vivado or Quartus Prime (by family); JTAG over WebUSB, openFPGALoader | VHDL-93, VHDL-2008, Verilog |
| Microcontroller | arch: AVR, PIC24, STM32, MSP430, RP2040, RP2350, ESP32, nRF52 | C, C++, assembly, a sketch, Python, the CPU drawings (by arch) | the arch's emulator (avr8js, `silinx-pic24`, `silinx-cortexm`, `silinx-msp430`, MicroPython) | the arch's compiler (avr-gcc, XC16, msp430-gcc, arm-none-eabi-gcc; a Python program checked); Web Serial, ST-Link… | C, C++, MicroPython, CircuitPython (by arch, then the board's `langs`) |
| Co-design device | Zynq-7000: an FPGA's fabric and its PS | the FPGA's, and the PS's program | both | both | both |

- **An instance** (a board, a chip) names its class and sub-class and refines what the class gives: a family's
  constraints format, a board's `langs`, the XADC on the 7-series, a Zynq's PS. Its other data (pins, resources,
  clocks) stays in the board files; the FPGA and the microcontroller boards would share one shape for what they have
  in common (name, vendor, pins, resources by role, programmer, provenance).
- **The places** (the bench, the Library) are not classes: `deviceKind`'s `bench` and `library` move to a table of
  places, `design` goes with the Digital Logic profile.
- **What it replaces:** the five membership tests; `DEVICE_LANGUAGE_KINDS` and `NODE_LANGS`; `FAMILY_PROFILES`'
  toolchain part and `toolOf`'s ternary; `mcuEntry`'s and `buildOne`'s branches (a build named by the class, its
  function in a table); `source-types.js` keyed by class and arch instead of its own ids. `source-types.js` and
  `bench-kinds.js` already have the shape to follow (data, one module, a test that each class has its row).
- **What it gives the documents:** one table in `DEVICES.md` made from it, as the MCP's `list_devices` and New
  Project's Start could be; a new board or architecture a row, its capabilities checked by one test.
- **A question for the maintainer** (6, question 5): whether the Zynq is a class of its own (a SoC: an FPGA and a
  processor), as the statement's "hardware / software co-design (e.g. on a Zynq)" suggests, or an FPGA with a PS.

This is a proposal for an issue (section 5, issue 1), not a design: its migration (one class at a time, the tables
kept as views of it) is the issue's to plan.

---

## 4. The changes proposed

Each a pull request of documentation alone, from a fresh `origin/main`, with its changelog fragment and the
repository-wide doc tests (`test/docs*.test.js`) passing; the specification replaces older text, never stacks on it.

**PR 1: the front documents.**

- `README.md`: the positioning line ("an open digital and embedded systems lab in the browser: design, simulate and
  run circuits, FPGAs and microcontrollers on one bench, nothing to install"); the cells grouped as Draw it / Run it /
  Build it, an AI-ready cell (the MCP server), a microcontroller cell (by question 1's answer); "a project starts as
  a circuit, the bench, and grows: a device, then several"; the boards as a short table by class; ISE out of "if
  installed"; `test/docs.test.js`'s pinned sentences moved with the text.
- CLAUDE.md's introduction (l. 3–9) and ONBOARDING.md's (l. 3–9): the same positioning in a developer's words; ISE the
  oracle; the toolchains named rightly. ONBOARDING's map (§4) and §5's stale lines.
- `docs/user/en/what-is-silinx.md`: rewritten around the statement (what it is, basic to complex in one project, the
  bench, the three pillars, devices by class, AI-ready); ISE's Project Navigator as history, a line linking
  `HISTORY.md`.
- `docs/user/en/features.md`: its introduction and its grouping by the pillars; a microcontrollers section and a
  several-devices section (by question 1's answer).
- `docs/README.md`: the guide's line; which documents are the specification.

**PR 2: the specification and the architecture.**

- `docs/PROJECT.md`: rewritten against the present project model (the maintainer, 2026-12-08: "check if it is coherent
  with the present project model"): what a project is first, its bench always the top, no kinds of project; the
  format-4 layout and a correct `silinx.json` example (version 4, the settings on the bench's parts); the device classes
  pointed to; the profile gone (#7892), every project taking HDL (#7902), `profile` and `kind` read only by a migration;
  the undocumented fields, the trust, the release flag and the migrations at open, in their order; the HTTP routes
  complete or pointed to; what `SYSTEMS.md` repeats moved here.
- A new `DEVICES.md` (if the maintainer agrees, question 4): the device classes and instances as they are
  (section 3.1), each class's capabilities in one table, the per-architecture sections and the firmware builds moved
  from `SYSTEMS.md`, and what the code lacks named (section 3.2, with its issue).
- `docs/SPECIFICATION.md`: revised for no kinds of project (the maintainer, 2026-12-08: "we do not have Systems projects, all
  projects can have everything that a user wants to use"): no "System project" nor "multi-device project", a bench
  with several devices being one any project may have; the contradictions of 2.6 fixed (profiles, what circuits may
  hold, the Bench row, the "Later" tools, phase 3), the node tables completed, the bench first and its System second;
  the plans and the research moved to their issues; the project's shape to `PROJECT.md`.
- `docs/ARCHITECTURE.md`: the statuses of 2.8 made current; "the flows" as Build it's (the FPGA's three toolchains, the
  microcontrollers' compilers); a section "Devices" (classes, instances, capabilities, where each lives); constraints
  and programming for both classes.
- `docs/UI-GUIDELINES.md`: the device's VHDL standard; "a Circuit project" for "a design project"; the four steps as
  #7785 leaves them.
- CLAUDE.md's rule: `docs/user/en/circuits-reference.md` named as the circuits' specification (and `DEVICES.md`, if
  made).

**PR 3: the user's guide, its spine.** `modes.md` renamed (`starting-a-project.md` or `the-bench.md`, the old name
kept as a pointer) and made the page of the bench and its devices (Place, Delete, Change…; the example lists to
`examples.md`); `getting-started.md` (2.13's lines, the dead links, the Zynq's PS, a microcontroller's way in by
question 1's answer); `designing.md` (the bench section first, Try it as #7785 leaves it); `circuits.md` (opening with
the bench; Implement in… into a microcontroller; part packages to the reference); `systems.md` (several devices,
cabled; its repeats of `modes.md` removed); `README.md` of the guide.

**PR 4: the rest of the guide and the developers' documents.** `boards.md`, `emulator.md`, `simulating.md`,
`toolchains.md` (the Optimization's default; the microcontrollers' toolchains), `examples.md` (every example, grouped by
class and start), `teaching.md`, `classroom.md`, `grading.md`, `hls.md`, `c-to-hdl.md` (the plan out), `ai-mcp.md` (AI-ready
first; the tools as a table by set), `faq.md`, `projects.md`; the leftover "· English"; `DEVELOPMENT.md` (2.11),
`HISTORY.md` (to December), `TOOLCHAIN-SEPARATION.md` (marked done or moved).

---

## 5. Issues proposed for the code

The maintainer decides which become one (phase 2 files those agreed, each with no code change in #7884's pull
requests); the fourth is decided and filed (#7892), the first and the fifth filed (#7899, #7900), the sixth (#7894).

1. **One device-class model** (section 3.2): a `device-classes.js` in core/, the classes, their sub-classes and their
   capabilities in one registry; the five membership tests, the three language tables, the toolchain deciders and the
   firmware builds' branches made views of it; the FPGA and microcontroller boards' common shape. In phases, one
   capability at a time, `source-types.js` the first already. Filed: #7899 (the co-design devices a class, question 5).
2. **A Circuit project refuses a processor board as its first device** (`core/bench-shape.js:72`: "a circuit's
   drawings go to an FPGA (a processor board's project: New Project ▸ Single device)"), against "one opens a project
   and adds components". Its drawings stay the bench's; the board would become its device. Decided (2026-12-08): every project takes any device; part of #7892.
3. **A Circuit project refuses HDL and hides it** (the Digital Logic profile: core/project-kind.js:96 (gone since #7892) addRefusal,
   `web/js/design-only.js`): a VHDL or Verilog module on the bench (a virtual chip, which the bench takes in an FPGA's
   project, `DEVICE_SOURCES.bench`) is refused until a device is placed; the statement's Draw it has VHDL and Verilog
   in any project. Decided by the maintainer (2026-12-08): the rule disappears with the profile, a Circuit project
   taking HDL as any other and showing its badges (part of #7892).
4. **The profiles and the project's kind retired** (decided by the maintainer, 2026-12-08: filed as #7892): a
   project is what has been added to it, its shape read from its bench, never stored. Today `silinx.json`'s `profile`
   is a cache of the bench: the devices are counted (`benchShape`, `core/bench-shape.js:38`) only when the bench
   changes, the profile rewritten then, and `modeOf`, `isSystemProject` (43 files) and `isDesignOnly` (33 files) read
   the profile. They disagree when a processor board alone is kept as the System profile with `board` set
   (core/project-mode.js:43 (removed by #7925 A3) special-casing it back), when an instrument makes a one-device project multi-device, and
   when a bench changed outside Silinx (by hand, a git pull) keeps its old profile.
   Decided with it: `isSystemProject`, `isDesignOnly` and `modeOf` disappear, not re-derived from the bench; nothing
   needs to know whether a project is a System, a design project or of a mode: each caller asks the bench and its
   devices the question it has (which device a file is in, what that device takes, its toolchain, the cables).
5. **The MCP server's instructions and the app's self-descriptions** (`server/mcp.js:76`, `package.json`'s
   description, `web/js/app.js`'s header): the positioning of the statement, not "FPGA design … the Spartan-3E's Basys2
   and Nexys2 first". An assistant reads them before anything else. Filed: #7900.
6. **Grading a program**: `core/grade*.js` grades HDL and drawings alone (`allow.languages` vhdl, verilog); a
   microcontroller's program or a bench is not graded. A teaching lab's gap (question 6). Filed: #7894.
7. **The Zynq's PS as a device**: a field on two boards, a run kind and a source type; whether it becomes a class (a
   SoC) or a sub-device of its FPGA board is issue 1's, unless the maintainer wants it apart. Decided: a class of its
   own, the co-design devices (#7899).

---

## 6. Questions for the maintainer

1. **The development build's features in the documents.** The microcontrollers and multi-device projects are off in a
   release (`SYSTEMS_IN_RELEASE`). Do the README and the user's guide describe them now, marked "in the development
   build (the site's `dev/`)", or only once they are released, the statement's positioning written then? (Proposed:
   now, marked; the README's positioning is the product's direction, and the guide says what the release has.)
   **Answered (2026-12-08): now, marked as the development build's.**
2. **Issue 2** (a Circuit project refusing a processor board as its first device): meant, or to change? **Answered
   (2026-12-08): there are no kinds of project any more (no Circuit, single device or multi-device project): every
   project takes any device, part or component; the refusal goes with every other refusal by kind (#7892).**
3. **The three pillars and the four steps:** are Draw it / Run it / Build it the positioning only (the README, the
   guide), or also the interface's grouping of its steps (`UI-GUIDELINES.md`), Run it being Try it and Simulate once
   #7785 retires Emulate? **Answered (2026-12-08): the positioning only; the interface's steps stay as they are.**
4. **A `DEVICES.md`** as a specification document of its own (the classes, their capabilities, the
   per-architecture sections out of `SYSTEMS.md`), added to CLAUDE.md's list; or the classes kept in `SYSTEMS.md`?
5. **The Zynq:** a class of its own (SoC), or an FPGA with a processing system? **Answered (2026-12-08): a class of
   its own, the co-design devices** (an FPGA's fabric and a processor in one device; issue 7 is issue 1's).
6. **Grading** microcontroller programs and benches: an issue now, or later? **Answered (2026-12-08): filed as #7894, to be solved later.**
