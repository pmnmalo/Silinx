In short:

- **Try it at 1 Hz and 10 Hz:** an FPGA board's LEDs stay lit between two clock cycles. They were dark most of the
  time at these two rates, and could go dark for an instant at the others when the computer fell behind.

In detail:

- **An FPGA board's LEDs between two clock cycles (#10301):** a frame in which the FPGA ran no clock cycle showed every
  LED dark, and a display with no anodes (`HEX0`…) blank. It now shows each at its present level, on the compiled engine
  and, when no time went by, on the event-driven one; a multiplexed display's digits stay as they were.
