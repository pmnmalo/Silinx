In short:

- On the Spartan-3E and the Spartan-6, the timing with the Silinx toolchain no longer says "All constraints were met." when
  some paths were not timed: it names the clocks. A clock inverted in a LUT is timed as the same clock.

In detail:

- **The timing of an inverted clock, and of unrelated ones (#9892):** a clock inverted in a LUT (as for a RAM written on the
  falling edge) is timed as the same clock half a period later, with its delay; the console names each pair of clocks with
  paths between them that were not timed, instead of saying that all constraints were met.
