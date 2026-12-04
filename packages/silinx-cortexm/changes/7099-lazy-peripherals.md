In short:

- The STM32 and RP2350 parts run two to five times faster: their peripherals are told the cycles run only when
  their next event is due, or before the program reads or writes one of their registers, with the same run.

In detail:

- **The peripherals told lazily (#7099):** the core keeps the cycles its tickers were not told yet (`cpu.lag`,
  `src/cpu.js`) and gives them at once when the tickers' next event is due (a cycle early: a `next()` is rounded up),
  before a device's register is read or written (the bus's `onDevice`, `src/bus.js`), at a reset, at the end of a
  `run` or `runTo`, and when a pin's input or an analog voltage is set from outside; a character from a terminal or a
  USB event asks the next event again. `Stm32` and `Rp2350`'s `ps` is a getter (the time told plus the lag's), and the
  time told is counted from the clock's last change (`since`), the same however the cycles were told.
  - The Nucleo-F401RE at 16 MHz (SysTick, TIM3's PWM, USART2) went from 35 % of real time to about 120 % in Node;
    the Blue Pill at 72 MHz from 9 % to 43 %, its core's interpreting now its time; the RP2350's MicroPython tests
    twice as fast.
  - The same pin changes, characters, log, cycles and instructions as told after each instruction. The RP2350's UART
    edges that fall on a cycle's boundary are handled at its end now, as its bits' times say; the old run's sum of
    1302 subtractions could put one an instruction later.
- **Its tests (#7099):** cortexm-speed. The Nucleo, the Blue Pill and the RP2350 run told lazily and told after each
  instruction, with the same events, and far fewer tickings than instructions; the Nucleo's speed is checked loosely.
