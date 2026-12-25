In detail:

- **SystemVerilog: a 2-state member of a struct that has a 4-state one, `int k` beside `logic v`, starts at 0 (#10529)**, at any depth, in simulation and in the register's start
  value in synthesis. It started at x, and `k + 1` stayed x. A packed struct still starts at x as a whole (IEEE 1800-2017 7.2.1), its 2-state members read as 0, and an x
  or z written to one is 0.
