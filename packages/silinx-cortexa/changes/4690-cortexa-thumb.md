In short:

- The Thumb state: the 16-bit and the 32-bit Thumb instructions but the floating-point and NEON ones.

In detail:

- **The Thumb state (#4690):** `src/thumb.js` fetches an instruction and its IT block's condition, `src/thumb16.js` and
  `src/thumb32.js` (the loads and stores in `src/thumb32-mem.js`) decode it and check its registers, and the ARM state's
  code runs it. BX, BLX and a load of the PC change the state; an exception's return gives it back, with its IT block; the
  exceptions are taken in the state SCTLR.TE says. A start address with bit 0 set starts in the Thumb state.
