# Audit of projects with several devices (27 December 2026)

Whether a device looks and behaves the same whatever else is on the bench. The rule: a difference between a device alone and
the same device beside others is written in the specification, or it is a fault.

The marks are of `main` at `e14ccf304`, on the day of the audit, and are kept as they were. Each fault has its issue; what has been
corrected since, and in which version, is in section 9. What was not checked is in section 8, and what a second round found in section 10.

Contents:

- [Sumário executivo](#sumário-executivo)
- [Executive summary](#executive-summary)
- [1. How it was checked](#1-how-it-was-checked)
- [2. The faults](#2-the-faults)
- [3. A device alone and beside others](#3-a-device-alone-and-beside-others)
- [4. Identical devices](#4-identical-devices)
- [5. Many devices](#5-many-devices)
- [6. On screen](#6-on-screen)
- [7. Code written twice](#7-code-written-twice)
- [8. What was not checked](#8-what-was-not-checked)
- [9. Since the audit](#9-since-the-audit)
- [10. A second round](#10-a-second-round)

---

## Sumário executivo

**Estado a 29 de dezembro de 2026.** As nove falhas graves estão corrigidas em `main`. Quatro já o estão na versão 16.1.0
(#11286, #11292, #11301 e #11302), e a #11287 em parte; as outras vão na versão seguinte. As outras sete também
estão corrigidas, para a versão seguinte (secção 9). Uma segunda ronda, no mesmo dia, encontrou mais onze falhas, uma delas grave: o
Experimentar de uma FPGA sem os seus ficheiros corria o módulo de outra, sem o dizer (#11645, secção 10).

**Veredicto no dia da auditoria.** Os builds de um dispositivo são os mesmos sozinho e ao lado de outros, e
vários dispositivos iguais, com os mesmos nomes em tudo, não se confundem nos builds. À volta deles há 16 falhas, nove graves:

1. **Uma placa de processador perde as peças ligadas a ela** na simulação, assim que há outro dispositivo na bancada (#11285).
2. **Os assistentes e o Silinx HLS usam uma FPGA que não é a do projeto** (#11286, #11292).
3. **Com o mesmo nome de módulo em duas FPGAs, o painel Projeto e outros comandos usam o da outra**: abrem, mudam o nome,
   apagam e planeiam os pinos do dispositivo errado (#11301, #11287).
4. **Os comandos da caixa de pesquisa (Ctrl+K) não seguem o dispositivo escolhido**: mudam o topo de outro, e escrevem pinos
   num ficheiro que nenhum lê (#11302).
5. **Uma FPGA sem placa ao lado de outro dispositivo bloqueia o projeto** (#11297).
6. **Uma placa copiada escreve no ficheiro de pinos da original** (#11299).
7. **Duas placas iguais trocam-se ao programar**, quando um dispositivo recebe o nome que era do outro (#11295).

A maior parte tem uma de três causas (secção 2). A versão 16.0.3 já tem oito das nove graves, no que
foi visto lá, a #11301 e a #11302 incluídas; a #11287 não foi vista. O que muda na 16.1 é que dois
dispositivos podem passar a ter módulos com o mesmo nome também pelo New Source, pelos assistentes e pelo Rename (na 16.0.3,
pelo Import Source ou escrevendo no editor): a #11301 aparece mais.

---

## Executive summary

**State on 29 December 2026:** the nine serious faults are corrected in `main`. Four of them are in version 16.1.0 (#11286, #11292,
#11301 and #11302), and #11287 in part; the others go in the next version. The other seven are corrected
too, for the next version (section 9). A second round, on the same day, found eleven more, one of them serious: Try it of an FPGA whose
files were gone ran another one's module, and did not say so (#11645, section 10).

**Verdict on the day of the audit.** A device's build is the same alone and beside others, and several
identical devices with the same names everywhere are not taken for one another in their builds. Around the builds there are
16 faults, nine of them serious:

| Fault | Message | Issue |
|---|---|---|
| A processor board loses the parts wired to it, in simulation, once another device is on the bench | none | #11285 |
| The Clocking and Block Memory wizards write Spartan-3E code for any FPGA; the XADC Wizard is refused | none | #11286 |
| Silinx HLS shows and simulates the latency of the wrong clock and device | none | #11292 |
| A module's name in two devices: the Test Bench Wizard, Convert to and the specification take the last one's | none | #11287 |
| A module's name in two FPGAs: the Design pane's I/O PINS, Open and Check Syntax work on the last one's | none | #11301 |
| The same: its Rename, Remove and Source Properties | the other's file named in the dialog | #11301 |
| The search box's commands: Set as Top Module changes another device's top | names the other device | #11302 |
| The same: I/O Pin Planning writes a file no device reads | none | #11302 |
| A bare FPGA beside another device: no device can be given a top module, nor an Arduino built | an error | #11297 |
| A copied board writes the original's constraints file | none | #11299 |
| Two identical boards are swapped when programmed, after one device takes the other's former name | none | #11295 |

---

## 1. How it was checked

The same project was made twice, once with one device on its bench and once with another placed next to it, wired to nothing.
Each task was then run on both, and the answers and files compared: only names, folders, dates and run times may differ.
The tasks were run through the MCP server's tools, on a server and a workspace made for the audit, and then on screen in the
built-in browser (section 6). The projects were examples, and projects made for the audit with up to 40 devices.

Programming was checked with stand-in boards given to the functions that choose a board. No real board was used.

Already being corrected when the audit began, and not counted here: #11279, #11281 (the Implementation tab) and #11282 (the
Simulation tab).

## 2. The faults

| Issue | Severity | Cause |
|---|---|---|
| #11285 A processor board simulated by itself loses its bench | high | 3 |
| #11286 The wizards take a Spartan-3E for any FPGA | high | 1 |
| #11292 Silinx HLS schedules for the default clock and device | high | 1 |
| #11287 Commands take the last device's module of a name | high | 2 |
| #11301 The Design pane's rows act on the last device's module of a name | high | 2 |
| #11302 The search box's commands do not take the selected device | high | 1 and 2 |
| #11297 A bare FPGA beside another device blocks the project | high | own |
| #11299 A copied board keeps the original's files | high | 3 |
| #11295 A board's serial number does not follow a renamed device | high | 3 |
| #11296 A device given a former name takes its build and reports | medium | 3 |
| #11288 A Library module not listed by its device is lost when a second one is placed | medium | own |
| #11290 MCP tools with no argument for the device, or that refuse a lone device's name | medium | 1 |
| #11289 The first FPGA board on an empty bench does not take the name given | low | own |
| #11291 A new source goes to another folder beside a second device | low | to be decided |
| #11303 Tabs and the bench's live warnings do not say which device | low | own |
| #11304 An FPGA's row menu differs alone and beside another device | low | to be decided |

The causes that repeat:

1. **The project's own device is read for one device's.** With several devices a project has no top, board, constraints or
   device of its own, and its device reads as the default, an XC3S250E. Code that does not ask which device it works for
   gets that one.
2. **A module is found by its name alone.** A name is unique in its device only, and the search takes the last device's.
3. **What belongs to a device is kept by its name or copied with its part**: its build's folder, its board's serial number,
   its files' paths, or the bench it runs with.

Two of the faults stop before they do harm. The wizards' wrong primitives pass Check Syntax and Synthesize, and are refused at
Place & Route, on a Basys 3 and on a Nexys3, by a message that does not name the wizard. A device's own build of a C source is
right: only the latency shown and simulated is not.

Version 16.0.3 has #11285, #11286, #11292, #11295, #11296, #11297, #11299 and #11301 too: there I/O PINS, Open, Rename, Remove,
Source Properties, Edit Symbol and Check Syntax were run on screen, and Move to Library moves the other device's module, which
`main` refuses. Both steps of #11302 do the same there, on screen. Equal names can be made in it by Import Source and by typing
the name in the editor; New Source, Block Memory and Rename refuse them, and `main` allows them (#9242): equal names, and so
#11301, are more likely in 16.1. The others were not run on it. Every command, view and tool that finds a
module by its name alone, with its file and line, is listed in a comment of #11301.

**To be decided** on that day, and decided since (section 9): what a copied device is (#11299), which folder a new source goes to
(#11291), and one menu for an FPGA's row or the differences written (#11304).

## 3. A device alone and beside others

| Check | Same? | Held by |
|---|---|---|
| Bitstream: iCEBreaker | yes, byte for byte | `test/device-alone-beside.test.js` |
| Bitstream: Basys2, Nexys3, ColorLight i5 | yes, byte for byte | by hand |
| Bitstream: Basys 3 | yes, but for the time in its header | by hand |
| Timing, synthesis, map, place & route reports | yes (iCEBreaker, Basys2) | the same test (iCEBreaker) |
| Warnings of the build | yes | the same test (iCEBreaker) |
| Synthesize with no pin assigned | no: refused beside another device (noted on #11281) | |
| Simulation of an FPGA's test bench | yes | the same test |
| Firmware and Memory Report: Uno, PIC24, ESP32, Pico, Nucleo, G2ET | yes | by hand |
| Simulate Device and Try it of those boards, but the PIC24 | no: #11285 | |
| Rename, Move to Library, Make Local Copy, copy a file, remove and add a source | yes | the same test |
| New source | no: another folder, #11291 | |
| Clocking, Block Memory, XADC wizards, Silinx HLS | no: #11286, #11292 | |
| A device placed and taken away: the project as it was | yes | the same test |
| Export and import | yes | by hand |
| Three devices: Build All, one that fails, a Library module changed | right | the same test |
| Two Zynqs, each its own bitstream | right | by hand |
| Design pane: the menus of an FPGA's modules | yes | on screen |
| Design pane: the menu of the FPGA's own row | no: #11304 | |
| Two bare FPGAs, or a bare FPGA and a board | no: #11297 | |

## 4. Identical devices

- **FPGAs.** Three iCEBreakers and eight ColorLight i5, each with a module `top`, the same files, ports and constraints
  file's name, and a logic of its own. Each simulated and built its own; one changed was alone out of date; a test bench's
  name shared by several was asked about. `test/device-alone-beside.test.js` holds it for three.
- **Arduinos.** Three Unos with the same sketch and header names each ran their own firmware. Three wired in a chain passed
  the same signal on, with their order on the bench as made and reversed.
- **Names.** A device cannot take a name in use. One that takes a former name brings its own files, and takes the former
  device's build and board: #11296, #11295.
- **Programming**, with stand-ins, two Unos, two Basys2 and two Zybo Z7: with no serial numbers stored, one shared by two
  boards, or one board connected for two devices, nothing is programmed and the message asks for the serial numbers. With both
  stored each device gets its own board, in any order.

## 5. Many devices

Half iCEBreakers and half Unos, with small designs, through the MCP server on the maintainer's Mac:

| Devices | Build All | 1 ms of the whole bench | One device by itself |
|---|---|---|---|
| 6 | 6 s | 0.7 s | 0.1 s |
| 20 | 14 s | 0.7 to 1.7 s | 0.1 to 0.2 s |
| 40 | 49 s | 3.8 s | 0.4 s |

No limit was met up to 40, and every device was built. What becomes slow first is the simulation of the whole bench: at 6
devices a second of it already takes minutes. From 20 on, the answer of the MCP's Build All loses its last line, which says
what failed (#11290).

On screen, with 40 Basys2: the project opens in 0.2 s, its Implementation tab (365 rows) in 0.1 s, the bench in 0.3 s, and a
board pasted is in the tree after 1 s.

## 6. On screen

On the local server, in the built-in browser, in English unless said:

| Check | Result |
|---|---|
| Three FPGAs with the same names: their rows, menus and I/O PINS | #11301; the Implementation tab's I/O Pin Planning opens each one's own |
| The search box's commands on a selected module | #11302 |
| A Basys2 copied and pasted | #11299; its way round (Unset, a source of its own, Set as Top Module) gives it its own file |
| Try it of an Uno with a shield, a Basys2 beside it | #11285: the LCD blank, no inputs, no outputs |
| Set as Top Module on a bare chip | #11297: an error, not translated |
| Two Unos and two Picos with programs of the same name | each row opens its own; the tabs look the same (#11303) |
| A device renamed, and the rename undone | right |
| A device deleted, and undone | right; its open I/O Pin Planning stays open meanwhile |
| The same project in two tabs, a device renamed in one | right: the other follows, and says so |
| The page reloaded during a build | the server's step goes on, nothing says so: the same alone; a Build All's next devices are not built |
| Portuguese: the trees and the menus | translated |
| A narrow screen (420 pixels): the Design, Simulation and Implementation panels | right |

## 7. Code written twice

| Pieces | Which should stay |
|---|---|
| The Implementation tab's tree: `buildProcesses` (`web/js/processes.js`), `nodeProcesses` (`web/js/bench-implement-tree.js`), and two `FLOW` tables | one, taking the device: #11281 |
| The Simulation tab's rows: `web/js/task-hierarchy.js` and the bench's `systemTaskTree` | one, taking the device: #11282 |
| A device's menu: `moduleContextMenu` (`web/js/design-menus.js`) and `deviceItems` (`web/js/device-menu.js`) | one list for each kind of device |
| A device's part, clock and board: read from the project in the wizards, HLS and the MCP's tools, from the bench in the builds | the builds' way, for all |

## 8. What was not checked

- **The browser edition, and a project shared live.**
- **Two microcontrollers of different languages run together with their programs**: only opened, on screen.
- **On screen**: the wizards (#11286, corrected apart, with its own tests), the Simulation tab with a simulation open (#11282),
  cables drawn and checked, a device changed for another board, the Files page.
- **The processors' programs of a Zynq**: their compiler is not on the computer used.
- **A real board.**
- **ISE, Vivado and Quartus.** None was run.

## 9. Since the audit

The state on 29 December 2026. "Next version" is the one after 16.1.0: in `main`, not in a release yet.

| Issue | Severity | State | Pull request |
|---|---|---|---|
| #11286 | high | corrected in 16.1.0 | #11298 |
| #11292 | high | corrected in 16.1.0 | #11298 |
| #11301 | high | corrected in 16.1.0 | #11305 |
| #11302 | high | corrected in 16.1.0 | #11338 |
| #11287 | high | corrected in 16.1.0, but for New Source's test bench: next version | #11298, #11305, #11345 |
| #11285 | high | corrected, next version | #11372 |
| #11295 | high | corrected, next version | #11397 |
| #11297 | high | corrected, next version | #11370 |
| #11299 | high | corrected, next version | #11543 |
| #11291 | low | corrected, next version | #11542 |
| #11296 | medium | corrected, next version | #11396 |
| #11288 | medium | corrected, next version | #11545 |
| #11290 | medium | corrected, next version | #11576 |
| #11289 | low | corrected, next version | #11571 |
| #11303 | low | corrected, next version | #11535 |
| #11304 | low | corrected, next version | #11569 |

**What was decided**

- A copied board is a device of its own, with its own copies of the original's files in a folder of its own (#11299).
- A new source of an FPGA goes to its folder's `src/`, beside other devices as alone (#11291).
- An FPGA's row has one menu, alone and beside other devices, but for Design Properties…, which is
  the project's while the FPGA is alone; the specification says so (#11304).
- A Library module that an FPGA uses and does not list is added to its Modules by its build, which says so (#11288).

**Found while correcting them**, each corrected in `main`, for the next version:

| Issue | Fault | Pull request |
|---|---|---|
| #11362 | A device's rename brought by a pull, a switch of branch or a merge left its board's serial number and its build to another device | #11398 |
| #11363 | The same for a device renamed inside a sub-circuit of the bench | #11399 |
| #11511 | A renamed device's implemented design, its rows' marks and its open views stayed under its old name | #11397 |
| #11521 | A device placed or taken off with the Implementation tab in front: the tab's rows changed only when it was opened again | #11524 |
| #11522 | In Portuguese, the console named a bench's device's process in English | #11524 |
| #11539 | The MCP's `new_source`: a second device's first source was written in the first device's folder | #11542 |
| #11586 | The MCP's `edit_circuit` `copy` ignored the `label` given to it, with no message | #11596 |

Of what section 1 left out, #11282 (the Simulation tab, #11293) and #11281 (the Implementation tab, #11378 the last of its pull requests)
are corrected for the next version. Of section 7, a device's menu is one list now, `deviceItems` (`web/js/device-menu.js`);
`moduleContextMenu` is a module's own menu. In section 3, the rows of #11285, #11286, #11291, #11292, #11297 and #11304 are the same alone and beside others now,
but for that one item of #11304.

## 10. A second round

On 29 December 2026, on `main` with the corrections of section 9: what section 8 left out and could be checked with no board, by the MCP server's
tools and the code, not on screen. The state is that day's: "in `main`" is for the next version.

**Found**

| Issue | Severity | Fault | State | Pull request |
|---|---|---|---|---|
| #11645 | high | An FPGA whose folder is gone, another having a module of its top's name: Try it and Simulate ran the other's, with no message. Rename Folder took a device's folder away from it | in `main` | #11653 |
| #11641 | medium | Shared live, a device renamed by an editor lost its sources, with no message | in `main` | #11654 |
| #11631 | medium | A project renamed lost its devices' boards; one deleted left them to another of its name | in `main` | #11638 |
| #11640 | medium | The MCP's `set_top` of a C program (an STM32, an Uno R4, an MSP430) named a firmware that no build makes | in `main` | #11646 |
| #11629 | medium | The MCP's `try_it` of an FPGA alone ran it without the parts of its bench | in `main` | #11637 |
| #11630 | medium | A bare chip's own build refused beside another device, and not alone | in `main` | #11639 |
| #11642 | medium | Shared live, an editor could not change a sketch, a Python program or an assembly source | in `main` | #11652 |
| #11644 | low | The MCP's `change_device` to a chip asked for a speed grade alone, and not beside others | in `main` | #11651 |
| #11643 | low | Shared live, a device's built `.uf2` was sent to everyone. Its `.hex` stays: a follower's Try it runs it | in `main` | #11657 |
| #11660 | low | The first constraints file made for an FPGA was in its folder, not in its `constraints/` | in `main` | #11663 |
| #11655 | low | Check Bench says nothing of a device's folder that has a name no device has | in `main` | #11679 |

One correction caused a fault, #11666: #11653, for #11645, refused Rename Folder and the MCP's `rename_file` for the folder of a device alone on its bench
too, where they had renamed it. #11668, in `main`, allows it again, and the device's name, its paths and a processor board's program now follow; before
#11653 they did not. The folder of one of several devices is still refused.

#11632 is no fault: after a pull that renames a device, the build of its former name stays on the disk, and the specification says why (#11650). The MCP's
tools for captures, which #11290 left out, take a lone FPGA by its name (#11627, in `main`).

**The same, alone and beside others**

- An Uno, a Pico and an ESP32: the same output alone and on a bench of five devices of different languages.
- A project changed in ten steps on its bench: the server and the browser edition's code gave the same files.
- A device changed for another board: the same, but for #11644.

**Still not checked:** a real board, a Zynq's programs, ISE, Vivado and Quartus; on screen, the browser edition with several devices, a project
shared live, a device changed for another board, cables, and the Files page.
