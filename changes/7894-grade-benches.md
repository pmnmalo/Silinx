In short:

- **A bench of several devices graded:** an exercise can run a whole bench, an FPGA and an Arduino joined by a cable for
  example, and check the pins and the terminals of any of its devices.

In detail:

- **An exercise of a bench (#7894):** `"bench": { "circuit" }` in place of `program`, or of `top` and `ports`. Every device
  of the submission is built from its own sources and all run together, the same way each time. The exercise's wiring is the
  one run, or the submission's own with `"wiring": "graded"`: the student's copy then has none of the teacher's.
- **Its run tests (#7894)** name the device or the terminal of each entry, an FPGA's pins by their board's names (`LED0`,
  `JA2`). A device missing, on another board or not in the exercise is an Interface Error.
- **Made and filled (#7894)** in the Exercise document and in the MCP's `grade`: New Exercise in a project whose bench has
  several devices, Ports from the Top for its bench, Expected from the Reference for its levels.
- **The actions of the Classroom template's workflow (#7894)** are followed by the monthly check of the pinned sources, which
  says when one has a newer version.
