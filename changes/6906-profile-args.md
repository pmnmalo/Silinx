In detail:

- **The MCP's profile arguments follow the bench (#6906, its phase 4, part 2):** `new_project`'s `profile` is gone from
  its schema: it is a deprecated name of `start` now (logic is start circuit, fpga start single, embedded and system
  start multi), as `kind` and `design_only` are (`server/mcp-aliases.js`), the result saying so. `set_design_properties`'s
  `profile` takes only logic (a circuit) or fpga (its device back); a multi-device project's is its bench's, refused with
  what to do instead. The profile changes of their own (`core/profile-change.js`; `profileRefusal`, `profileChangedText`,
  `narrows`, `offeredProfiles`, `profileOn` of `core/project-profile.js`) are gone. Docs: PROJECT. Tests:
  project-profile, mcp-project-kind, mcp-design-only, mcp-settings and the MCP tests that gave a profile.
