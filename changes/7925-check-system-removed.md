In short:

- **The MCP's `check_system` and `edit_system` are removed:** `check_drawing` on the bench (Check Bench) and
  `edit_circuit` on the bench in their place.

In detail:

- **`check_system` and `edit_system` removed with no alias (#7925, the maintainer's decision):** `check_system`, the
  deprecated alias of `check_drawing` on the bench since #6590, and `edit_system`, whose call only named its replacement,
  are no tools any more (an unknown tool's error); the `circuits` set no longer lists them.
