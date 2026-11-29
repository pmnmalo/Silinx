In short:

- A PIC24 node's assembly program is built by Compile Firmware with Silinx's own PIC24 assembler: no XC16, and in the
  browser edition too. The Explorer 16/32 examples build in Silinx.

In detail:

- **A PIC24's assembly built by silinx-pic24's assembler (#5932, closes #5931):** Compile Firmware, Build All and the MCP's
  `run_process firmware` build a PIC24 node whose folder holds assembly and no C (`.s`, `.asm`) with `assembleProgram`
  (xc16-as's syntax, XC16's linker's places, #5931), with no XC16 (`core/pic24-asm-node.js`): on the local server
  (`server/xc16-compile.js`) and in the browser edition's page (`web/js/system-firmware-ui.js`). Its lines name the assembler,
  its errors and warnings by file and line, a program leaving the watchdog on warned, several assembly files refused unless
  the firmware names one. XC16 is asked for only by a node with C; the build plan says `assembled by silinx-pic24's
  assembler` (its sources the program's files); the MCP's toolchain is `pic24-asm` and `toolchain_info` says it is built in.
  The browser edition's message for a node with C says XC16 compiles its C. The Explorer 16/32 examples (blinky, traffic,
  stopwatch, clock, lock -pic24, uart-fpga-pic24) build by Compile Firmware to their shipped `.hex`, byte for byte, with no
  warning. Tests: pic24-asm-node (detection, refusals, warnings, the server with no XC16, Build All, the plan, the MCP, the
  examples), xc16-compile-server, system-plan, system-program-server; the UI test system-firmware-pic24 (the browser
  edition assembles; both interfaces, Portuguese).
