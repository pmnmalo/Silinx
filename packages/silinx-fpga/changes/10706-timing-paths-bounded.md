In short:

- **A large design's build no longer fails after routing** with "Invalid string length", on the Spartan-3E and the Spartan-6.

In detail:

- **`paths.json` holds at most 5000 pairs of registers (#10706)**, each register's slowest paths first; `pairsLeft` is the number
  of the others, when there are any. `timingPaths` takes `maxPairs`. A design with fewer pairs has the same file as before.
