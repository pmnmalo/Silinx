In detail:

- **VHDL: a slice or an index of a slice whose bounds are known at run time only (#11434)**: `g(h downto l)(5 downto 3)` is `g(5 downto 3)`, read or written; its bits were counted from 0, a wrong value with nothing said. Outside the slice it is
  of, the simulation stops with an error.
- **VHDL: a slice of a parameter past the parameter's own run-time bounds (#11435)** stops the simulation with an error; it gave a wrong value.
