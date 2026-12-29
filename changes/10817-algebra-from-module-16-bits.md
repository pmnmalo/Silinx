In short:

- **Algebra from Module** takes a module of 13 to 16 input bits, as its dialog says.

In detail:

- **A module of more than 12 input bits (#10817)** was refused with `too many vectors (8192, at most 4096)`, a test bench's limit. Its
  combinations are simulated 4096 at a time.
