# Audit of projects with several devices (27 December 2026)

Whether a device looks and behaves the same whatever else is on the bench. The rule: a difference between a device alone and
the same device beside others is written in the specification, or it is a fault.

This is a draft: the checks on screen are still to be made (section 7). The marks are of `main` at `e14ccf304`. No fault was
corrected in this audit; each has its issue.

Contents:

- [Sumário executivo](#sumário-executivo)
- [Executive summary](#executive-summary)
- [1. How it was checked](#1-how-it-was-checked)
- [2. The faults](#2-the-faults)
- [3. A device alone and beside others](#3-a-device-alone-and-beside-others)
- [4. Identical devices](#4-identical-devices)
- [5. Many devices](#5-many-devices)
- [6. Code written twice](#6-code-written-twice)
- [7. What was not checked](#7-what-was-not-checked)

---

## Sumário executivo

**Veredicto (provisório, sem o que se vê no ecrã).** Os builds de um dispositivo são os mesmos sozinho e ao lado de outros, e
vários dispositivos iguais, com os mesmos nomes em tudo, não se confundem. À volta dos builds há 12 falhas, sete delas graves:

1. **Uma placa de processador perde as peças ligadas a ela** na simulação, assim que há outro dispositivo na bancada (#11285).
2. **Os assistentes e o Silinx HLS usam uma FPGA que não é a do projeto** (#11286, #11292).
3. **Com o mesmo nome de módulo em dois dispositivos, alguns comandos usam o do outro** (#11287).
4. **Uma FPGA sem placa ao lado de outro dispositivo bloqueia o projeto** (#11297).
5. **Uma placa copiada escreve no ficheiro de pinos da original** (#11299).
6. **Duas placas iguais trocam-se ao programar**, quando um dispositivo recebe o nome que era do outro (#11295).

A maior parte tem uma de três causas (secção 2). A versão 16.0.3 já tem as sete graves, menos a #11287, que não foi vista lá.

---

## Executive summary

**Verdict (provisional, without what is seen on screen).** A device's build is the same alone and beside others, and several
identical devices with the same names everywhere are not taken for one another. Around the builds there are 12 faults, seven
of them serious:

| Fault | Message | Issue |
|---|---|---|
| A processor board loses the parts wired to it, in simulation, once another device is on the bench | none | #11285 |
| The Clocking and Block Memory wizards write Spartan-3E code for any FPGA; the XADC Wizard is refused | none | #11286 |
| Silinx HLS shows and simulates the latency of the wrong clock and device | none | #11292 |
| A module's name in two devices: the Test Bench Wizard, Convert to and the specification take the last one's | none | #11287 |
| A bare FPGA beside another device: no device can be given a top module, nor an Arduino built | an error | #11297 |
| A copied board writes the original's constraints file | none | #11299 |
| Two identical boards are swapped when programmed, after one device takes the other's former name | none | #11295 |

---

## 1. How it was checked

The same project was made twice, once with one device on its bench and once with another placed next to it, wired to nothing.
Each task was then run on both, and the answers and files compared: only names, folders, dates and run times may differ.
The tasks were run through the MCP server's tools, on a server and a workspace made for the audit. The projects were
examples, and projects made for the audit with up to 40 devices.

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
| #11297 A bare FPGA beside another device blocks the project | high | own |
| #11299 A copied board keeps the original's files | high | 3 |
| #11295 A board's serial number does not follow a renamed device | high | 3 |
| #11296 A device given a former name takes its build and reports | medium | 3 |
| #11288 A Library module not listed by its device is lost when a second one is placed | medium | own |
| #11290 MCP tools with no argument for the device, or that refuse a lone device's name | medium | 1 |
| #11289 The first FPGA board on an empty bench does not take the name given | low | own |
| #11291 A new source goes to another folder beside a second device | low | to be decided |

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

Version 16.0.3 has #11285, #11286, #11292, #11295, #11296, #11297 and #11299 too. The others were not run on it.

**To be decided**: what a copied device is (#11299), and which folder a new source goes to (#11291).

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
what failed (#11290). The interface's speed is not measured yet.

## 6. Code written twice

| Pieces | Which should stay |
|---|---|
| The Implementation tab's tree: `buildProcesses` (`web/js/processes.js`), `nodeProcesses` (`web/js/bench-implement-tree.js`), and two `FLOW` tables | one, taking the device: #11281 |
| The Simulation tab's rows: `web/js/task-hierarchy.js` and the bench's `systemTaskTree` | one, taking the device: #11282 |
| A device's menu: `moduleContextMenu` (`web/js/design-menus.js`) and `deviceItems` (`web/js/device-menu.js`) | one list for each kind of device |
| A device's part, clock and board: read from the project in the wizards, HLS and the MCP's tools, from the bench in the builds | the builds' way, for all |

## 7. What was not checked

- **The interface**: trees, menus, badges, tabs, reloads, two tabs, Portuguese, a narrow screen, Undo and Redo, and the
  faults above as they show there. By reading, the interface takes the same path in #11286, #11287, #11292 and #11297.
- **The browser edition, and a project shared live.**
- **Two microcontrollers of different languages, with their programs.**
- **The processors' programs of a Zynq**: their compiler is not on the computer used.
- **A real board.**
- **ISE, Vivado and Quartus.** None was run.
