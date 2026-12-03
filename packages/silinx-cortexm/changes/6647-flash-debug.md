In detail:

- **The flash's programming and the core's halting debug (#6647, phase 4):** `src/stm32-flash.js` models the flash
  interface, moved from `src/stm32-rcc.js` (its ACR still sets the wait states).
  - The F1's FPEC: its keys (a wrong one locks it until a reset), halfwords programmed only when erased (PGERR), page
    and mass erases, a byte or word write refused.
  - The F4's: PSIZE's width (PGPERR), alignment (PGAERR), a write without PG (PGSERR), sector and mass erases, bits
    programmed to 0 only.
  - SR's flags written 1 to clear, the FLASH interrupt, the flash locked again by a reset; DBGMCU_IDCODE, F_SIZE and the
    unique ID.
  - `src/debug.js`: DHCSR's halt, resume and single step, DCRSR and DCRDR's register transfers, DEMCR's VC_CORERESET kept
    across a system reset; a probe's accesses privileged (`cpu.dbg.probe`). A store into a read-only memory goes to its
    `store` hook when it has one (`src/bus.js`).
