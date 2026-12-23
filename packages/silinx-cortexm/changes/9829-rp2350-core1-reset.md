In detail:

- **The RP2350's core 1 reset (#9829):** forced off and on again by the PSM, its boot ROM's 0 comes in SIO's FIFO (`FIFO_ST`,
  `FIFO_RD`), which the Pico SDK's `multicore_reset_core1` waits for: MicroPython stopped there at a soft reset. Core 1
  itself is still not emulated: a program that starts it (`_thread`) now comes to the FIFO's write that says so.
