In short:

- **A potentiometer on a bench's Try it:** each click of its − or + turns it a step further, and it shows its position. So
  do a light-dependent resistor, a thermistor and a function generator's duty cycle.

In detail:

- **What a bench's parts sense, set while its Try it runs (#9270):** a part's − and + step from the value last set in the
  run; they stepped from its saved value every time, so a second click did nothing, and an analog part kept showing the
  saved one. The part shows the value set, paused too (`core/bench-sensed.js`). Power cycle or Try it stopped, the saved
  value again. The MCP server's `try_it` sets a value itself and was not affected.
