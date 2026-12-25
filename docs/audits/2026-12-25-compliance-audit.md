# Compliance audit (2026-12-25)

Does the product do what its specification says, and does the specification say what the product does? This audit reads
both ways, on `main` at commit `15810217f`, for #10595. The specification is `docs/PROJECT.md`, `docs/SPECIFICATION.md`,
`docs/CIRCUITS.md` (that is, `docs/user/en/circuits-reference.md`) and `docs/UI-GUIDELINES.md`. It follows the
conformance audit of 2026-12-18 ([2026-12-18-conformance-audit.md](2026-12-18-conformance-audit.md), #8926) and the audit
of 2026-12-22 (#9990), checks that what they found is closed, and gives most of its time to what changed since.

**Method.** Six read-throughs, one per area, compared each stated behaviour with the code. Doubts were settled by running
the core functions and the MCP server's tools with node, on scratch workspaces. No test suite and no flow was run by the
readers, no browser was driven, and no board was used: what is said of the interface was read in its code. Line numbers
are `15810217f`'s: `SPEC` is `docs/SPECIFICATION.md`, `CR` the circuits' reference.

**What was done with a difference.** The product plainly wrong: an issue and its fix, with a regression test. The text behind
the product, and the behaviour intended: the text corrected. Neither clear: a question for the maintainer
([section 7](#7-questions-for-the-maintainer)), nothing changed.

**Statuses:** **conforms**; **partly** (what is missing is said); **not implemented**; **diverges** (the code does something
else); **spec outdated** (the code is right); **spec missing** (the code does it, no text says it); **contradiction** (two texts
disagree); **in flight** (another pull request's or an open issue's work); **question**.

Contents:

- [Executive summary](#executive-summary)
- [1. Summary tables](#1-summary-tables)
- [2. What does not conform, and what became of it](#2-what-does-not-conform-and-what-became-of-it)
- [3. The earlier audits' findings](#3-the-earlier-audits-findings)
- [4. Specification texts still to write](#4-specification-texts-still-to-write)
- [5. CLAUDE.md and ONBOARDING.md](#5-claudemd-and-onboardingmd)
- [6. What this audit did not cover](#6-what-this-audit-did-not-cover)
- [7. Questions for the maintainer](#7-questions-for-the-maintainer)

---

## Executive summary

**Verdict.** The product does most of what its specification says, and almost everything the two earlier audits found is closed.
Of the 256 rows checked:

| Status | Rows |
|---|---|
| conforms | 141 |
| spec outdated | 30 |
| diverges | 22 |
| spec missing | 21 |
| partly | 19 |
| contradiction | 11 |
| not implemented | 6 |
| in flight | 5 |
| question | 1 |

A row is a stated behaviour or a group of them, so the figures compare areas, not quality.

**The product was wrong in:**

1. **A lone FPGA built from the wrong module** (#10562). With a module of one name in its folder and on the bench, which the
   specification allows since 24 December, the last file listed was the one synthesized, with no warning; Try it and Simulate of
   the same top could disagree. A test bench of the bench's own had the same fault.
2. **A drawing's program on the wrong pins** (#10564). The ESP32-C3, ESP32-S3 and other boards' drawings took the ESP32 DevKit's pins,
   most of them not on the board; a Mega 2560's and a Leonardo's took the Uno's numbers for A0 to A5.
3. **`%p` of an associative array** ended a simulation with an internal error (#10563).
4. **The MSP430 LaunchPads' buses** were simulated but never offered; the tips of + SPI and + I²C gave other boards' pins (#10565).
5. Smaller: messages that name the wrong thing (#10566), retired words (#10567), two viewers with no status line (#10568), an internal
   error said after the right ones (#10599).

**The text was wrong in** some fifty places (#10554, #10593): mostly the tables of devices, engines and programmers, which the
boards of December outgrew. A few had never been true: a parallel bus and an AXI-Lite cable, "the MCUs leave reset in sync".

**What is left is mostly silence**: whole parts of the product that only the user guide describes
([section 4](#4-specification-texts-still-to-write)).

---

## 1. Summary tables

The status is what was found at `15810217f`, before the fixes; section 2 says what became of each.

### 1.1 The project model and the interface (PROJECT.md, UI-GUIDELINES.md)

| Item (the stated behaviour, short) | Source | Status | Where |
|---|---|---|---|
| A device and the bench may each have a module of one name: a lone FPGA is built from its own | PROJECT.md:298-300, :307-316 | diverges | core/device-sources.js:89, :106; server/ise.js:461; web/js/open-flow-browser.js:201 |
| A name in a device's folder and on the bench is legal, no "redefined" warning (lone FPGA) | PROJECT.md:315-316 | diverges | core/device-sources.js:110 (withoutTwins, no ids for a lone FPGA); server/mcp-util.js:252-257, :308 |
| An FPGA's top is its folder's module or a Library module it lists (lone FPGA) | PROJECT.md:285-296, :308-311 | question | web/js/design.js:519-525; web/js/project-top-ui.js setTop; core/bench-top.js (the several-device refusal) (§7, question 10) |
| Nothing says a kind of project: new processor-board project | PROJECT.md:52-55, :749-755 | diverges | core/processor-board.js processorProjectText, pic16ProjectText, processorExampleText (:375-382) |
| Nothing says a kind of project: About, MCP descriptions, a refusal | PROJECT.md:52-55, :749-755 | diverges | web/js/about-dialog.js:29; web/js/i18n-general.js:74; web/js/i18n-project.js:17; server/mcp-transfer.js:125; server/mcp-processes.js:269; server/mcp-settings.js:213 |
| Without `synthTool`, the device's default toolchain | PROJECT.md:577-581 | diverges | server/mcp-settings.js:349 |
| new_project_from_example's refusal of another start | PROJECT.md:759-767 | diverges | server/mcp-projects.js:355 against core/project-start.js:55-62 |
| new_source keeps its optional `language` | PROJECT.md:322-323 | partly | server/mcp-new-source.js:160 |
| One status line in every viewer: power report, C synthesis report | UI-GUIDELINES.md:311 | diverges | web/js/implement.js:431-436; web/js/related-docs.js:89-95 |
| No hint in a side panel | UI-GUIDELINES.md:100-101 | partly | web/js/asm-inspector.js:39, :62-64, :91, :175, :192; web/js/fsm-side.js:52, :143; web/js/petri-side.js:63-72 |
| Try it has no hint line; what a click does is a tip | UI-GUIDELINES.md:97-98, :125-127 | partly | web/js/sch-render.js updateStatus ("Try it: click the inputs…") |
| There is no Emulate: retired words in texts | UI-GUIDELINES.md:163 | partly | core/project-start.js:18; server/mcp-projects.js:542; web/js/about-dialog.js:30 |
| No hint line, against the Design Summary's tip | UI-GUIDELINES.md:96 and :573-574 | contradiction | web/js/summary.js:147-157 |
| Try it, not Simulate, against "Tables and Simulate stay" in a read-only view | UI-GUIDELINES.md:102 and :400 | contradiction | web/js/drawings.js:68 (`simulate: true` is the Try it button) |
| One side panel, against "a side panel kept in the workspace (Simulate's)" | UI-GUIDELINES.md:178-181 and :554-555 | contradiction | web/css/phone.css:30; web/js/tasks-sim-tab.js:1-3 |
| GET /devices' families | PROJECT.md:1424 | spec outdated | core/devices.js getDeviceDb |
| POST /firmware's compilers and devices | PROJECT.md:1430 | spec outdated | server/avr-compile.js:249-266 |
| POST /merge's answer | PROJECT.md:1458 | spec outdated | server/merge-routes.js:52 |
| The kinds of source per device: the Nano 33 BLE | PROJECT.md:247-248 | spec outdated | core/source-types.js |
| GET /projects/:p `?asis=1` | PROJECT.md:1408 | spec missing | server/server.js:262-263 |
| `X-Silinx-Client` and `X-Silinx-Bench` headers | PROJECT.md:1400, :1409 | spec missing | server/server.js:177, :186, :275, :325 |
| Autosave: what is saved, when, and its retry | only named in UI-GUIDELINES.md:489 | spec missing | web/js/app.js:534-586 |
| Git and GitHub's commands in the interface | PROJECT.md has the routes (:1470 on) and the pull's rules (:1204-1219) alone | spec missing | web/js/git.js:1-10, :335-363; web/js/git-branch.js:117-119 |
| Split Editor: two sides, their rules | none (tabs dragged between sides: UI-GUIDELINES.md:13) | spec missing | web/js/split-view.js:1-15 |
| Boolean Notation | none | spec missing | web/js/notation.js; core/expr-notation.js |
| Handwritten expression and schematic | none | spec missing | web/js/ink-dialog.js; web/js/ink-schematic-dialog.js |
| Clocking Wizard (PLL / DCM) | none | spec missing | web/js/clock-wizard.js |
| Quick fixes: offered where, applied how | only named in UI-GUIDELINES.md:590 | spec missing | core/quickfix.js; the MCP's quick_fix |
| Check for Updates, its start-up check | none | spec missing | web/js/menus.js updateAtStartItem |
| nRF52840, PIC16 as devices of the source table | PROJECT.md:242-248 | in flight | core/source-types.js |
| HTTP API: every documented route exists, every route is documented (96 rows, 100 handlers) | PROJECT.md:1396-1503 | conforms | server/*-routes.js, server/server.js |
| Paths and identifiers named by both documents exist | both | conforms | whole repository |
| A device's folder and default names: `basys2`, then `fpga`, `fpga2` | PROJECT.md:96-99 | conforms | core/bench-layout.js |
| A board changed, or a device renamed, takes its folder with it | PROJECT.md:123-125 | conforms | core/device-folder.js |
| A bench drawing in a new FPGA project gives the FPGA its folder and has no HDL | PROJECT.md:122 | conforms | core/bench-hdl.js giveLoneFolder |
| Names unique per place; the Library's everywhere; the refusal names the place | PROJECT.md:298-303 | conforms | core/module-names.js |
| rename_module of a name two places have asks `node` | PROJECT.md:306-307 | conforms | core/module-names.js |
| Source guard: a circuit on an FPGA, a register map in lib/, build/ refused | PROJECT.md:229-241, :991-993 | conforms | core/source-guard.js:72, :154; core/ident.js |
| Move to a device, the bench, the Library; Make Local Copy | PROJECT.md:324 on | conforms | core/library-moves.js |
| list_projects names the devices | PROJECT.md:685 | conforms | server/mcp-projects.js |
| program_board with several devices asks `device:` | PROJECT.md:733-738 | conforms | server/mcp-board.js |
| new_project with neither start nor board: the Basys2-250's chip | PROJECT.md:747-749 | conforms | server/mcp-projects.js; core/project-defaults.js |
| No tool takes `kind`, `profile`, `mode` | PROJECT.md:753 | conforms | server/mcp-projects.js |
| bench.circ.json with its device is not deleted | PROJECT.md:647-649 | conforms | server/mcp-sources.js |
| A project with no device: its bench stepped by Try it | PROJECT.md:640-644 | conforms | server/mcp-try-it.js |
| Versions: 8 MB a file, 16 MB in all | PROJECT.md:985 | conforms | core/versions.js:45 |
| Leaving a project: 30 s, its three messages | PROJECT.md:1249-1263 | conforms | web/js/project-gate.js:36; web/js/project.js; web/js/view-state.js |
| write_file only over a text read; 20,000 characters a part | PROJECT.md:1265-1277 | conforms | server/mcp-known.js; server/mcp-util.js:18 |
| A late change: 10 minutes, the last 16, `<name>.late.<ext>` | PROJECT.md:1314-1323 | conforms | core/collab-late.js:22-23, :47-50 |
| A run followed: 1000 lines, 256 KB | PROJECT.md:1332-1334 | conforms | core/collab-runs.js:12 |
| A class: 32 students, 8 joining, 5 s hold, 5 min reconnection, 30 s a call | PROJECT.md:1360-1386 | conforms | core/collab-class.js:26; core/collab-class-list.js:13; web/js/collab-class-page.js:27; core/collab-client.js:504; server/mcp-collab-class.js:19 |
| Merge Contribution's and Import's refusals | PROJECT.md:1023-1032, :1041-1062 | conforms | core/project-merge.js; core/project-software.js |
| Main toolbar's project buttons and their order | UI-GUIDELINES.md:73-76 | conforms | web/js/menus.js setupToolbar |
| Undo, Redo, Print in no document's toolbar | UI-GUIDELINES.md:77-78 | conforms | web/js |
| Five source languages, one list | UI-GUIDELINES.md:25-31 | conforms | core/preferred-language.js:101 |
| Symbol Editor: "Edit Symbol:", Exit | UI-GUIDELINES.md:68-72 | conforms | web/js/symbol-editor.js:50 |
| Try it's panel: bottom, ⇆ and ✕, side panels folded and restored | UI-GUIDELINES.md:108-125 | conforms | web/js/try-panel.js |
| The side panel's tabs and order | UI-GUIDELINES.md:178-181 | conforms | web/index.html:163-167; web/js/tasks-sim-tab.js; web/js/tasks-impl.js |
| Where Projects Are Kept, both editions; the folder browser | UI-GUIDELINES.md:189-206 | conforms | web/js/project.js:450-489; web/js/server-folder-picker.js |
| The document in front chooses the tab | UI-GUIDELINES.md:274-286 | conforms | web/js/tasks.js:383-425 |
| Implement and Program disabled with the reason, never hidden | UI-GUIDELINES.md:287-292 | conforms | web/js/menus.js refreshSteps |
| Side panels: 160 to 720 px, canvas 200, 90 % narrow, fold remembered | UI-GUIDELINES.md:341-354 | conforms | web/js/side-resize.js:15, :69; web/js/side-fold.js; web/js/narrow.js:14 |
| The movable dividers are `splitter`, with the keys and a tip | UI-GUIDELINES.md:360-368 | conforms | web/js/ui.js:385; web/js/tt-divider.js; web/js/isim-input.js:157; web/js/app.js:868-870 |
| A tree's keys, one module | UI-GUIDELINES.md:374-378 | conforms | web/js/tree-keys.js; web/js/design.js:488; web/js/processes.js:255 |
| iMPACT and the Design Summary: no title, a status line, the part mismatch in the console | UI-GUIDELINES.md:321-323, :459-461 | conforms | web/js/impact.js:40-41, :220-222; web/js/summary.js:28-51 |
| SSim: fields only; refusals and the recording limit in the console | UI-GUIDELINES.md:319-321, :458-459 | conforms | web/js/isim-status.js; web/js/isim-run.js:88 |
| No maker's name or logo on the Arty A7, Cmod A7, Uno, MachXO3 | UI-GUIDELINES.md:508-510 | conforms | web/js/emulator-arty-a7.js, -cmod-a7.js, -arduino.js, -machxo3-sk.js |
| Phone: four tools kept, the rest in ⋯; read-only notice | UI-GUIDELINES.md:548-554 | conforms | web/js/phone-toolbar.js; web/js/phone-readonly.js |

### 1.2 SPECIFICATION.md, the model, the devices and the cables (lines 1–2085)

| Item (the stated behaviour, short) | Source | Status | Where |
|---|---|---|---|
| A drawing's MicroPython is made for its device's own pins (the board's next free ones) | SPEC:219, 464-468, 485-487 | diverges | core/drawing-code.js:161, core/reactive-py-pins.js:12-18 |
| A drawing's C on an Arduino: the user's pins, else D2-D13, A0-A5; the A pins by their numbers | SPEC:426, 439 | diverges | core/reactive-c.js:42, core/reactive-c-pins.js:6, 33 |
| A drawing in a MicroPython device of another board (XIAOs, Nano ESP32, D1 mini, NodeMCU, micro:bit, Nano 33 BLE) | SPEC:485-488 | diverges | core/drawing-code.js:182, core/listed-code.js:30 |
| An MSP430 LaunchPad's SPI and I²C are interfaces a cable takes | SPEC:1269-1274 | partly | core/device-classes.js:107, core/bench-node.js:125-142 |
| + SPI / + I²C add the board's bus, on its own pins | SPEC:1685, 1793, 1803 | diverges | web/js/circuit-device-ifaces.js:27-39, 50 |
| The MCUs leave reset in sync after the FPGAs | SPEC:339 | not implemented | core/bench-plan.js, core/bench-program.js |
| 3.3 V against 5 V checked on every port, whatever the kinds | SPEC:1560, 266-267 | conforms | core/bench-check.js:432-437, core/bench-circuit.js:96-100 (since #5498, closed on 2026-12-25: every pair of levels is checked) |
| The MCP's `simulate` sets the PICDEMs' parts by `controls` | SPEC:1503-1504, 1511 | diverges | server/mcp-hdl.js:236-260, server/mcp-try-it.js:158 |
| The MCP's `simulate` says the micro:bit's sound on the board's line | SPEC:1107 | partly | server/mcp-bench-sim.js:225 |
| Cable kinds: Parallel bus and AXI-Lite | SPEC:1681-1682 | not implemented | core/bench-check.js (LINK_KINDS), core/bench-links.js:17-23 |
| I²C cable checked for pull-ups and two devices at one address; MQTT for a topic with no publisher | SPEC:1680, 1683 | diverges | core/bench-check.js (i2cWires), core/bench-mqtt.js:148-152 |
| A register map's firmware header: `.h`, or a MicroPython module | SPEC:1909 | not implemented | core/regmap-header.js:11-31, core/regmap-c.js |
| An interface declared on a connector, as a pin map | SPEC:1812 | not implemented | core/bench-node.js, core/bench-doc.js:49 |
| "Peripheral" is a device (potentiometer, OLED, servo, VGA monitor...) | SPEC:1664 | spec outdated | core/bench-doc.js:49 |
| PIC24 programmed by a PICkit | SPEC:201, 4016-4018 against 338, 1387-1389 | contradiction | core/pic24-program.js |
| The PIC24's and the RP2040's devices are factories', "the others" AdapterNodes; the list of factories | SPEC:280-287 | spec outdated | core/bench-kinds.js:177-305 |
| The devices whose state is refused | SPEC:289-291 | spec missing | core/bench-kinds.js:60-66, 218, 238-242, 305 |
| The bench's device list | SPEC:1575-1577 | spec outdated | core/boards-mcu.js:85, 89 |
| The analog inputs and how each device converts | SPEC:242-261 | spec missing | core/bench-analog.js:20-37 |
| "the board's own run comes with the ESP32's and the Pico's devices" | SPEC:470 | spec outdated | core/bench-kinds.js:177 |
| A CPU drawing's typed ports "at the board's 5 V" | SPEC:486 | spec outdated | core/drawing-code.js:189 |
| The opening: what is built | SPEC:3-9 | spec outdated | core/boards-mcu.js |
| "two questions go to Microchip" about XC16 from source | SPEC:1535-1539 | spec outdated | THIRD-PARTY-NOTICES.md:5846-5874 |
| The MicroPython badge `[Py]` | SPEC:491 against CLAUDE.md `[MicroPython]` | contradiction | web/js/design-bench.js:348 |
| `node`, the old name of `device`, "kept one release" | SPEC:342 | partly | server/mcp-board.js:122-128 |
| PIC16 C built by Silinx (#10543), QEMU offered by a device (#9810) | SPEC:348-364, 1522-1525 | in flight |  |
| Vivado's build of the Zynq PL top with the real PS7 (#5985, open) | SPEC:1950 | in flight |  |
| Every path named exists; every code identifier is in the code | SPEC:1-2085 | conforms | RUN, a scan |
| Quoted messages match the code's templates | SPEC:1-2085 | conforms | RUN, a scan |
| The generated device classes' table is what the script prints (36 rows) | SPEC:173-212 | conforms | RUN scripts/device-classes-table.mjs |
| Boards' pins, buses, UARTs, LEDs, buttons, languages (28 boards) | SPEC:493-1545, 1700-1760 | conforms | RUN over core/boards-mcu.js |
| Analog boundary: `~<pin>`, mV, 1 MHz, JXADC channels, the refusal's text | SPEC:240-263 | conforms | core/bench-analog.js, core/bench-sim-circuit.js:9-25 |
| Cable kinds uart, gpio, spi, i2c, mqtt, their lookahead | SPEC:276-277, 1793 | conforms | core/bench-links.js:17-35 |
| Real time: 0.1 s caught up, warned at each doubling, not saved | SPEC:305-315 | conforms | core/bench-realtime.js |
| Real board: one UART cable, refusals, paced to the clock | SPEC:300 | conforms | core/bench-real.js |
| Programming ways: avrdude, OpenOCD, mspdebug, drives, `.uf2` given, raw REPL, PKOB4; FPGAs first | SPEC:332-343 | conforms | core/bench-program.js, core/bench-plan.js |
| Reactive model: 10 ms tick, pins of the Uno, the ESP32 DevKit, the Pico; schematic, circuit, register map refused on a CPU | SPEC:370-492 | conforms | RUN core/drawing-code.js |
| A drawing's C on the Explorer 16/32, the STM32s and the MSP430s: only pins the board has (FR2433's P2_3 is its S1) | SPEC:1209, 1288 | conforms | RUN core/drawing-code.js |
| PIC16's drawings make no code, refused | SPEC:1524 | conforms | RUN core/drawing-code.js:176 |
| ESP32 back ends, console; C3's C contract; PIC16 engine; board fidelity notes | SPEC:680-874, 1430-1526, 1546-1555 | conforms | core/bench-sim-esp32.js:72-117, core/bench-sim-pic16.js, core/bench-kinds.js:372-401 |
| ATmega2560 and ATmega32U4: memories, timers, captures, ADC, pull-ups, USB, timer 4 | SPEC:1700-1760 | conforms | core/avr-chips.js |
| Firmware pins (MicroPython v1.24.1, CircuitPython 10.3.2) | SPEC:495-640 | conforms | core/rp2040-firmware.js:15-45 |
| QEMU: machines, sizes, limits, how found, no device offers it | SPEC:346-364 | conforms | server/qemu-machines.js, server/qemu-find.js |
| Check Bench's names, baud, frame, pins, directions, crossed TX/RX, double use, joins nothing | SPEC:1814-1830 | conforms | core/bench-check.js |
| SPI and I²C cables: MCU master, FPGA peripheral, one rate, one mode | SPEC:1685-1698, 1793-1801 | conforms | core/bench-check.js |
| A register map's Header button's place | SPEC:2043-2046 | conforms | core/regmap-header.js:11-31 |
| Truth table's Try it: 0 first, don't cares by the form, the row | SPEC:2071-2080 | conforms | core/table-try.js |
| PL function's window at 0x43C10000 | SPEC:1946 | conforms | core/zynq-pl-slaves.js:17 |

### 1.3 SPECIFICATION.md, simulation, verification and grading (lines 2086–3389, 5120–5218)

| Item (the stated behaviour, short) | Source | Status | Where |
|---|---|---|---|
| `$display("%p", m)` of an associative array (arrays, queues and structs print) | SPEC:2645-2663 (arrays), 2672-2676 (their printed form in the waves) | diverges | packages/silinx-hdl/src/interp-format.js:9-13, 72-75 (run: "internal error") |
| A class's `int` property with no value starts at x | SPEC:2681 | spec outdated | commit 111900760 (#8805); packages/silinx-hdl/src/sv-class.js:597 (run: 0) |
| 2-state types start at 0, an x or z written becomes 0 | SV guide:58-63; SPEC:2863 only for an enumeration | spec missing | commit 111900760 (run: 0) |
| "A variable of a 2-state type starts at 0", an unpacked struct's `int` beside a 4-state member | SV guide:60-62 | partly | run: `struct {logic l; int i;}` gives `i` x |
| Grading of a module: kinds of test, verdicts, points, limits, hidden and visible, student copy, isolation | grading.md:10-100, 304-360, 449-460; SPEC:5120-5218 has the program, the bench and the Zynq, then "The format: grading.md" (5185) | spec missing | core/grade-format.js:59-89; core/grade.js; server/grade.js:26-28, 147-204 |
| The class: template, `classroom grade --org`, issues, Class Results | classroom.md:16-100; SPEC mentions the workflow and the menus only (5143, 5196, 5353) | spec missing | server/classroom.js:122-; core/classroom-template.js; core/grade-class.js; server/mcp-grade.js (ACTIONS) |
| `--before` with a date alone, over an organization | classroom.md:83 ("last commit before the deadline"); SPEC:5204 ("end of that day", pull requests only) | diverges | server/classroom.js:102, 137-138 |
| Synthesis and equivalence tests have at least 120 s and 1024 MB, whatever `limits` says | in no text (grading.md:180 gives only a program's) | spec missing | core/grade-format.js:75-81 |
| A submission has 2000 files at most | grading.md:453 (2 MB, 20 MB only) | spec missing | server/grade.js:28, 86 |
| `.sv` counts as `verilog` in `allow.languages` | in no text | spec missing | core/grade-design.js:19 (run: accepted, interface and class too) |
| Grading: a Worker "only for an ESP32's or a micro:bit's MicroPython" / a Zynq's program "runs in a Worker" | SPEC:5133 vs 5162 | contradiction | server/grade-tools.js:34, 47, 70 (also `nrf52840`, the Nano 33 BLE) |
| Try it a C function of a sketch "runs on the emulated ATmega328P" | SPEC:2218-2219 | spec outdated | core/try-c.js:82, 100; core/bench-sim-avr.js:1-2, 63 (the board's chip: Mega 2560, Leonardo, #10121) |
| The engines table: one row per engine | SPEC:2400-2409 | spec outdated | core/bench-kinds.js:111-238 (no row for PIC24, PIC16, STM32, MSP430, RP2350, nRF52, nRF52840, ESP32-C3's C) |
| The AVR's row: ADC "A0..A5" | SPEC:2404 vs 243 | contradiction | SPEC:243 gives a Mega 2560's A0..A15 and a Leonardo's; core/avr-chips.js |
| "a new core module (system-sim, #4696)" | SPEC:2348 | spec outdated | core/bench-sim.js (no core/system-sim.js); #4696 closed |
| "The browser's figures are to be confirmed by #4696's benchmark" | SPEC:2413-2414 | spec outdated | #4696 closed |
| "With **Coverage** on, the Coverage report lists…, and the console warns of the bins never hit" | SV guide:362-363; SPEC:2474-2478 | diverges | web/js/coverage-ui.js:1-8, 19-34 (no switch; after a run, the summary alone) |
| A mutant also stops at 10 s of real time; "twice the design's run" is 1000 ns at least | SPEC:3345-3389 (mutation: "within twice the design's run") | spec missing | core/mutation.js:24, 195 |
| An interface refused for its own errors gives those errors only | SPEC:2621 (what is not taken is refused at its line) | diverges | run: a fourth line "internal error elaborating 'tb': Cannot read properties of undefined (reading 'w')" |
| No Try it row in the Simulation tab | SPEC:2302 | conforms | web/js/bench-simulate-ui.js:74-82 |
| Simulation Properties: 100 ms by default, 10 s at most, seed 1 to 2^32 - 1, plusargs' refusal | SPEC:2305-2345, 2579-2612 | conforms | core/bench-alone.js:125-165 |
| The stimulus file: `controls`, `type`, `expect`, each by `node` | SPEC:2320-2342 | conforms | core/bench-stimulus.js:6-9; core/bench-expect.js:25-46 |
| A run's report: a wire's last 200 bytes, a terminal's last 20 000 characters | SPEC:2101 | conforms | core/bench-report-delta.js:11 |
| Window: a sixteenth of a UART bit, 1 µs for a GPIO; a short said after 1 ms | SPEC:2364-2376 | conforms | core/bench-sim.js:42, 48, 60, 181 |
| The masters of SPI and I²C: the boards' `spis`, `i2cs` | SPEC:2388-2395 | conforms | core/boards-mcu.js:33-90 (run: the lists read) |
| ESP32: "a simulated `network`" | SPEC:2406 | conforms | core/esp32-python.js:15, 878; core/bench-sim-esp32.js:158-179 (#9038) |
| Try it: a routine 1 000 000 cycles, a C function 5 000 000 | SPEC:2126, 2256, 2263 | conforms | core/try-routine.js:12; core/try-c.js:15; core/try-c-rp2040.js:16 |
| Coverage: kinds, summary line, warnings, 50 of each uncovered | SPEC:2434-2487 | conforms | core/coverage.js; core/coverage-fsm.js; packages/silinx-hdl/src/sim-coverage.js |
| Wizard: 4096 vectors; handshake timeout 1000, up to 1 000 000 | SPEC:2517, 2566 | conforms | core/testbench.js:17; core/testbench-handshake.js:10 |
| Strings, queues, dynamic and associative arrays, array methods, patterns | SPEC:2625-2671 | conforms | run (but `%p` of an associative array, above) |
| Classes: null handles, `$cast`, `const`, `local`, pure virtual, parameters, specializations | SPEC:2677-2760 | conforms | run |
| `randomize()`: `with`, `soft`, `rand_mode`, `std::randomize`, refusals | SPEC:2489-2512 and the Randomization bullet | conforms | run |
| Events, mailboxes, semaphores, program blocks, fork variables, `$sscanf`, plusargs | SPEC:2840-2866 and the bullets before | conforms | run |
| Covergroups: 65536 bins, 4096 transitions, 256 values, illegal bins, crosses, overlap | SPEC:3040-3055 | conforms | packages/silinx-hdl/src/sv-cover.js:26, 65, 89 (run) |
| Clocking blocks: defaults, `##n`, drives, each refusal | SPEC:3070-3090 | conforms | run |
| The DPI: no C file, `DPI-SC` refused, the simulator's own functions | SPEC:3104-3145 | conforms | packages/silinx-hdl/src/sv-dpi-builtin.js (run) |
| Calls nested at most 64 (Verilog) and 32 (VHDL) deep; a module that contains itself | SPEC:2840 | conforms | packages/silinx-hdl/src/util.js:42-47 (run) |
| UVM 2020.3.1 pinned, SHA-256 checked | SPEC:3146-3197 | conforms | core/uvm-lib.js:14-17 (read; UVM not run) |
| Plan and regression: 1 to 100 seeds, `foundBy`, 100 ms, 60 s, 20 M steps | SPEC:3198-3246 | conforms | core/verification-plan.js; core/regression.js (run: `checkPlan`'s refusals) |
| What Verify reads: simulation-only lines | SPEC:3259-3272 | conforms | core/verify-sim-lines.js (its use in core/verify-assert.js read) |
| Unbounded proofs: induction, then PDR for 10 s; `beyond` | SPEC:3274-3284 | conforms | core/verify-abc.js:55 (run: "a depth of 11 shows its counterexample") |
| Liveness, in Verilog and PSL: proved, failed with its loop | SPEC:3286-3325 | conforms | core/verify-live.js (run, both languages) |
| Compositional proofs: the parts first, then the module | SPEC:3327-3343 | conforms | core/verify-compose.js (run) |
| Mutation: 100 mutants, 20 survivors, 5 under an item; `module_spec` 6000 characters | SPEC:3345-3389 | conforms | core/mutation.js; core/regression.js; core/module-spec.js |
| Grading: the boards, their languages and serial ports | grading.md:128-144 | conforms | core/grade-program-format.js:25 (run: the 26 boards of `GRADE_BOARDS` are the table's) |
| Grading: the verdicts AC to GE | grading.md:306-318 | conforms | core/grade.js (`VERDICTS`) |
| Similarity: 60%, 12 tokens, 100 / 20 / 150, a class of 10 | SPEC:5209-5218; grading.md:396-431 | conforms | core/similarity.js |
| The run over pull requests | SPEC:5200-5207; classroom.md:136-155 | conforms | server/classroom.js:112-150; server/classroom-pulls.js:12 |

### 1.4 SPECIFICATION.md, the bench, Try it, the real boards, the phases (lines 3390–5417)

| Item (the stated behaviour, short) | Source | Status | Where |
|---|---|---|---|
| Components button and view, cables edited there, instruments, cable wiring, bend | SPEC:3390-3590 | conforms | web/js/circuit-toolbar.js:33, core/circuit-cables.js |
| The bench examples, the 15 named | SPEC:3598-3600 | conforms | core/examples.js:10 SYSTEM_ORDER |
| Old System documents migrated; one not migrated opens as text, nothing runs from it | SPEC:3605-3620 | conforms | core/bench-migrate.js, web/js/bench-doc-note.js |
| XC16, avr-gcc: versions, sizes, `xc16.mode`, detection | SPEC:3640-3828, 5405 | conforms | core/xc16-pin.js, core/avr-gcc-pin.js, server/xc16-compile.js:79 |
| Zynq PS compile (both editions), OCM, clocks, UART registers, GPIO/EMIO, GP0, the function in the PL | SPEC:3829-4003 | conforms | core/zynq-ps-compile.js, core/zynq-ps-clocks.js, core/zynq-ps-sim.js:27-136, core/bench-ps-pl.js |
| Build plan: order, states, plan line, `built-from.json`, Build All | SPEC:4005-4098 | conforms | core/bench-plan.js, core/bench-build-all.js |
| Build plan **table**: one row per kind of device | SPEC:4010-4025 | spec outdated | core/device-classes.js:156-188 (`rp2040`, `esp32c3`, `uf2`, `ipe`) |
| Program All / Node / Program: order, programmers, refusals, raw REPL lines | SPEC:4100-4160 | conforms | core/bench-program.js, server/bench-program.js, server/repl-program.js |
| The count line `Program: 2 device(s) programmed …` | SPEC:4166 | diverges | server/bench-program.js:230, web/js/bench-program-ui.js:162 (`node(s)`) |
| A Pico's C given as a `.uf2`: outcome `given`, `data.given` | SPEC:614-625 | conforms | core/bench-program.js:84,96,137, server/bench-program.js:213 |
| `node`, `data.node`, `data.nodes` "kept one release" | SPEC:342, 2108, 4169, 4950 | spec outdated | server/mcp-board.js:37,125-141,302, server/mcp-projects.js:154-157 (shipped in 16.0.0-16.0.3, still there) |
| Memory report: AVR, PIC24, Pico, Pico W, Pico 2, ESP32 sizes and warnings | SPEC:4173-4189 | conforms | core/mcu-memory.js:20-34 |
| Memory report: "three quarters of its 2048 bytes" for an AVR; the other boards' sizes | SPEC:4187-4189 | spec outdated | core/mcu-memory.js:20 (8192 on a Mega, 2560 on a Leonardo), :44-60 |
| Boards by USB id: FPGA boards, Uno, Nano, Mega, Leonardo, Explorer, micro:bit, Pico/ESP32 DevKits, BOOTSEL | SPEC:4206-4246, 4112-4114 | conforms | core/bench-usb.js:25-60 |
| USB ids of the Nano ESP32, Nano 33 BLE, D1 mini, NodeMCU, STM32 and MSP430 boards | none in 4205-4246 | spec missing | core/bench-usb.js:35-60 |
| Identify: dialog, FPGA design, STM32, Explorer, refusals, storage | SPEC:4247-4320 | conforms | core/identify-design.js, core/identify-mcu.js, server/board-identify.js |
| Identify's reset sign: "an Arduino Uno's or Nano's" | SPEC:4263 | diverges | core/identify-mcu.js mcuIdentifyHow (all of AVR_FQBN: Mega and Leonardo too) |
| Try it: one engine, engines, timing scales, rates, status line, slow warning, Power cycle | SPEC:4400-4540, 4910-4921 | conforms | web/js/bench-emu-side.js, core/emulation-load.js, web/js/bench-emu-view.js |
| Try it checks first (`tryIt`) | SPEC:4480 | conforms | web/js/try-it.js |
| Design the only task; no text names the Board Emulator | SPEC:4520-4538 | conforms | core/tool-descriptors.js:481, web/js/tasks.js |
| Triggers, breakpoints, debugger, call stack | SPEC:4665-4810 | conforms | core/bench-trigger.js, core/bench-trigger-list.js, core/bench-breaks.js, core/bench-debug.js |
| Try it Properties: which devices run | SPEC:4836-4840 | conforms | core/bench-alone.js |
| The bench's/a device's Try it "in the bench's Try it's document", its tab `Try it (uart_avr: fpga)`, its lines `Try it: fpga: …` | SPEC:4839-4842 | spec outdated | web/js/try-it.js (tryNode), web/js/circuit-try-bench.js:29 BENCH_RUN |
| Netlist models on a device; stale builds made again | SPEC:4896-4906 | conforms | web/js/bench-emu-open.js |
| Real boards table: "AVR over Web Serial" | SPEC:4931 | partly | web/js/bench-serial-program.js:24-25 (Mega and Leonardo refused), core/stk500.js:23-24 |
| Real boards table: the kinds of board | SPEC:4928-4937 | spec outdated | core/device-classes.js:178-188 (`uf2`, `ipe`), core/bench-plan.js:224-247 |
| Web Serial in Chrome and Edge; the real board's terminal; `serial_terminal` | SPEC:4939-4952 | conforms | core/serial-line.js:20-23, server/serial-monitor.js |
| Hardware in the loop | SPEC:4954-4984 | conforms | core/bench-real.js, web/js/bench-real-ports.js, core/bench-realtime.js |
| JTAG pin bridge, probes on real boards | SPEC:4985-4990 | not implemented | said "Later" / "planned" in the text; no code |
| Course benches 3 to 5 | SPEC:4998-5002 | not implemented | said "an idea: no example yet"; core/examples.js:10 |
| Processor boards' examples | SPEC:5067-5118, 748-1011 | conforms | core/examples.js:19-54 |
| Grading: 10 s run, regex 5 s, lab 60 s, runtimes, bench, Zynq | SPEC:5121-5186 | conforms | core/grade-program-format.js:42, core/labs-check.js:21-23, core/grade-zynq.js |
| Grading by pull request: `--pulls`, `--comments`, `--before` | SPEC:5187-5207 | conforms | server/classroom-cli.js:7-46, server/classroom-pulls.js:27 |
| Similarity: runs of 12, 60%, least 100/20/150, from 10 submissions | SPEC:5209-5218 | conforms | core/similarity.js:11-17, core/similarity-fragments.js |
| Where each part runs: engines, compilers, programming | SPEC:5220-5231 | spec outdated | core/device-classes.js:87-188, core/bench-sim-*.js |
| ESP32 real firmware on QEMU | SPEC:5227 | in flight | server/qemu-machines.js |
| MCP server table: the tools it names | SPEC:5232-5249 | conforms | server/mcp-board.js, server/mcp-try-it.js, server/mcp-processes.js:265 |
| "The existing `program_board` and `capture` serve the FPGA devices" | SPEC:5251 | contradiction | server/mcp-board.js:134-166 (and SPEC:5246) |
| MCP `firmware` "compiles an Arduino's …, a PIC24's …" | SPEC:5243 | spec outdated | core/device-classes.js:156-172 (STM32, MSP430, Pico and ESP32-C3 in C too) |
| Phases' marks | SPEC:5269-5336 | spec outdated | phase 2 and the PS–PL item done, unmarked (see details) |
| #5483, MPLAB X's simulator as oracle, open | SPEC:5328 | conforms | issue #5483 open |
| A release has every feature; the Teaching tab alone is the development build's | SPEC:5338-5358 | conforms | core/teaching-tab.js, server/teaching-build.js; no `systemsOn` left |
| Decided | SPEC:5360-5417 | conforms | core/bench-top.js, core/bench-doc.js |

### 1.5 Circuits, boards, devices and the user guide

| Item (the stated behaviour, short) | Source | Status | Where |
|---|---|---|---|
| Spartan-7 boards (Arty S7, Boolean, Urbana) built by AMD Vivado alone | boards.md:27; getting-started.md:248-251; features.md:389-390; README.md:66-69, 99-101 | contradiction | `core/family-profile.js` (openParts XC7S50); `test/examples-lib.mjs:113`; toolchains.md:119-120, 294; SPEC:187 |
| blinky, traffic, stopwatch, clock, lock and uart "on every board" | processor-boards.md:180 | diverges | `core/examples.js` PROCESSOR_EXAMPLES, BOARD_SUFFIX (none for the PICDEMs) |
| Tang Nano 20K: the display on J6, its anodes on the lines of LED2..LED5 | toolchains.md:193-195 | contradiction | `core/boards-tangnano9k.js` TANGNANO20K_BOARDS (`an` on J5); emulator.md:42 |
| "every example, what it holds and what it teaches" | user/en/README.md:12; examples.md | partly | `core/examples.js` PROCESSOR_EXAMPLES, SYSTEM_ORDER |
| The scope's time base: 1 µs to 1 s a division | CR:689 | spec outdated | `core/scope.js:10`; `core/circuit-scope.js:24, 32` |
| KiCad catalogue: 265 of the 298 behave as Silinx's ICs | CR:511-512 | contradiction | `core/kicad-catalogue.js`, `core/kicad-catalogue-data.js`; CR:498 |
| A board's 5V, 3V3 and GND power the breadboard ("every board") | CR:250; SPEC:3504-3505 | partly | `core/circuit-boards.js` (ULX3S, MachXO3LF Starter Kit: no supply pin) |
| Spartan-3E: built by the Silinx toolchain, the Papilio One among its boards | SPEC:179 | partly | `openStatus` (vq100: no pads in the bit database) |
| Papilio One and Cmod S6: which toolchain builds them | boards.md:18-19, 29 | partly | `openStatus`: neither available |
| Spartan-3E Starter Kit among the boards built | boards.md:18 | partly | `core/boards.js:172`; `test/examples-lib.mjs:61` |
| The devices of a bench: the list of MCU_BOARDS | SPEC:1575-1578 | spec outdated | `core/boards-mcu.js` (`picdem2plus`, `picdem4`) |
| Show inside on a microcontroller board: the list, "the other boards next" | CR:137-139 | spec outdated | `core/board-chip-mcu.js` MCU_CHIP |
| The checks: errors and warnings | CR:756-774 | spec missing | `core/circuit-check.js:63-69, 97-130, 219, 248, 349-455` |
| "A design and simulation project has no board" | boards.md:31-32 | spec outdated | `core/examples.js` exampleStarts; #6906, #7892 |
| "They run on every board of the Silinx toolchain:" the list | examples.md:84-89 | partly | `test/examples-lib.mjs:20, 61, 113, 134` |
| The boards a bench takes: two lists | bench-devices.md:6-8, 45-46 | partly | `core/boards-mcu.js` |
| Move Function to the PL "on a Zynq board (Zybo Z7, Arty Z7, PYNQ-Z1)" | bench-devices.md:221 | partly | `core/zynq-pl-move.js:24, 41`; `core/zynq-ps.js` (the PYNQ-Z2 too) |
| "the other boards get a generic panel" | emulator.md:26-27 | spec outdated | `web/js/circuit-draw-board.js:44-100` |
| Virtex-7 for design and simulation | boards.md:29; toolchains.md:12, 299 | diverges | `core/devices.js:111` ("Virtex-7: none") |
| Which examples the Tang Nano 4K and 1K do not build | toolchains.md:210-219 | partly | `test/examples-lib.mjs:90`; examples.md:97-98 |
| The target lists' names | CLAUDE.md, "The examples are the test designs" | partly | `test/examples-lib.mjs:61, 105` |
| The 28 microcontroller boards, their languages, buses and LEDs | processor-boards.md (its table) | conforms | `core/boards-mcu.js` |
| Every board a part of the Parts panel | CR:250; SPEC:3425-3505 | conforms | `core/circuit-boards.js` |
| Chips group: FPGAs in their packages, three microcontrollers | CR:251, 405-427 | conforms | `core/circuit-parts.js`; `core/devices.js` |
| An FPGA's bare chip runs in Try it, is not implemented on a bench, and says so | CR:419-420; SPEC:2194 | conforms | `core/bench-fpga-project.js:35-44`; `core/bench-check.js:185-186` |
| Every IC in the tables a part, and every IC part in the tables | CR:238-347 | conforms | `core/circuit-parts.js` (208) |
| Gate delays | CR:330-347 | conforms | `core/circuit-parts.js` |
| Breadboards' holes, strips, rails | CR:575-589 | conforms | `core/circuit-parts.js` (420, 882) |
| New circuit, wizard's ten setups, toolbar, status line | CR:17-237 | conforms | `core/circuit.js`; `core/circuit-templates.js`; `web/js/circuit-toolbar.js:36-60` |
| Show inside on the FPGA boards | CR:94-105 | conforms | `core/board-chip-*.js` (46 of 46) |
| Exported library: 208 ICs, 222 parts | CR:546-569 | conforms | `core/kicad-export.js` |
| KiCad's libraries: hosts, SHA-256, 96 MB, 242 and 47 parts | CR:497-508 | conforms | `server/kicad-libraries.js:17`; `core/kicad-pcm.js` |
| Simulation, monostables, circular circuits | CR:590-638 | conforms | `core/circuit-pulse.js`; `core/circuit-check.js` |
| Analog figures, time steps, ngspice's version, size and hash | CR:639-680, 737-755 | conforms | `core/circuit-analog-parts.js:60-110`; `core/circuit-analog.js:18-23`; `server/ngspice.js:16-23` |
| The scope's scales, positions, levels and modes (not its time base) | CR:681-716 | conforms | `core/scope.js`; `core/circuit-scope.js` |
| The errors and warnings CR does list | CR:761-774 | conforms | `core/circuit-check.js` |
| A circuit is never an FPGA's source; no HDL file on the bench | CR:779-868 | conforms | `core/circuit.js` |
| Convert to Schematic: warnings and refusals | CR:869-903 | conforms | `core/circuit-to-sch.js:149, 402, 414` |
| MCP tools and `edit_circuit`'s operations | CR:904-937 | conforms | `server/mcp-circuit.js` |
| File format | CR:939-974 | conforms | `core/circuit.js:25-110` |
| Cmod A7-15T and Arty S7-25: AMD Vivado alone | boards.md:26 (the Cmod); toolchains.md:293-298 | conforms | `toolchainsFor`: `["vivado"]`, locked |
| The other families' "Built by" cells | SPEC:177-211; boards.md:19-28 | conforms | `openStatus`, `toolchainsFor` |
| Each board built has examples in a target list | test/examples-lib.mjs | conforms | PYNQ-Z1 and Z2 through the Arty Z7-20's: `test/boards-pynq-z1.test.js`, `-z2` |
| Pin functions and voltage levels; boards' own LEDs; PIC16 Build; Cora Z7-10; XC3S1600E and Pano Logic G1 | the open pull requests | in flight | not examined |
### 1.6 MCP parity (#2674)

| Item (the stated behaviour, short) | Source | Status | Where |
|---|---|---|---|
| Every command of the menu bar has a tool or a reason | CLAUDE.md; ai-mcp.md | conforms | `core/mcp-parity.js` MENU_PARITY; `test/mcp-parity.test.js` |
| The Design pane's rows and the other surfaces the tables hold | CLAUDE.md; ai-mcp.md | conforms | `core/mcp-parity.js`; `test/mcp-parity-context.test.js`, `test/mcp-parity-surfaces.test.js` |
| The class's page and the Teaching tab: tools or reasons | ai-mcp.md | conforms | `server/mcp-collab-class.js`, `server/mcp-grade.js` |
| The HDL editor's right-click menu | CLAUDE.md | diverges | `web/js/app.js:716-753`, walked by no parity test; Rename Symbol… (`web/js/refactor.js`) has neither tool nor reason |
| ARCHITECTURE.md's MCP modules and target lists | ARCHITECTURE.md:105, 228 | spec outdated | `server/mcp-system*.js` is gone; `NEXUS_TARGETS` missing |

---

## 2. What does not conform, and what became of it

### Bugs, each with an issue and a regression test

| Finding | Issue | What was wrong, what it is now |
|---|---|---|
| A lone FPGA built from the bench's module of the same name | #10562 | #10308's rule (the device's folder, then the Library, then the rest) was applied with several devices only. A counter of 26 bits in the FPGA's folder and one of 10 on the bench: Synthesize gave 10 flip-flops. One rule now, whatever the number of devices, in every flow, both editions and the MCP server. |
| A drawing's MicroPython or C on pins its board does not have | #10564 | The ESP32 DevKit's list was used for every ESP32 and ESP8266 board, and for boards of other chips with a false warning; `14 + n` for A0 to A5 on every Arduino. Each board's own pins now, from its description; a board with no list is refused with one message. |
| `%p` of an associative array | #10563 | "internal error" and the end of the run. Fixed by another session. |
| An MSP430 LaunchPad's SPI and I²C never offered | #10565 | The kind's row still said it has none. The two that share a module with a UART (the FR2433's) or with each other (the G2ET's) are one at a time, said. |
| The tips of + SPI and + I²C | #10565 | Written by architecture; made from the board's description now. |
| Messages naming the wrong thing | #10566 | Identify offered a Leonardo a restart its port does not make; the Explorer 16/32 "by a PICkit", which is its PKOB4; a Nano 33 BLE's unsaved state "an ESP32 node's". |
| Retired words | #10567 | "node(s)", "Single device project", "design and simulation projects", "emulator", a synthesis tool "of Toolchain Settings". |
| Two viewers with no status line | #10568 | The power report and the C Synthesis Report. |
| An internal error after an interface's own errors | #10599 | A clocking block kept a refused signal, with no type; its use through a virtual interface added "internal error elaborating". The refusal is the only error now. |
| Rename Symbol… (F2) with no MCP tool, and the text editor's right-click menu walked by no parity test | #10605 | The tool `rename_symbol`, by one function with the editor; the menu in the table and in its walk. |

### Bugs already tracked

- #10529 (a struct's `int` starting at x) also happens with a single struct: `struct {logic l; int i;}`.
- #10207 (`--before` with a date alone) and #10168 (a Mega 2560 or a Leonardo programmed from the browser) are open as they were;
  the specification now says the second.

### Text corrected

- **The README and the user guide** (#10554): the 7-series boards the Silinx toolchain builds, the bench's processor boards, the
  Tang Nano 20K's display, the examples' page, Check Circuit's messages, Show inside's boards, the scope's time base, the KiCad
  catalogue's count, the Virtex-7.
- **The specification** (#10593): the opening; the devices behind the contract, those whose state is refused; the programming
  order; `simulate` with `controls`; the kinds of cable and of device; the engines', the build plan's and the real boards'
  tables; a device's Try it; the memory report's sizes; 2-state types; the mutation's limits; the grading process's Worker; the
  phases' marks; `new_source`'s `language`; three routes; four rules of UI-GUIDELINES.md; ARCHITECTURE.md; the grading's limits.

## 3. The earlier audits' findings

**2026-12-18 (#8926).** Its follow-ups, #8937 to #8967, are closed, each with a commit on `main`. #8942 has no test of its own. Read
again one by one, its findings are closed but for these:

| Finding | Today |
|---|---|
| Nothing names a kind of project | `project_info` was right; `new_project`'s text and others were not: #10567 |
| A status line in every viewer | two were left: #10568 |
| No hint lines | the four places it named are closed; others are question 9 |
| `simulate` with `controls` | corrected for the STM32 and the MSP430, back in the PICDEMs' text: #10593 |
| The device lists | the PICDEMs, added since, were missing: #10554 |
| The phases' marks | phase 2 and a part of phase 6: #10593 |
| The Spartan-3E Starter Kit in boards.md | still missing: #10554 |
| The 3.3 V / 5 V check on every port | closed with #5498, on 2026-12-25 |

**2026-12-22 (#9990).** Every item its list marks closed has a commit on `main`. #9990 itself is open.

## 4. Specification texts still to write

What the product does and no specification text says. The user guide has most of it, but it is not the specification
(CLAUDE.md). Nothing was written here: how much of it should be specified is question 1.

- **Grading and the class:** the kinds of a module's test, the verdicts, points, hidden and visible tests, the limits, the
  isolation, the Classroom template, the run over an organization, the results.
- **The drawing editors** (schematic, FSM, ASM, truth table, Petri net) beyond their Try it and the interface's rules; Boolean
  Notation; the handwritten expression and schematic; the Symbol Editor.
- **Silinx HLS**, I/O Pin Planning, the wave configurations, the logic analyzer, the Clocking Wizard, the quick fixes.
- **Git and GitHub in the interface** (the routes and the pull's rules are written), Split Editor, Check for Updates.
- **Small ones:** the autosave (800 ms after the last change, again 3 s after a failure), `GET /projects/:p?asis=1`, the
  headers `X-Silinx-Client` and `X-Silinx-Bench`, the USB ids of the boards added since November.

About 38 MCP tools are named in no specification document.

## 5. CLAUDE.md and ONBOARDING.md

Read only: nothing was changed there. What is out of date:

- CLAUDE.md, the opening: "optionally Xilinx ISE 14.7 and AMD Vivado". ISE is the tests' oracle, no toolchain of the user's since
  #6940; Intel Quartus is missing.
- CLAUDE.md, the target lists: `NEXUS_TARGETS` (CrossLink-NX, Certus-NX) and `S3E_KIT_TARGETS` (the Spartan-3E Starter Kit, gates-fpga
  alone) are missing.
- CLAUDE.md, the Design pane's badges: `[MicroPython]`; the product and the specification say `[Py]`.
- ONBOARDING.md, the opening: the Zybo Z7 and the Arty S7 "through Vivado only". The Silinx toolchain builds them too (the Arty S7-25
  aside).
- ONBOARDING.md, section 5: "a design and simulation project shows no HDL (#3891)". There are no kinds of project since #6906.
- ONBOARDING.md, the map: `system-check*.js`, `system-sim-*.js` and `mcp-system*.js` are `bench-*` files now.

## 6. What this audit did not cover

- The interface in a browser: its look, its dialogs, its texts in Portuguese as drawn.
- Real boards, ISE, Vivado and Quartus.
- Most of the Zynq's text (`psMap`, `psEmio`, moving and comparing a function), the UVM library's run, the class's run on GitHub, the
  emulators' timing against their data sheets.
- What was in flight in other pull requests while it was made: the boards' own LEDs, the PIC16's Build, the Uno R4, ESP32 DevKit V1,
  Pro Mini, Pro Micro and Cora Z7-10 boards, the PIC18, dsPIC33 and PIC32, the XC3S1600E and the Pano Logic G1, QEMU.

## 7. Questions for the maintainer

Each with what this audit recommends. The maintainer answered them on 2026-12-25: every recommendation taken, but the first question's.

1. **The areas of section 4.** Write their specification, or name guide pages as the reference, as CIRCUITS.md does with
   circuits-reference.md? *Recommended:* name `grading.md` and `classroom.md` now, which are written as references already; write a
   short section for each of the others when it is next changed.
   *Answer:* no: all of it written now, an area at a time, grading and the class first (#10784).
2. **`node`, `nodes` and `system`, the old names "kept one release".** They came with 16.0.0, and 16.0.3 still has them.
   *Recommended:* remove them, and the words, at the next minor release.
   *Answer:* yes, at the next minor release (#10767).
3. **Should the microcontrollers leave reset together, after the FPGAs?** The text said so; nothing does it, and each starts once it
   is programmed. *Recommended:* leave it; the text was corrected.
   *Answer:* left as it is; the decision is in SPECIFICATION.md (#10765).
4. **A register map's MicroPython module.** The text offers it beside the `.h`; only the `.h` is made, even for a device in
   MicroPython. *Recommended:* make it; the text was left as it is.
   *Answer:* yes, to be made.
5. **Examples for the PICDEM 2 Plus and the PICDEM 4.** They are the only processor boards with none. *Recommended:* after their C is
   built in Silinx (#10543).
   *Answer:* done: they have examples in C (#10325).
6. **The ULX3S and the MachXO3LF Starter Kit do not power the breadboard**: their parts have no supply pin, though the text says every
   board does. *Recommended:* add the pins from the makers' documents, with #10013.
   *Answer:* yes, to be added.
7. **"Two questions go to Microchip" about XC16.** The compiler is published and is the default. Were they sent, or answered?
   *Recommended:* delete the sentence if they no longer matter.
   *Answer:* deleted (#10765).
8. **A lone device's Try it: its run's lines say `Try it: bench: …`**, where the MCP's name the device. *Recommended:* the device's name.
   *Answer:* yes (#10766).
9. **Notes in side panels.** "No hint in a side panel" (UI-GUIDELINES.md), but the ASM chart's panel has three paragraphs, some fields
   have a note on their format ("Empty: always"), and the schematic's status line explains Try it. *Recommended:* allow a field's format
   note, say so, and remove the rest.
   *Answer:* yes (#10766).
10. **A lone FPGA's top may be a module of the bench** (`set_top`, the Design pane), which is refused with several devices.
    *Recommended:* refuse it too, offering to move the module.
    *Answer:* yes, to be refused.
