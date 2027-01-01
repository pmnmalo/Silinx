In short:

- **A design with a logic loop** is warned of by its loop alone (`found logic loop`), with no "Maximum call stack size
  exceeded".

In detail:

- **A logic loop on the critical path no longer warns of the engine's own error (#11837)**: making the critical LUTs shallower,
  also through the MUXF5s, and mapping the wide decodes again stop where a cone goes round a loop, and the netlist kept is
  the same as before. Spartan-3E and Spartan-3A.
- **A design of several clocks with a loop on the path of a clock that is not the slowest is synthesized (#11837)**: that
  clock's path is left as it is. Before, the synthesis ended with "Maximum call stack size exceeded".
