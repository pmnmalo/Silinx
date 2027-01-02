In short:

- **Assembly on the PIC32:** the Explorer 16/32 with the PIC32MX360F512L builds the assembly files (`.s`, `.S`) of its folder, with its C
  or alone, and **Try it** calls one of their routines.

In detail:

- **A PIC32's assembly (#12186):** built by GNU as with the C of the device's folder, a program of assembly alone too, its errors and
  warnings by the project's file and line. New Source, Import Source and the MCP's tools take it on this board; its editor
  has its colours, its words and its symbols. Try it, in its editor and by the MCP's `try_it`, calls a routine on the emulated chip with
  its input registers (`a0=5`) and says its registers, its memory, its pins and its cycles.
- **A `#pragma config` that only assembly has is warned of (#12186)**, in a `.s`, a `.S` or a header that only assembly includes: only a C file
  makes the setting, and without it the watchdog stays on.
