In short:

- **The MCP edits a System's bench with `edit_circuit`:** `edit_system` is gone, and its call names what replaced it.
  A processor board's bench is made by `run_process` `add_bench`. The `system` tool set is gone too.

In detail:

- **`edit_system` gone (#6697, step 5 of #6590):** for one release, a call answers with an error naming its
  replacements: `edit_circuit` on the bench (add a board or an instrument, `set` a part's settings, its `label`
  renaming its node, `interface`, `cable`, `delete`) and `run_process` `add_bench`. Its document edits, and the
  deprecated names `add_assembly` and `add_shield`, have no replacement.
- **`run_process` `add_bench` (#6697):** a processor board's Board project's bench made, as its row's Add Bench, then
  checked: the bench's line, then Check Bench's lines. `toolchain` and `node` are refused.
- **The `system` tool set gone (#6697):** `try_routine` is in `verify`, `edit_system` and `check_system` in `circuits`.
  A client that names `system` (`tool_sets` `enable`, `SILINX_MCP_TOOLS`) gets `circuits` and `verify`, with a
  warning. The MCP tests move to `edit_circuit` and `run_process` `add_bench`.
- **`edit_circuit` on a bench writes a Zynq PS's starter program (#6698):** a board part's `ps` naming a program
  not in the project writes its starter, as the interface's bench save does, and says so.
- **`edit_circuit` on a bench: a cable to an interface added earlier in the same call (#6699):** each operation
  sees the System as edited so far (an interface added, a node renamed).
