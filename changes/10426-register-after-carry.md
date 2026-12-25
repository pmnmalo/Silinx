In short:

- Spartan-3E: Show Path's From and To list a register at the end of a carry chain by its name, not by its slice's.

In detail:

- **Paths between two registers (#10426):** on the Spartan-3E, the register a path ends in is the one the timing analysis timed. Some were
  listed by their slice's name, or as the other register of the slice, with its path's delay. Test: timing-paths.
