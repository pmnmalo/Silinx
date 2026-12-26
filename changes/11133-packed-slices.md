In short:

- **SystemVerilog: a part of a vector of several packed dimensions** (`x[1:0]` of a `logic [3:0][7:0]`) takes elements, not bits. The simulation and the hardware were wrong, with no message.

In detail:

- **A part of a packed array takes consecutive elements of its first dimension (#11133):** `x[2:1]`, `x[i+:2]` and `x[i-:2]`, read and written, up or down, of an element of three dimensions and of packed structures too, in the
  simulation, the synthesis and the C model. A part outside the elements is a warning, and one against their order an error, with the range they are declared with.
