In short:

- **C functions that reach the clock more often on the 7-series boards:** Silinx HLS leaves more of the clock's period for the
  wires of a function where that costs almost no cycles.

In detail:

- **Silinx HLS: a second schedule with room for the wires, kept where it is cheap (#10292):** on a device scheduled with the
  Artix-7's own delays, a function is scheduled again with half the period left for its wires, instead of 27 %. That design is
  made when it has the same ports and the same II, no warning more, at most 3 % more cycles, a quarter more register bits (or 128
  more) and a tenth more LUTs. The other families, and a function with no device given, are as they were.
