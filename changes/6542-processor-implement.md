In short:

- **A processor's Implement as an FPGA's:** an Arduino's, a PIC24's, a Pico's or an ESP32's Implement has a **Build**
  (its program compiled or assembled to its .hex; a MicroPython or CircuitPython program checked by MicroPython's own
  compiler) and a **Program**, with a **View Memory Report** under Build: the flash and the RAM it takes against the
  device's, a program too big warned. Compile Firmware is now Build, a processor's Program Node Program.
- **The four steps, one meaning:** Try it, Simulate, Emulate and Implement each answer the same question on every
  device; the user's guide says which.

In detail:

- **A processor node's Implement: Build, Program, its memory report (#6542, #6541's phase 1):** the Implement tree's and
  the Design pane's rows of a processor node (in a Board project and on a System's bench) are its Build (Compile
  Firmware before; a Python node's too: its .py checked, core/python-build.js) with its View Memory Report under it,
  and its Program (Program Node before; a PIC24's and a MicroPython node's disabled, said why): web/js/system-implement-tree.js,
  its report opened by web/js/memory-report-ui.js, loaded on first use.
  Every build says its memory in the console and writes it in build/nodes/<id>/memory.txt (core/mcu-memory.js): the
  flash (the ATmega328P's 32256 / 30720 bytes under Arduino's bootloader, the PIC24FJ1024GB610's 352256 program words),
  the RAM its build knows (avr-gcc's and arduino-cli's static data, XC16's linker map; an assembly program's not known),
  a Python program's files against its firmware's file system (the Pico's 1408 KiB, the Pico W's 848 KiB, CircuitPython's
  1 MiB, the ESP32's 2 MiB); a memory past its size warned, an AVR's static data past three quarters of its RAM too. A
  message on a .py is located by its file and line. The MCP: run_process firmware is the Build (a Python node's too),
  get_report memory its report (a Board project's board's by default); toolchain_info and the errors say Build. The four
  steps' meanings: docs/UI-GUIDELINES.md and the user's guide (Designing, Modes, Systems).
