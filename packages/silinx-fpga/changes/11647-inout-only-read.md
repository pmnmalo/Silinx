In detail:

- **The front end's input may say the bits of the top's inout buses that nothing drives, beside others that are driven (#11647):** `idle`,
  `[{ port, bit }]` (the bit's place, 0 the least significant). On the iCE40, the ECP5 and the MachXO2, whose synthesis made such a bit
  a constant 0, each gets a tri-state buffer that is always off, so what reads the bit reads its pin. Without it nothing changes.
- **`scriptSynthesis({ offBuffers })` (#11647):** true for a family whose synthesis needs those buffers.
