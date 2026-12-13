# Technical compliance audit (December 2026)

Audit of whether the code on `main` does what Silinx's recorded technical decisions say, as it is at commit
`28a129d38` (2026-12-07), and whether those decisions are still current (#7720). The decisions were read where they
live: the docs (`docs/PROJECT.md`, `SYSTEMS.md`, `ARCHITECTURE.md`, `UI-GUIDELINES.md`, the toolchain docs), `CLAUDE.md`,
and the issues' bodies and the maintainer's comments (the project model #7189 and its phases, the two scopes
#7426–#7431, the bench's parts, the device and module operations, the generated code, the VHDL standard per device, MCP
parity #2674, co-design #4695, the size budgets #405 and #5093). The code was read; a few core functions were run in
memory with node (no test suites, no flows). No code was changed. The follow-ups at the end are proposals: none of them
is an issue yet, and the maintainer decides which become one.

Statuses: **compliant**; **partly** (what is missing is said); **not implemented**; **diverges** (the code does
something else; which is right is said); **decision outdated** (a later decision, or the code for a good reason, moved
on: the decision's text is what needs updating).

Contents:

- [Sumário executivo](#sumário-executivo)
- [Executive summary](#executive-summary)
- [1. Summary table](#1-summary-table)
- [2. Details of the items not compliant](#2-details-of-the-items-not-compliant)
- [3. Decision docs and issues to update](#3-decision-docs-and-issues-to-update)
- [4. Suggested follow-up issues](#4-suggested-follow-up-issues)

---

## Sumário executivo

**Veredicto.** O modelo de projeto novo está, na sua maior parte, implementado como decidido: o banco decide o que o
projeto é, cada dispositivo tem a sua pasta, o formato 4 com os nomes reservados, a Library em `lib/` por referência,
Change…, Remove, Add Source, Move to ▸, Delete de um dispositivo e o rename de um sinal em todo o lado seguem as regras
das issues, e quase sempre com a ferramenta MCP a usar as mesmas funções do `core/`. Dos 75 pontos verificados, 43
estão conformes, 16 parcialmente, 3 não implementados, 8 divergem (3 deles documentos que contradizem o código) e 5
decisões estão desatualizadas.

**As falhas mais importantes:**

1. O `checkDrawings` (ao abrir e antes de cada fluxo) volta a pôr em VHDL-2008 os desenhos de uma FPGA em VHDL-93
   (`toVhdl2008` lê o padrão do projeto, nunca o do dispositivo): desfaz o #7710 a cada fluxo.
2. Implement in… de um módulo do banco (`src/`) numa FPGA põe-no nos Modules do dispositivo, que só aceitam módulos da
   Library: o build deixa-o de fora. Num microcontrolador ainda move o ficheiro, contra o #7197.
3. Eject do código C/MicroPython de um desenho de CPU escreve um `.vhd` com C lá dentro (interface e MCP).
4. Numa release, o painel Parts esconde todas as placas e chips: um projeto Circuit não consegue o seu primeiro
   dispositivo a partir do banco, quando o #6906 só recusa o segundo.
5. O `new_source` do MCP não segue a linguagem do dispositivo (#7710 corrigiu só o diálogo).
6. O orçamento de arranque está no limite: 682 de 682 módulos (#5093); o próximo import estático parte o `main`.
7. A paridade MCP só é verificada para a barra de menus; o `circuit_parts` não lista os chips; o Change… está
   orquestrado duas vezes (interface e MCP).

**Decisões a atualizar:** #7189 (os ficheiros por (módulo, linguagem), substituídos a 12-06; a migração dos ficheiros
ao abrir), #7193, #7197, #7198, #6147, #4695 (o documento System, substituído pelo banco), #7680 (anulada a 12-07), e
os documentos que ainda falam em modos Circuit / Board / System (`PROJECT.md`, `SYSTEMS.md`, `docs/user/en/modes.md`).

---

## Executive summary

**Verdict.** The new project model is, for the most part, built as decided: the bench decides what a project is, each
device has its folder, format 4 with its reserved names, the Library in `lib/` by reference, Change…, Remove, Add
Source, Move to ▸, a device's Delete and a signal renamed everywhere follow their issues' rules, almost always with the
MCP's tool through the same `core/` functions as the interface. Of the 75 items checked, 43 are compliant, 16 partly,
3 not implemented, 8 diverge (3 of them docs that contradict the code) and 5 are decisions outdated.

**The most important gaps** (section 2 has the evidence):

1. `checkDrawings` (on open, and before every flow) puts a VHDL-93 FPGA's drawings back into VHDL-2008: `toVhdl2008`
   reads the project's standard, never the device's, so #7710 is undone at every flow.
2. Implement in… of a bench module (root `src/`) into an FPGA lists it in the device's Modules, which take Library
   modules only: the build leaves it out. On a microcontroller it still moves the file, against #7197.
3. Eject of a CPU drawing's C or MicroPython writes a `.vhd` holding C (the interface and the MCP).
4. In a release, the Parts panel hides every board and chip: a Circuit project cannot get its first device from its
   bench, while #6906 refuses only a second one.
5. The MCP's `new_source` does not follow its place's device language (#7710 fixed the dialog only).
6. The start-up budget has no headroom: 682 of 682 modules (#5093); the next static import fails `main`.
7. MCP parity is checked for the menu bar only; `circuit_parts` lists no chip; Change… is orchestrated twice.
8. #7716 (chips and boards in sub-circuits, a Library sub-circuit reused) is not implemented; the Parts panel still
   keeps the Chips on the bench alone (#7680, overridden on 2026-12-07).
9. Rename into a device's folder (#7409) works in a single device project only; Import Source does not refuse a
   Library module's name (#7428).
10. The modes' vocabulary outlives #6906 (`project_info`'s `mode`, `list_examples`' `modes`, PROJECT.md, SYSTEMS.md,
    the user guide's modes page), and a new processor project still writes `<name>.sys.json` and a starter top (against
    "no new System documents" and #7189 §5's "no wizard creates a top": a ruling is needed).

Two gaps already have a pull request open: #7708 (a deleted target made on demand, PR 7711, draft) and #7718 (an FPGA
node's build in its device's language, PR 7719).

---

## 1. Summary table

Line numbers are at `28a129d38`.

### 1.1 The project model and the bench

| Decision | Source | Status | Where |
|---|---|---|---|
| A project is what its bench holds: circuit, single device, multi-device | #6906 (phase 1), PROJECT.md | compliant | `core/bench-shape.js:27` benchShape; `profile` derived from it (core/project-profile.js:23 (removed by #7925 A3), allowed by #6906's phase-4 comment) |
| The modes' words and Change Mode gone | #6906 (phases 1, 5) | partly | `server/mcp-projects.js:346,361` (`mode`), `:164` (`list_examples` `modes`), server/mcp-mode.js (removed by #7925 A3) header, `web/js/menus.js:180` |
| Any part on any bench; only a second device refused in a release | #6906 (phase 1) | diverges | `core/mode-parts.js:27` vs `web/js/circuit-parts-panel.js:348` |
| Boards, shields, instruments on the bench only | #6809 | compliant | `core/mode-parts.js:16,51` |
| Multi-device in the development build only | #6906 (decision 4) | compliant | `core/mode-parts.js` |
| A device taken off leaves the shape; nothing deleted | #6906 (12-02, 12-03) | compliant | `core/bench-shape.js` |
| Each device in its own folder (both layouts kept) | #7013, PROJECT.md | compliant | `server/projects.js:496`, `core/device-folder.js`, `core/project-open.js` |
| One project loader | #7201 | compliant | `core/project-open.js` |
| A newer project opens read-only, never written | #7190 | compliant | `server/projects.js:254,343`, `core/doc-envelope.js:64` |
| Migration in memory, written at the first save after a `before-migrate` version | #7189 (12-04 comment) | diverges | `core/project-open.js`, `server/projects.js:350` |
| A device holds its top, constraints, language, standard (format 3) | #7191 | compliant | `core/device-settings.js`, `core/device-change.js:164` |
| Reserved names, format 4, `_2` suffix | #7426 | compliant | `core/bench-layout.js:78`, `core/reserved-names.js` |
| Device renames move its folder | #6683, #7410, #7522, #7529 | compliant | `core/device-folder.js` folderForTarget, `core/device-change.js:148`, `web/js/device-menu.js:49` |
| An ideal chip: its own model, clk and reset wired, nothing implicit | #7194, #7189 (12-04) | compliant | `core/circuit-live-model.js:105,154` |
| Sub-circuits to any depth, recursion refused | #7195 | compliant | `core/circuit-check.js:25,73` (nested by the runner rather than flattened: same behaviour) |
| Implement in… | #7196, #7197 | diverges | `core/implement-in-apply.js:38-58` |
| Modules placed in a device; no generated main | #7197 (open) | partly | `core/implement-in-apply.js:38`, `core/top-hierarchy.js:112`; `node-main-sync.js` removed |
| Modules and Hierarchy views | #7198 (open) | decision outdated | replaced by #7429's one tree (`web/js/design-modules.js`) |
| The emulation's load shown, slowed, never refused | #7199 | compliant | `core/emulation-load.js:8` |
| Bare microcontroller chips on the bench | #7662 | partly | `core/mcu-chip-index.js` (ATmega328P, RP2040, MSP430G2553; PIC24 and STM32 deferred) |
| Chips on the bench only | #7680 | decision outdated | overridden on 2026-12-07 (#7716); `web/js/circuit-parts-panel.js:349` still applies it |
| Boards and chips in sub-circuits; a Library sub-circuit reused, its devices prefixed | #7716 (open) | not implemented | — |
| Change…: its 7 rules, processors | #7604 | compliant | `core/device-change.js`, `core/device-change-mcu.js:34,92,115`, `web/js/device-change-ui.js:140` |
| Change… to a bare chip keeps its row | #7657 | compliant | `web/js/device-menu.js:23` |
| Delete a device: folder kept, sources out, asked, one Undo | #7570, #7588 | compliant | `core/device-remove.js`, `web/js/device-remove-ui.js:30` |

### 1.2 Module scopes and operations

| Decision | Source | Status | Where |
|---|---|---|---|
| The bench's own modules in root `src/`, `sim/` | #7427 | compliant | `core/bench-layout.js:163,184` |
| The Library in `lib/`; a device's Modules are Library modules | #7428 (open) | partly | `core/bench-fpga-project.js:66` listedFiles, `core/listed-code.js:19`, `core/library-migrate.js` |
| A Library module's name refused elsewhere | #7428 | partly | `core/bench-layout.js:192` takenMessage; not in `core/import-source.js:35`, `server/mcp-transfer.js:213` |
| One tree in the Design pane, Library tag, ×N, unused greyed | #7429 (open) | compliant | `web/js/design.js:90,176`, `web/js/design-modules.js:43` (the Library row last, #7516) |
| Move to Library, Make Local Copy | #7430 | partly | `core/library-moves.js:58,81` (Make Local Copy for a device's use only, not the bench's) |
| Remove: its 5 rules | #7625 | compliant | `core/module-remove.js:43,70`, `web/js/design-remove.js:40`, `web/js/ui.js:441`, `server/mcp-sources.js:87` |
| Add Source in one panel: no Location, no language | #7592 → #7615 | compliant | `web/js/new-source.js:108,261` |
| Move to ▸, both ways, drag, still-used asked | #7603 | compliant | `core/module-moves.js:74,94,103`, `core/module-places.js:29` |
| Rename into a device's folder | #7409 | partly | `core/import-source.js:130` renamedPath: a single device only |
| A signal renamed everywhere (FSM, ASM, Petri net) | #7644 | compliant | `core/rename-signal-project.js:80`, `web/js/signal-rename-ui.js:35`, `server/mcp-signal.js` |
| Docs, guide and MCP texts of the model; the implicit node gone | #7200 (open) | partly | step 3 open: `core/project-bench-model.js:43` |

### 1.3 Generated code, the language and the VHDL standard

| Decision | Source | Status | Where |
|---|---|---|---|
| A drawing's HDL always generated from it, remade on read | CLAUDE.md, #231 | compliant | `core/drawing-sync.js:338` adoptDrawing |
| Regenerated whenever the drawing changes; a hand edit kept in a version | #5872, #7189 §3 | compliant | `core/drawing-sync.js:103`, `core/hdl-cache.js` |
| A CPU drawing's code, its `silinx-sync` line | #7645, #7647 | compliant | `core/drawing-sync.js:268-330` |
| A microcontroller's listed drawings made in its build | #7388 | compliant | `core/listed-code.js:34` |
| A deleted target made from its badge and before the flows; `make_target` | #7708 (open) | not implemented | `core/drawing-sync.js:350` (draft PR 7711) |
| FPGA HDL remade on read, CPU code on click or flow | #231, #7708 (12-07) | compliant | `core/drawing-sync.js:350`: the maintainer's ruling on #7708 |
| Eject | #7193 | diverges | `web/js/eject-ui.js:17`, `server/mcp-convert.js:166`, `core/eject.js:23` |
| One generated file per (module, language), under its module | #7189 §3, #7193 | decision outdated | superseded on 2026-12-06 (HDL needs no extra file); `core/view-hdl.js:130` |
| The VHDL standard the project's | #6147 | decision outdated | now the project's default; the device's wins (#7192, #7629, #7710) |
| Language defaults per kind of device, in the preferences | #7192 | compliant | `core/device-languages.js`, `server/toolchain.js:139,322` |
| A device added takes its kind's default | #7192 | partly | a new processor board project ignores the C / C++ default (`core/processor-board.js:212`, `server/mcp-processor.js:21`) |
| Properties ▸ Language, its badge, `(default)` | #7192, #7629 | compliant | `web/js/design-system.js:141,263`, `core/preferred-language.js:34` |
| Language changed: drawings regenerated, a microcontroller's sources refuse | #7189 §4 | compliant | `core/bench-layout.js:48` langChangeRefusal, `server/mcp-circuit.js:139` |
| A multi-device example's device carries the standard | #7544 | compliant | `examples/` |
| A drawing under a VHDL-93 FPGA stays VHDL-93 | #7710 | diverges | `core/drawing-sync.js:219` toVhdl2008 |
| A per-drawing language over the device's | #7189 §4 | partly | `core/preferred-language.js:98` ownLanguage (Source Properties' own language still wins) |
| An FPGA node's build in its device's language | #7718 (open) | not implemented | `core/bench-fpga-project.js:81` nodeProject (PR 7719) |
| No generated main; an old one the user's | #7189 §5, #7197 | compliant | `core/project-open.js` |
| No wizard creates a top | #7189 §5 | diverges | `core/processor-board.js:209`, `core/zynq-ps.js:171` (starter programs) |
| The Zynq PL wrapper an internal file; the PS program in `<id>/ps/` | #4686, #7189 | compliant | `core/zynq-pl-top.js`, `core/bench-fpga-project.js:84` |

### 1.4 Co-design

| Decision | Source | Status | Where |
|---|---|---|---|
| One scheduler, one worker | #4695, #7189 §7 | compliant | `core/bench-sim.js`, `web/js/system-remote.js:15` |
| ESP32 in MicroPython (WebAssembly); AVR first | #4695 | compliant | `core/bench-sim-esp32.js`, `core/bench-sim-avr.js` |
| A System document as a multi-device project's top | #4695 | decision outdated | the bench (#6431, #6477, #6590, #6678) |
| No new System documents | #6590, #6678 | partly | `core/processor-board.js:212` writes `<name>.sys.json` |

### 1.5 MCP parity, sizes and the rules

| Decision | Source | Status | Where |
|---|---|---|---|
| Change… a device in the MCP | #2674, #7604 | partly | `server/mcp-device-change.js:37` (`change_device`): shared rules, its steps written twice |
| Delete a device, Remove, Move to, renames, signal rename, language, Implement in…, Eject in the MCP | #2674 | compliant | one core function each (`core/device-remove.js`, `core/project-entries.js`, `core/module-moves.js`, `core/rename-signal-project.js`, `core/implement-in-apply.js`, `core/eject.js`) |
| `new_source` as the dialog | #2674, #7710 | partly | `server/mcp-new-source.js:148` (the project's language, not its place's device's) |
| The Parts panel's chips in `circuit_parts` | #2674, #7662 | partly | `server/mcp-circuit.js:256` (no `chip:` listed or found by `query`) |
| Parity checked by a test | #2674, #4751 | partly | `core/mcp-parity.js`, `test/ui/mcp-parity.test.js`: the menu bar only |
| The MCP's instructions current | #2674, #6906 | partly | `server/mcp.js:77`: no `change_device`, `rename_signal`, `set_device_languages` |
| The editors' selection view-only | #7707 | compliant | `core/mcp-parity.js:11` (EDITOR) |
| Start-up budget | #5093 | compliant | `test/boot-size.test.js:20`: 682 / 682 modules, 3644 / 3650 KiB (no headroom) |
| Code size: 1000 lines a file, 300 a function, no exceptions | #405 | compliant | `test/code-size.test.js` (its DIRS leave out three packages' `src/`, all small) |
| Release zip 54 MB | #7688, #7689 | compliant | `test/release/release.test.js:44` (`appMB` 160 near its limit) |
| The examples, their order | CLAUDE.md | compliant | `core/examples.js:7`, `test/examples-lib.mjs:14` |
| The toolchain's targets as CLAUDE.md lists them | CLAUDE.md | diverges | `test/examples-lib.mjs:23,66,70` (Mimas V2, EDGE Spartan 6, GateMate, MachXO not named) |
| `GET /templates` as PROJECT.md lists it | PROJECT.md | diverges | `server/server.js:277` (the `-fpga` names and the other kinds) |
| One interface | #6331 | compliant | `web/js/silinx.js:17` |
| Changelog fragments | CLAUDE.md | compliant | `test/changelog-fragments.test.js` |

**Counts** (75 items): compliant 43, partly 16, not implemented 3, diverges 8 (5 in the code: the release's Parts
panel, Implement in…, Eject, #7710's VHDL-93, starter tops; 3 docs against the code: the migration's timing, CLAUDE.md's
targets, `/templates`), decision outdated 5.

---

## 2. Details of the items not compliant

### 2.1 VHDL-93 drawings made VHDL-2008 again — diverges (#7710)

`toVhdl2008` (`core/drawing-sync.js:219`) upgrades the drawings of before #6820 to VHDL-2008 when
`sourceLanguageIn(pj, ownLanguage(pj, f))` is `vhdl-2008`. `ownLanguage` (`core/preferred-language.js:98`) falls back
to the project's language, never to the drawing's device (`pathDeviceLanguage`, added by #7710). In memory, on the
uart-fpga-pico example with its FPGA set to VHDL-93 and the project at VHDL-2008, `checkDrawings` said the FPGA's FSM
"is in VHDL-2008, its project's" and wrote `process(all)` into its HDL. `checkDrawings` runs on open and before every
flow, so it undoes #7710's fix every time. **The decision is right**; `toVhdl2008` should ask `fileStandard` with the
device's language.

### 2.2 Implement in… — diverges (#7196, #7197, #7427, #7428)

- **A bench module into an FPGA** (multi-device): `core/implement-in-apply.js:40` adds the module to the device's
  Modules and leaves its file in `src/`. Since #7428 a device's Modules list Library modules only: `listedFiles`
  returns it as `missing` and the build says it "is no module of the Library (lib/)". The two-scopes rules are the
  later decision: the module should move into the device's folder, or the Library be offered first (as Move to ▸ does).
- **A microcontroller**: the module's file is still moved into the device's folder (`:51`), the comment saying "until
  its code is made in its language". That code exists since #7193's step 3 (#7388), so by #7197 it can be listed now —
  or, by the two scopes, moved; the rule needs one line from the maintainer.
- In a single device project nothing is listed or moved (the device is the project's only one).

### 2.3 Eject of a CPU drawing's code — diverges (#7193)

The Design pane offers Eject for every file in `hdlToSch`, a CPU drawing's C or MicroPython included. Both
`web/js/eject-ui.js:17` and `server/mcp-convert.js:166` take any file not `.v`/`.sv` as VHDL: `ejectHdl` on `pic/fsm.c`
returns `pic/fsm_copy.vhd`, a VHDL comment over C text. Eject should keep the code's language and extension, or refuse
it with a console message.

### 2.4 The Parts panel in a release — diverges (#6906)

`web/js/circuit-parts-panel.js:348` hides every `board`, `node` and `chip` part unless `systemsOn()`; its comment cites
#5215 and #6590, from before #6906. #6906's phase 1 (and `core/mode-parts.js:27`) refuses only a second device in a
release. So a released Circuit project cannot become a single device from its bench (Design Properties still can).
Either the panel filters only when the bench has a device, or #6906 says a release hides the boards; the code is the
older rule.

### 2.5 The migration's timing — diverges (#7189, #7013)

The 12-04 comment on #7189 says the new format is written "only at the first save". The files of a single device
project of before move into its folder as it opens (`server/bench-migrate.js`, `core/project-open.js`), a version kept
first, as #7013's decision 3 asked. Nothing is lost (the version), and #7013 is the more specific decision: #7189's
comment should say so.

### 2.6 Starter tops and `<name>.sys.json` — diverges, needs a ruling (#7189 §5, #6590)

A new processor board project writes a starter program as its firmware (`core/processor-board.js:209`) and
`<name>.sys.json` (`:212`); New Source's PS Program writes a Zynq PS starter (`core/zynq-ps.js:171`). #7189 §5 says no
wizard creates a top, and #6590 / #6678 retired the System document. The starters are one-time templates the user
owns, never regenerated, which may be the intent; the `.sys.json` of a new project, and the C / C++ default it ignores
(`server/mcp-processor.js:21` refuses `language`), look like leftovers.

### 2.7 MCP parity — partly (#2674)

- **Enforcement.** `MENU_PARITY` (`core/mcp-parity.js`) and its UI walk cover the menu bar only. Every project-model
  action of this audit is a context menu's (a Design pane row, a bench part, Move to ▸) or a Properties field: their
  parity holds by convention (it held for all but the two below), with no test.
- **`circuit_parts`** lists none of the 280 chips (`chip:<part>-<package>`, the #7662 microcontrollers): a chip is
  returned only when its exact type is asked (`server/mcp-circuit.js:256`). An MCP client cannot discover them.
- **`new_source`** resolves its language from `place.lang` (`server/mcp-new-source.js:148`): a drawing under a VHDL-93
  FPGA in a VHDL-2008 project gets VHDL-2008, the dialog VHDL-93 since #7710.
- **Change…** shares its rules (`core/device-change.js`), but the order of its steps (the node renamed, its folder,
  the constraints' path, the remap, the drawings' language) is written in `web/js/device-change-ui.js` and again in
  `server/mcp-device-change.js`. Implement in…, the Library's moves and the signal rename are one core operation over
  a store, the better pattern (the November audit's §7.5).
- **The instructions** (`server/mcp.js:77`) name neither `change_device`, `rename_signal` nor `set_device_languages`
  (they are found through `tool_sets`).

### 2.8 The modes' vocabulary — partly (#6906)

`project_info` and `list_projects` still return `mode: circuit | board | system`; `list_examples` returns `modes` in
the same words, while `new_project`'s `start` takes `circuit | single | multi`. server/mcp-mode.js (removed by #7925 A3)'s header names
the Project menu's Change Mode…, gone; `web/js/menus.js:180` keeps two comments with no item after them; `new_project`'s text
says "Digital Logic". The docs too (section 3).

### 2.9 The Library's names, Make Local Copy, rename into a folder — partly (#7428, #7430, #7409)

- Import Source and the MCP's `import_source` refuse an existing path only: a module named like a Library module is
  imported (`core/import-source.js:35`, `server/mcp-transfer.js:213`), while #7428 lists import among the refusals.
- Make Local Copy works for a device's use, not the bench's (its chips retargeted), which #7430 also names.
- `renamedPath` (`core/import-source.js:130`) acts only when `deviceDir(pj)` is known, a single device project: in a
  multi-device project `u1/a.vhd` renamed `rtl/a.vhd` lands at the root. With no `constraints` entry, `deviceDir` is
  null as soon as one file is outside the folder (`lib/x.vhd`), though its comment says a `lib/` file does not change
  it; it also feeds Move to ▸ (`core/module-places.js:24`) and Remove.
- Module names are unique in the whole project, not per device: deferred by a comment on #7428, still open.

### 2.10 Bench parts: #7716 and #7662 — not implemented, partly

None of #7716 exists: boards and chips stay out of sub-circuits (`web/js/circuit-parts-panel.js:349`, #7680's rule,
which the maintainer overrode on 2026-12-07), and there is no Library sub-circuit whose instances' devices are
prefixed. #7662 shipped three bare microcontrollers; the PIC24 and STM32 chips were deferred in its defaults comment,
not confirmed by the maintainer.

### 2.11 Open work with a pull request — not implemented

- #7708: a deleted CPU target is not made from its badge nor before the flows, and there is no `make_target`
  (draft PR 7711). The asymmetry itself (FPGA HDL remade on read, CPU code on click or flow) is the maintainer's
  ruling on #7708 and is right.
- #7718: `nodeProject` (`core/bench-fpga-project.js:81`) builds an FPGA node with the project's language and standard, latent
  while nodes build with the Silinx toolchain only (PR 7719).

### 2.12 The start-up budget — compliant, no headroom (#5093)

`node scripts/boot-size.mjs`: 682 modules, 3644 KiB minified, against `{ modules: 682, eagerKiB: 3650 }`. The budget's
comment records 679 after #7107 (2026-12-03): three modules since. The next pull request that adds a statically
imported module fails, and two that each pass alone fail together on `main`.

### 2.13 Smaller items

- The per-drawing language of Source Properties (`ownLanguage`) still wins over the device's: allowed by #7189 §4's
  letter, against its spirit ("the language belongs to the device"); retire it or document it.
- Files near the 1000-line limit: `core/boards.js` 992 (grows with every board), `web/js/drawings.js` 977,
  `server/ise.js` 965, `server/projects.js` 938, `web/js/project-store.js` 928, `core/asm.js` 928.
- The release's `appMB` (160) was not raised with the zip's budget (#7688): about 159 MB by its comment's figures.
- The emulation's load warning fires below half the *chosen* rate, where #7189 §7 said real time: a nuance, not a gap.

---

## 3. Decision docs and issues to update

Docs:

- `docs/PROJECT.md`: the "mode" paragraph (Circuit, Board, System; "down drops what the lower mode has not");
  `GET /templates`' names; the Design pane's (the Library row last and only with modules, #7516; the bench's row,
  #7642); One Remove (#7625) and the signal rename (#7644); module names unique in the project.
- `docs/SPECIFICATION.md`: "New Project asks the mode first" (l. 776), the modes as what a project's circuits may hold
  (l. 1361), "New Project's System mode" (l. 2189).
- `docs/user/en/modes.md`: the Circuit row's "no board, no shield, no instrument", "In every mode", the MCP's
  `mode` / `modes`.
- `docs/user/en/ai-mcp.md`: how chips are named and found (`chip:<part>-<package>`).
- `CLAUDE.md`: the targets (Mimas V2 and EDGE Spartan 6 in `S6_TARGETS`, `GATEMATE_TARGETS`, `MACHXO_TARGETS`).
- Code comments: `core/listed-code.js:3` (a listed drawing in `src/`: `lib/` now), `core/module-moves.js:10`
  (names a `module-moves-ui.js` that does not exist: it is `web/js/library-moves-ui.js`), `core/implement-in-apply.js:4`, `core/import-source.js`
  deviceDir, `core/drawing-sync.js:5` (the project's language first), `core/processor-board.js:1` and
  `core/zynq-ps.js` (Board mode), server/mcp-mode.js (removed by #7925 A3), `web/js/menus.js:180`, `web/js/wizards.js:187`,
  `web/js/design-modules.js:3` (`common ×2`).

Issues (their text, or their state):

- #7189: §3's one file per (module, language) superseded on 2026-12-06 for HDL; the migration's files moved on open
  (#7013); §6's two views replaced by one tree (#7429).
- #7193: its body and "Done" line still ask for `name_2008.vhd` and an entry per language; what is left (Eject for CPU
  code) or closed. Open point: a VHDL-2008 Library drawing listed by a VHDL-93 device that builds with XST.
- #7197: "its source stays where it is (src/)", superseded by #7427 / #7428.
- #7198: superseded by #7429 (close). #7428, #7429: their work merged, still open.
- #5753 (project modes roadmap): superseded by #6906 (close).
- #6147: the project's standard is now the default, the device's winning.
- #4695: the System document as the top, `<name>.sys.json` and its canvas replaced by the bench.
- #7680: its bench-only rule overridden on 2026-12-07 (#7716).

---

## 4. Suggested follow-up issues

Titles only; none is filed.

1. checkDrawings' VHDL-2008 upgrade ignores the device's language: a VHDL-93 FPGA's drawings made VHDL-2008 again
2. Implement in… a bench module into an FPGA lists a non-Library module its build leaves out (#7427, #7428)
3. Eject of a CPU drawing's C or MicroPython writes a .vhd holding C (interface and MCP)
4. Parts panel in a release: a Circuit project's first board or chip offered, only a second device refused (#6906)
5. MCP new_source: its place's device language and VHDL standard, as the dialog since #7710
6. Start-up budget at 682 / 682 modules: lazy-load the newest start-up modules (#5093)
7. MCP parity for the context menus and Properties: a table and a UI walk (#2674)
8. circuit_parts lists and finds the chips (chip:*) the Parts panel offers (#7662)
9. Change… a device: one core operation for the interface and change_device (#7604)
10. Import Source and import_source refuse a Library module's name (#7428)
11. Rename into a device's folder in a multi-device project; deviceDir with a lib/ file and no constraints (#7409)
12. The modes' words after #6906: project_info's mode, list_examples' modes, the docs and comments
13. New processor projects: no <name>.sys.json, the C / C++ default; a ruling on starter tops (#7189 §5)
14. Make Local Copy for the bench's use of a Library module (#7430)
15. Issue triage after the project model: close #5753, #7198; update #7189, #7193, #7197, #4695, #6147
