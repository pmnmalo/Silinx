In detail:

- **The STM32 boards programmed by an ST-Link (#6647, phase 4):** `core/stlink.js` drives an ST-Link V2 dongle or a
  Nucleo's ST-Link/V2-1 over WebUSB, with its USB protocol as stlink-org and OpenOCD document it.
  - The probe is opened and its firmware checked: V2J15 for the transfer statuses, V2J26 for the F1's 16-bit writes,
    with ST's updater named. An ST-Link V3 is refused, with its alternatives named.
  - `core/stm32-program.js` halts the core as it leaves a reset and checks the part's DEV_ID against the project's. It
    erases the F1's pages or the F4's sectors that the program touches, programs them by halfwords or by words, reads
    them back, locks the flash, and resets the part to run.
  - `core/stlink-sim.js` is a simulated probe in front of the Cortex-M emulator, for the tests.
  - Program in the interface and the MCP come with the boards' phase.
- **Its tests (#6647):**
  - stlink: a clang-built program is written into the Blue Pill's and the Nucleo's parts and runs, and a second
    program replaces the first. Each failure is said: a V3, an old firmware, a busy probe, no target, another part, a
    program outside the flash, a low voltage.
  - cortexm-debug, stm32-flash: the halting debug and the flash interface.
