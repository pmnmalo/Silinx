In short:

- **Try it on the bench:** a processor board's header pins are drawn high or low as its program drives them, as the old
  Try it view showed them; a Pico W's or Pico 2 W's LED is no longer lit by GP25 (on the real board it is its wireless
  chip's).

In detail:

- The processor boards' Try it tests moved from the old Try it view onto the bench's Try it (#8503, #8372 phase 6h):
  system-esp32, pico2, system-pico, processor-examples, msp430-board, stm32-board, system-emu, pico-debugger,
  processor-debugger, system-emu-explorer and the micro:bit's display and button A. The old view's board notes have no
  bench counterpart (the console says how each program runs); its parts' tips are #8517.
- system-esp32's ESP32 drawing test no longer measures the old view's board (514×264 on main, not 704×362, #8527): it
  asserts the bench drawing's art and its header pins' levels.
- A board's header pins are drawn at their levels while the bench's Try it runs, the circuit's own pins' way (#8514).
- The bench draws no live LED on a Pico W or a Pico 2 W: their LED is their wireless chip's, not GP25's (#8515).
