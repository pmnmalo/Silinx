In detail:

- **Simulation: a process that waits for one bit of a vector (#11190)**, `@(a[0])` or `process (v(0))`, wakes when the bit goes from x to z or back, and in VHDL from `'1'` to `'H'` too, as one that waits for the whole vector. It missed those changes.
