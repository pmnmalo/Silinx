In short:

- **VHDL to Verilog**: a translated file's primitives, and the entities of other files, have the names of ports that a Verilog tool finds.

In detail:

- **VHDL to Verilog: an instance has the names of the unit it is of (#11676):** they took the spelling of the file's own names, which VHDL does not tell apart and Verilog does: `FDCE` with `.c(clk)` in a design with a signal `clk` or a port written in lower case, `sub` with `.clk(clk)` for an entity `Sub` with `CLK` in another file, `.reg(d)` for a port that its own translation calls `reg_`. A Verilog tool found no such port, and the translation said nothing. A primitive has its library's names, its generics too, an entity those of its own translation, a module of a Verilog source and a netlist's component those of their declarations. Test: translate-names.
