# Questions and answers

[User's guide](README.md)

**Do I need to install anything?** No: https://pmnmalo.github.io/Silinx/ does everything in the browser, from the
design to programming the board. Installing it ([Getting started](getting-started.md), way 2) adds the projects as
folders, AMD Vivado and Intel Quartus Prime, and the installed programming tools.

**Do I need Xilinx ISE?** Not for the Basys2, Nexys2, Nexys3, Atlys, iCEBreaker, ULX3S, STEP-MXO2, MachXO3LF Starter Kit, CrossLink-NX Evaluation Board, Certus-NX Versa, Tang Nano 9K and GateMate evaluation boards: the
Silinx toolchain builds for them (and for the Basys 3, Nexys A7, Arty A7, Zybo Z7, Arty Z7, PYNQ-Z1, PYNQ-Z2, Cora Z7, DE0-CV, DE1-SoC and DE10-Nano, each an
experimental family). Silinx no longer synthesizes with ISE 14.7 (XST): the other boards of ISE's families are for design
and simulation only. See [Boards and toolchains](boards.md).

**Where are my projects?** In the browser, unless you choose a folder of your disk (*File ▸ Open Workspace Folder…*,
Chrome and Edge). Running Silinx on your computer, in `Silinx-projects` in your user folder. *File ▸ Export Project
(.zip)…* makes a copy.

**Does it work on an iPad or a tablet?** Yes: the editors, the simulation, Try it on the board and the bitstream. Chrome on
an Android tablet programs the board too; an iPad cannot reach USB devices.

**And on a phone?** To read, try out and simulate, yes: one pane at a time, the documents read only, the waves and the
board in Try it by touch. Editing, implementing and programming the board need a tablet or a computer
([Features](features.md#on-a-phone)).

**Can I open my ISE projects?** Yes: *Import Project…* takes an ISE project (its `.xise`, or a zip), its schematics
too.

**What does Silinx send over the Internet?** The site counts its visits and what is used (a new project, a
simulation, a bitstream) with GoatCounter: no cookies, no personal data, never a project's content. The installed
application and the downloaded `Silinx.html` send nothing. The details: [the features](features.md#privacy-and-usage-counts).

**Something does not work, or I have an idea.** *Settings ▸ Help & Feedback* says where each goes and opens it on
GitHub: *Report a Bug…* (a new issue, with the version, the edition, the browser and the system filled in if you
agree), *Request a Feature…*, *Ask a Question…* and *Send Feedback…* (GitHub Discussions), and *Report a Security
Problem…* (privately, never in a public issue). A GitHub account is needed. Using Silinx in a course? Tell us too, on
[GitHub Discussions](https://github.com/pmnmalo/Silinx/discussions/151).

**Is it free?** Yes: free software, under the AGPL-3.0 licence. Your designs, and the HDL Silinx generates for them,
are yours.
