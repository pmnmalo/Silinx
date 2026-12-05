In short:

- An MSP430 LaunchPad is programmed by Program: by mspdebug or TI's MSP430Flasher on the local server, over the board's
  eZ-FET; in the browser edition, or with neither installed, its .hex is offered to load with UniFlash.

In detail:

- **The MSP430 LaunchPads programmed (#6648, phase 4c):** core/msp430-program.js (mspdebug's tilib driver with `prog`
  and `verify` of the node's .hex, its path quoted for mspdebug's own parser: a folder with a space or a quote in its
  name); MSP430Flasher's `-n <device> -w <hex> -v -z [VCC]`; their lines read back, their
  errors said with what to do: no eZ-FET, no target, a verify that fails), server/msp430-program.js (config.json's
  paths.mspdebug or paths.msp430flasher first, then the PATH's; Silinx installs neither; the first LaunchPad found
  programmed, a NOTE says so), Program All and Program Node (server/system-program.js: the plan says which tool is
  there), its refusal lifted (core/system-program.js). The browser reaches no eZ-FET: the browser edition's Program
  refuses it and offers its .hex, as the local server's Program does when it has neither tool
  (web/js/system-program-ui.js). MCP: program_board with node, toolchain_info's line. Tests: msp430-program-server
  (stand-ins for mspdebug and MSP430Flasher, never a real board), UI msp430-program, msp430-boards.
