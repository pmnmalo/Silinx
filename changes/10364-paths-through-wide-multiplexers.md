In short:

- Spartan-3E: Show Path finds the source of every step of the examples' slowest paths, those through a slice's wide
  multiplexers too; a register is no longer listed twice, by its name and by its slice's.

In detail:

- **Paths through the wide multiplexers (#10364):** a stage through a slice's F5 or F6 multiplexer takes the LUT its path enters by, and
  the multiplexer's signal; a register set up through one is listed by its name. Test: timing-paths.
- **The source of a LUT (#10364):** looked for up to twelve cells on, not four, in every family with source paths; past the fourth not
  through a register or a memory.
