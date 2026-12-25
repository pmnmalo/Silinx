In short:

- **VHDL that uses an operator of its own is refused now:** Silinx does not call an operator that the design declares,
  `function "+" (l, r : g) …`: it used VHDL's own in its place, with no message, and the result could be wrong. **A project
  that uses one no longer simulates nor builds until it is changed:** declare it as a function with a name and call that,
  or, where it does the same as VHDL's own, write `-- silinx: ignore declared-operator` at the end of the line.

In detail:

- **An operator declared by the design is an error where it is used (#10469),** in Check Syntax, a simulation's start, the
  builds, the labs, the grader and the MCP server: it names the operator and where it is declared. One declared and never used
  is no error, and IEEE's packages are as they were. An operator that arrays or records do not have, `K1 and K2`, is an error at
  its line too, no longer the simulation's stop. The message and its help are in English and Portuguese.
