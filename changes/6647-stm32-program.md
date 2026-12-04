In short:

- The STM32 boards are programmed by Program: the Nucleo over its ST-Link, the Blue Pill over an ST-Link dongle or
  its serial bootloader; by the local server's OpenOCD, or from the browser.

In detail:

- **Program for the STM32 boards (#6647, phase 5b):** their nodes' Program, Program All and the MCP's `program_board`.
  - The local server finds the board's ST-Link by its USB id (the Nucleo's V2-1, a Blue Pill's V2 dongle) and programs
    the node's .hex with this computer's OpenOCD (`core/stm32-openocd.js`). Its script picks the ST-Link by its serial
    number; a Blue Pill's IDCODE is not checked, since its clones answer another. OpenOCD's lines are the run's, and
    its errors say what to do. Without OpenOCD, it says so.
  - The browser programs the node when the local server does not see the board or has no OpenOCD, and in the browser
    edition (`web/js/system-stm32-program.js`). A dialog before the node chooses the way: the ST-Link over WebUSB
    (phase 4a's `core/stlink.js`), or the Blue Pill's serial bootloader over Web Serial at 8E1 (phase 4b's
    `core/stm32-uart-boot.js`).
  - The program plan says, per STM32 node, whether this computer's OpenOCD is there (`tool`).
- **Its tests (#6647):**
  - stm32-program-server: the OpenOCD script and lines; a Nucleo programmed by OpenOCD (the stand-in), its lines and
    summary; no ST-Link, a failed verify and no OpenOCD each said; its board not seen; the MCP's `program_board` for a
    Nucleo and a Blue Pill;
  - UI stm32-program: the local server's OpenOCD; the browser over a simulated ST-Link (WebUSB) and a simulated
    bootloader (Web Serial at 8E1), the emulated part's flash the .hex's; Portuguese.
