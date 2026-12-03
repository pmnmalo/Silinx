In detail:

- **The Blue Pill programmed through its serial bootloader (#6647, phase 4):** `core/stm32-uart-boot.js` speaks ST's
  AN3155 protocol to an STM32's system bootloader on USART1, through a USB-serial adapter on PA9 and PA10 at 8E1. The
  board's BOOT0 is set to 1 and its reset pressed.
  - The bootloader is found with 0x7F, and its version and commands are read. Its PID is checked against the
    project's part.
  - The pages (Erase, the F1's bootloader 2.2) or the sectors (Extended Erase, the F4's 3.1) that the program touches
    are erased. The program is written in blocks of 256 bytes with their checksums, read back and compared, and
    started by Go. The console reminds the user to set BOOT0 back to 0.
  - `core/stm32-uart-boot-sim.js` is a simulated bootloader in front of the Cortex-M emulator's flash, for the tests.
  - `serialTransport` (`core/stk500.js`) takes a parity.
  - Program in the interface and the MCP come with the boards' phase.
- **Its tests (#6647):** stm32-uart-boot. A clang-built program is loaded into each part, verified, started and run,
  through a fake Web Serial port opened at 8E1, and a second program replaces the first. Each failure is said: no
  bootloader (BOOT0 at 0), another part, a program outside the flash, a refused write.
