In short:

- **A short circuit over a cable is said for every board:** two boards, or a board and an FPGA, driving one wire of a cable to 0
  and to 1 at once, once, naming both pins and the cable.

In detail:

- **A short over a cable, by the bench (#10305):** only an STM32 said it. The bench's scheduler says it now, in place of the
  STM32's own message, for every processor board and FPGA: both ends driving the wire to 0 and to 1 for 1 ms in all without
  either letting it go. A pull, an open drain (I²C), a line that changes hands and two outputs that differ for an instant
  are none. An STM32's pin heard at 1 over a cable from the other board's pull-up alone is no longer called a short.
