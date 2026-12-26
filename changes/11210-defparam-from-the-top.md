In detail:

- **A Verilog `defparam` whose path starts at the top module (`defparam top.u.P = 5;`), or at its own module's name, is applied inside the module it is written in (#11210)**;
  it was ignored. One that names another part of the design, or a parameter of its own module, is a warning that says so.
