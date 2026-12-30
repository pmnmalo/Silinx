In short:

- **A wrong circuit corrected:** in Verilog, a variable that a `for` loop or a `case` leaves as it was could lose its value in the
  circuit, when the loop's variable is too narrow for the numbers of its header or a choice is wider than the selector.

In detail:

- **The turns of a Verilog `for` are worked out at its variable's width and with its sign (#11871)** where the synthesis tells which
  variables of a combinational process keep their value: with `reg [1:0] i; for (i = 4; i > 0; i = i - 1) v = c;` no turn is made, as
  `i` starts at 0, and `v` keeps its value. The circuit took `c`; the simulation was right. The same for a negative value in
  an unsigned variable, a value past the sign, an unsigned comparison and a step that wraps.
- **A `case`'s choice counts only as the value of the selector it matches (#11874)**: with `case (s) 0: … 1: … 2: … 4: …` and two bits of
  `s`, 3 has no choice, and what the `case` assigns keeps its value there. The four choices were taken as all the values.
