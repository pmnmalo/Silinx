In detail:

- **Silinx HLS's AXI master takes fewer LUTs (#2454)**, 2 to 7 % of a design with a bus of 32 bits on an Artix-7, in the same
  cycles and with the same ports: an element is taken from its place in the beat, and put there, by a multiplexer of the few
  places C aligns it to, not by a shifter of any byte; a write buffer's memories are an element wide, not a byte; one array's
  written data has no gate.
- **An `m_axi` argument's address must be a multiple of its element's size (#2454)**, as C and Vitis HLS ask: at another, the
  elements at the multiple below it are read and written. View C Synthesis Report lists each bus's width and the multiple.
