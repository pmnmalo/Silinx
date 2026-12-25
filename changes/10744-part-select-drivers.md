In detail:

- **Parts of a vector driven apart are not refused (#10744):** the check of a net driven twice (#10415) took a Verilog part written
  with `+:` or `-:`, a part of a part (a slice of a packed array's element, of a structure's field, of a VHDL alias) and the bits that a
  `for` loop writes as the whole vector, so a valid design stopped at the build. Their bits are worked out now, and where they are not
  known the two drivers are in conflict only if one of them drives all that the other may.
- New Source's PIC24 assembly: its UI test expects the line that turns the watchdog off (part of #10685).
