In short:

- **Verify from the specification:** an AI assistant reads a module's specification through the MCP (its comments, its
  ports, a lab's statement), writes a self-checking test bench from it, and Silinx checks that bench by its mutation
  score.

In detail:

- **The MCP's module_spec (#8707):** core/module-spec.js gives a module's header comments, its generics and ports as
  declared with their comments, its clock and reset, the test benches that test it, the project's .md and .txt files,
  and the steps that verify it (a self-checking bench, its run, its mutation check, its plan item).
