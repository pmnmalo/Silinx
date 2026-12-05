In short:

- The MSP430 LaunchPads, the MSP-EXP430G2ET and the MSP-EXP430FR2433, are processor boards: New Project's Board Type
  MSP430 LaunchPad, their programs in C and assembly built by TI's msp430-elf-gcc (in the browser too, nothing to
  install), emulated with their LEDs and buttons, drawn as they are, debugged; Program comes next.

In detail:

- **The MSP430 LaunchPads as processor boards (#6648, phase 4b):** core/system-doc.js MCU_BOARDS (their device, their
  BoosterPack header pins named P1_0 as Energia names them, their LEDs, buttons and pull-ups, their UARTs, their
  crystals not connected), the node kind `mcu:msp430` (core/system-kinds.js), their build (core/system-plan.js
  nodeMsp430, core/msp430-node-build.js: their folder's C and assembly by @silinx/msp430-gcc with -g, the .hex and the ELF
  kept for the debugger, the memory report; server/msp430-node-build.js on the local server, web/js/msp430-gcc-browser.js
  and its worker in the browser, embedded in the single-file edition), the build plan's lines, Check Bench's warning
  while not built, Program's refusal until the next phase. Their System node reads an ELF too and has its debugger
  (core/msp430-debug.js: breakpoints, steps, the call stack; variables and registers in the waves). Their starter's
  main.c blinks the LED by the watchdog's interval interrupt. Their drawings (web/js/emulator-msp430.js) in the System
  Emulator (each LED by its name, the buttons) and the Circuit editor (parts msp-exp430g2et, msp-exp430fr2433). New
  Source's C and assembly for an MSP430, the editor's MSP430 assembly (msp430-elf-as's: its highlighting, symbols,
  words). MCP: list_devices, new_project, run_process firmware, simulate (a button by its name, the LEDs lit). Tests:
  msp430-boards, mcp-msp430, UI msp430-board, system-sim-msp430; docs/SYSTEMS.md.
