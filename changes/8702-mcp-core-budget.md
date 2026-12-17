In detail:

- **The MCP server's core tool set: shorter descriptions, a 32 KiB budget (#8702):** the largest core tools'
  descriptions (`simulate`, `new_source`, `set_design_properties`, `run_process`, `new_project_from_example`,
  `check_syntax`, `new_project`) no longer repeat their arguments' option lists in prose: each value's meaning is in
  its argument's description, beside its `enum`; no tool's behaviour, name or arguments change. The core set went
  from 28,662 to 26,825 characters, and its budget (`CORE_MAX`, `test/mcp-tools-size.test.js`) from 28 KiB to 32 KiB,
  leaving ~5.9k characters of headroom.
