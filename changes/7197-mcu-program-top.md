In short:
- Set as Top Module on a microcontroller's program (main.py, a sketch's .ino, a C or assembly source) makes it the program its board runs.

In detail:
- **A microcontroller's program as its top (part of #7197, #7189's phase 9):** Set as Top Module on a program source of a microcontroller's folder (the Files view, the MCP's set_top with its path) makes it its node's program: its firmware built from it (an Arduino's or a PIC24's .hex, an STM32's .elf, named after it in its folder; a MicroPython board's the .py itself), written on its bench's part, what the build and Try it choose its program by; again: already; a file that is no program of its node refused, said (`core/system-top.js` nodeTop's microcontroller, programFirmware; a node's top by its kind, a table). Portuguese. Tests: system-top, mcu-top (the MCP), UI mcu-top.
