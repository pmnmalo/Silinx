# Programming audit (25 December 2026)

What is worth refactoring or improving in Silinx's code, on `main` at commit `15810217f` (2026-12-25). It has three
parts: what the earlier audits asked for and what became of it, today's findings with their evidence, and a proposed
order of work. The order is a proposal: the maintainer decides what is done, and no issue is open for it.

How it was made: every source file was parsed, and its imports, its functions and their copies were compared by
program. The git history since 25 November (3248 commits) was counted. The findings that matter were then read by hand.
"Reproduced" means the fault was made to happen; "by reading" means it was only seen in the code. The test suites were
not run for this report, and no board, ISE, Vivado or Quartus was used. Counts of copies and of error handling come from
the programs and are approximate.

Contents:

- [Sumário executivo](#sumário-executivo)
- [Executive summary](#executive-summary)
- [1. The earlier audits](#1-the-earlier-audits)
- [2. Findings](#2-findings)
- [3. Proposed order](#3-proposed-order)
- [4. What to leave as it is](#4-what-to-leave-as-it-is)

---

## Sumário executivo

**Veredicto.** O código está em bom estado: os limites de tamanho são cumpridos, as camadas (`core/`, `web/`, `server/`,
pacotes) estão separadas e há pouco código copiado letra por letra. Não é preciso uma refatoração geral. O que custa
tempo, ou já causou erros, está em quatro sítios:

1. **Os tipos de desenho estão escritos à mão em 45 ficheiros**, com cerca de dez listas diferentes. Três erros
   reproduzidos vêm daqui: a exportação para ISE levava ficheiros que só o Silinx lê, os mapas de registos não são
   juntados objeto a objeto no Git, e Implement in… toma-os por módulos escritos à mão.
2. **Acrescentar uma placa de processador é caro**: as últimas mudaram entre 15 e 50 ficheiros de código e entre 29 e 51
   de testes.
3. **Os testes repetem os seus auxiliares**: a função que chama uma ferramenta do MCP está copiada 134 vezes.
4. **Os três compiladores C, os programas das placas e os fluxos Vivado e Quartus** são quase cópias uns dos outros.

A ordem proposta tem seis fases de pull requests pequenos que não mudam o comportamento. As duas primeiras são as que
mais rendem para o seu risco.

## Executive summary

**Verdict.** The code is in good shape: the size limits hold, the layers (`core/`, `web/`, `server/`, the packages) are
separate, and little code is copied word for word. No general refactoring is needed. What costs time, or has already
caused bugs, is in four places:

1. **The kinds of drawing are written by hand in 45 files**, in about ten different lists. Three reproduced bugs come
   from it: the Xilinx ISE export carried files only Silinx reads, register maps are not merged object by object in Git,
   and Implement in… takes them for hand-written modules.
2. **Adding a processor board is expensive**: the recent ones changed 15 to 50 source files and 29 to 51 test files.
3. **The tests repeat their helpers**: the function that calls an MCP tool is copied 134 times.
4. **The three C compilers, the boards' firmware builds and the Vivado and Quartus runs** are near copies of each other.

The proposed order has six phases of small pull requests that change no behaviour. The first two give the most for their
risk.

---

## 1. The earlier audits

| Audit | State | What is left |
|---|---|---|
| #1242, code audit (October) | closed, its findings fixed | nothing required; five spots it called suspicious were never confirmed or filed |
| #405, files and functions split | done | nothing: its lists of exceptions are empty, and a test keeps them so |
| #5902, architecture (November) | closed; about half of its roadmap done | see the table below |
| #7720, technical compliance (December) | its 15 follow-ups were filed (#7723 to #7737) and all are closed | nothing |
| #8926, conformance (18 December) | closed | its follow-ups were not checked one by one here |
| #9330, findings of 21 December | open, one line left | F3: three test files that need the real compilers. F4 looks done: the nightly runs `test:schematics`, `test:diagrams` and `test:hls` |
| #9990, findings of 22 December | open | #9697 (VHDL type checks), #9759 |

The broad refactoring discussed on 21 December was not started. Section 3 is meant to replace it.

### The architecture audit's roadmap (#5902), item by item

| Recommendation | State today |
|---|---|
| Tests that guard the lists (families, architectures, constraints formats, registries, start-up size) | done |
| A shared list of the expected boards for the tests | open: finding 2.2 |
| A guard on the page scripts' import cycle | open: finding 2.7 |
| The page's start-up made lighter | done: 630 modules for a limit of 636 |
| One registry of the device classes | `core/device-classes.js` exists; #7899 is open for the rest |
| One contract for the bench's nodes | done: `core/bench-kinds.js` |
| Migrations of the project's format; one project store with adapters (#9761) | done |
| One table of the source types | done: `core/source-types.js` |
| One table of the drawing kinds | open: finding 2.1 |
| One description per board | open: finding 2.2 |
| One registry of the file formats | open; the constraints formats alone have theirs |
| JSON Schemas; one `checkProject()` | open; no fault found today that they would have prevented |
| The HDL package with an entry of its own | open: finding 2.6 |
| `core/` in folders | open: 1132 files directly in it; section 4 |
| What concerned the project modes and the System document's own editor | no longer valid: the modes are gone (#6906) and the bench took the System document's place |

---

## 2. Findings

Each has its evidence, the gain, the risk, the size (small: one pull request; medium: two to five; large: more) and what
protects the change.

### 2.1 The kinds of drawing are written by hand in 45 files

**Evidence.** A pattern such as `/\.(sch|asm|fsm|tt|bool|pn|circ)\.json$/` is on about 53 lines of 45 files of `core/`,
`web/js/` and `server/`, in about ten different subsets. Nothing says which differences are meant. Each new kind (the
Petri net, the circuit, the register map) reached some of the lists and not others:

- **Reproduced:** the Xilinx ISE export carried Petri nets, circuits and stimulus files. The server and the browser
  edition each had a list, and the two differed: the browser edition exported the bench too. Filed and fixed apart (#10553).
- **Reproduced:** register maps are missing from `DRAWING_RE` (`core/drawing-merge.js`), and from its copy in
  `web/js/merge-dialog.js`. When two people each add a register at the same place, they get a text conflict; a drawing
  would have been merged object by object. Adding the kind to the list is not enough: both registers get the same address,
  and a rule for that is needed. Filed with a proposal (#10555).
- **Reproduced:** `VIEW` in `core/implement-in-apply.js` has no register map either, so Implement in… refuses one for a
  microcontroller as "a hand-written VHDL or Verilog module". Filed and fixed apart (#10556).
- `docPath` exists five times with different kinds (`web/js/app.js`, `collab-follow.js`, `collab-share.js`,
  `docs-written.js`, `project-watch.js`).

**Proposal.** A new module of `core/` for the drawing kinds: one row per kind, with its facts (it is merged by objects, it generates HDL, it is
a document with an editor, only Silinx reads it), and the patterns made from the rows. A test then refuses a new pattern
written by hand, as `test/constraints-ext-lists.test.js` does for the constraints formats.

**Gain:** high; a new kind is one row, and this family of bugs ends. **Risk:** low, if each list is replaced with exactly
what it holds today, and each difference that is a fault is fixed in a pull request of its own. **Size:** medium.
**Protected by:** the tests of each caller, and a table test of the old patterns against the new ones.

### 2.2 A processor board is described in many places

**Evidence.** Files changed by the commits that added the last boards:

| Board | Source files | Test files |
|---|---|---|
| Mega 2560 | 50 | 29 |
| PICDEM 2 Plus | 48 | 43 |
| Black Pill | 37 | 39 |
| Nucleo-F446RE | 36 | 37 |
| PICDEM 4 | 28 | 30 |
| D1 mini | 25 | 47 |
| Nano 33 BLE | 25 | 51 |
| XIAO ESP32-S3 | 18 | 45 |
| XIAO ESP32-C3 | 17 | 45 |
| Nano ESP32 | 16 | 50 |
| ESP32-C3 SuperMini | 15 | 45 |
| NodeMCU | 15 | 46 |

Some of these brought a new chip as well, which accounts for part of their number. The rest is the board's facts, spread
out: about nine modules of `core/` name nearly all 28 processor boards (`processor-board`, `bench-doc`, `bench-usb`,
`board-chip-mcu`, `boards-mcu`, `circuit-boards`, `circuit-cables`, `circuit-part-info`, `mcu-memory`), each for one fact:
the node's name, the memory, the cable, the USB identity. In the tests, 20 files name nearly all of them, many only
to count them or to compare an error message that lists them.

FPGA boards are much cheaper: the 60 of them are named together in 3 source files and 7 test files. The model to copy
already exists.

**Proposal.** Two steps, each useful alone:

1. **The tests:** one list of the expected boards, written by hand and apart from the code, used by the 20 files.
2. **The code:** one row per processor board in `core/boards-mcu.js` that holds those facts, and the other modules
   reading it, one fact per pull request.

**Gain:** high while boards are being added. **Risk:** low for the tests, medium for the code. **Size:** medium, then
large. **Protected by:** `test/registries-agree.test.js`, and a comparison of every fact of every board before and after.
**Wait for:** the split of `core/circuit-boards.js` (#10534) and the board work in progress.

### 2.3 The tests' helpers are copied

**Evidence.** The function that calls an MCP tool (`call`) is copied word for word in 134 test files, and in a second form in
84 more. The one that expects success (`ok`) has 228 copies, the one that expects a refusal 38, and the one that reads the
console in the UI tests 88.

By `test/timings.json`, the whole suite is about 27 hours of test time. The examples on every board take 6.8 of them, the
toolchain 4.8 and the UI tests 3.6. The slowest file takes 807 s, and the limit is 900 s
(`examples-nextpnr-s6-pack-atlys-clock`).

There are 421 fixed waits in 237 UI test files and 328 in the unit tests. Since 1 December about 183 "CI failed" issues
were opened, mostly for the unit and UI jobs. How many come from a fixed wait was not measured.

**Proposal.** One helper module for the MCP tests and one for the UI tests, adopted file by file as the files are
touched, with a test that refuses a new copy. For the waits, take the files that failed most in CI first and wait for
the condition in place of the time.

**Gain:** medium; a change of the MCP's answer is made once. **Risk:** low. **Size:** small for the helpers, large
for all the files, with no hurry. **Protected by:** the tests themselves.

### 2.4 Near copies: compilers, firmware builds, vendor tools

**Evidence.**

- The three compiler packages (`avr-gcc`, `msp430-gcc`, `xc16`) share `tool`, `runTool`, `walk`, `dataSize` and
  `factoryOf`. Their browser wrappers are alike too, and so are their three workflows: about 60 changed lines of 88.
- The firmware builds `core/rp2040-device-build.js`, `stm32-` and `esp32c3-` are 67 to 79 % alike, and the server's four
  follow the same shape.
- `runQuartus` (`server/quartus.js`) and `runVivado` (`server/vivado.js`) are about half alike. The function that splits
  a tool's output into lines is written four times (ISE, the open flow, Quartus, Vivado).
- Three small JSON records (back-ups, board serials, trust) each have their own `write`. (Corrected: the part library is not
  a fourth, it keeps one file for each part.) Each queues its
  own writes inside one process only. By reading: the server and `silinx mcp` running together could lose an update.

**Proposal.** One shared module for each group. Start with the line splitter and the JSON records, where a fault in one
copy is a fault in all.

**Gain:** medium. **Risk:** low for the records and the splitter, medium for the compilers, whose packages are published
apart. **Size:** small for each group. **Protected by:** `test/avr-gcc*`, `msp430*`, `xc16*`, `test/quartus.test.js`,
and Vivado's and ISE's runs at night.

### 2.5 Files that change most, and files near the limit

**Evidence.** Since 25 November:

- `web/js/app.js` changed 111 times and has 999 lines of 1000. The next line added needs a split first.
- `core/circuit-part-info.js` changed 73 times, 52 of them together with its translations (`i18n-circuit.js`): a part's
  text and its translation are two files for one fact.
- `core/circuit-boards.js` and `web/js/circuit-draw-board.js` changed together 43 times.

Also near 1000 lines: `elaborate.js` (996), `elab-expr.js` (993), `server/ise.js` (991), `circuit-boards.js` (971) and
`timing.js` (967). Five functions are at the limit of 300 lines (`analyzeVhdl`, `mountCircuitEditor`, `mountISim`,
`mountSchEditor`, `mountTtEditor`) and nine more are within four lines of it. Two pull requests can each pass the limit's
test and break it together (#10424).

**Proposal.** Split `app.js` and `server/ise.js` before the next feature needs it. `circuit-boards.js` has its issue
(#10534). Leave the HDL files to the sessions working on them.

**Gain:** medium; it removes the forced split in the middle of a feature. **Risk:** low, by CLAUDE.md's rules for splits.
**Size:** small for each file. **Protected by:** `test/code-size.test.js`, `test/app-modules.test.js`, the UI tests.

### 2.6 Dead code

**Evidence.**

- 129 modules only re-export another. **61 of them have no importer at all**: 56 in `core/`, left from the move of the HDL
  front end to its package, and 5 in `server/`.
- The 56 stay because `test/silinx-hdl-package.test.js` asks for an old path in `core/` for every module of the package.
  So each new module of the package adds one more unused file.
- `core/bench-sim-remote.js` is used only by a test; the application uses `core/bench-host.js`.
- 164 exported names are used only by tests. Many are there for that reason, and are not a fault.

**Proposal.** Remove the five of `server/` now. For the 56, change the package's test so that it asks for an old path only
where something still imports it, then delete the rest. Decide whether the test of `bench-sim-remote.js` still proves
something `bench-host.js`'s tests do not; if not, remove both.

**Gain:** small, but constant. **Risk:** very low. **Size:** small. **Protected by:** `test/imports-exist.test.js`,
`test/layering.test.js`. **Ask first:** the HDL package belongs to another group of sessions.

### 2.7 Import cycles

**Evidence.** There are 51 cycles of static imports. The largest in `web/js/` has 58 modules, down from 65 in November. The
schematic editor's has 19 and SSim's 17. The layers themselves are clean, and a test keeps them so.
`test/core-imports-alone.test.js` already prevents the faults a cycle causes at load time in `core/`.

**Proposal.** Only a guard: a test holding today's largest size, which may go down and not up. Take the cycle apart as
`app.js` is split, not for its own sake.

**Gain:** small. **Risk:** none. **Size:** small.

### 2.8 Failures that say nothing

**Evidence.** There are about 420 empty `catch` blocks and 340 empty `.catch()` in the application. Most of those read
are clean-up, where silence is right. These are not:

- **Reproduced:** in the browser edition, Rename Project ignores a failure to move the project's versions, and Delete
  Project a failure to forget them (`web/js/api-local.js`). The user is told all went well, the versions stay under the
  old name, and the next project of that name gets them. Filed and fixed apart (#10557).
- **By reading:** `core/project-open.js` takes back a failed move of the files and ignores a failure of the taking
  back. Its message still says the files were "left as they were".

**Proposal.** Both say what was not done, in the console. No rule for the rest: a comment on each would cost more than it
gives.

**Gain:** small, but it concerns lost work. **Risk:** low. **Size:** small. **Protected by:** a new test for each, with
a store that fails.

### 2.9 Smaller copies

- `rowTags` is the same function in `web/js/processes.js` and `web/js/task-hierarchy.js`; its place is
  `web/js/tree-badges.js`.
- The size of a chart's box is worked out two ways: `core/asm-layout.js` measures the condition as written,
  `web/js/asm-editor.js` as drawn. By reading, the MCP's arrange can therefore space boxes a little differently.
- `portBits` and `iostandardOf` are in both `qsf.js` and `xdc.js`; `highestBit`, `dcmCfg` and the hexadecimal file readers
  exist twice each.
- The two npm release workflows differ in 59 of about 82 lines, mostly names, and `yosys-update` and `nextpnr-update` have
  the same shape.

**Gain:** small. **Risk:** very low. **Size:** small, each when its file is next touched.

---

## 3. Proposed order

Small pull requests that change no behaviour, each phase useful if the next is never done.

| Phase | Work | Findings | Size | Why here |
|---|---|---|---|---|
| 1 | The table of drawing kinds and its guard; then register maps merged by objects (#10555), as a fix of its own | 2.1 | 3 to 5 PRs | it has caused bugs, and its risk is low |
| 2 | The tests' list of expected boards; the MCP and UI helpers, with a guard against new copies | 2.2 (tests), 2.3 | 3 or 4 PRs, then as files are touched | every new board and tool gains at once |
| 3 | The silent failures; the JSON records; the line splitter | 2.8, 2.4 | 3 or 4 PRs | they concern lost work |
| 4 | `app.js` and `server/ise.js` split; the guard on the cycle | 2.5, 2.7 | 3 PRs | before a feature needs it |
| 5 | One row per processor board, one fact per pull request | 2.2 (code) | 6 to 9 PRs | after #10534 and the boards in progress |
| 6 | The compilers', firmware builds' and vendor runs' shared parts; the unused old paths of `core/` | 2.4, 2.6 | 5 to 7 PRs | after a word with the HDL sessions |

**Recommendation:** approve phases 1 to 3, and decide on 4 to 6 when they are done.

Three questions for the maintainer:

1. Phases 1 to 3 without asking at each one, or one at a time?
2. Two people each add a register at the same address: should the merge move the second to the next free address and say
   so (#10555)? The proposal says yes.
3. May the unused old paths of the HDL package in `core/` be deleted? Only code outside this repository could still use them.

## 4. What to leave as it is

- **`core/` in folders.** With 1132 files, it would change nearly every import in the repository and conflict with every
  open branch, for no fault it would prevent.
- **JSON Schemas for the documents.** Each reader already checks its document. No fault found today would have been
  prevented.
- **`sim-coverage.js` and `sim-debug.js`.** They look alike, but their differences appear to be meant.
- **The 164 names exported for tests.** Hiding them would mean testing less, or testing through more code.
