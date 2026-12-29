In detail:

- **VHDL simulation: an operator of string literals inside a report's or an assertion's message (#11618, #11624):** `report f("0110" + 1);`, with `std_logic_unsigned` or `std_logic_signed`, stopped the simulation with "operator + on strings", and `report f(not "0011");` with an internal error. The literals are read as `std_logic_vector`, as outside a message. The result of a literal, or of an `&`, plus or minus an integer has its bounds, 0 to 3 for `"0110" + 1`, in the simulation and in the synthesis. Test: lang-vhdl-report-literals.
