In short:

- A device can no longer be named `build` or `labs`, the project root's folders of Silinx's outputs and of the guided
  labs: the rename is refused with the reserved names' message, and a device of before so named is renamed as its
  project opens.

In detail:

- **`build` and `labs` reserved names (#8610):** `core/bench-layout.js`'s `RESERVED_NAMES` holds `build` (Silinx's
  outputs, where New Source makes nothing) and `labs` (New Source's guided labs) with `src`, `sim`, `lib` and
  `constraints`, so a device renamed `build` (its Properties…' Id, a node's on the bench, the MCP's `edit_circuit`) is
  refused though the project has no `build/` yet; before, every new source of that device was then refused and its
  outputs landed in its source folder. A default name skips both; a project of before with a device so named has it
  renamed `build_2` / `labs_2` as it opens, warned. The message, in Portuguese too, names the six folders;
  docs/PROJECT.md's reserved names with them. Tests: bench-node, device-folder, project-open, mcp-system-folders,
  mcp-device-folder; the UI tests device-properties (build refused, labs in Portuguese), circuit-node-rename,
  reserved-names.
