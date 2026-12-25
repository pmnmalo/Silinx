In detail:

- **The VHDL of an AXI master's write buffer (#10903):** the memory of its strobes, one bit wide when an element is as wide as the bus, was
  read into a `std_logic` as a vector, which other tools refuse. The Verilog was right.
