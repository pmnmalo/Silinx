In short:

- **The System Emulator's STM32 and Pico 2 nodes run about twice as fast while a link is active** (in its fine quantum).

In detail:

- **The System Emulator's fine quantum costs little (#7183):** an STM32 node run in 1 µs slices (a link's quantum) went
  from 119 % to about 235 % of real time (308 % in 10 ms slices): silinx-cortexm's STM32 and RP2350 no longer tell their
  peripherals the cycles left at each slice's end nor ask their next event again (a change from outside does it), and
  the node contract's `run` sorts its input events only when there are two or more. The same outputs. Test:
  system-sim-stm32 (5 ms in 1 µs, 37 µs and 5 ms slices: the same outputs, the peripherals told as often).
