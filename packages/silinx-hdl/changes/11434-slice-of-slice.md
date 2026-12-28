In detail:

- **A VHDL slice or index of a slice of run-time bounds keeps its prefix's indexes (#11434)**, read or written, in the simulator and in the synthesis; outside that slice, or a slice of a parameter outside the parameter's own bounds (#11435), an
  error in the simulation.
