In detail:

- **VHDL translated to Verilog: a vector multiplied by an integer that does not fit it (#11313):** `numeric_std` cuts the integer to the vector's width, and the Verilog multiplied by its whole value, with no message: `c * 300` of a `signed(7 downto 0)` of -3 gave -900, not -132. A constant is given the value it is cut to; another, and one beside a vector of a generic's width, is cut in the text.
