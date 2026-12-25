In detail:

- **`resolveTristates(design)`** (`synth-tristate.js`, #10902, #10895): the elaborated design with the tri-states that Yosys would lose made values and enables, `{ design, warnings }`; the
  same design when there is none.
- **`callsInPlace(design, processes)`** (`synth-in-place.js`): the functions, tasks and procedures that give a Z written in their caller's place, their variables the process's own.
