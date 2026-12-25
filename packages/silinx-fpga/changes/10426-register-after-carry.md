In short:

- Spartan-3E: in the paths between registers, a register at the end of a carry chain is listed by its signal's name, and no longer in the
  place of the other register of its slice.

In detail:

- **The register a path ends in (#10426):** the timing analysis gives a setup's flip-flop, FFX or FFY (`instArcs`' setup arcs, the last step
  of `analyze().paths`), and `timingPaths` takes that one: by an F pin through the carry and the G XOR it is FFY, by CIN one of the two. The
  paths between registers have the worst into each register, not into each pin, and a setup's stage has the cells it goes through. Against the
  netlists of eleven examples on the Basys2-250: 3 registers were named by their slice and 12 pairs were of registers no path joins (pong,
  stopwatch, micro80); now none, and none is missing. Test: timing-paths.
