In short:

- **Circuits**: the 74193 counts down on a rising edge of DOWN while UP is high, whichever of its clocks fell last, as on the
  chip.

In detail:

- **The 74193's count direction (#8296):** its model took the direction from the clock that fell last, so a rising edge of
  DOWN while UP was high could count up. It now keeps it as the 74192's does, a latch: up while UP is low and DOWN high,
  down while DOWN is low and UP high (`core/circuit-seq.js`: the engine, its VHDL and its Verilog). Its function table gives
  the count-down and hold rows, checked against the model (`core/ic-tables-counters.js`).
