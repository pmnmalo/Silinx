In detail:

- **`output y; wire y = a & b;` in a Verilog module drives `y` continuously (#11161)**, in simulation, synthesis and the C model. It was assigned once, at time 0,
  and the synthesis refused it.
