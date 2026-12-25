In short:

- On the iCEBreaker + VGA, the examples no longer start held in reset: pong, stopwatch, clock, vga, lock and selftest-fpga run
  at rest, and holding BTN_N is their first switch.

In detail:

- **The iCEBreaker + VGA's switches at one level (#10607):** the board has no switches, so New Project puts an example's on
  the buttons it leaves free. Where the first is BTN_N, active low, the top now gets `SW_LOW` true; it was false, and the
  switch read as on with nothing pressed. Where BTN1..BTN3 come first (gates, blinky, isqrt and micro80-fpga), BTN_N is no
  longer the next switch: that one is left with no pin. In *Try it*, a switch or a button with no pin rests off also where
  the design takes them active low. On a real board a switch with no pin reads whatever the pin nextpnr puts it on does, as
  before: its warning says so. An existing project keeps its pins and its levels until its constraints are made again.
