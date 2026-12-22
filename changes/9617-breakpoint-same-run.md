In short:

- **Breakpoints on a bench of several devices:** a Simulate run stopped at a processor's breakpoint and run on is now
  exactly the run with no stop, for the other devices too; two processors that stop together both go on.

In detail:

- **A processor's breakpoint on the bench changed the resumed run (#9617, #5497):** the stopped processor waits up to
  1 µs behind the bench's time, and its cables' changes were delivered to it before it caught up, so early by as much; in
  a short loop it fell further behind at each stop (the `uart-avr` example stopped in `loop:`: 8 of its 68 signals
  differed). It now catches up first (`core/bench-sim.js`), and a stimulus's step due at the stop is set after it. Two
  processors that stopped in one window: only the first one's stop was taken, the second stayed stopped to the run's end;
  each has its stop now. Tests on benches of two devices for the Arduino, the ESP32, the micro:bit, the Pico (CircuitPython
  and C), the PIC24, the STM32 and the MSP430: every signal as with no stop.
