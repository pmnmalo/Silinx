In detail:

- **The uart example's test bench reads each digit from the moment its anode turns on (#6782):** `read_display`
  (`examples/uart-fpga/sim/tb_uart.vhd`) waited `until an(d) = '0'`, which wakes at any change of `an` while `an(d)` is
  still on. On the post-place & route model with its timing, the next digit's anode turned on 26 ps before digit 3's
  turned off (their clock to pad times apart), and the test bench read digit 0 in place of digit 3: "the display shows
  4417, not 01 41". The netlist was right: its post-synthesis model and this model without its SDF passed, and the
  period was met (5.5 ns for 20). #6682's netlist, one LUT more, was placed so; the one before had digit 3's anode turn
  off first. The test bench now waits for the anode to be off, then on. A test (`test/uart-example.test.js`): the
  anodes skewed by 1 ns in the RTL, the test bench passes, and the old wait misreads the display.
