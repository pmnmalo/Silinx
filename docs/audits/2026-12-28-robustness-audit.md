# Robustness audit (December 2026)

What Silinx does when things go wrong (#11260): files damaged, cut, empty or very large, the local server stopped in the middle of a command, a full
disk. Tried on `main` at `e591a04ac6` (16.1.0's notes), in Node, on a Mac. **The part that needs a browser is not done yet** (see
[Not tried](#6-not-tried)). Each fault has an issue; the small ones have a correction, a draft until 16.1.0 is published.

Contents:

- [Summary](#summary)
- [1. How it was tried](#1-how-it-was-tried)
- [2. Damaged files](#2-damaged-files)
- [3. Very large files](#3-very-large-files)
- [4. The server stopped](#4-the-server-stopped)
- [5. A full disk](#5-a-full-disk)
- [6. Not tried](#6-not-tried)
- [7. Tests kept, and proposals](#7-tests-kept-and-proposals)

## Summary

The readers are solid: in about 50,000 damaged files none ran without end, none ended the process, and nearly every one was refused or read with a
message. Saving a file, the project's versions and every Git command survive a stop at any point. What does not hold is **a command that makes, renames
or imports a project, stopped half-way**: it leaves a part of it, and nothing says so.

| What was found | What the user sees | Issue | Correction |
|---|---|---|---|
| A zip damaged on its way | imported, a file's text changed, nothing said (81 of 400) | #11404 | #11408 |
| A stop during an import, a new project or a clone | a part of a project, its name taken, or a hidden folder left | #11405 | proposal |
| A stop during a file's rename, move or deletion | the project lists files that are not there | #11406 | proposal |
| A stop during a project's rename | the project loses its trust, or stays hidden | #11407 | proposal |
| One project's bench with an empty (null) part | the whole list of projects does not open | #11410 | #11416 |
| Common HDL mistakes: `to_unsigned(3)`, `$clog2()`, `r[0];`, an error in a function called with a constant and with a signal | "Cannot read properties of undefined", not the mistake | #11414 | #11415 |
| Check Constraints on a long file | 11 s for 5000 lines of XDC; an error past about 100,000 | #11417 | #11420 |
| A C function's prototype inside a function | an internal error of Silinx HLS | #11418 | #11421 |
| A drawing's part of the type `constructor` | a JavaScript error | #11419 | #11422 |
| An ISE schematic with a name lost | a JavaScript error at import | #11423 | #11425 |
| A Boolean drawing of 16 inputs and 1000 outputs | the page or the server ends, out of memory | #11424 | proposal |

The most useful to students are #11414's: they are mistakes made in class, not damaged files.

## 1. How it was tried

- **Damaged files:** the repository's own files, each with one to four changes made at random from a seed (words taken out, put in, moved or repeated,
  the file cut; in a drawing, its JSON's values and items), read in a process with a limit of time and of memory. A fault is a JavaScript error,
  thrown or told as a message, an endless run, or the end of the memory. A seed repeats its case.
- **A stop:** the server's process ended (SIGKILL) just before the first change a command makes to the disk, then before the second, and so on to the
  last; a new server then opens the workspace. It holds when it finds what was there before the command, or after it.
- **A full disk:** imitated, never made: from the first, the second… change on, every write is refused with "no space left".

## 2. Damaged files

| Files | Cases | Faults |
|---|---|---|
| A project's zip | 409 | #11404 |
| `silinx.json` and the bench, asked for through the server's requests | 39,628 requests | #11410 (two) |
| Drawings and circuits | 10,900 | #11419 |
| VHDL and Verilog, compiled and elaborated | 20,350 | #11414 |
| HDL simulations | 1,100 | none of their own |
| Constraints (UCF, XDC, PCF, LPF, CST, CCF, QSF) | 5,400 | none |
| ISE's schematics and projects | 4,600 | #11423 |
| C and C++ for Silinx HLS | 2,550 | #11418 |
| Intel HEX files and KiCad symbols | 3,400 | none |
| Waveforms (VCD) | 1,500 | none |

An Intel HEX file's checksum is checked: each of 1,869 changed digits was refused. With the corrections joined, the last 13,500 HDL files and
12,050 of the other kinds gave no fault.

## 3. Very large files

At sizes a design can have, the readers are fast: VHDL of 2 MB with 40,000 signals compiles in 0.2 s, a schematic of 1000 symbols is checked in 0.06 s.
Two do not hold: constraints (#11417, its time grew with the square of the file) and a Boolean drawing's tables (#11424).

Left without an issue, since no design is so: one VHDL signal given 650,000 assignments (5 MB) takes more than 20 s.

## 4. The server stopped

| Command | Points | Held |
|---|---|---|
| Write a file; save the project | 3; 2 | all |
| Keep a version; restore one | 9; 18 | all |
| Git: commit, pull, switch branch | 18; 19; 23 | all |
| Git: clone | 11 | all, but a hidden folder can stay (#11405) |
| Delete a project | 7 | all |
| New file | 5 | 3 (a file not listed stays, #11405) |
| New project | 19 | 2 (#11405) |
| Import | 32 | 10 (#11405) |
| Rename a file; a folder | 4; 6 | 2; 2 (#11406) |
| Delete a file | 4 | 2 (#11406) |
| Rename a project | 6 | 4 (#11407) |

## 5. A full disk

Every command says it, and leaves the project of before or of after it, but for two: a folder's rename refused near its end leaves the bench with the
new names (it says so, #11406), and a project's rename leaves the new name in `silinx.json` (it says so too). Git's own writes were not covered.

## 6. Not tried

- **In the browser**, waiting for the browser to be free: a reload and a closed tab in the middle of work; the storage full or refused; the connection
  lost and back; the same project in two tabs; hours in one tab (memory); a slowed browser; a class sharing one project.
- Windows and Linux: the stops and the full disk were tried on macOS alone.
- A power cut, which can lose writes already made; a stop of the process does not.
- The real boards, Xilinx ISE, Vivado and Quartus with damaged projects.

## 7. Tests kept, and proposals

Two tests stay, for the nightly run: `test/damaged-input.test.js` (2,550 damaged files of six kinds, about 3 s) and `test/server-stopped.test.js` (the
commands that hold, stopped at each point, about 11 s).

Proposals, for the maintainer to decide:

1. **Make a project aside, then move it into place** (#11405): the import and the new project written in a hidden folder and renamed at the end, one
   change, as the clone already is; the hidden folders an earlier stop left go to the workspace's `.trash`.
2. **Write what a rename is about to do before doing it** (#11406, #11407): a small record that the next opening finishes or undoes.
3. **A limit on a Boolean drawing's tables** (#11424), with a message, as the HDL front end's limits.
