In short:

- **VHDL slices with variable bounds on the board:** `x(k downto 0) <= c(k downto 0)`, `k` a signal, changed bits of `x` past
  the slice, and `z(k to k + 3)` of an ascending vector took the wrong bits, with no message. The simulation was right.
  Silinx 16.0.3 has both faults.

In detail:

- **A target slice whose length is known at run time only (#10628):** the synthesis writes the slice's bits alone, where it
  wrote the whole vector's length from the slice's first bit; among the targets of an aggregate it is refused, with its line.
  Such an assignment no longer warns of a width mismatch: its lengths are not known before it runs. A slice of a function's
  parameters still does, since its value is wrong (#10547).
- **Slices of ascending vectors (#10632):** with bounds that are not constants, a loop's too, the synthesis read and wrote
  them from the left bound's bit instead of the right one's.
