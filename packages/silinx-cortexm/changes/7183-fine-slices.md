In detail:

- **Fine slices cost little (#7183):** `Stm32.runTo` and `Rp2350.runTo` no longer ask the next event again at each call,
  nor tell the peripherals the cycles left at its end: a change from outside (`setInput`, `setAnalog`, the USB host's
  bytes, a register's read or write, a reset) already does, and no event of theirs falls in the cycles left. An STM32 at
  16 MHz run in 1 µs slices went from 119 % to about 235 % of real time (308 % in 10 ms slices), its peripherals told 309
  times in 5 ms instead of 10283, the same outputs. `Stm32Node.run` copies and sorts its inputs and outputs only when
  there are two or more.
