In short:

- **A bus named `d(4:7)` and `d(7:4)` on one sheet** is one bus, as it was when one of the two names was used alone.

In detail:

- **Bus and instance names, and a marker's type (#10823)**: `d(4:7)` beside `d(7:4)` made the VHDL slice `d(4 downto 7)`, which is empty,
  with no message. Rename… and the Properties refuse a module's instance named with a range that is no array, `reg(2:2)` or
  `reg(1024:0)`, which Check Schematic already gave as an error. The type of an I/O marker written as Verilog's, `signed [4:1]`, in a
  schematic that keeps no HDL language, is its range in VHDL, `std_logic_vector(4 downto 1)`, and no longer copied there; a VHDL type
  is not taken for Verilog's either.
