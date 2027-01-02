In short:

- **A wrong circuit corrected**: in a combinational block with a latch, a value with a constant in it (`v = 0; if (c) v = a;`) that the latch and
  another output both read lost the constant for the other output. It is right now, in VHDL and in Verilog.

In detail:

- **A constant that a latch's data and another output share (#11855):** `v = a; if (!c) v = 1; if (c) z = v; w = v;` gave `w = a` in the circuit,
  with only `z`'s latch warned of. Such an output is what the simulation has now, whether the value is a variable of the block, a signal, or one of the
  design outside it. So it is
  through a task's `inout`, wider than the signal too, and through a variable that carries the latch's value and gives it back; not yet for a
  constant given to that variable itself. A design whose other output had lost its logic takes the logic back; a vector's latch is warned of once, no longer once
  for each of its bits.
