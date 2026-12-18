# Conformance audit (2026-12-18)

This audit checks two things on `main` at commit `25f418e1f` (2026-12-18), for #8926:

- Does the product do what its specification says? The specification is `docs/PROJECT.md`, `docs/SPECIFICATION.md`,
  `docs/CIRCUITS.md` (that is, `docs/user/en/circuits-reference.md`) and `docs/UI-GUIDELINES.md` (#7841).
- Does the code keep the project's rules that no repository-wide test enforces? These are the interface's rules, MCP
  parity (#2674), the Design pane's rows and badges, the generated HDL on a device and on the bench (#7839, #8219), the
  examples on every target list, and the Portuguese translations.

It follows the technical compliance audit (#7720,
[2026-12-technical-compliance-audit.md](2026-12-technical-compliance-audit.md)) and the findings of 2026-12-16 (#8626),
and does not report again what those found. A finding of theirs that is still there is marked "still open". One of
theirs that is fixed is said so.

**Method.** Six read-throughs, one per area, compared each stated behaviour with the code and cite it as `path:line` at
`25f418e1f`. Where reading left a doubt, the core functions and the MCP server's tools were run in memory with node, on a
scratch workspace and in both build channels (`setBuildChannel('release')`). No test suite and no flow was run, the app
was not driven in a browser, and no code was changed. The follow-ups at the end are proposals only: none of them is an
issue yet, and the maintainer decides which become one.

**Statuses:**

- **conforms**;
- **partly**: what is missing is said;
- **not implemented**;
- **diverges**: the code does something else from the text;
- **spec outdated**: the code is right and the text needs updating;
- **in flight**: work already under way: the project model (#7892, #6874, #7837, #7200, PR 8919), Trusted Types
  (#7168), the Start page's workspace place (#8918, PR 8920), and the SystemVerilog and verification roadmap (#8659,
  #8664, #8665 and their phases).

Contents:

- [Sumário executivo](#sumário-executivo)
- [Executive summary](#executive-summary)
- [1. Summary tables](#1-summary-tables)
- [2. Details of the items that do not conform](#2-details-of-the-items-that-do-not-conform)
- [3. Specification texts to fix](#3-specification-texts-to-fix)
- [4. Suggested follow-up issues](#4-suggested-follow-up-issues)

---

## Sumário executivo

**Veredicto.** Na sua maior parte, o produto faz o que a especificação diz. O modelo de projeto, a geração dos
ficheiros dos desenhos (#7839), a biblioteca de peças dos circuitos e a tabela da API HTTP batem com o código. As regras
da interface cumprem-se em quase todos os editores. Dos 252 pontos verificados:

| Estado | Pontos |
|---|---|
| conformes | 153 |
| parcialmente | 27 |
| não implementados | 7 |
| divergem | 15 |
| especificação desatualizada | 40 |
| em curso | 10 |

A maior parte do que falha é texto. O `SPECIFICATION.md` e o guia dos circuitos guardam planos, contagens e decisões
que o código já ultrapassou.

**As falhas mais importantes:**

1. **Numa release não há Try it num projeto FPGA.** O Try it passou a correr no escalonador do banco (#7785, #8051), e
   esse só corre na build de desenvolvimento. O `systemRun`, o `prepareBenchRun` e o banco de um só dispositivo do
   `circuit-try` recusam com "A bench of several devices is not in this release yet". Isto confirmou-se no blinky-fpga
   com o canal release.
2. **Numa release o primeiro dispositivo continua recusado** (o #7726 ficou a meio). O painel Parts já oferece a placa,
   mas o `addPart` (`core/circuit-edit.js:49`) recusa todas as placas e instrumentos fora da build de desenvolvimento, e
   o `circuit_parts` esconde-as. O ponto 4 do #7720 continua aberto.
3. **O #8219 falha num projeto FPGA novo.** Enquanto a pasta do dispositivo está vazia, um desenho do banco
   (`new_source node bench`) gera `src/<m>.vhd`, que fica como fonte e aceita um test bench (`core/bench-devices.js:79`,
   a regra do #8769).
4. **O ficheiro de estímulos:** a especificação escreve `device`, e o código e os exemplos leem `node`. Um ficheiro
   escrito pela especificação é recusado.
5. **O SSim põe mensagens na sua linha de estado,** e um aviso ("Waveform recording limit reached") nunca chega à
   consola. O iMPACT põe o aviso de dispositivo errado dentro da página, e o iMPACT e o Design Summary não têm linha
   de estado.
6. **Lacunas MCP:**
   - as correções rápidas (`core/quickfix.js`) não têm ferramenta;
   - o cabeçalho do mapa de registos não é escrito no seu sítio;
   - o guarda da paridade não percorre os menus de contexto dos editores nem quatro barras de ferramentas;
   - as exceções do código (sete razões) são mais largas do que a regra escrita ("só a vista").
7. **Alvos dos exemplos:** o Spartan-3E Starter Kit, as ULX3S 12F/25F/45F e as variantes MachXO3L não estão em nenhuma
   lista de alvos. O `toolchainsFor` oferece a cadeia Silinx para o XC7A15T, que depois a recusa.
8. **A especificação contradiz-se e contradiz o código em cerca de 70 textos,** com destaque para:
   - a pasta de uma segunda Basys2;
   - o banco vazio por omissão;
   - o `program_board` com `node`;
   - o Zynq que "precisa de servidor";
   - "duas tarefas";
   - os `.hex` dos exemplos;
   - o #8219 aplicado num só parágrafo do guia dos circuitos;
   - as fases e o "Decided".

Dois pontos do #7720 estão corrigidos: o `new_source` segue a linguagem do dispositivo, e o `circuit_parts` lista os
chips (os chips também já entram nos sub-circuitos, #7716).

---

## Executive summary

**Verdict.** For the most part, the product does what its specification says. The project model, the drawings' generated
files (#7839), the circuits' parts library and the HTTP API table match the code. The interface's rules hold in almost
every editor. Of the 252 items checked:

| Status | Items |
|---|---|
| conform | 153 |
| partly | 27 |
| not implemented | 7 |
| diverge | 15 |
| spec outdated | 40 |
| in flight | 10 |

Most of what fails is text. `SPECIFICATION.md` and the circuits guide keep plans, counts and decisions that the code has
moved past.

**The most important findings** (section 2 has the evidence):

1. **A release has no Try it for an FPGA project.** Try it now runs on the bench's scheduler (#7785, #8051), which runs
   in the development build only. `systemRun` (`server/mcp-bench-sim.js:135`), `prepareBenchRun`
   (`web/js/bench-emu-open.js:73`) and `circuit-try`'s single-device bench (`web/js/circuit-try.js:44`) all gate on
   `systemsOn()`. Reproduced on blinky-fpga with the release channel: `try_it` answers "A bench of several devices is
   not in this release yet".
2. **A release still refuses a first board** (#7726 is incomplete). The Parts panel now offers the board, but `addPart`
   (`core/circuit-edit.js:49`) refuses every board and instrument outside the development build, and `circuit_parts`
   hides them (`core/circuit-parts.js:283`). The old rule is still asserted by `test/circuit-boards.test.js:613`. #7720's
   item 4 is effectively still open.
3. **#8219 breaks in a new FPGA project.** While the device's folder is empty, a bench drawing (`new_source node bench`,
   and the project row's Add Source through the same code) gets `src/<m>.vhd`. That file stays a design source and takes
   a test bench (`core/bench-devices.js:79-82`, the #8769 rule that PROJECT.md:114-116 states, against PROJECT.md:251,
   363).
4. **The stimulus file:** the spec writes `device` (SPECIFICATION.md:1360-1361), and the code and examples read `node`
   (`core/bench-stimulus.js:7-9`). A file written to the spec is refused.
5. **The waveform viewer (SSim) puts messages in its own status line,** and its warning "Waveform recording limit
   reached" never reaches the console (`web/js/isim-run.js:87`, `web/js/isim-status.js:45,54`). iMPACT shows the
   bitstream's part mismatch inline (`web/js/impact.js:213`). iMPACT and the Design Summary have no status line.
6. **MCP gaps:**
   - the quick fixes (`core/quickfix.js`) have no tool;
   - the register map's Header is not written to its place;
   - the parity guard walks neither the editors' context menus nor four toolbars;
   - the exceptions in `core/mcp-parity.js` (seven reasons) are wider than the written rule ("the view alone").
7. **Targets:** the Spartan-3E Starter Kit, the ULX3S 12F/25F/45F and the MachXO3L variants are on no target list.
   `toolchainsFor` offers the Silinx toolchain for the XC7A15T, then refuses it.
8. **About 70 specification texts contradict each other or the code.** Among them:
   - a second Basys2's folder;
   - the empty-bench default;
   - `program_board`'s `node`;
   - the Zynq "needs a server";
   - "two tasks";
   - the examples' `.hex`;
   - #8219 applied in only one paragraph of the circuits guide;
   - the Phases and Decided sections.

Two of #7720's findings are fixed on `main`: `new_source` follows the device's language, and `circuit_parts` lists the
chips (chips also go into sub-circuits now, #7716).

---

## 1. Summary tables

Line numbers are at `25f418e1f`. One table per area. In each table, the Source column is the specification's line (or
CLAUDE.md's) and the Where column is the code's.

### 1.1 The project model (PROJECT.md, CLAUDE.md's Design pane and generated files)

| Item (the stated behaviour, short) | Source (doc:line) | Status | Where (code path:line) |
|---|---|---|---|
| Workspace: `SILINX_WORKSPACE`, else config.json's `workspace`, else `~/Silinx-projects`; a chosen folder never a system folder, home, config folder or a project's folder; this computer only | PROJECT.md:3-17 | conforms | `server/workspace-folder.js:16,37-68,109` |
| silinx.json format 7: no `top`/`profile`/`board`/`device` written; a lone device's settings on its bench part | PROJECT.md:35,38-45,89-100 | conforms | `core/doc-envelope.js:22`; run: new basys2 project's silinx.json `version: 7`, part `{module, constraints, lang}` |
| A format-5-or-before project migrated as it opens, the console's "its description in format 6…" | PROJECT.md:64-72 | conforms | `core/project-open.js:224-226` |
| `version` 7 and the migrations chain (6→7 `projectV6toV7`) | PROJECT.md:479-483 | conforms | `core/doc-envelope.js:22`, `core/project-migrations.js:56` |
| Every source a module from creation, an empty drawing too: its file in the device's target language (VHDL-93, VHDL-2008, Verilog, SystemVerilog) | PROJECT.md:357-361; CLAUDE.md:91 | conforms | run: fsm/asm/schematic/boolean/petri/regmap on Basys2 in each of the 4 languages → `.vhd`/`.v`/`.sv` at creation |
| …a microcontroller's C (Arduino, PIC24, STM32, MSP430) or MicroPython (ESP32, Pico) | PROJECT.md:361-362; CLAUDE.md:91 | conforms (spec omits C++) | run: `.c` on uno/pic/nucleo/g2et, `.py` on esp32/pico; an Arduino set to `cpp` → `.cpp` (`edit_circuit set lang`) |
| A device's language change makes every drawing's file again in it | PROJECT.md:115, 412-416 | conforms | run: `set_design_properties preferred_language`, `edit_circuit set lang/verilogStandard` → `.vhd`→`.v`→`.sv`, the old removed, said |
| The bench has no target language: no HDL file for a bench drawing (Circuit project) | PROJECT.md:363-366; CLAUDE.md:91 | conforms | run: Circuit project, 7 drawing kinds → no HDL file; `core/bench-hdl.js:15` |
| …nor for the project row's Add Source / `new_source` node `bench` in an FPGA project | PROJECT.md:251, 363-366 | diverges | `core/bench-devices.js:79-82` (#8769 rule) via `core/bench-hdl.js:18` |
| Bench drawing's HDL made in memory for Check Syntax (register map too) | PROJECT.md:367-371 | conforms | run: `check_syntax` of a bench fsm and regmap, no file written; `core/drawn-sources.js` |
| A bench drawing has no HDL test bench (`new_source`, `test_bench_wizard`, exact message) | PROJECT.md:374-379 | conforms | `core/bench-hdl.js:23`; run in a Circuit project |
| `simulate` of a no-device project without a test bench runs Try it, exact message | PROJECT.md:401-405 | conforms | run: "The bench has no HDL test bench: its circuit run by Try it for 100 ns…" |
| Moves of a bench drawing: to lib/device gets its file; back to the bench drops it, exact lines | PROJECT.md:385-394 | conforms | run: `move_module` lib/bench, `core/bench-hdl.js:48-65` |
| Design pane badges: drawing first, language last; none for a bench drawing; `[SystemVerilog]` for `.sv` | PROJECT.md:359,366,411; CLAUDE.md:91-96 | conforms | `web/js/design.js:143-159`, `web/js/design-only.js:21` |
| Library row last, only with modules; Library rows' tag; no target-language badge there | PROJECT.md:331-333 | partly | `web/js/design.js:157-159,208-214` |
| No device: no flow, the MCP's refusal "has no device on its bench: place a board or a device on it…" | PROJECT.md:514-518 | conforms | run: `run_process`, `program_board` on a Circuit project; `server/mcp-board.js:165` |
| bench.circ.json not deleted while it holds the lone device (#7923) | PROJECT.md:524-526 | conforms | run: `delete_file` refused "…take the device off the bench first" |
| `build/` takes no new source: "build/ is written by Silinx itself." | PROJECT.md:765-767 | conforms | run: `new_source location build` |
| Reserved names src, sim, lib, constraints, build, labs; any case; refused with a message | PROJECT.md:241-248 | conforms | `core/bench-layout.js:79-81`; run: `edit_circuit set label Lib` refused |
| Default device folder names: "a second Basys2 `basys2_2`" | PROJECT.md:93, 246 | spec outdated | run: 2nd Basys2 placed → labelled `fpga`, as PROJECT.md:610 says |
| Device folder follows a board change; renamed with the device's name | PROJECT.md:117-119 | conforms | run: "Its device's folder xc3s250e/ renamed basys2/…"; "The device basys2 renamed myboard, its folder with it." |
| A constraints file per device and top: Pin Planning makes `<top>.ucf`; Rename renames it; Remove and Delete deletes it | PROJECT.md:127-160 | conforms | run: `pin_planning auto` → `basys2/constraints/counter.ucf`; `rename_module` → `cnt.ucf`; `remove_from_project files delete` trashes it; `core/top-constraints.js:22,49` |
| Kinds of source per device, one table (FPGA no circuit, MCU drawings `CPU_DRAWINGS`, micro:bit none, Library no regmap) | PROJECT.md:196-224 | conforms | `core/source-types.js:13-66`; run: circuit refused on an FPGA, regmap/schematic/circuit refused on MCUs |
| One guard, "the interface's words the MCP's" (e.g. `pic/blk.sch.json: a schematic is not a source of a PIC24: it takes …`) | PROJECT.md:101, 226-233 | partly | `core/source-guard.js:72` vs `core/drawing-code.js:41-47`, `core/source-types.js:121` |
| Eject `<module>_copy`; Make Local Copy `<module>_<device>`; Move to Library lists it; exact lines | PROJECT.md:283-296 | conforms | `core/eject.js:17`, `core/library-moves.js:139`; run: `eject`, `move_to_library`, `make_local_copy` |
| New project: `start` circuit + a board refused, exact message; circuit → "Empty project 'p' made: no device on its bench" | PROJECT.md:597-599 | conforms | run; `server/mcp-projects.js:386` |
| "With none chosen, the project begins with an empty bench" | PROJECT.md:592 | diverges | `server/mcp-projects.js:387` (MCP default: the Basys2-250's chip on the bench); `web/js/project-start-step.js:32` (interface default card Single device) |
| No tool's data names a kind of project (no "a multi-device project") | PROJECT.md:50-52, 596-597 | in flight (#7200) | `server/mcp-projects.js:481` ("a single device project", "a multi-device project"), `server/mcp-settings.js:197,205`, `core/bench-top.js:22,130` |
| `list_projects`' line `on its bench uno, fpga` | PROJECT.md:563 | diverges | `server/mcp-projects.js:289` prints part ids (`on its bench A1, F1`); `test/mcp-project-shapes.test.js:32` asserts the ids |
| Open Project's list: `no device`, a board, `N devices` (PT too) | PROJECT.md:549-551 | conforms | `core/project-devices.js:64-69`, `web/js/wizards.js:372`, `web/js/i18n-wizards.js:21` |
| Program with no device chosen on a bench of several: the MCP refuses with `node: which device to program: …` | PROJECT.md:580-585 | spec outdated | `server/mcp-board.js:124-127,164` (the parameter is `device` since #7926, `node` its old name: "device: which device to program: uno, fpga (or * every one, Program All)") |
| `run_process` synth/implement/bitstream with no `node` on a bench of devices builds every FPGA | PROJECT.md:565-569 | conforms | `server/mcp-processes.js:123` |
| `project_info` `simulationTree: { benches }` | PROJECT.md:575-578 | conforms | `server/mcp-projects.js:463` |
| `new_project`/`set_design_properties` take no `profile`/`kind` (unknown argument) | PROJECT.md:459-461 | conforms | run: "new_project: unknown profile" |
| FPGA example follows the board and language chosen; the two console lines | PROJECT.md:630-646 | conforms | run: traffic-fpga on nexys2 in Verilog → both lines, 2 drawings made again |
| VHDL-2008 drawings' combinational processes `process (all)` | PROJECT.md:88-92 | conforms | `examples/traffic-fpga/src/traffic.vhd` (VHDL-2008 example) |
| `impl` defaults Fast (`Speed`, 1); `topSourceType` dropped; `'xst'` read as Silinx's | PROJECT.md:742-748, 738-741, 463-466 | conforms | `core/project-defaults.js:16,53`, `core/project-json.js:37`, `core/family-profile.js:153-157` |
| SystemVerilog: Check Syntax's warning in a `.v`; ISE refuses `.sv` with the exact message | PROJECT.md:425-431, 470-473 | conforms | `core/hdl-check.js:20`, `core/xise.js:69` |
| `psClocks` limits (ARM PLL / 1–63, ≤ 667 MHz) | PROJECT.md:508-510 | conforms | `core/zynq-ps-clocks.js:13,31,43` |
| Documents of a newer Silinx read-only, 409; versions' folder, damaged index set aside | PROJECT.md:755-773 | conforms | `server/projects.js:365,878`, `server/versions.js:49-51` |
| Import Project / Merge Contribution: format found in the files, exact messages | PROJECT.md:775-835 | conforms | `core/project-software.js:14-15,68,74,79`, `core/project-merge.js:46-47` |
| HTTP API table: every route of `server/` listed, none listed that is gone | PROJECT.md:837-932 | conforms | route scan of `server/*.js` (`api.get/post/put/delete`, array forms in `server/xise-routes.js:37,68`); only `/vendor/*` assets, outside `/api`, unlisted |
| Every file and function PROJECT.md names exists | whole file | conforms | scan: all 100+ cited paths and ~60 names found |

### 1.2 SPECIFICATION.md, the general model to the verification (lines 1–2099)

| Item (the stated behaviour, short) | Source (doc:line) | Status | Where (code path:line) |
|---|---|---|---|
| The bench is `bench.circ.json` at the project's root; no System document / editor | SPECIFICATION.md:19, 55 | conforms | core/bench-doc.js:324 (`BENCH_PATH`) |
| "A device is a folder … the bench in `bench/`" | SPECIFICATION.md:921 | spec outdated | core/bench-doc.js:324; docs/PROJECT.md:256 (format 3's `bench/` moved to the root) |
| The device contract: typed ports, cable kinds, contract factories, `NODE_KIND_LIST` one kind per arch | SPECIFICATION.md:139–152 | conforms | core/bench-kinds.js:69–203; core/bench-ports.js, core/bench-links.js, core/bench-contract.js (every name the text gives found) |
| "Every device of the bench examples is saved mid-run and restored to the same end" | SPECIFICATION.md:156 | partly | core/bench-kinds.js:48, 52 (ESP32, micro:bit refuse); test/system-kinds-examples.test.js:6, 80 |
| The device-kinds table: PIC24's engine "being evaluated, #5480"; no micro:bit, STM32, MSP430 rows | SPECIFICATION.md:103–113 | spec outdated | core/bench-kinds.js:90–168 (`mcu:pic24` on silinx-pic24, `mcu:stm32`, `mcu:msp430`, `mcu:nrf52`); #5480 closed |
| 5 V output on a 3.3 V input checked "on every port, whatever the device kinds" | SPECIFICATION.md:130, 868 | partly (tracked: #5498) | core/bench-check.js:430–435 (a cable's 5 V output into an FPGA's or MCU's input only) |
| Programmers: "mpremote over Web Serial for … the ESP32 and the Pico"; Pico 2's Program Node over its raw REPL | SPECIFICATION.md:183, 496 | not implemented | core/bench-program.js:23 ("a MicroPython node is not programmed by Silinx yet"); web/js/bench-implement-tree.js:54, 75 (Program Node disabled) |
| A PICkit for the PIC24 | SPECIFICATION.md:184 | not implemented (tracked: #8492) | core/bench-program.js:22 |
| Build and programming order: the FPGAs first, then the MCUs | SPECIFICATION.md:185 | conforms | core/bench-plan.js:2 |
| The reactive model: `TICK_MS` 10, 32 bits at most, a Petri net's 200 markings | SPECIFICATION.md:229–239 | conforms | core/reactive-c.js:20; core/reactive.js:45; core/petri-fsm.js:14 |
| Arduino pins: D2–D13 then A0–A5, D0/D1 warned | SPECIFICATION.md:255 | conforms | core/reactive-c-pins.js:2, 7 |
| ESP32 / Pico pins of a drawing: free lists, flash GPIO6–11 refused, 34–39 inputs only | SPECIFICATION.md:288–291 | conforms | core/reactive-py-pins.js:13–15, 44–45 |
| A MicroPython device "until the ESP32's and the Pico's devices" is on an Arduino board | SPECIFICATION.md:315–317 | spec outdated | core/bench-doc.js:102, 120 (both devices built) |
| RP2040 / CircuitPython firmware pinned (v1.24.1, 10.3.2), its release folder | SPECIFICATION.md:330–337, 361 | conforms | core/rp2040-firmware.js:14, 17, 30–32 |
| Pico W / Pico 2 W network clients, Pico 2 W no firmware choice | SPECIFICATION.md:506–508, 774–783 | conforms | core/bench-doc.js:104, 114 (`network: true`, no `runtimes`); core/micropython-net.js:108 |
| ESP32 back ends: JSPI by feature detection, else Worker; `?esp32=` forces one | SPECIFICATION.md:399–420 | conforms | core/bench-sim-esp32.js:72–74; web/js/bench-remote.js:22 |
| ESP32 in the browser edition: Blob Worker from `SILINX_ESP32_WORKER_SRC` | SPECIFICATION.md:405–410 vs 438 | spec outdated (contradiction) | scripts/build-standalone.mjs:265; core/bench-sim-esp32.js:47 |
| ESP32: "A `while` loop whose body is one line gets no time (#5751)" | SPECIFICATION.md:437–438 | spec outdated | fixed by f14e3e7ba (Fixes #5751) |
| ESP32 has "a simulated `network`" (engines table); Wi-Fi "through the bench's network cables" | SPECIFICATION.md:1417, 436–437, 787 | diverges | core/bench-doc.js:120 (no `network`); core/micropython-net.js used only by core/bench-sim-rp2040.js, core/bench-sim-rp2350-emu.js |
| JSPI browsers: "today's Chrome, Edge, Firefox and Safari" vs "needs JSPI (…; not Safari)" | SPECIFICATION.md:416 vs 1417 | spec outdated (contradiction) | core/bench-sim-esp32.js:72 (Worker fallback: JSPI not needed) |
| micro:bit firmware v2.1.2 pinned, downloaded by the local server | SPECIFICATION.md:623–627 | conforms | core/microbit-firmware.js:13–14 |
| micro:bit: "The emulator has, under the board, the sound level's slider …" | SPECIFICATION.md:604–605 | spec outdated | the System Emulator's view removed (#8372 phase 6, SPECIFICATION.md:45); its controls are the Try it panel's box (SPECIFICATION.md:28–32) |
| STM32 / MSP430: "The MCP's `simulate` presses B1 / S1 with `{ node, control, on }`" | SPECIFICATION.md:641–642, 715 | diverges | server/mcp-hdl.js:234–253 (no `controls`, `additionalProperties: false`); SPECIFICATION.md:1374 says they are `try_it`'s |
| clang-arm on the local server, `22.1.0-5` | SPECIFICATION.md:663–669 | conforms | package.json:70 |
| MSP430 build by msp430-elf-gcc 9.3.1 in WebAssembly | SPECIFICATION.md:716–721 | conforms | core/msp430-gcc-pin.js:16 |
| MQTT cable latency, broker 3.1.1 | SPECIFICATION.md:764–773 | conforms | core/bench-mqtt.js:1–3 |
| Pico W's MQTT modules "put into sys.modules … (rp2040js gives it no file system)" | SPECIFICATION.md:776–777 | spec outdated | core/micropython-files.js (#6098: a LittleFS in RAM, SPECIFICATION.md:347–349) |
| Cross-origin isolation headers | SPECIFICATION.md:791–797 | conforms | core/cross-origin.js:13, 22 |
| PIC24: "Which emulator, an open question (#5480)"; XC16 in the browser "an experiment … the official XC16 stays the plan" | SPECIFICATION.md:804–808, 840–845 | spec outdated (stacked) | packages/silinx-pic24 (SPECIFICATION.md:822); Silinx's XC16 the default (SPECIFICATION.md:812–814); #5480 closed |
| The bench's devices list and the "Holds" table (micro:bit, STM32, MSP430, ESP32-S3, Pico 2 W missing; "later a C / Arduino sketch compiled") | SPECIFICATION.md:883–885, 955 | spec outdated | core/bench-doc.js:96–170 (MCU_BOARDS) |
| Simulate Bench's deltas: a wire's last 200 bytes, a terminal's 20 000 characters | SPECIFICATION.md:1163–1166 | conforms | core/bench-report-delta.js:10 |
| Device Try it rows: "no Try it in any process tree" (#8444) vs the Simulation tab's device rows "then **Try it** and **Simulate Node**" | SPECIFICATION.md:22–24, 1180 vs 1248, 1336 | partly (contradiction) | web/js/bench-simulate-ui.js:56–62 (a `Try it` process row per device) |
| Simulation Properties: 100 ms default, 10 s max, seed 1…2^32−1 | SPECIFICATION.md:1342–1347, 1590–1596 | conforms | core/bench-alone.js:125–145 |
| The stimulus file's steps keyed by `"device"` (controls, expect) | SPECIFICATION.md:1360–1361 | diverges | core/bench-stimulus.js:6–9; core/bench-expect.js:33–34; core/bench-controls.js (`c?.node`); examples/uart-arduino/uart.stim.json (`"node"`) |
| The scheduler's window: a sixteenth of a UART bit, 1 µs for GPIO | SPECIFICATION.md:1389–1391 | conforms | core/bench-sim.js:42, 46 |
| "The AVR and the Pico are therefore the masters of SPI and I²C cables" | SPECIFICATION.md:1406 | diverges | core/bench-doc.js:102 (`spis: {}, i2cs: {}`); core/bench-sim-rp2040.js:512 (omits note); SPECIFICATION.md:355 |
| A bench's FPGA devices' timing scaled: "*not yet implemented*" | SPECIFICATION.md:1441–1442 | spec outdated | core/bench-engines.js:22–25 `nodeTiming`; web/js/bench-open.js:59; server/mcp-bench-sim.js:243 (divider per device, #8135) |
| Coverage: MCP `coverage` off/summary/full, Coverage Report process, uncovered lines marked | SPECIFICATION.md:1477–1497 | conforms | server/mcp-hdl.js:246; web/js/processes.js:133; web/js/editor.js:214 |
| Constrained random: exact under 2^20, `randc` 16 bits, 4096 vectors, handshake 1000 / 1…10^6 cycles | SPECIFICATION.md:1510–1575 | conforms | packages/silinx-hdl/src/rand-solve.js:14; core/testbench.js:17; core/testbench-handshake.js:9–10; server/mcp-test-bench.js:98 |
| SV strings, queues, associative arrays, classes, mailboxes, randomize() | SPECIFICATION.md:1609–1781 | in flight (#8782, #8804, #8814, #8821) | packages/silinx-hdl/src/sv-queue.js, sv-class.js, sv-mailbox.js, sv-rand.js (a snippet ran: `"AB"`, queue methods, `randomize()` with a constraint, a mailbox, a 2-state `bit` all as stated) |
| Classes: "`rand`, `randc` and `constraint` … are refused as in a module" | SPECIFICATION.md:1669 | spec outdated | packages/silinx-hdl/src/sv-rand.js; test/lang-verilog-sv-rand.test.js; SPECIFICATION.md:1748 |
| Covergroups, virtual interfaces, clocking blocks | SPECIFICATION.md:1782–1886 | in flight (#8829, #8836) | packages/silinx-hdl/src/sv-cover.js, sv-vif.js, sv-clocking.js |
| The DPI | SPECIFICATION.md:1887–1916 | conforms | packages/silinx-hdl/src/sv-dpi.js; test/lang-verilog-sv-dpi.test.js (#8852 closed) |
| Accellera's UVM pinned 2020.3.1, read in part | SPECIFICATION.md:1917–1935 | in flight (#8665) | core/uvm-lib.js:14 |
| Verification plan and regression: 1–100 seeds, 60 s / 20 M steps, escapes' `foundBy` | SPECIFICATION.md:1940–1982 | conforms | core/verification-plan.js:25–29, 116; core/regression.js:29 |
| PDR after induction, 10 s; liveness; compositional proofs | SPECIFICATION.md:1984–2052 | in flight (#8774) | core/verify-abc.js:55; core/verify-live.js; core/verify-compose.js |
| Mutation checks: 100 mutants at most, 20 survivors shown, 5 under a plan item; `module_spec` 6000 characters | SPECIFICATION.md:2055–2099 | in flight (#8707) | core/mutation.js:23, 25; core/regression.js:184; core/module-spec.js:16; server/mcp-mutation.js |

Counts: 21 conforms, 6 in flight, 3 partly, 2 not implemented, 5 diverges, 11 spec outdated.

### 1.3 SPECIFICATION.md, the bench to Decided (lines 2100–3640)

| Item (the stated behaviour, short) | Source (doc:line) | Status | Where (code path:line) |
| --- | --- | --- | --- |
| Component view: Components button on a bench of several devices only | SPEC:2115 | conforms | web/js/circuit-toolbar.js:33, web/js/circuit-components.js |
| Cables edited in the component view only; parts view refuses with the console line | SPEC:2126 | conforms | web/js/circuit-view-tools.js:7 (CABLES_THERE) |
| Instruments (Terminal, MQTT broker); MQTT cable kept by the broker, board–board refused | SPEC:2201 | conforms | core/circuit-cables.js:73-75 addCable |
| Board part Properties are its device's; + UART/+ GPIO/+ PS UART; cableAdds | SPEC:2209, 2224 | conforms | core/bench-node.js cableAdds, addCableInterface |
| A cable's wiring table from the check (analyzeSystem), MCP `wiringLines`/`wires` | SPEC:2239 | conforms | core/bench-check.js:451, server/mcp-bench.js:107 |
| Cable route `bend`, `reshape`; not dragged in the parts view | SPEC:2248 | conforms | core/circuit-cables.js setCableBend |
| Bare benches left out of a run; a bench never run alone | SPEC:2265 | conforms | core/circuit-cables.js withoutBareBenches, core/bench-alone.js runnableNodes |
| New project starts on its bench; placeBoard; device rename follows cables | SPEC:2271 | conforms | core/bench-doc.js newSystemFiles, core/circuit-cables.js placeBoard, renamedInBench |
| Old System documents migrated onto the bench; refusal said in one line | SPEC:2286 | conforms (profile wording in flight #7892) | core/bench-migrate.js, web/js/bench-doc-note.js |
| Bench's actions table (Check/Simulate/Try it/Implement/Program, Bench names) | SPEC:2325-2337 | conforms | labels in web/js (Implement Bench, Build All, Program All…); server/mcp-processes.js:123; server/mcp-board.js:164 |
| Arduino Build by Silinx's avr-gcc; "Built first" line and failure line | SPEC:2341, 2360 | conforms | core/bench-plan.js:241, web/js/i18n-console.js:94, core/trust.js:29 |
| PIC24: Silinx's XC16 by default, Microchip's by `xc16.mode` | SPEC:2424-2445 | conforms | server/xc16-compile.js:79-82 |
| Zynq PS compile: "the browser edition has no compiler: it needs a server" | SPEC:2491-2506 | spec outdated | web/js/zynq-ps-ui.js:6,20, web/js/api-local-ps.js (#5904 closed) |
| Zynq PS: "Loading it over JTAG … are #4687's next parts" | SPEC:2517 | spec outdated | core/zynq-ps-load.js, server/zynq-ps-run.js (described as done at 2522-2603) |
| PS load plan in the OCM's low 192 KB, guarded writes | SPEC:2522-2537 | conforms | core/zynq-ps-load.js:8, core/zynq-ps-compile.js:9 |
| PS UART: one a device, its board's MIO, terminal only | SPEC:2551 | conforms | core/bench-check.js:225-229, 347 |
| Run PS Program: MCP `program_board` `ps`; browser "will run … once it can compile" | SPEC:2595-2603 | spec outdated (last sentence) | server/mcp-board.js:141; web/js/zynq-ps-ui.js:23 |
| Build plan table: Arduino sketch "built by arduino-cli" | SPEC:2605-2618 | spec outdated | core/bench-plan.js:211-219,243 (avr-gcc default; STM32, MSP430, pic24-asm, avr-asm, CircuitPython, micro:bit rows missing) |
| Plan line format `id: state (reason); built … , programmed …` | SPEC:2648 | conforms | core/bench-plan.js:246-249 |
| Program All: FPGA then Arduino; PIC24 and MicroPython not programmed | SPEC:2666-2680 | partly | core/bench-program.js:22-24,46-48,72-74 (STM32, MSP430, CIRCUITPY, MICROBIT also programmed; not in the text) |
| MCP `program_board` with `node` | SPEC:2715, 3474 | spec outdated | server/mcp-board.js:23-36 (`device`; `node` kept one release, #7926) |
| Processor memory report sizes and warnings | SPEC:2683-2697 | conforms | core/mcu-memory.js:20-22,90 |
| Board by USB id, serial numbers this computer's, Identify dialog labels | SPEC:2724-2826 | conforms | core/bench-usb.js fpgaUsbIds, boardKey; server/board-serials.js; core/usb-id.js withoutSerials |
| "Try it is the only way…: there is no Emulate"; one engine for every FPGA Try it | SPEC:2832-2837 | conforms (dev); diverges in a release, see below | web/js/try-it.js:47-107, web/js/circuit-try-bench.js:280 |
| Try it Properties keys `system.emulate.*`; MCP `try_nodes`; no shortcut | SPEC:2884-2889 | conforms | core/bench-alone.js:95-110, web/js/menus.js:269,289 |
| Status line `N devices: emulation at x× real time`; slow run said once | SPEC:3281-3286 | conforms | core/emulation-load.js:14-18 |
| ⋮ menu "while hidden" on the bench's Try it bar | SPEC:3281 | conforms | web/js/circuit-toolbar.js:58-70 |
| No text names the Board Emulator; Try it wording everywhere | SPEC:2998-3000 | partly | web/js/implement.js:385, web/js/pins-check.js:17, web/js/bench-emu-open.js:73 |
| Until #8118 a lone FPGA's netlist models run as waves only, not on the board | SPEC:3000 | diverges (message) | web/js/implement.js:385 ("or emulate it on the board") |
| "Two tasks: Design and Simulate" (`barTasks`) | SPEC:3002-3004 | spec outdated | core/tool-descriptors.js:448-451, web/js/tasks.js:164-167 (#8545: Design the only task) |
| Design links: views `try`, `simulate` only | SPEC:3056-3060 | conforms | core/design-link.js:31 |
| Bench's Try it: "a link inspector (a foldable side panel)" | SPEC:3083 | diverges | web/js/bench-sim-view.js:5 (Simulate view only); web/js/bench-emu-view.js:7 (Try it: decoders' messages to the console) |
| Debugger: "Later parts: MicroPython (4c), Try it's Pause (4d)" | SPEC:3142 | spec outdated | 4c, 4d described as done at 3156-3219 (#6619, #6627 closed) |
| Real boards table: ESP32 by esptool-js, Pico UF2 then `.py` over the raw REPL | SPEC:3320-3323 | not implemented | no esptool in core/server/web; core/bench-program.js:23 ("copy its .py files with mpremote") |
| Web Serial in Chrome, Edge and Firefox | SPEC:3325, 3458 | diverges (text vs message) | core/serial-line.js:22 ("needs Chrome or Edge") |
| Real board's serial terminal (Real Board…, MCP `serial_terminal`) | SPEC:3327 | conforms | web/js/bench-serial-ui.js:13, server/serial-monitor.js |
| Hardware in the loop (real MCU with a simulated FPGA, JTAG pin bridge, probes) | SPEC:3337-3345 | not implemented | web/js/bench-serial-ui.js:1-5 (terminal only); nothing in core/ila-capture.js |
| Course benches 3, 4, 5 (ESP32+VGA, two ESP32s over MQTT, precise PWM) | SPEC:3353-3357 | not implemented (no example) | core/project-start.js:56 SYSTEM_EXAMPLES |
| Processor examples: `.hex` shipped (Arduino's arduino-cli's, Explorer's, MSP430's) | SPEC:3408, 3417, 3440 | spec outdated | `git ls-files examples` has no .hex; contradicts SPEC:2380 (#7787) |
| Where each part runs: ESP32 real firmware on Espressif's QEMU, local server | SPEC:3455 | not implemented | core/bench-sim-esp32.js:129 ("Espressif's QEMU, later") |
| MCP "Later" tools `emulate_system`, `node_mode` | SPEC:3478-3481 | spec outdated | `try_it` with `bench` does presses/reads (server/mcp-try-it.js:56-77) |
| Risks/Decided: "until phase 3, a bench has one FPGA device built" | SPEC:3499, 3616 | spec outdated | server/mcp-processes.js:123 (every FPGA), Implement Bench |
| Phases: done-marked items (#5503, #5934; #4709, #5214) | SPEC:3533-3535, 3491-3494 | conforms | issues closed |
| Phases 1–8: no status for the done ones; #5482 "a given .hex in the browser" | SPEC:3503-3568 | spec outdated | #4696–#4702, #5480–#5489, #5491 closed; XC16 in the browser (#7813) |
| In a release: Multi-device start, bench examples, Board Types, Bench row, MCP refusals | SPEC:3572-3576 | conforms | core/project-start.js:27, core/project-kind.js:24, web/js/project-kind-step.js:36-57, web/js/design-bench.js:60, server/mcp-projects.js:368, server/mcp-bench.js:67 |
| In a release: only a second device refused (Parts panel, paste, `edit_circuit`) | SPEC:3576-3578, 2316-2320 | diverges (regressed: #7726 incomplete) | core/circuit-edit.js:49, core/circuit-parts.js:283, server/mcp-circuit.js:428 |
| In a release: a lone FPGA's Try it (one engine, the bench scheduler) | SPEC:2832-2837 vs 3572 | diverges | server/mcp-bench-sim.js:135, web/js/bench-emu-open.js:73, web/js/circuit-try.js:44 |
| `core/mode-parts.js` partModeRefusal | SPEC:3578 | spec outdated | core/mode-parts.js:40 (`partRefusal`) |
| Decided: firmware a given .hex first, compiler later; XC16 in WebAssembly an experiment; LabWired or own emulator "being evaluated" | SPEC:3604, 3627-3631 | spec outdated | server/xc16-compile.js:79-82, packages/silinx-pic24 |
| Decided: no modes nor profiles | SPEC:3621 | in flight (#7892) | examples/*/silinx.json `"kind": "system"` |

### 1.4 Circuits (CIRCUITS.md, circuits-reference.md)

| Item (the stated behaviour, short) | Source (doc:line) | Status | Where (code path:line) |
|---|---|---|---|
| CIRCUITS.md moved to the user guide's reference | CIRCUITS.md:3 | conforms | docs/user/en/circuits-reference.md |
| A circuit is a source of any project: "an FPGA project or a design and simulation project" | CR:19-20 | spec outdated | core/source-types.js:16-26 (no circuit in an FPGA, #8042) |
| Add Source ▸ Digital Electronic Circuit, second in its list; its Wizard | CR:20-21 | conforms | web/js/new-source.js:31-33 |
| New circuit: a half breadboard, supply on the top rails, top rails joined to the bottom ones | CR:20-21 | conforms | core/circuit.js:91-100 |
| Wizard / Templates…: boards, io, seg7, counter, adder, gates, comparator, decoder, shift, flipflop | CR:21-28, 61-67, 767-769 | conforms | core/circuit-templates.js (CIRCUIT_TEMPLATES, node run); server/mcp-new-source.js:133 |
| "its HDL file is generated from it"; Design pane badges `[VHDL-93]`/`[Verilog]` last | CR:30, 34 | spec outdated | core/bench-hdl.js:2-19; web/js/design-comp.js:36 (none on the bench, #8219) |
| Mirror: a board, shield, breadboard, instrument never mirrored | CR:44-49 | conforms | core/circuit-parts.js:222 mirrorable |
| Paste 2 steps right and down, new ids | CR:50-52 | conforms | core/circuit-edit.js:164 |
| The editor's toolbar order (select, wire, rotate, delete, Templates…, zoom, Keep, Show inside, Check, Try it, ☰, ⋮) | CR:185 | partly | web/js/circuit-toolbar.js:36-52 (Components button, Mirror buttons not listed) |
| Status line: "2 IC(s) · 2 switch(es) · 2 LED(s) · 15 wire(s)"; "t = 24 ns" | CR:192-193 | spec outdated | core/circuit.js:127-130 ("IC(s) · input(s) · display(s) · wire(s)"); web/js/circuit-editor.js:181 |
| Show inside: CROSSING_ICS, board chips by family files (42 FPGA boards), MCU_CHIP's 14 boards | CR:68-170 | conforms | core/circuit-inside-cross.js:12; core/board-chip-wiring.js:26 (42 keys, every fpga-* board has one); core/board-chip-mcu.js:140 |
| check_drawing `inside` lines / `Signals at …` | CR:127-130, 168-170, 373-374 | conforms | core/board-chip-wiring.js:93; core/board-chip-mcu.js:367; core/bench-signals.js:57 |
| Wire colours: red to VCC, black to GND, blue otherwise | CR:518-520 | conforms | core/circuit.js:66 (default blue); core/circuit-parts.js:144 |
| Breadboards: half 30 columns, 400 holes; full 63, 830; full's rails split | CR:205 | partly | core/circuit-parts.js:50-56, 88-89 (holes modelled: 420 and 882, a rail hole on every column) |
| Library ICs: every IC number of the tables is a part, and every IC part is in the tables | CR:226-238 | conforms | node diff of PART_ORDER kind 'ic' (178) vs the doc's numbers: no difference either way |
| Drawn-only ICs (74299, 74323, 74322, 74385, 74398, 74399, 74469, 74CBT3861, 4056, 74249) not library parts | CR:233-236 | conforms | none of them in PARTS (KiCad catalogue only) |
| Boards row: Uno, Nano, ESP32 DevKitC, Explorer 16/32, Basys2, Nexys2 | CR:207 | spec outdated | core/circuit-parts.js:139 (69 board parts, terminal and mqtt-broker nodes too) |
| Chips row: FPGAs' packages + ATmega328P, RP2040, MSP430G2553 | CR:208 | conforms | core/mcu-chip-index.js:8 |
| Clock source 0.1 to 50 Hz | CR:211, 542 | conforms | core/circuit-parts.js:146 CLOCK_HZ |
| Gate delays (7400 10 ns … 4070 140 ns) | CR:294-296 | conforms | PARTS[t].tpd (node: all 23 values match) |
| 7483 VCC pin 5, GND pin 12 | CR:277-278 | conforms | PARTS['7483'].pins |
| Sensors' constants: OLED 0x3C, LM75 0x48 / −55..125 °C, PIR hold 3–300 s, blind 2.5 s, stepper 4096 / 1 ms | CR:215-224 | conforms | core/circuit-oled.js:15; core/circuit-lm75.js:20-22; core/circuit-pir.js:9; core/circuit-stepper.js:17 |
| Project modules: a part each; inout refused; C/C++ left out; bench not a module (#7780) | CR:301-337 | conforms | core/circuit-modules.js:76-91, 110-126 |
| Bench drawings run by their own engine, refused when they cannot (#8219) | CR:311-327 | conforms | core/circuit-live-model.js:343-366 |
| A circuit cannot hold itself / its own module | CR:330-332 | conforms | core/circuit-check.js:76-78 |
| Implement in: drawings any device, hand-written HDL an FPGA only; MCP implement_in | CR:341-349 | conforms | core/implement-in.js:7-18; server/mcp-circuit.js:507 |
| Chips (and boards) on the bench and its circuits, not a device's circuit (#7716) | CR:366 | conforms | core/mode-parts.js:25-49; web/js/circuit-parts-panel.js:358 (#7720's finding fixed) |
| circuit_parts lists/finds the `chip:` parts (#7730) | CR:374-376 | conforms | server/mcp-circuit.js:304, 324 (#7720's finding fixed) |
| KiCad's own libraries: "61 and 7 of their parts behave as Silinx's ICs" | CR:441 | spec outdated | core/kicad-catalogue-data.js (220 of 74xx, 29 of 4xxx behave as ICs) |
| KiCad catalogue: 297 DIPs, 249 behave as ICs | CR:454-455 | conforms | node count of CATALOGUE (297 / 249) |
| Export ICs as KiCad Symbols: "all 48" | CR:490 | spec outdated | core/kicad-export.js:17 EXPORTED_ICS (178); web/js/circuit-kicad-export.js:28 |
| Silinx's library in KiCad: "every part of the library with pins (all but the breadboards)" | CR:501 | spec outdated | core/kicad-export.js:109 EXPORTED_PARTS (192: boards, nodes, shield, LCD, OLED, sensors, servo, keypad, encoder, buzzer, stepper, SD, analog, meters left out) |
| Analog boundary: 74LS 3.4 V/70 Ω/30 Ω, 4000 400 Ω, 25 Ω, 10 kΩ, 0.05 Ω; thresholds; Schmitt 1.6/0.8; LED Vf | CR:571-580 | conforms | core/circuit-analog-parts.js:69-95 |
| Oscilloscope: 10 mV–5 V/div, position 0–8 by 0.5 (default 2), level −20..20 V, AUTO/NORMAL/SINGLE | CR:602-608 | conforms | core/scope.js:12, 150-152; core/circuit-scope.js:16-42 |
| edit_circuit's set: ohms, farads, pos, lux, temp, scope's 11 settings, generator's hz/vhigh/vlow/duty/wave, generics | CR:589, 625, 644, 328 | conforms | server/mcp-circuit.js:264 |
| ngspice: eecircuit-engine 1.9.0, ~11 MB, ~/.silinx/ngspice, local server | CR:659-662 | conforms | server/ngspice.js:18-35 |
| Checks: shorts, unpowered, floating inputs, open collector, LEDs, joins nothing, labels | CR:669-682 | conforms | core/circuit-check.js:120-243 |
| Oscillation after 1 µs | CR:551-552 | conforms | core/circuit-sim.js:22, 318 |
| Generated HDL: `<circuit>_sn74ls00` entities, digital/model architectures, translate_off fence, `` `ifdef SILINX_SIM_<NAME> `` | CR:692, 718-736 | conforms | core/circuit-hdl.js:62-67 (generateCircuit run on breadboard-circuit's bench: bench_sn74ls194 …, `ifdef SILINX_SIM_BENCH) |
| "It is regenerated as every drawing's (on save, after an edit through the MCP)"; read_file/write_file "the HDL regenerated after a write" | CR:703, 791 | spec outdated | core/drawing-sync.js:84, 375 (a bench drawing: none, #8219); only a Library circuit (core/library-moves.js:87) or a pre-#8042 FPGA one has a file |
| Waveforms: Simulate of a test bench of the circuit (Test Bench Wizard), in SSim | CR:555-558 | spec outdated | core/bench-hdl.js:21-23 benchTestBenchRefusal (#8219 D2: a bench drawing has no HDL test bench) |
| A circuit never an FPGA source: guard on every path, warning on open | CR:708-716 | conforms | core/source-guard.js:77-95, 152; core/implement-in-apply.js:38 |
| MCP section: tools new_source, part_info, circuit_parts, part_libraries, export_part, import_part, edit_circuit, check_drawing, try_it, read_file, write_file | CR:767-791 | partly | all exist (server/mcp-new-source.js, mcp-part-info.js, mcp-circuit.js, mcp-kicad.js, mcp-check.js, mcp-try-it.js, mcp-projects.js); edit_circuit's `cable`, `interface`, `template`, `reconnect`, `reshape` and `implement_in`, `related_view` not in the list (server/mcp-circuit.js:112) |
| File format: fields format, version, name, lang, parts (id, type, x, y, rot, mirror, label, on, color), wires, generatedFile | CR:795-818 | partly | core/circuit.js:25-86 (also writes standard, wireStyle, description, spiHz, system, module, cables, generics, sensed values, analog values, scope settings, hz, hold/retrigger, node props; the example's `generatedFile` is no bench circuit's) |
| "Silinx's drawing merge does not take it yet (phase 4): git merges it … line by line" | CR:817-818, 833 | spec outdated | core/drawing-merge.js:1-12 DRAWING_RE includes `circ` (#4203, closed) |
| Port-less circuit with devices only in its sub-circuits offered as a part | (none) | in flight (#7772) | core/circuit-modules.js:80 |

### 1.5 The interface's rules (UI-GUIDELINES.md) in every editor and viewer

The editors against the seven rules (✓ conforms, ~ partly, ✗ diverges, – not applicable):

| Editor / viewer | 1 no bar above toolbar | 2 read-only notice right | 3 no Undo/Redo/Print | 4 side panel fold + ☰ | 5 messages → console | 6 no hint, one status line last | 7 board faithful |
|---|---|---|---|---|---|---|---|
| Schematic (+ RTL / Technology, generated views) | ✓ | ✓ | ✓ | ✓ | ✓ | ~ (read-only tip, sheet "Tip:", bus box note) | – |
| Symbol Editor | ✓ | ✓ | ✓ | ✓ | ✓ | ~ (how-to hint at status left) | – |
| Part editor, FSM, ASM, Petri net, Register map | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | – |
| Truth table / K-map | ✓ | ✓ | ✓ | – (divider ✓) | ✓ | ✓ | – |
| Circuit / bench (+ Try it) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ~ (maker logos) |
| Text editor, read-only text views (C model, C HDL, translation, version, commit, diffs) | ✓ | ✓ | ✓ | – | ✓ | ✓ | – |
| Waveform viewer (SSim) | ✓ (title hidden by CSS) | – | ✓ | – (Simulation tab) | ✗ | ✗ (own line, messages) | – |
| FPGA View, I/O Pin Planning, Timing Paths | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ (Board view) |
| Find in Project, Merge, Coverage, Lab, Exercise, Grade results, Bench simulation | ✓ | ✓ | ✓ | ✓ / – | ✓ | ✓ | – |
| Design Summary | ~ (h2 title) | – | ✓ | – | ✓ | ✗ (no status line, Tip line) | – |
| iMPACT | ✗ (h2 title) | – | ✓ | – | ✗ (⚠ inline) | ✗ (no status line) | – |

| Item (the stated behaviour, short) | Source (doc:line) | Status | Where (code path:line) |
|---|---|---|---|
| No title / path / file label inside a document; read-only views' toolbar the notice alone | docs/UI-GUIDELINES.md:10-12 | partly | web/js/impact.js:250, web/js/summary.js:42 (others conform: web/js/c-model.js:27, web/js/drawing-diff-view.js:90) |
| No bar above the toolbar (title, notice, second toolbar) | docs/UI-GUIDELINES.md:15-16 | conforms | web/js/isim.js:246 title hidden by web/css/tasks.css:119; lab/exercise/coverage toolbars first: web/js/lab-view.js:148, web/js/coverage-view.js:33 |
| Read-only notice / "Not in sync" at the toolbar's right end, before ⋮ | docs/UI-GUIDELINES.md:52-55, 332-336 | conforms | web/css/app.css:503 (margin-left:auto); web/js/regmap-editor.js:66; web/js/fpgaview.js:179; web/js/tt-readonly.js:13 |
| No Undo / Redo / Print in a document's toolbar | docs/UI-GUIDELINES.md:65-66 | conforms | no such button in any document toolbar (grep); main toolbar's: web/js/menus.js:253-256; ink pad's Undo is a dialog's (web/js/ink-pad.js:12) |
| Find in Project: Replace All is a project-history step, toast's Undo | docs/UI-GUIDELINES.md:66-69 | conforms | web/js/find-project.js:106 |
| Symbol Editor starts "Edit Symbol:" plain text, Exit button | docs/UI-GUIDELINES.md:56-60 | conforms | web/js/symbol-editor.js:50-52 |
| Main toolbar's project buttons and order, Print after; Toolchain Settings gear only in the application | docs/UI-GUIDELINES.md:61-64, 475-479 | conforms | web/js/menus.js:246-253, 272 |
| A drawing's encoding/look is a ⋮ menu choice, never a toolbar select | docs/UI-GUIDELINES.md:48-51 | conforms | selects in toolbars only for tools (SSim Run For unit web/js/isim-toolbar.js:30); register map's bus in Properties web/js/regmap-editor.js:54-55 |
| No hint line under the document (Schematic's tool tip at the status line's left the exception) | docs/UI-GUIDELINES.md:84-86 | partly | web/js/symbol-editor.js:24,109; web/js/sch-props.js:156; web/js/sch-live-inputs.js:89 |
| Every editor and viewer has one status line, its last line, `statusLine()` | docs/UI-GUIDELINES.md:263-264 | partly | 20 documents use web/js/status-line.js; none in web/js/summary.js, web/js/impact.js; SSim its own web/js/isim.js:276 |
| Status line never says errors, warnings, information or the read-only notice | docs/UI-GUIDELINES.md:284-286 | diverges | web/js/isim-status.js:26,45,54; web/js/isim-run.js:50,87-88; web/js/isim-debug.js:82; web/js/sch-render.js:199 |
| Status line contents per editor (counts, encoding, Ln/Col, I/Os, FPGA selection, time) | docs/UI-GUIDELINES.md:278-283 | conforms | web/js/sch-render.js:201, web/js/fsm-history.js:53, web/js/petri-draw.js:83, web/js/editor.js:294, web/js/pinplanner.js:185, web/js/fpgaview.js:341, web/js/circuit-editor.js:181 |
| Side panel foldable (`mountSideFold`), resizable 160–720 px, canvas 200 px | docs/UI-GUIDELINES.md:301-307 | conforms | web/js/side-fold.js:14, web/js/side-resize.js:15; used by ASM, FSM, Petri, circuit (Parts + Properties), part, symbol, regmap, FPGA View, pin planner, timing paths, lab, exercise |
| Narrow screen: panel over the canvas behind `☰ <name>` in the toolbar | docs/UI-GUIDELINES.md:311-314 | conforms | web/js/narrow.js:43-55; every `mountSideFold` user also calls `panelToggle` (same file list); schematic web/js/sch-toolbar.js |
| Sections of a side panel never fold; nothing selected says nothing | docs/UI-GUIDELINES.md:308-310 | partly | web/js/sch-props.js:156 ("Tip: drag symbols…" in the sheet's Properties) |
| Every message to the console; no `alert()`, no box over the canvas | docs/UI-GUIDELINES.md:385-392 | partly | no `alert(`; editors' `flash` → onMessage (web/js/sch-ui.js:13, web/js/fsm-editor.js:255, web/js/asm-editor.js:354, web/js/petri-editor.js:103); exceptions SSim (web/js/isim-status.js:45,54, web/js/isim-run.js:87) and iMPACT (web/js/impact.js:213) |
| Try it's error: state in the panel, its text in the console | docs/UI-GUIDELINES.md:385-392 | conforms | web/js/sch-live.js:241-245 |
| A toast only says an action was done (with its Undo) | docs/UI-GUIDELINES.md:410 | conforms | 29 `toast(` calls all success notes (grep); messageSink → console web/js/app.js:311 |
| A dialog says what is wrong with its fields beside them | docs/UI-GUIDELINES.md:402 | conforms | web/js/bench-emulate-ui.js:24, web/js/capture-ui.js:95,104, web/js/isim-dialogs.js:34 |
| Try it: no hint line in its panel | docs/UI-GUIDELINES.md:109-111 | partly | web/js/sch-live-inputs.js:89 (the bus editor box on the canvas: "Hex 0x1F, binary 0b101…") |
| A movable divider is ui.js `splitter` (mouse/finger, ← →, width remembered) | docs/UI-GUIDELINES.md:322-324 | partly | truth table conforms web/js/tt-divider.js; SSim names/values divider its own drag web/js/isim-input.js:155-161 |
| Read-only view: tools hidden, Copy stays, notice in toolbar | docs/UI-GUIDELINES.md:337-344 | conforms | web/js/tt-readonly.js:9-14; covered by test/ui/readonly-notice.test.js, test/ui/clipboard-readonly*.test.js |
| Phone: an editor read only, "Read-only on a phone" at its toolbar's right | docs/UI-GUIDELINES.md:461-463 | conforms | web/js/phone-readonly.js:12-17; used by web/js/drawings.js:68, web/js/app.js:588, web/js/drawings-regs.js, web/js/part-doc.js, web/js/symbol-doc.js, web/js/pinplanner.js |
| Design Summary tip points at no gear in the browser edition | docs/UI-GUIDELINES.md:478-479 | conforms | web/js/summary.js:138 (api.standalone branch) |
| Design Summary tip names the panel processes run from | docs/UI-GUIDELINES.md:227-235 | diverges | web/js/summary.js:136-141 ("the Processes panel"; it is the Implementation tab since #8388) |
| Design pane tags are commands, in capitals, set apart from badges | docs/UI-GUIDELINES.md:358-361 | spec outdated | web/js/design.js:405-406,421 (Library and Virtual tags are notes, no command; docs/PROJECT.md:333 has Library) |
| `[Add Source]` on project/device/Library rows; `[I/O Pins]` on a device's top only | docs/UI-GUIDELINES.md:360-361 | conforms | web/js/design-constraints.js:12, web/js/design.js:166 |
| Board: our own drawing, no maker's logo | docs/UI-GUIDELINES.md:421-422 | partly | web/js/emulator-arty-a7.js:65; web/js/emulator-cmod-a7.js:52; borderline web/js/emulator-arduino.js:52, web/js/emulator-machxo3-sk.js:49 |
| Board: every part where it is (LED counts etc.) | docs/UI-GUIDELINES.md:418-419 | conforms | Tang Nano 20K drawing has its 6 LEDs (web/js/emulator-tangnano20k.js:20,42); the board model's 2: tracked: #8770 |
| Every board has its drawing | docs/UI-GUIDELINES.md:444-446 | conforms | web/js/circuit-draw-board.js:48-100; test/registries-agree.test.js 5/5 pass |
| Start tab only with no project; Start page project commands | docs/UI-GUIDELINES.md:161-166, 198-199 | in flight (#8918, PR 8920) | — |
| No Emulate; Try it the only way to run on a board | docs/UI-GUIDELINES.md:143-157 | conforms | toolbar Try it web/js/menus.js:269; open issue #6541 still titled with Emulate (see follow-ups) |
| A tool section sits under its heading (spec structure) | docs/UI-GUIDELINES.md:266-277, 403-409 | spec outdated | — (text placement, see below) |

### 1.6 MCP parity, the examples' targets, Portuguese

| Item (the stated behaviour, short) | Source (doc:line) | Status | Where (code path:line) |
|---|---|---|---|
| [MCP] The menu bar's every item has its tool(s) or a reason, walked by a UI test | CLAUDE.md:86-90 (#2674, #4751) | conforms | `core/mcp-parity.js:31-159`, `test/mcp-parity.test.js:14-26`, `test/ui/mcp-parity.test.js` |
| [MCP] The Design pane's row menus, the bench parts' menus and a device's Properties fields: tools or reason, walked | CLAUDE.md:86 (#7729) | conforms | `core/mcp-parity-context.js`, `test/mcp-parity-context.test.js:17-41`, `test/ui/mcp-parity-context.test.js:39,63,81` |
| [MCP] Editors' toolbars and ⋮ menus, Processes trees, Parts panel, Files menus walked (#8616 not regressed; no `missing` entry left) | CLAUDE.md:86 (#8616) | conforms | `core/mcp-parity-surfaces.js:1-7`, `test/mcp-parity-surfaces.test.js:46` |
| [MCP] The parity guard reaches every surface of the interface | CLAUDE.md:86-90 | partly | not walked: the canvas context menus (`web/js/sch-context.js:38`, `web/js/tt-col-menu.js:35`, `web/js/isim-objects.js:58`, `web/js/isim-rows.js:181`, `web/js/pinplanner.js:180`, `web/js/circuit-cables-ui.js:75`), the register map, Symbol Editor, I/O Pin Planning and FPGA View toolbars (`web/js/regmap-editor.js:59-62`, `web/js/symbol-editor.js:47`), dialogs' buttons, the console's actions, drag and drop, the Collaboration tab |
| [MCP] Schematic right-click: Symbol Info…, Push into, Edit Symbol, Update Symbol | #2674 | conforms | `web/js/sch-context.js:21-36`; `symbol_info`, `symbol_composition`, `edit_symbol`, `update_symbols` (`server/mcp-symbol.js:99-102`: the same `updateModuleSymbols` / `symbolUpdateNote` as `web/js/sch-modsym.js:13-17`) |
| [MCP] SSim's Objects / wave rows menus: Add to Wave Window, Force Constant / Clock, Remove Force, dividers, groups, radix | #2674 | conforms | `web/js/isim-objects.js:58-65`, `web/js/isim-rows.js:181-195`; `simulate` `forces`, `save_wave_config` `rows` (dividers, groups, radix) |
| [MCP] The console's quick fixes ("Fix: …", Ctrl+.) | #2674, #179 | not implemented | `web/js/console.js:426-441`, `web/js/editor-fixes.js:43`, `core/quickfix.js:1-8`; no server module imports `core/quickfix.js` |
| [MCP] The register map's Header button (the header written into the microcontroller's folder or ps/) | #2674 ("Logic the tool needs that lives in web/js moves to core/") | partly | `web/js/regmap-editor.js:62`, `web/js/drawings-regs.js:23-30,74-81` vs `server/mcp-views.js:53-61` (`related_view` `header`: text and `<name>.h` only, written nowhere) |
| [MCP] Drag a module's row onto the bench / a device / the Library | #2674 (#7603, #8047) | conforms | `web/js/design-modules.js:101-125` → `core/module-drop.js:1-6` (addPart, edit_circuit's), `move_module`, `copy_module` |
| [MCP] Files page's folder menu (Rename Folder…, Delete Folder…) | #2674 | conforms | `web/js/files-page.js:49-50`; `rename_file`, `delete_file` take a folder |
| [MCP] Git: Resolve Conflicts dialog, clone onto an existing project (Open and Pull / Replace / Keep Both) | #2674 (#3197, #4618) | conforms | `web/js/git-resolve-dialog.js:10-35` ↔ `server/mcp-git.js:57-59,150-155` (`resolve`, `checkChoices`); `web/js/git-clone-exists.js:1-5` ↔ `server/mcp-git.js:16` (`if_exists`, same `core/git-clone-exists.js` texts) |
| [MCP] Identify (which board is which), Show Sign, This One | #2674 (#8232) | conforms | `web/js/board-identify-ui.js:1-10` ↔ `server/mcp-board.js:40-55` (`server/board-identify.js`, same functions) |
| [MCP] A shared project's presence menu: a follower's role Viewer / Editor | #2674 (#4849) | conforms | `web/js/collab-presence.js:72-79` ↔ `share_project` `promote` / `demote` |
| [MCP] The board emulator's controls, its Watch and scope | #2674 | conforms | `try_it` `controls`, `watch`, `scopes`; `set_process_properties` `emulator` (`server/mcp-emulator-view.js:1-4`) |
| [MCP] Start page, keyboard shortcuts, Settings | #2674 | conforms | the Start page's New / Open Project and recent list are File menu entries (`web/js/project.js:314`, `core/mcp-parity.js` File >); shortcuts run menu commands (Help > Keyboard Shortcuts: view) |
| [MCP] Set as Top Module: same checks | #2674 | conforms | `web/js/project-top-ui.js:40-57` and `server/mcp-projects.js:414-422`: both `topRefusal`, `projectTopConstraints` |
| [MCP] Only the view stays out; trusting a project the user's (#2830) | CLAUDE.md:89 | spec outdated | `core/mcp-parity.js:13-24`: seven exception reasons (toolchain, identity, feedback, updates, github, history, storage) used by 16 menu items |
| [MCP] The MCP guide lists what is the user's only | docs/user/en/ai-mcp.md:7-12 | partly | lists Trust Project, Toolchain Settings, Undo / Redo; not GitHub sign-in, Tell Us Who You Are, Report a Bug… / feedback, Check for Updates, Browser Storage (`core/mcp-parity.js:16-23`) |
| [MCP] Earlier audit #7720: `new_source` takes its place's device's language | #2674, #7710 | conforms (fixed) | `server/mcp-new-source.js:157-162` |
| [MCP] Earlier audit #7720: `circuit_parts` lists the chips | #2674, #7662 | conforms (fixed) | `server/mcp-circuit.js:304-309` |
| [MCP] Earlier audit #7720: the MCP instructions name change_device, rename_signal, set_device_languages | #2674 | conforms (fixed) | `server/mcp.js:82` |
| [Examples] CLAUDE.md's twelve examples, in its order, are `EXAMPLE_ORDER` and the tests' `EXAMPLES` | CLAUDE.md:33-35 | conforms | `core/examples.js:7`, `test/examples-lib.mjs:14` |
| [Examples] Every folder of examples/ is listed (FPGA, System, processor, circuit) and none listed is missing | CLAUDE.md:33-35 | conforms | `core/examples.js:7,10,22-37` (node check: 0 unlisted, 0 missing); `uart-two-fpga` is a System example (`core/examples.js:10`) |
| [Examples] CLAUDE.md's target lists exist and each is iterated by a test | CLAUDE.md:35-42 | conforms | `test/examples-lib.mjs:19-100`; every list read by ≥1 test file (`test/examples-boards-lib.mjs:62` for ICE40) |
| [Examples] Every board the Silinx toolchain builds is on a target list | CLAUDE.md:35 | partly | `core/boards.js:172` `s3e-starter` (XC3S500E-FG320, `openStatus` available, its graph shipped) is on no list and no example builds on it |
| [Examples] Every variant the Silinx toolchain builds is a target | CLAUDE.md:35 | partly | `test/examples-lib.mjs:52,72`: ULX3S 12F / 25F / 45F and the MachXO3L Starter Kit's `l` variant (`toolchainsFor` → silinx, `openStatus` available for lfe5u-12f) never built |
| [Examples] The Cmod A7-15T is AMD Vivado's alone | docs/user/en/boards.md:25 | diverges | `core/family-profile.js:36` (`^xc7a\d+t$`) makes `toolchainsFor` offer `['vivado','silinx']` for XC7A15T; `openStatus` then refuses ("no 7-series bit database for the xc7a15tcpg236-1") |
| [i18n] Every label of the interface has a Portuguese translation; the test checks it | CLAUDE.md:83-84 | partly | `test/web-i18n.test.js:103-117`: web/js only, single-quoted literals of 13 forms; not scanned: `text: '…'`, `'aria-label'`, HTML `title="…"`, template literals, core/ and server/ texts |
| [i18n] The unscanned literal forms (text:, aria-label, .title =, HTML title / placeholder) | UI-GUIDELINES.md:480 | conforms | scan of web/js: 57 `text:`, 24 `aria-label`, 9 title, 1 placeholder: all translated (but `Virtual`, the same word in Portuguese, `web/js/design.js:406`) |
| [i18n] Template-literal messages of web/js (flash, uiLog, appLog, message, title) | UI-GUIDELINES.md:480 | partly | sampled 14 with real values: 12 translated; `web/js/sch-check.js:18` "HDL generation failed: …" not |
| [i18n] core/ messages shown in the interface (project name, ISE-only device, reserved words, rename errors) | UI-GUIDELINES.md:480 | conforms | `core/project-name.js`, `core/family-profile.js:127`, `core/schname.js:27-36`: all translated |
| [i18n] server/ reasons shown in the console's error lines | UI-GUIDELINES.md:480 | partly | the line's frame translated, its reason English: `server/board-identify-mcu.js:57`, `server/bench-program.js:76`, `server/projects.js:217`, `server/board-identify.js:107` |

---

## 2. Details of the items that do not conform

### 2.1 The project model (PROJECT.md, CLAUDE.md's Design pane and generated files)

**Bench drawing in a new single-FPGA project gets an HDL file (diverges, bug).** PROJECT.md:363 says a bench drawing
"has no HDL file, none made nor kept, by New Source". PROJECT.md:251 also says the project row's Add Source and
`new_source` node `bench` write the bench's own modules into `src/`. But PROJECT.md:114-116 (#8769) makes a format-4+
project's root `src/` files "its FPGA's" while the FPGA's folder is still empty. `core/bench-devices.js:79-82` does that
(`benchPlaceOf`), and `core/bench-hdl.js:18` `isBenchDrawing` relies on it. Run: `new_project board basys2`, then
`new_source type fsm name m node bench` → "Created … 'src/m.fsm.json'. ⏎ src/m.vhd generated from src/m.fsm.json". `src/m.vhd`
is listed `(vhdl, design)`, and `new_source test_bench module m` writes `basys2/sim/tb_m.vhd`. Once the FPGA's folder
holds that file, `benchPlaceOf('src/m.fsm.json')` returns `bench`, yet `src/m.vhd` stays in the project as a design source:
a bench drawing with an HDL file and an HDL test bench, which #8219 forbids. The bench-HDL migration only runs on a project of
before, so nothing removes the file. The interface's Add Source shares `benchPlaceOf`, so it very likely does the same (not run here).

**Library row: no target-language badge (partly).** `web/js/design.js:157-159` drops the HDL badge of every row in the
Library's row (`inLib`), so its drawings show no `[VHDL-93]`/`[Verilog]`. But a Library drawing has a generated file in
the project's language (run: `lib/l_fsm.v generated from lib/l_fsm.fsm.json`). PROJECT.md:331-333 and CLAUDE.md:91 cover a
device's and the bench's drawings, not the Library's: what language a Library drawing's file uses and why its row has no
badge are not written down. This touches #7837, which is in flight.

**Device folder default naming (spec outdated).** PROJECT.md:93 says "its board's id by default: `basys2`, a second Basys2
`basys2_2`", and :246 says "a default name skips them (`basys2`, `basys2_2`)". Run: on a Circuit project, the first Basys2
placed is labelled `basys2` and the second `fpga`. That matches PROJECT.md:610 ("the next ones as a bench's devices (`fpga`,
`fpga2`)"). `basys2_2` only appears when the root already holds a `basys2` folder (PROJECT.md:588).

**One guard, one set of words (partly).** PROJECT.md:101 says `new_source` and `import_source` refuse "with the same words",
and :233 says "the interface's words the MCP's", quoting `pic/blk.sch.json: a schematic is not a source of a PIC24: it takes
.c, .h, …`. Run on an Explorer 16/32 project:
- `new_source type schematic` and `write_file pic/blk.sch.json` both answer "pic/blk.sch.json: A schematic is hardware: it
  cannot run on a CPU. Draw the module as …" (`core/drawing-code.js:41-47`), not the guard's text (`core/source-guard.js:72`);
- `new_source type module` answers "Module (HDL): not a source of a PIC24" (`core/source-types.js:121`), with no "it takes …".

The refusal itself conforms; only the wording differs from the quoted guard message (Import Files and the moves use that message).

**"With none chosen, the project begins with an empty bench" (diverges).** PROJECT.md:592. The MCP's `new_project` with
neither `start` nor `board` puts the default chip on the bench (run: part `chip:xc3s250e-cp132`, label `xc3s250e`, and new
sources go to `xc3s250e/`; message "Empty project 'e' made: no board (xc3s250ecp132-4)"; `server/mcp-projects.js:387`; the
tool's description says "default: the Basys2-250's device, no board"). The interface's Start with always has a card chosen,
Single device by default (`web/js/project-start-step.js:32`). PROJECT.md:541 says the opposite of :592 ("with neither, one
FPGA's, the default"). Either way, the sentence at :592 matches neither the interface nor the MCP.

**`list_projects`' devices line (diverges).** PROJECT.md:563 shows `on its bench uno, fpga`, the devices' names. The code
prints the bench parts' ids: `on its bench A1, F1` (`server/mcp-projects.js:289`, `d.id` from `core/bench-shape.js:30`).
`project_info` names the same devices `uno`, `fpga`, and a test pins the ids (`test/mcp-project-shapes.test.js:32`). The
device's name (its label, its folder) is what the rest of the MCP uses (`device`, `node`); the id is not.

**Program's refusal (spec outdated).** PROJECT.md:580-585 names `program_board` "with no `node`" and the refusal
`node: which device to program: …`. Since #7926 the parameter is `device`, with `node` kept one release, and the refusal
reads `device: which device to program: uno, fpga (or * every one, Program All)` (`server/mcp-board.js:122-127,164`).

**Kind of project named by the MCP (in flight, #7200; noted because the spec states it as current).** PROJECT.md:50-52 and
:596-597 say nothing "says a kind of project (no … 'a multi-device project')". The MCP still does:
- `project_info`'s first line: "u: a single device project on the Arduino Uno (ATmega328P)", and "u: a multi-device project,
  test bench (none)" (`server/mcp-projects.js:481`);
- `new_project` on a processor board: "Single device project 'u' made for the Arduino Uno…";
- `set_design_properties`: "is a multi-device project" and "is a circuit" (`server/mcp-settings.js:197,205`);
- `set_top`: `core/bench-top.js:22,130`;
- `run_process`'s result: `top: 'System'` (`server/mcp-processes.js:138`).

### 2.2 SPECIFICATION.md, the general model to the verification (lines 1–2099)

**"A device is a folder … the bench in `bench/`" (921), spec outdated.** A project's bench is at its root (`BENCH_PATH = 'bench.circ.json'`, core/bench-doc.js:324), as SPECIFICATION.md:19 says. Only the examples keep `bench/bench.circ.json`, and it is moved to the root when the project opens (docs/PROJECT.md:256; core/design-link.js:232 reads both).

**Every example device saved and restored (156), partly.** Line 150 allows "a refusal", but line 156 says every device of the bench examples is restored. The ESP32's and the micro:bit's kinds refuse (core/bench-kinds.js:48, 52), and so does a Zynq PS. The test (test/system-kinds-examples.test.js:80) expects those refusals. The contract's "the state saved and restored … grading needs it" (136) does not hold for these devices either.

**The device-kinds table (103–113), spec outdated.** It says the PIC24's engine is "LabWired's or Silinx's own: being evaluated, #5480". #5480 is closed, and the engine is silinx-pic24 (core/bench-sim-pic24.js, `mcu:pic24`). The table also has no rows for the micro:bit (`mcu:nrf52`), the STM32s or the MSP430s, which core/bench-kinds.js:96–168 registers.

**5 V check "on every port" (130, 868), partly.** core/bench-check.js:430–435 warns only when a cable's 5 V output drives an FPGA's or an MCU's input. The bench circuit's own wires and other device kinds are not checked. Tracked: #5498.

**MicroPython programming (183, 496), not implemented.** The spec says "mpremote over Web Serial for … the ESP32 and the Pico", and that a Pico 2 is programmed by Program Node over its raw REPL. In the code, a MicroPython node's programmer is `repl` (web/js/bench-implement-tree.js:54). Its Program Node is disabled and refused with "a MicroPython node is not programmed by Silinx yet: copy its .py files with mpremote" (core/bench-program.js:23; web/js/bench-implement-tree.js:75). No REPL programmer exists in core/, server/ or web/js/. A CircuitPython Pico and a micro:bit are programmed (server/bench-program.js:110, 125). The PIC24's PICkit is refused the same way (core/bench-program.js:22), which #8492 tracks.

**MicroPython on an Arduino's board (315–317), spec outdated.** The text says "until the ESP32's and the Pico's devices (#5495, #5494)", but both devices are built (core/bench-doc.js:102, 120).

**ESP32 in the browser edition (438), spec outdated.** Line 438 says the browser edition "comes later". Lines 405–410 say it works, and it does: scripts/build-standalone.mjs:265 embeds `SILINX_ESP32_WORKER_SRC`.

**ESP32 one-line `while` loop (437–438), spec outdated.** f14e3e7ba fixed #5751: each check of a `while` loop's condition now takes a line's time. The "Not modelled" bullet still lists the bug.

**ESP32 network (1417, 436–437, 787), diverges.** The engines table lists "a simulated `network`" in the ESP32's `machine`. Line 437 implies Wi-Fi works "through the bench's network cables". The ESP32 board has no `network` flag (core/bench-doc.js:120), so it gets no MQTT interface (core/bench-doc.js:352). core/micropython-net.js is loaded only by the RP2040 and RP2350 engines. Line 787 ("will use the same modules") is the accurate one.

**JSPI support (416 vs 1417), contradiction.** Line 416 says Chrome, Edge, Firefox and Safari all have JSPI. The engines table says "The browser build needs JSPI (…; not Safari)". With the Worker fallback (core/bench-sim-esp32.js:72–74), the browser build does not need JSPI at all.

**micro:bit's "The emulator has, under the board" (604–605), spec outdated.** The old view is gone (#8372 phase 6, line 45). These controls are now in the Try it panel's box (lines 28–32), and the sentence was not updated.

**MCP `simulate` with `controls` (641, 715), diverges.** `simulate` takes no `controls`: server/mcp-hdl.js:234–253 has `additionalProperties: false` and no such property. Line 1374 says controls are `try_it`'s (#7785). A user who follows the STM32 or MSP430 text gets a schema error.

**Pico W's "rp2040js gives it no file system" (777), spec outdated.** Since #6098, a LittleFS in RAM holds the node's files (lines 347–349, core/micropython-files.js). The modules may still go into `sys.modules`, but the reason the spec gives is wrong.

**PIC24 open questions (804–808, 840–845), spec outdated and stacked.** "Which emulator, an open question" and "for next semester the official XC16 … stays the plan" contradict lines 812–814 and 822. Those say Silinx's XC16 in WebAssembly is the default and silinx-pic24's `Pic24Node` is the engine.

**Device lists (883–885, 955), spec outdated.** The bench's devices list leaves out the micro:bit, the Nucleo and Blue Pill, both MSP430 LaunchPads, the ESP32-C3 and -S3, and the Pico 2 W. The "Holds" table's Microcontroller row still says "later a C / Arduino sketch compiled on the server", but the Arduino, PIC24, STM32 and MSP430 builds exist (core/bench-plan.js:164–182).

**Try it in process trees (22–24, 1180 vs 1248, 1336), partly.** Lines 22–24 and 1180 say no process tree has a Try it row since #8444. Line 1248 says a device's Design-pane row "has Try it among its processes", and line 1336 lists "**Try it** and **Simulate Node**" under each device in the Simulation tab. The code matches line 1336: web/js/bench-simulate-ui.js:60 adds a `Try it` process per device of a multi-device bench. The maintainer needs to decide which is right. Then either the row goes, or lines 22–24 and 1180 get narrowed.

**The stimulus file's `"device"` key (1360–1361), diverges.** The spec gives `controls: [{ "device", "control", … }]` and `expect: [{ "device", "pin", … }]`. The code reads `node` (core/bench-stimulus.js:7–9; core/bench-expect.js:33 `nodes.get(x?.node)`; core/bench-controls.js `c?.node`), and so do the examples' `.stim.json` files (examples/uart-arduino/uart.stim.json). A file written to the spec fails with "expect[0]: no node 'undefined' in the run". This is probably the #7200 / #7926 renaming applied to the doc but not to the format. Either the spec goes back to `node`, or the reader accepts `device` too.

**"The AVR and the Pico are … the masters of SPI and I²C cables" (1406), diverges.** The Pico has no SPI or I²C interfaces (`spis: {}, i2cs: {}`, core/bench-doc.js:102). Its fidelity note says they are omitted (core/bench-sim-rp2040.js:512), and so does the spec itself at line 355.

**A bench's FPGA scaling "not yet implemented" (1442), spec outdated.** Each FPGA device's timing is scaled: `nodeTiming` (core/bench-engines.js:22–25) is applied per device in the page (web/js/bench-open.js:59) and in the MCP (server/mcp-bench-sim.js:243). The scale is the divider chosen, or `autoTimeScale` on the event engine. Line 30 also describes "its timing's divider" in the Try it panel.

**Classes' `rand` "refused as in a module" (1669), spec outdated.** Randomization in classes is built (#8821, packages/silinx-hdl/src/sv-rand.js; test/lang-verilog-sv-rand.test.js), and a snippet run here returned a constrained `randomize()` result. The Randomization bullet (1748) describes it, so the two bullets contradict each other.

### 2.3 SPECIFICATION.md, the bench to Decided (lines 2100–3640)

**Zynq PS compile in the browser (spec outdated).** SPEC:2505 says "The browser edition has no compiler: it needs a server (clang and lld
in WebAssembly: #5904)" and SPEC:2491 "the browser edition says a server is needed". #5904 is closed; web/js/zynq-ps-ui.js:6,20
compiles with clang and lld in the page (web/js/api-local-ps.js); only Run PS Program is the local server's (zynq-ps-ui.js:23).
SPEC:2603 ("will run Silinx's own engine over WebUSB once it can compile") is outdated for the same reason.

**"Loading it over JTAG … are #4687's next parts" (spec outdated).** SPEC:2517 says that, then 2522-2603 describe the load, the
PS UART and Run PS Program as done (core/zynq-ps-load.js, server/zynq-ps-run.js). A stacked text.

**Build plan table (spec outdated).** SPEC:2613 says an Arduino sketch is "built by arduino-cli". core/bench-plan.js:219 defaults
`sketch = 'avr-gcc'` and BUILDS (243) has avr-gcc, arduino-cli, avr-asm, xc16, pic24-asm, stm32, msp430. The table lacks STM32,
MSP430, AVR and PIC24 assembly, CircuitPython (CIRCUITPY) and micro:bit rows, all in PROGRAMMERS (bench-plan.js:24).

**Program All (partly).** SPEC:2670 programs "an FPGA device's bitstream … then an Arduino's `.hex`". core/bench-program.js:46-48,
72-74 also programs an STM32 by OpenOCD over its ST-Link, an MSP430 by mspdebug/MSP430Flasher, a Pico's code.py onto CIRCUITPY and a
micro:bit onto its drive. Missing in the text, not wrong in the code.

**`program_board` with `node` (spec outdated).** SPEC:2715 and 3474 name `node`; server/mcp-board.js:23-36 takes `device` (`node`
kept one release, #7926; SPEC:2680 already says so). Also at SPEC:188, 680, 756 (outside this area).

**Board Emulator wording (partly).** SPEC:2998 says no text the app shows names the Board Emulator, the console's lines Try it's.
Retired "emulate" wording remains in user-facing text: web/js/pins-check.js:17 "Set them before you emulate the design." (the
Pins not set dialog Try it shows), web/js/bench-emu-open.js:73 "cannot emulate <path>: …", web/js/collab-follow.js:89 "emulators".

**Netlist model message (diverges).** SPEC:3000: "Until #8118, a lone FPGA's netlist models run as waves only … not on its board".
web/js/implement.js:385 logs, after a model is made, "(simulate it in the Simulation view, or emulate it on the board)", telling
the user to do what the product cannot (tracked: #8118 for the feature, not for the message).

**Two tasks (spec outdated).** SPEC:3002 "the tasks are Design and Simulate (`barTasks`)". #8545 (closed) made Simulate a side panel
tab: core/tool-descriptors.js:448-451 "Design's alone"; web/js/tasks.js:167 every button `task: 'edit'`. docs/UI-GUIDELINES.md:152,
206 already say so: the two texts contradict.

**Link inspector (diverges).** SPEC:3083 lists under the bench's Try it "A link inspector (a foldable side panel) shows each cable's
decoded traffic with its time". It exists only in the Simulate view (web/js/bench-sim-view.js:5); the bench's Try it sends the
decoders' messages to the console (web/js/bench-emu-view.js:7) and has no such panel.

**Debugger "later parts" (spec outdated).** SPEC:3142 "Later parts: MicroPython (4c), Try it's Pause into the same panels (4d)";
SPEC:3156-3219 describe both as done (#6619, #6627 closed).

**ESP32 and Pico programming (not implemented).** SPEC:3322-3323 state esptool-js for the ESP32 firmware and the Pico's UF2 then
`.py` over the raw REPL. No esptool anywhere in core/, server/, web/js/; core/bench-program.js:23 refuses a MicroPython device
("copy its .py files with mpremote"), and SPEC:2676 says so too. The table describes a plan as present.

**Web Serial browsers (diverges).** SPEC:3325 and 3458 say Chrome, Edge and Firefox; core/serial-line.js:22 tells the user "needs
Chrome or Edge". One of the two is wrong; the code's message is the one users see.

**Hardware in the loop (not implemented).** SPEC:3337-3345 in the present tense ("Each device is either simulated or real"; a real
MCU's port joined to the simulated FPGA's UART; a BSCAN pin bridge; probes on cables). The only real-board link is a terminal
(web/js/bench-serial-ui.js:1-5): the simulated FPGA is not fed. Decided (SPEC:3633) says real-time HIL "comes later".

**Course benches 3–5 (not implemented).** SPEC:3353-3357 present them in a numbered list among shipped examples; none exists
(core/project-start.js:56 SYSTEM_EXAMPLES; no MQTT or ESP32+FPGA bench in examples/).

**Processor examples' `.hex` (spec outdated).** SPEC:3408 (Explorer's `.hex` made by the tests' assembler), 3417 (Uno's
"its `.hex` arduino-cli's"), 3440 (MSP430 "Their `.hex` comes with them"); `git ls-files examples` lists no .hex, as SPEC:2380 says
(#7787: built when they first run). The Explorer examples are C now (examples/blinky-pic24/pic/blinky.c), not "PIC24 assembly".

**ESP32 real firmware (not implemented).** SPEC:3455 "ESP32 (real firmware) | — | yes, if the user installs it | Espressif's QEMU";
core/bench-sim-esp32.js:129 lists "the real firmware (Espressif's QEMU, later)" among what it omits; phase 5 (SPEC:3535) still open.

**MCP "Later" tools (spec outdated).** SPEC:3480 `emulate_system` "presses, sets and reads each device": done by `try_it` with
`bench`/`device` and `controls` (server/mcp-try-it.js:56-77); the name is a retired one.

**One FPGA built until phase 3 (spec outdated).** SPEC:3499 and Decided 3616. Implement Bench and `run_process` with no node on a
bench implement every FPGA (server/mcp-processes.js:123, SPEC:2336).

**Phases (spec outdated).** SPEC:3503-3568: only phase 5's first item and two risks say "done". Phase 1 (#4696-#4702), phase 2,
phase 3's Web Serial/AVR programming/terminal/Implement Bench and Program All, phase 7 but #5483, phase 8 (#5485-#5489) are closed;
phase 3's HIL and logic analyzer on cables, phase 5's QEMU are not done. SPEC:3533 still says "Compile Firmware" (Build since #6542);
SPEC:3559 "#5482 … a given `.hex` in the browser" (XC16 in the browser since #7813).

**Release: a first board refused (diverges; regressed: #7726).** SPEC:3576-3578: "A second device is refused … the Parts panel, a
paste and `edit_circuit` alike"; SPEC:2318 "no kind of project refuses a part". #7726's fix changed only the panel's filter
(web/js/circuit-parts-panel.js:355-358, through `partRefusal`, which allows a first board). But core/circuit-edit.js:49 `addPart`
still refuses every `board` and `node` part when `!systemsOn()`, and the editor places through it (web/js/circuit-editor.js:212),
as do `edit_circuit` (server/mcp-circuit.js:212, :428 skips the check then `apply` fails) and `circuit_parts`
(core/circuit-parts.js:283 hides every board). Verified in memory: release channel, `addPart({parts:[]}, {type:'arduino-uno'})` →
`{error:"arduino-uno: A bench of several devices is not in this release yet…"}`, while `partRefusal('arduino-uno', …, {devices:1})`
→ null. So the released Parts panel offers a board that a click refuses. test/circuit-boards.test.js:613 still asserts the old
rule ("in a release not listed nor added"); the #7726 UI test checks only that the row is shown.

**Release: a lone FPGA's Try it refused (diverges, severe).** SPEC:2832-2837: every Try it of an FPGA runs on the bench's scheduler,
"a device alone one device on its bench"; SPEC:3572 hides only benches of several devices. But the bench run is gated on
`systemsOn()`: server/mcp-bench-sim.js:135 (`systemRun`, which try_it's device and bench paths call), web/js/bench-emu-open.js:73
(`prepareBenchRun`, which tryOnBench reaches) and web/js/circuit-try.js:44 (a single FPGA's own System only when systemsOn).
Verified: blinky-fpga made, `setBuildChannel('release')`, MCP `try_it {device:'basys2'}` → "try_it: A bench of several devices is not
in this release yet…"; the same call in 'dev' → "Try it: basys2: 1 ms simulated." Since #8051 6b removed the Board Emulator, a
release has no Try it for an FPGA project. No open issue tracks it.

**partModeRefusal (spec outdated).** SPEC:3578 names `core/mode-parts.js` partModeRefusal; the function is `partRefusal`
(core/mode-parts.js:40); no `partModeRefusal` anywhere.

**Decided, PIC24 and firmware (spec outdated).** SPEC:3604 "a compiler on the server comes later": compilers exist in both editions.
SPEC:3627-3629: the emulator "being evaluated" (LabWired or Silinx's own), "Next semester's compiler is the official XC16 …; XC16
in WebAssembly is an experiment (#5491)" — contradicted by SPEC:2424-2445 (Silinx's XC16 the default, #7813;
server/xc16-compile.js:79-82) and by packages/silinx-pic24. SPEC:3630 "If Silinx writes its own PIC24 emulator" — it did.

### 2.4 Circuits (CIRCUITS.md, circuits-reference.md)

**CR:19-20 — a circuit "an FPGA project's" source.** Says "a design source of any project: an FPGA project or a design and
simulation project (no new project kind)". Since #8042 (CR:708-716 itself) a circuit is never an FPGA's source: core/source-types.js:16
leaves `circuit` out of the FPGA's types; "design and simulation project" is also the retired project-kind vocabulary (#6906/#7892).
The same section stacks the contradiction: CR:28 "a circuit can be a project's top" in the FPGA sense.

**CR:30, 34 — the HDL file and the language badges.** Says "its HDL file is generated from it" and the row ends with
`[VHDL-93]`/`[Verilog]`. Since #8219 a drawing of the bench (and a circuit project's circuits are the bench's) has no HDL file, no
target language and no badge (core/bench-hdl.js:2-19, web/js/design-comp.js:36, CLAUDE.md). CR:311-327 already says the #8219
rule, so the document contradicts itself. Only a Library circuit (core/library-moves.js:87) gets a file. CR:192's "its HDL
language in its Source Properties" is the same outdated text.

**CR:185 — toolbar.** The order matches, but the toolbar also has the Components button (between the tools and Rotate) and
the two Mirror buttons (web/js/circuit-toolbar.js:28, 38-39); the list omits them.

**CR:192-193 — status line.** Code says `N IC(s) · N input(s) · N display(s) · N wire(s)` (core/circuit.js:129); the doc's
"switch(es) … LED(s)" is the old text (the function's own comment at core/circuit.js:126 is also stale).

**CR:205 — hole counts.** 400 and 830 are a real breadboard's tie points (rails with gaps). The model puts a rail hole in every
column: breadboardHoles gives 420 (half) and 882 (full) holes (node, core/circuit-parts.js:50-56). Either say the model's numbers
or say the rails are continuous.

**CR:207 — Boards row.** Lists 6 boards; the library has 69 board parts (15 microcontroller boards, 54 FPGA boards incl. -vga
variants) and the System nodes `terminal`, `mqtt-broker` (core/circuit-parts.js:139; CR:87-170 itself names ~42 FPGA boards).

**CR:441 — "61 and 7".** The catalogue now has 220 of KiCad's 74xx and 29 of its 4xxx parts that behave as Silinx ICs (CATALOGUE
`as` set); CR:454 says 249, contradicting CR:441.

**CR:490 — "all 48".** EXPORTED_ICS is every IC kind, 178 now (core/kicad-export.js:17; the dialog shows the live count,
web/js/circuit-kicad-export.js:28).

**CR:501 — "every part of the library with pins (all but the breadboards)".** EXPORTED_PARTS (core/kicad-export.js:109) also
leaves out boards, nodes, the shield, LCD, OLED, LM75, servo, keypad, encoder, buzzer, stepper, SD, sonar, PIR, DHT, the analog
parts and the meters (192 exported = 178 ICs + 14 others).

**CR:555-558 — waveforms by a test bench in SSim.** A circuit of the bench has no HDL test bench: core/bench-hdl.js:21-23 refuses it
("simulated by Try it", #8219 D2) and core/module-moves.js:181 drops such test benches. Only a Library circuit can still be
simulated so. The doc does not say this.

**CR:703, 791 — HDL regenerated on save / after write_file.** core/drawing-sync.js:84, 375 skip a bench drawing; the "generated
HDL" section (CR:684-704) reads as if every circuit had its file. It should say: the HDL made in memory (core/drawn-sources.js) for
a bench circuit, a file for a Library circuit.

**CR:767-791 — MCP section.** Every named tool exists. Missing: edit_circuit's `cable`, `interface`, `template` (CR:67 has it),
`reconnect`/`reshape` (CR:524 has them); `implement_in` (CR:349) and `related_view` (CR:33) are named elsewhere but not in this list.
Low severity.

**CR:795-818 — file format.** The reader/writer (core/circuit.js:25-86) keeps more fields than the example: `standard`
(modelStandard), `wireStyle` (CR:173 says it), `description`, `spiHz`, `system`, `module` (a circuit project's top, #7925), `cables`,
a module part's `generics`, the sensed values (`temp`, `hum`, `cm`, `lux`, `pos`), the analog values (`ohms`, `farads`), the
scope's settings, `hz`, `hold`/`retrigger`, the boards' node props. The example's `"generatedFile": "src/half_adder.vhd"` is no longer
written for a bench circuit (#8219). Unknown fields are dropped (core/circuit.js:24), so the doc's list is what the reader keeps,
not all of it.

**CR:817-818, 833 — merge.** "Silinx's drawing merge does not take it yet (phase 4)". core/drawing-merge.js:2-12 merges `.circ.json`
object by object (#4203, closed). Phase 4's "its git merge" is done. Its "live editing in a shared project" (CR:823, 833) may be
outdated too (#4203's title names live editing); I did not verify it.

### 2.5 The interface's rules (UI-GUIDELINES.md) in every editor and viewer

**Documents' titles (iMPACT, Design Summary) — partly.** The spec: "Nothing inside the document repeats them: no title". iMPACT's page starts
with `h('h2', {}, 'iMPACT — Boundary Scan')` (web/js/impact.js:250) under a tab titled "iMPACT" (web/js/impl-views.js:118). The Design Summary starts with `<project> Project Status` / `<node> Device Status` (web/js/summary.js:42).
Neither has a toolbar either: they are ISE-style pages. Either they follow the rule or the spec says they are exempt.

**Status line in every viewer — partly.** "Every editor and viewer has one status line, its last line". 20 documents use
`statusLine()`; the Design Summary (web/js/summary.js) and iMPACT (web/js/impact.js) have none, and the waveform viewer has its own
`.doc-status isim-status` built in HTML (web/js/isim.js:276), not `statusLine()`, with a free-text message field first.

**SSim's status line says messages — diverges.** "What it never says: errors, warnings or information (the console's)". SSim's
`setMsg` (web/js/isim-status.js:26) writes "Select a signal in the wave window first" (:45, a refusal), "No more transitions"
(:54), "Running…" / "Simulation finished at …" / "Ready" (web/js/isim-run.js:50,71,88), "Stopped at file:line" (web/js/isim-debug.js:82,
also logged) and **"Waveform recording limit reached"** (web/js/isim-run.js:87), a warning that reaches only the status line: the
console never says it (grep `waveTruncated`: only this line). The refusals at :45 and :54 are not in the console either.

**Schematic read-only status tip — partly.** The status line never says "the read-only notice". The read-only schematic's left tip is
"Read-only view. Drag on empty space to select…" (web/js/sch-render.js:199). The rest (the tools' tips) is the allowed exception.

**Hint lines — partly.** "No hint line under the document… what the mouse does is in the tools' tips and the Help (the Schematic
editor's tool tip…)". The Symbol Editor puts a fixed how-to at its status line's left, "Click a pin to select it; drag it…"
(web/js/symbol-editor.js:24,109), the Schematic exception copied. The schematic's sheet Properties end with "Tip: drag symbols from the
Symbols panel; double-click a module symbol to open its source." (web/js/sch-props.js:156): a hint paragraph shown when nothing is
selected, against "Nothing selected, the selection's section says nothing" (:308-310). Try it's bus editor box on the schematic's canvas
ends with "Hex 0x1F, binary 0b101, or decimal; ↑ / ↓ add / subtract 1" (web/js/sch-live-inputs.js:89), against "No hint line in it"
(:109-111) and the field's tip rule.

**iMPACT's inline warning — diverges.** "Every message goes to the console, never into the document's window". iMPACT's file line shows
`⚠ ${b.warning}` (web/js/impact.js:213), the bitstream's part mismatch from `checkBitPart` (server/programmer.js:94-100); it is logged
only when programming runs (server/programmer.js:508), not when the page shows it.

**SSim's names/values divider — partly.** "A divider between two parts of a document … is ui.js's `splitter` … ← → … its width
remembered". SSim's names column divider is its own pointer drag (web/js/isim-input.js:155-161): no keyboard, no tip, width kept only
in the wave configuration (st.valW), not for the next document.

**Design Summary tip — diverges.** It says "double-click a process in the Processes panel" (web/js/summary.js:136-141); processes
are the Implementation tab's since #8388 (docs/UI-GUIDELINES.md:227). It is also a hint line in a viewer (see "Hint lines").

**Tags are commands — spec outdated.** web/js/design.js:405-406 adds `Library` and `Virtual` tags with no `run`, drawn as outlined notes
(web/js/design.js:421, web/css/theme.css:151, #7516). docs/PROJECT.md:333 documents the Library tag; the guidelines still say "A row's
tags are commands".

**Maker logos on boards — partly.** "our own drawing … never a photo or the maker's artwork, no maker's logo". The Arty A7 draws
Digilent's triangle mark and "DIGILENT" (web/js/emulator-arty-a7.js:65); the Cmod A7 "DIGILENT INC." (web/js/emulator-cmod-a7.js:52).
Borderline (silkscreen names of the board): "ARDUINO" under "UNO" (web/js/emulator-arduino.js:52), "LATTICE" on the MachXO3 kit
(web/js/emulator-machxo3-sk.js:49). Others leave the maker's name out on purpose (web/js/emulator-tangnano20k.js:3). Chip markings
(XILINX, LATTICE on the packages) read as the chips' own and are not counted.

**Spec structure — spec outdated.** See "Spec texts to fix".

### 2.6 MCP parity, the examples' targets, Portuguese

**[MCP] The parity guard reaches every surface — partly.** CLAUDE.md:86 says "every action of the interface is a tool of the MCP server … or part of one". The three tables and their UI walks cover the menu bar, the Design pane's row and bench part menus, Properties fields, and the editors' toolbars and ⋮ menus for ASM, FSM, Petri net, Truth table, Schematic, Text, Circuit, Part and ISim, plus Processes, Parts and Files (`test/mcp-parity-surfaces.test.js:18` regex; `test/mcp-parity-context.test.js:19`). Not walked: the right-click menus inside the editors (schematic objects `web/js/sch-context.js:38-45`, truth table columns `web/js/tt-col-menu.js:35-43`, SSim's Objects and wave rows `web/js/isim-objects.js:58-65`, `web/js/isim-rows.js:181-195`, the pin planner `web/js/pinplanner.js:180`, a cable `web/js/circuit-cables-ui.js:75`); the register map editor's, Symbol Editor's, I/O Pin Planning's and FPGA View's toolbars (no `Register map >`/`Symbol >` prefix in `core/mcp-parity-surfaces.js`); dialogs' buttons; the console's actions; drag and drop; the Collaboration tab. I checked most of these by hand and they have tools (rows above). The two true gaps below, however, are in exactly these unwalked surfaces.

**[MCP] Quick fixes — not implemented.** The Errors / Warnings tabs and the editor offer "Fix: …" (`web/js/console.js:426-441`, `web/js/editor-fixes.js:43`). These are edits computed by `core/quickfix.js` (a misspelt name's nearest declaration, a missing `;` or `end`, a width resize). No server module imports `core/quickfix.js` (grep: only `web/js/console.js`, `editor-fixes.js`, `editor.js`). `check_syntax` returns no fixes, so an assistant cannot see or apply what the interface suggests. Writing the file with `write_file` is possible, but finding the fix is the product's logic.

**[MCP] Register map Header — partly.** The toolbar's Header button (`web/js/regmap-editor.js:62`) writes the header into a computed folder: the bench's first microcontroller's folder, `firmware/`, or an AXI map's Zynq node's `ps/` (`web/js/drawings-regs.js:23-30` `headerPath`, `:74-81`). It then logs "Wrote <file>, the header of <map>." The MCP's `related_view` `header` (`server/mcp-views.js:53-61`) returns the code and `<name>.h` only. It writes nothing and leaves the folder for the client to work out. The placement logic is in web/js and reads the page's state (`design-bench.js` `mcuFolder`, `shownSystem`), against CLAUDE.md:88 ("Logic the tool needs that lives in `web/js/` moves to `core/`"). The error message also differs: "…: no header written" (UI) vs "…: no header" (MCP).

**[MCP] Only the view stays out — spec outdated.** CLAUDE.md:89 says "Only what is the view alone stays out (zoom, layout, theme, language, tabs)". `core/mcp-parity.js:13-24` declares seven non-view exception reasons for 16 menu items: Toolchain Settings (Pedro's decision 2026-11-20, linked to #2830), Tell Us Who You Are, Report a Bug / Feature / Question / Feedback / Security (#6938), Check for Updates (both items), Sign in / out of GitHub, the Edit menu's Undo and Redo of a project command (#8615) and the browser edition's storage items (#8876). They are sensible: credentials, sending as the user, the page's own history. CLAUDE.md, which names only the view and (through memory) #2830, should name them.

**[MCP] The MCP guide's exceptions — partly.** `docs/user/en/ai-mcp.md:7-12` lists Trust Project, Toolchain Settings and Undo / Redo of a project command as the user's only. The GitHub sign-in, identity, feedback, updates and Browser Storage exceptions are not in the guide. `test/mcp-parity.test.js:42-47` checks only #2830 and Toolchain Settings there.

**[Examples] A Silinx-toolchain board on no list — partly.** CLAUDE.md:35 requires each example "on every device of the Silinx toolchain". The Spartan-3E Starter Kit (`core/boards.js:172`, XC3S500E-FG320-4) is implemented: `openStatus` → available, "device description (shipped with Silinx) and bit database". Its graph `packages/silinx-fpga/devices/xc3s500efg320-4.json.gz` ships. Yet it is on no target list. No `test/examples*`, `test/open-flow*` or `test/ise/*` file names it, and `docs/user/en/boards.md:18` omits it while `docs/user/en/emulator.md:24` and `features.md:406` list it. The Papilio One (XC3S500E-VQ100) and the Cmod S6 (XC6SLX4) are also on no list, but `openStatus` refuses them (no pad database / graph). That fits "graphs shipped for the supported boards only", though `toolchainsFor` still offers them the Silinx toolchain, locked.

**[Examples] Variants — partly.** `ECP5_TARGETS` builds the ULX3S in its default variant only (`test/examples-lib.mjs:52`). Its 12F / 25F / 45F variants (`core/boards.js`, `toolchainsFor` silinx; `openStatus` available for lfe5u-12f) are never built. The 12F's 12k LUTs may not fit every example. `MACHXO_TARGETS` (`:72`) has no `l` (LCMXO3L-6900C) variant either.

**[Examples] Cmod A7-15T — diverges.** `docs/user/en/boards.md:25` and `test/examples-lib.mjs:77` say the -15T is "AMD Vivado's alone". The openFlow regex `^xc7a\d+t$` (`core/family-profile.js:36`) makes `silinxImplements` true, so `toolchainsFor` offers `['vivado','silinx']`. `server/open-flow.js:87` `openStatus` then refuses: "no 7-series bit database for the xc7a15tcpg236-1 yet". The Design Properties' Toolchain list therefore offers a choice that cannot run.

**[i18n] What the test scans — partly.** `test/web-i18n.test.js:103-117` (`LABEL_FORMS`, `sourceLabels`) reads only `web/js/*.js`, and only single-quoted literals without `${}` in 13 forms. It never sees `text: '…'` (a common `h()` form), `'aria-label': '…'`, HTML `title="…"`, template literals, or texts built in core/ and server/ that the console shows. A scan of these forms today finds them translated (next row). That is by care, not by the guard.

**[i18n] Template literals — partly.** Of 14 web/js templates checked with real values, 12 are translated (for example `project-top-ui.js:56`, `sch-modsym.js:31`, `bram-wizard.js:179`, `implement.js:385`, `sch-props.js:290`). `web/js/sch-check.js:18` "HDL generation failed: <reason>" (a schematic Check's diagnostic, Errors tab) has no entry, with or without `ERROR: `.

**[i18n] server/ reasons — partly.** An error line's frame is translated through `tr(e)` (`web/js/i18n-messages.js:64-70,100`), but most server reasons have no entry. A scan of `new (Http)Error(…)` texts in server/*.js (not mcp*) found 2 of 209 translatable. Verified mixed lines:
- "Identificar fpga: no Identify sign for the board basys2" (`server/board-identify-mcu.js:57` through `web/js/board-identify-ui.js:51`);
- "A programação de uno falhou: its upload needs arduino-cli on the local server: …" (`server/bench-program.js:76`);
- "project 'demo' not found" (`server/projects.js:217`).

Some of these are CLI-only (`server/classroom.js`). The rest reach the console.

---

## 3. Specification texts to fix

### 3.1 The project model (PROJECT.md, CLAUDE.md's Design pane and generated files)

- PROJECT.md:114-116 vs :251 and :363: the #8769 rule ("its other files there … its FPGA's") contradicts the bench's own
  `src/` (#7427) and "the bench has no target language" (#8219) for a new project whose FPGA's folder is empty. Decide which
  wins and say so in one place (see the bug above).
- PROJECT.md:55-57 ("A device placed or taken off changes what the bench holds and nothing else: one taken off leaves its
  folder and files as they were") vs :621 and :735 (a device deleted "takes its sources out of the project (said first)",
  asked, one Undo; `web/js/device-remove-ui.js:2-9`): say that its sources leave the project's list, files kept on disk.
- PROJECT.md:93 and :246: drop "a second Basys2 `basys2_2`" as the default, and use :610's rule (`fpga`, `fpga2`; `<board>_2`
  only when the root holds that folder).
- PROJECT.md:592: "with none chosen, the project begins with an empty bench" contradicts :541 and the code; state the
  interface's default (Single device) and the MCP's (the Basys2-250's chip, no board).
- PROJECT.md:553-554: "Until #7925's A2 lays out every device alike, the lone FPGA's layout is told by its constraints file"
  is stale next to :120 ("One layout (#7925…)"); keep only the rule as it is now.
- PROJECT.md:563: `on its bench uno, fpga` vs the ids printed (code or text, see Follow-ups).
- PROJECT.md:580-585: `program_board`'s `device` (`node` its old name), and the refusal starting `device:`.
- PROJECT.md:361-362: add an Arduino's C++ (`.cpp` when its language is C++) to the target languages of a drawing.
- CLAUDE.md:91-96: "(none in a design and simulation project, #3891)" uses the retired project-type words; it should say none
  on the bench (#8219), which the same paragraph already says. "`[VHDL-93]` / `[VHDL-2008]` (the project's VHDL standard)"
  should say the drawing's, else its device's standard (#6801, #7710; `web/js/design-only.js:18-21`), and the list lacks
  `[SystemVerilog]` and a processor's last badge (C, C++, Py: `web/js/design-cpu.js:35-39`). The list of target languages
  lacks SystemVerilog and C++.

### 3.2 SPECIFICATION.md, the general model to the verification (lines 1–2099)

- SPECIFICATION.md:103–113: the PIC24's engine is silinx-pic24, not "being evaluated, #5480". Add rows for the micro:bit, the STM32s and the MSP430s.
- SPECIFICATION.md:156: "every device … but the ESP32's, the micro:bit's and a Zynq PS's, which refuse".
- SPECIFICATION.md:183: MicroPython nodes are not programmed yet (copy with mpremote by hand). The same at :496 for the Pico 2, unless it gets built.
- SPECIFICATION.md:315–317: drop "until the ESP32's and the Pico's devices … is on an Arduino's board".
- SPECIFICATION.md:416 vs :1417: one statement of JSPI support, and drop "the browser build needs JSPI" (the Worker back end is its fallback).
- SPECIFICATION.md:436–438: drop the #5751 sentence and "the browser edition … comes later". Say Wi-Fi is not modelled on the ESP32 (no MQTT interface yet).
- SPECIFICATION.md:604–605: move the sound and radio controls to the Try it panel's micro:bit box.
- SPECIFICATION.md:641–642, :715: `try_it` with `controls`, not `simulate`.
- SPECIFICATION.md:777: drop "(rp2040js gives it no file system)".
- SPECIFICATION.md:804–808, :840–845: rewrite as history. The emulator question is decided (silinx-pic24), and XC16 in WebAssembly is the default.
- SPECIFICATION.md:861: "XC16 and MPLAB X are proprietary, … never shipped". Microchip's XC16 is still never shipped, but Silinx's @silinx/xc16, built from the GPL source, is downloaded. Say which is which.
- SPECIFICATION.md:883–885, :955: complete the board list and drop "later a C / Arduino sketch compiled on the server".
- SPECIFICATION.md:921: the bench is `bench.circ.json` at the root (an example's `bench/` is moved there when it opens).
- SPECIFICATION.md:1248 vs :22–24 / :1180 / :1336: settle whether a device's Try it is a process row (the Simulation tab has one, web/js/bench-simulate-ui.js:60).
- SPECIFICATION.md:1360–1361: the stimulus format's key is `node` (or the code accepts `device` too).
- SPECIFICATION.md:1406: only the AVR (and the ESP32, PIC24, MSP430 with their buses) is a master. The Pico has no SPI or I²C cables yet.
- SPECIFICATION.md:1442: drop "*not yet implemented*" and describe the per-device divider.
- SPECIFICATION.md:1509: "SystemVerilog's sized arithmetic … is #8664's". Phase 4 (1756) kept unbounded integers, so name the issue that tracks wrap-around, or drop the line.
- SPECIFICATION.md:1669: drop "`rand`, `randc` and `constraint` … are refused as in a module" (see 1748).

### 3.3 SPECIFICATION.md, the bench to Decided (lines 2100–3640)

- SPECIFICATION.md:2398 — "Not compiled: a MicroPython device's program" sits beside 2689 (its Build checks its `.py` by MicroPython's compiler): say "not compiled to a firmware; checked".
- SPECIFICATION.md:2491, 2505-2506, 2603 — the browser edition compiles a PS program (clang and lld, #5904); only Run PS Program needs the local server.
- SPECIFICATION.md:2517 — drop "Loading it over JTAG … are #4687's next parts" (described below as done).
- SPECIFICATION.md:2611-2618 — the plan's table: Silinx's avr-gcc (or arduino-cli when named), AVR/PIC24 assembly, STM32, MSP430, CircuitPython, micro:bit rows.
- SPECIFICATION.md:2666-2680 — Program All's list: STM32 (OpenOCD), MSP430 (mspdebug), CIRCUITPY and MICROBIT drives.
- SPECIFICATION.md:2715, 3474 (and 188, 680, 756) — `program_board` with `device`.
- SPECIFICATION.md:2830 — the section's title "Emulation" could be "Try it" (its first line says there is no Emulate).
- SPECIFICATION.md:3002-3004 — "Two tasks: Design and Simulate" replaced by #8545's one task (as UI-GUIDELINES.md:152, 206).
- SPECIFICATION.md:3083 — the link inspector is the Simulate view's; Try it's decoders speak in the console.
- SPECIFICATION.md:3142 — drop "Later parts: MicroPython (4c), Try it's Pause … (4d)".
- SPECIFICATION.md:3320-3325, 3458 — ESP32/Pico programming as not done yet (or removed); Web Serial browsers as the code says.
- SPECIFICATION.md:3337-3345 — Hardware in the loop marked as planned (Decided 3633 says later).
- SPECIFICATION.md:3353-3357 — mark course benches 3–5 as ideas, not examples.
- SPECIFICATION.md:3408, 3417, 3440 — no `.hex` ships (#7787); the Explorer's examples are C.
- SPECIFICATION.md:3455 — ESP32 real firmware (QEMU): later.
- SPECIFICATION.md:3478-3481 — `emulate_system` done by `try_it`; keep `node_mode` only.
- SPECIFICATION.md:3499, 3616 — every FPGA device is built (Implement Bench); drop "until phase 3".
- SPECIFICATION.md:3503-3568 — mark the done phases/issues; 3533 "Build" not "Compile Firmware"; 3559 XC16 in the browser (#7813).
- SPECIFICATION.md:3578 — `partRefusal`, not partModeRefusal.
- SPECIFICATION.md:3604, 3627-3631 — Decided: compilers in both editions; silinx-pic24 is the emulator; Silinx's XC16 the default (#7813).

### 3.4 Circuits (CIRCUITS.md, circuits-reference.md)

- CR:19-20, 28 — drop "an FPGA project"/"design and simulation project". A circuit is the bench's, the Library's or a circuit
  project's (#8042, CR:708). State the top rule in the bench model (#7925 `module`).
- CR:30, 34, 192 — replace "its HDL file is generated" and the language badges with #8219's rule: no file, no badge, no target
  language on the bench; a Library circuit has its file. (#7200, in flight, may take this.)
- CR:192-193 — status line text: `IC(s) · input(s) · display(s) · wire(s)`.
- CR:185 — add Components and the Mirror buttons to the toolbar's list.
- CR:205 — hole counts: the model's 420 / 882, or say the rails' holes are on every column.
- CR:207 — the Boards row: refer to the board list (69 parts, `list_devices`), not six names; add the terminal and MQTT broker nodes.
- CR:441 — "61 and 7" → 220 and 29 (as CR:454's 249).
- CR:490 — "all 48" → all of them (178), better not a number.
- CR:501 — say which kinds are left out of the KiCad export (core/kicad-export.js:109).
- CR:555-558, 686, 703, 791 — the generated HDL, its regeneration, its test bench and SSim: only a Library circuit (and a
  pre-#8042 FPGA one); a bench circuit is simulated by Try it, its HDL made in memory.
- CR:797-810 — file format: list `wireStyle`, `module`, `cables`, `generics`, `standard`, the values; mark `generatedFile` as a
  Library circuit's.
- CR:817-818, 833 — the drawing merge takes circuits (#4203). Remove "does not take it yet" and phase 4's "its git merge".
- CR:219-225 — table rows with two cells (no Phase cell): add the missing cell.

### 3.5 The interface's rules (UI-GUIDELINES.md) in every editor and viewer

- docs/UI-GUIDELINES.md:266-277 — "The document in front chooses the hierarchy tab" sits under "## The status line"; move it to "The
  steps of the development flow" (next to the Simulation / Implementation tab bullets), where it belongs.
- docs/UI-GUIDELINES.md:403-409 — "Turned and mirrored the same way…" and "A datasheet is a dialog over its editor" sit under
  "## Messages"; move them to "## A document" (drawing editors' tools).
- docs/UI-GUIDELINES.md:358-361 — "A row's tags are commands": add the informative tags (Library, Virtual: outlined, no command, #7516).
- docs/UI-GUIDELINES.md:263 — "Every editor and viewer has one status line": say whether the Design Summary and iMPACT (ISE-style pages)
  are exempt, or keep the rule and fix the code.
- docs/UI-GUIDELINES.md:84-86 — say whether the Symbol Editor's status-line tip is the Schematic's exception too.
- docs/UI-GUIDELINES.md:444-445 — "`emulator-board.js`, gone with #8372 phase 6": fine as history; the only path in the file that
  does not exist.

### 3.6 MCP parity, the examples' targets, Portuguese

- CLAUDE.md:89 — "Only what is the view alone stays out": add the confirmed exceptions (trusting a project #2830, Toolchain Settings, GitHub sign-in, the user's identity, feedback sent as the user, Check for Updates, the page's Undo / Redo history #8615, the browser edition's storage #8876), or point to `core/mcp-parity.js` `EXCEPTIONS` as their list.
- docs/user/en/ai-mcp.md:7-12 — list the same exceptions (GitHub sign-in, Tell Us Who You Are, feedback, updates, Browser Storage are missing).
- docs/user/en/boards.md:18 — the Spartan-3E row lacks the Spartan-3E Starter Kit, which the Silinx toolchain implements (or state that it is not a target).
- docs/user/en/boards.md:25 / test/examples-lib.mjs:77 — "the -15T AMD Vivado's alone" holds for building but not for the toolchain offered (`core/family-profile.js:36`): fix the code (preferred) or the text.
- CLAUDE.md:83-84 — "test/web-i18n.test.js checks it": the check covers web/js's single-quoted labels only. Say so, or widen the test.

---

## 4. Suggested follow-up issues

None of these is filed: the maintainer decides which become issues. They are grouped and ordered by severity: **bug**
(the product does something wrong), **gap** (something is missing or only partly done), **doc** (only a text needs to
change).

### Bugs

1. **A release refuses a lone FPGA's Try it.** `systemRun`, `prepareBenchRun` and `circuit-try`'s single bench refuse
   with "A bench of several devices is not in this release yet". Since the Board Emulator was retired (#8051), a release
   has no Try it at all for FPGA projects. *bug*
2. **A release's Parts panel offers a first board that `addPart` refuses (#7726 incomplete).**
   `core/circuit-edit.js:49`, `core/circuit-parts.js:283` and `edit_circuit` keep the rule from before #6906, and
   `test/circuit-boards.test.js:613` asserts it. *bug*
3. **A bench drawing made in a new FPGA project gets an HDL file that stays.** This happens while the device's folder
   is empty (`core/bench-devices.js:79-82`, #8769 against #8219). *bug*
4. **The stimulus file: `device` in the spec, `node` in the code.** A file written to the spec is refused. Either the
   code takes `device` (as the MCP's `device` parameters now do) or the spec says `node`. *bug*
5. **SSim: "Waveform recording limit reached" and the edge-jump refusals reach only its status line,** never the
   console (`web/js/isim-run.js:87`, `web/js/isim-status.js:45,54`). *bug*
6. **"emulate it on the board" after a netlist model is made** (`web/js/implement.js:385`). It offers what #8118 has not
   brought back. *bug*
7. **`toolchainsFor` offers the Silinx toolchain for the XC7A15T (Cmod A7-15T),** then `openStatus` refuses it for lack
   of a bit database (`core/family-profile.js:36`). *bug*
8. **"HDL generation failed: …" is untranslated** (`web/js/sch-check.js:18`). *bug*

### Gaps

9. **Program Node for MicroPython boards (Pico, Pico 2, ESP32) over the raw REPL.** The spec states it as done
   (SPECIFICATION.md:183, 496), but the action is disabled and refused (`core/bench-program.js:23`). *gap*
10. **The ESP32's network and MQTT, the Pico's SPI and I²C on the bench's cables.** The spec claims them, but these
    boards have no such interfaces (`core/bench-doc.js:102,120`). Either build them or say they are not built. *gap*
11. **MCP: the quick fixes** (`core/quickfix.js`) as part of `check_syntax` or as a tool of their own. *gap*
12. **MCP: the register map's header written to its place.** Move `headerPath` (`web/js/drawings-regs.js:23`) to
    `core/`, and have `related_view header` write the header where the Header button does, with the same messages.
    *gap*
13. **The parity guard to walk the editors' context menus and the remaining toolbars:** the context menus of the canvas,
    SSim, the truth table, the pin planner and the cables, and the toolbars of the register map, the Symbol Editor, I/O
    Pin Planning and the FPGA View. *gap*
14. **`list_projects` names a bench's devices by their part ids** (`A1, F1`), not by their names
    (`server/mcp-projects.js:289`). *gap*
15. **The MCP's refusal of a drawing on a microcontroller has its own text,** not the guard's (`new_source` and
    `write_file`, against PROJECT.md:233). *gap*
16. **The SSim status line:** move it onto `statusLine()`, with fields only. Make its names divider ui.js's `splitter`
    (`web/js/isim-input.js:155`). *gap*
17. **iMPACT and the Design Summary as documents:**
    - no h2 title;
    - a status line;
    - iMPACT's part mismatch in the console;
    - the Design Summary's tip no longer naming "the Processes panel" (`web/js/impact.js:213,250`,
      `web/js/summary.js:42,136-141`).

    *gap*
18. **The hint texts that are left:**
    - the Symbol Editor's status tip;
    - the schematic sheet's "Tip:";
    - Try it's bus box note;
    - the read-only schematic's "Read-only view." tip (`web/js/symbol-editor.js:24`, `web/js/sch-props.js:156`,
      `web/js/sch-live-inputs.js:89`, `web/js/sch-render.js:199`).

    *gap*
19. **The maker logos on the Arty A7 and Cmod A7 drawings** (UI-GUIDELINES.md:421-422, #5636). Also decide on
    Arduino's and Lattice's wordmarks. *gap*
20. **The retired "emulate" wording in user-facing text** (`web/js/pins-check.js:17`, `web/js/bench-emu-open.js:73`,
    `web/js/collab-follow.js:89`). *gap*
21. **The examples on the Spartan-3E Starter Kit, the ULX3S 12F/25F/45F and the MachXO3L variants.** Add these boards to
    the target lists of `test/examples-lib.mjs`, or say why they are left out. *gap*
22. **The i18n test to scan `text:`, aria-label, template literals and the reasons built in `server/`.** The server's
    untranslated reasons make error lines in two languages. *gap*

### Docs

23. **The MCP's exceptions:** CLAUDE.md:89 ("only what is the view alone") and `docs/user/en/ai-mcp.md` brought in line
    with the seven reasons of `core/mcp-parity.js`, or the exceptions narrowed. *doc*
24. **A pass over SPECIFICATION.md** (section 3 lists the texts):
    - the general model's stale texts and its device lists;
    - the build plan table, Program All, the Zynq's compile in the browser, "two tasks", the link inspector, the Real
      boards table, the examples' `.hex`;
    - the Phases and Decided sections;
    - the STM32 and MSP430 `simulate` with `controls`;
    - `partModeRefusal`;
    - Web Serial's browsers.

    *doc*
25. **A pass over PROJECT.md:**
    - a second device's folder;
    - the empty-bench default;
    - "nothing else" when a device is taken off;
    - `program_board`'s `device`;
    - the PIC24 refusal's text. *doc*
26. **A pass over circuits-reference.md:**
    - #8219 throughout (the badges, the HDL file, the test bench, `write_file`, the file format's `generatedFile`);
    - the stale counts (the boards row, 48 ICs, 61/7 KiCad parts, the export scope, the holes, the status line);
    - the circuit merge done (#4203);
    - the file format's missing fields. *doc*
27. **UI-GUIDELINES.md:**
    - the bullets under the wrong heading (lines 266-277 and 403-409);
    - "A row's tags are commands", against the Library and Virtual tags. *doc*
28. **CLAUDE.md's Design pane paragraph:** it still says "design and simulation project", and its badge list leaves out
    SystemVerilog, C, C++ and Python. *doc*
29. **Decide whether the Simulation tab keeps a Try it row per device,** against the spec's "Try it in no process tree"
    (#8444). *doc (maintainer decision)*
30. **#6541's title still names Emulate,** against "there is no Emulate" (#7927, #8051). Retitle or close it. *doc*
