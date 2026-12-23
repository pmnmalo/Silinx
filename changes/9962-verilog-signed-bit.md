In short:

- **Verilog: `~`, `&`, `|` and `^` of `signed` signals of one bit** (`reg signed s`) lost their sign in a wider expression:
  `wire [7:0] y = s & q` gave 1, not 255, in simulation and on the board. Silinx 16.0.0 has the fault.

In detail:

- **The bitwise operators of signed bits (#9962):** their result is signed, as with a signal declared `signed [0:0]`, and is
  extended with its sign (IEEE 1364-2005 5.5) by the simulation, the synthesis and View C Model.
