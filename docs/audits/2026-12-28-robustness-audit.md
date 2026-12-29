# Robustness audit (December 2026)

What Silinx does when things go wrong (#11260): files damaged, cut, empty or very large, the local server stopped in the middle of a command, a full
disk, a page closed, cut off or slowed. Tried on a Mac, on `main` at `e591a04ac6` (16.1.0's notes) in Node and at `813ab2c49d` in Chrome. Each fault has
an issue and a correction, merged after 16.1.0 was published: 16.1.0 itself has the faults below. The tables say what was found before
the corrections.

On 29 December the trials went on, on `main` at `03925128bd` with #11549: a power cut, imitated; WebKit and Firefox; a tablet, imitated. Their corrections
(#11549, #11555, #11579, #11610 and #11626) are the last of the table below; #11556 lets the stops' tests run on Windows.

Contents:

- [Summary](#summary)
- [1. How it was tried](#1-how-it-was-tried)
- [2. Damaged files](#2-damaged-files)
- [3. Very large files](#3-very-large-files)
- [4. The server stopped](#4-the-server-stopped)
- [5. A full disk, a power cut](#5-a-full-disk-a-power-cut)
- [6. In the browser](#6-in-the-browser)
- [7. Not tried](#7-not-tried)
- [8. Tests kept, and proposals](#8-tests-kept-and-proposals)

## Summary

The readers are solid: in about 50,000 damaged files none ran without end, none ended the process, and nearly every one was refused or read with a
message. Saving a file, the project's versions and every Git command survive a stop at any point. What did not hold was **a command that makes, renames
or imports a project, stopped half-way**: it left a part of it, and nothing said so. It is now made aside and moved into place, or noted before its
first step and finished the next time.

In the browser, a full storage, a project open in two tabs, a slowed page, a class writing in one project and two hours of work in one tab all hold. What did not is a page left open
while the local server is started again, and a tab closed in the middle of a command, which now asks first.

WebKit, the engine of Safari in Playwright's build, and Firefox hold as Chrome does. A power cut, imitated, could leave every project untrusted, or a new one's files
empty. A tablet, imitated, could lose what was typed just before going to another app. The real Safari, a real tablet and a real power cut
were not tried, and the stops were not run on Windows yet ([section 7](#7-not-tried)).

| What was found | What the user sees | Issue | Correction |
|---|---|---|---|
| A zip damaged on its way | imported, a file's text changed, nothing said (81 of 400) | #11404 | #11408 |
| A stop during an import, a new project or a clone | a part of a project, its name taken, or a hidden folder left | #11405 | #11429 |
| A stop during a file's rename, move or deletion | the project lists files that are not there | #11406 | #11430 |
| A stop during a project's rename | the project loses its trust, or stays hidden | #11407 | #11430 |
| One project's bench with an empty (null) part | the whole list of projects does not open | #11410 | #11416 |
| Common HDL mistakes: `to_unsigned(3)`, `$clog2()`, `r[0];`, an error in a function called with a constant and with a signal | "Cannot read properties of undefined", not the mistake | #11414 | #11415 |
| Check Constraints on a long file | 11 s for 5000 lines of XDC; an error past about 100,000 | #11417 | #11420 |
| A C function's prototype inside a function | an internal error of Silinx HLS | #11418 | #11421 |
| A drawing's part of the type `constructor` | a JavaScript error | #11419 | #11422 |
| An ISE schematic with a name lost | a JavaScript error at import | #11423 | #11425 |
| A Boolean drawing of 16 inputs and 1000 outputs | the page or the server ends, out of memory | #11424 | #11428 |
| A new file, the server stopped between its two writes | the file is on the disk, and the project does not list it | #11517 | #11519 |
| Live sharing: a source taken off the project and added again at once | it may not come back | #11495 | #11498 |
| A project named with a date and a time (`Lab-202612281530`), deleted | gone for good, not kept in the `.trash` | #11431 | #11433 |
| The local server started again, a page left open | its unsaved changes are never saved, though it says they will be | #11445 | #11448 |
| A tab closed in the middle of Rename Module or Move to Library | the project left half changed, no question asked | #11446 | #11449 |
| New Project with the server stopped, or the storage refused | `Next >` does nothing that is seen | #11465 | #11471 |
| A console with thousands of lines | each new line lays them all out again: 1.1 ms a line at 5000 | #11484 | #11485 |
| Rename Module interrupted in the middle | the project left half changed: some of its instances with each name | #11544 | #11549 |
| Move to Library interrupted in the middle | the module's files moved, the rest not done: its device does not list it | #11608 | #11610 |
| Make Local Copy, or a move to another device or the bench, interrupted in the middle | the copy made and the Library's module still listed; the module moved, its test bench not | #11619 | #11626 |
| A power cut at the end of a new project, a clone, a project's rename or deletion, or a change of the settings | every project untrusted, the new one's files empty, the settings at their defaults | #11552 | #11555 |
| A tablet that ends the page left behind another app | what was typed in the last 0.8 s lost, nothing said | #11575 | #11579 |

The most useful to students are #11414's: they are mistakes made in class, not damaged files.

## 1. How it was tried

- **Damaged files:** the repository's own files, each with one to four changes made at random from a seed (words taken out, put in, moved or repeated,
  the file cut; in a drawing, its JSON's values and items), read in a process with a limit of time and of memory. A fault is a JavaScript error,
  thrown or told as a message, an endless run, or the end of the memory. A seed repeats its case.
- **A stop:** the server's process ended (SIGKILL) just before the first change a command makes to the disk, then before the second, and so on to the
  last; a new server then opens the workspace. It holds when it finds what was there before the command, or after it.
- **A full disk:** imitated, never made: from the first, the second… change on, every write is refused with "no space left".
- **A power cut:** imitated, never made: the server's process ended before each change of the disk and after the last; then each file it wrote and had
  not flushed to the disk is left empty or, after the last change, also cut in half or taken away; a new server then opens the workspace.
- **WebKit and Firefox:** Playwright's builds of them (27.2 and 162.0) on a Mac: not Safari itself.
- **A tablet:** imitated on a Mac, in WebKit, in Firefox and in Chrome: its screen's size and its touch; the page's process ended without a word (a tab dropped),
  stopped for 60 s and let go on (a page put behind another app); the network taken away for 20 s.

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
| New file | 5 | 3 (a file not listed stays, #11517) |
| New project | 19 | 2 (#11405) |
| Import | 32 | 10 (#11405) |
| Rename a file; a folder | 4; 6 | 2; 2 (#11406) |
| Delete a file | 4 | 2 (#11406) |
| Rename a project | 6 | 4 (#11407) |

With the corrections, every point of a new project, an import, a new file, a rename (a file's, a folder's, a project's) and a file's deletion holds, each command
stopped at each of its changes again by its own test:

- **A new project, an import (#11429):** written in a hidden folder, then moved into place by one rename. A folder that a stop leaves, a clone's too,
  goes to the workspace's `.trash` after an hour.
- **A rename, a deletion (#11430), a new file (#11519):** noted before its first step; the note left by a stop is settled at the next opening, and the console says so. A
  project's rename is settled before another project is made, imported or cloned too: a new one at the old name, made before the projects were listed,
  would have left the renamed one without its trust and with its old name.

## 5. A full disk, a power cut

Every command says it, and leaves the project of before or of after it, but for two: a folder's rename refused near its end leaves the bench with the
new names (it says so, #11406), and a project's rename leaves the new name in `silinx.json` (it says so too). With #11430 both are settled at the next opening. Git's own writes were not covered.

**A power cut**, imitated, at each change of the disk of 14 commands and after the last (#11552):

| Command | Held |
|---|---|
| Import; write, save, add, rename or delete a file; keep a version, restore one | all |
| New project; rename or delete a project | no: the trust records lost, and with them the trust of every project |
| Clone | no: the project damaged, its `silinx.json` unreadable |
| The settings; the parts library | no: back at their defaults, with nothing said; the part's file empty or cut |

With #11555 all 14 hold: each file is flushed to the disk before it is renamed into place, and its folder after it (not on Windows, which flushes no
folder). A settings or records file that cannot be read is kept beside under another name, and the console says so. What git writes itself in a project
already there (a pull, a change of branch) is not flushed by Silinx.

## 6. In the browser

Chrome, on the local server and, for the storage, on the browser edition; each trial ended by reading the project's files.

| Trial | Held |
|---|---|
| The page closed between two requests of a command | no: Rename Module makes 4 requests and Move to Library 3, and a close before the 2nd or the 3rd left the project half changed (#11446); Move Folder is one request |
| The local server stopped, then started again | no: its new token refused the page left open, for good (#11445) |
| The browser edition's storage full | yes: each refusal said, the edit kept, the close asks, saved once there is room; a new project refused with a message |
| The storage refused by the browser | in part: the page starts and the console says it, but New Project's wizard did not (#11465); IndexedDB alone refused, and the local server's page with none, work |
| One project in two tabs: the same file edited; a module or the project renamed, or the project deleted, in the other | yes: a question each time, nothing overwritten |
| The page slowed six times, 12 of the interface's main test files | yes: 106 tests pass |
| A class: a teacher and ten students typing in one file for 40 s, two of them cut off for a while, then all reloaded at once | yes: 1760 lines written, none lost or doubled, the same text in every page and on the disk; all ten back |

**Two hours in one tab**, then ten minutes of Try it left running: 5370 edits saved, 895 simulations, 299 runs of Try it and 447 changes of
project, far more than a person makes. No error and no warning. The memory was read with every document closed, after the browser's collection:

| Minutes | Page's memory (MB) | Nodes | The tab's process (MB) |
|---|---|---|---|
| 0 | 44.3 | 5,374 | 493 |
| 30 | 52.1 | 17,875 | 941 |
| 60 | 52.8 | 17,873 | 1,041 |
| 90 | 53.4 | 17,873 | 1,126 |
| 120 | 53.6 | 17,875 | 1,223 |
| 130 | 53.6 | 17,883 | 1,101 |

The page holds: it grows until the console has its 5000 lines, then by 0.8 MB in the last hour; its listeners and its two workers do not change. An
edit and its save take 0.84 s from the first to the last; a simulation goes from 0.11 s to about 0.2 s in the first half hour and stays there:
the console was then full (59 ms on an empty one, 109 on one of 5000 lines), and each line written laid all of it out again (#11484). The
correction takes that away, and a part of the simulation's slowdown with it, not all. The
process keeps memory that the browser gives back when it is asked to: in a second trial, of 20 minutes, it went from 696 to 795 MB, and back to 686.
That was not asked at the end of the two hours, whose process was larger.

The class typed in one file. A change of the project's description is another matter: in GitHub's tests, a source that an editor took off the shared
project and added again at once did not come back (#11495). Repeated with every message delayed by 5, 20 and 60 ms, 48 of 120 were lost; with the
correction (#11498), none.

The question at closing (#11449) does not cover a tab that ends without being asked: the browser stopped, or a tablet that drops the tab. With #11549 a
Rename Module that ends so is finished, or taken back, at the project's next opening, and with #11610 a Move to Library too.

**WebKit, Firefox and an imitated tablet** (29 December). On the local server and, where said, on the browser edition:

| Trial | WebKit and Firefox | Imitated tablet |
|---|---|---|
| The page closed between two requests of a command | the close asks. Left anyway: Move Folder, yes; Rename Module, yes with #11549; Move to Library, no, as in Chrome (its 3 requests are one with #11610) | not run |
| The tab closed or reloaded just after typing, both editions | yes: the close asks; 3 s later the text is saved | not run |
| The browser edition's storage full, or refused | yes, as in Chrome with #11471 | not run |
| The local server stopped, then started again | yes: the text kept, and saved once the new address is opened in another tab | not run |
| One project in two tabs: the same file edited; the project renamed or deleted in the other | yes: a question each time | not run |
| A class: a teacher and four students | yes: 590 lines in WebKit and 596 in Firefox, none lost or doubled | not run |
| Ten minutes in one tab: 642 edits, 107 simulations, 107 changes of project | yes, in WebKit; not run in Firefox: no error, the same times to the end, 412 to 538 MB | not run |
| The page ended without a word, 3 s after an edit | not run | yes, in the three browsers, both editions |
| The page ended at once after an edit | not run | no: the last 0.8 s are lost; with #11579 they are saved as the page goes behind another app |
| The page stopped for 60 s; the network lost for 20 s | not run | yes, in the three browsers |

In Chrome, the browser edition's page ended without a word was tried with its service worker taken off first: with it, the next page did not load
after the trial ended the first one's process. It loads in WebKit and in Firefox, with theirs. Whether it is the trial's own way of driving Chrome is not
known: a real Android tablet is to tell.

## 7. Not tried

- **Safari itself, a real iPad and a real Android tablet:** WebKit was Playwright's build, and the tablet was imitated.
- **Windows:** the stops are not run yet on Windows; their tests were skipped there, and with #11556 the nightly run has them. The imitated power cuts
  are skipped on Windows.
- **A full disk on Linux.** The stops themselves ran on Linux, in GitHub's tests, none skipped.
- **A real power cut**, and a disk that says it has flushed what it has not.
- The real boards, Xilinx ISE, Vivado and Quartus with damaged projects.

## 8. Tests kept, and proposals

Two tests stay, for the nightly run: `test/damaged-input.test.js` (2,550 damaged files of six kinds, about 3 s) and `test/server-stopped.test.js` (the
commands that hold, stopped at each point, about 11 s). Two more come with the corrections: the imitated power cuts' (#11555) and the writes over a file that another program has open (#11556).

Each correction has its own test too. The three proposals of this report's first version (a project made aside then moved into place, a rename noted before
it is done, a limit on a Boolean drawing's tables) are done: #11429, #11430 and #11428.

The proposal that was left, **a command of several requests noted before its first one**, is done for Rename Module (#11549), for Move to Library
(#11610), and for Make Local Copy and a move or a copy to another device or to the bench (#11626), and since for Implement in… (#11672). Remove of a used Library
module with local copies is still made step by step: one that fails is taken back, one that a stop cuts short is not.
