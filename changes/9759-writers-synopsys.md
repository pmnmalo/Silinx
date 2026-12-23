In detail:

- **Random designs of Synopsys's packages for the VHDL to Verilog translator (#9759):** `npm run test:writers -- synopsys`
  translates random entities of `std_logic_arith`, `std_logic_unsigned` and `std_logic_signed` and simulates both, every
  night with new seeds; the packages' comparisons have cases worked out by hand. The faults it finds today are #9992's.
