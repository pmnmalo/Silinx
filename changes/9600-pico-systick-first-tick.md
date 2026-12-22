In short:

- A Raspberry Pi Pico's program that uses SysTick gets its first interrupt a whole period after SysTick is enabled on the
  bench, as on the board, no longer at once.

In detail:

- **A Raspberry Pi Pico's SysTick on the bench: its first interrupt a whole period after it is enabled (#9600):** it came
  at once, as rp2040js counts it, in a C program and in MicroPython and CircuitPython. SysTick is now the Cortex-M0+'s
  counter (`core/rp2040-systick.js`): its reload loaded at the clock after 0, a new reload taken when it is next loaded, a
  write to its current value clearing it and COUNTFLAG with no interrupt, its value kept while it is disabled. It still
  counts `clk_sys`'s cycles whatever its CLKSOURCE says.
