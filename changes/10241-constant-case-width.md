In detail:

- **Verilog translated to VHDL, a constant case (#10241):** a selector of `~` or `-` is taken at the width of the case's widest
  expression (`case (~a)` with items of more bits than `a`), and an item with x or z bits wider than its selector is no longer
  cut to it, where it matched.
