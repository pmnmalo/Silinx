In detail:

- **The constraints formats in one registry, part 2 (#6071, the architecture audit #5902):** the 13 lists of the
  formats' extensions written by hand (core/flow-files.js's `CONSTRAINTS_FILE`, collab-doc.js, ident.js, import-gate.js,
  message-location.js, project-kind.js, source-types.js, import-source.js, server/mcp-constraints.js, and web/js's
  design.js, processes.js, project.js, tasks.js) are derived from the toolchain's registry: a new format is one entry;
  each matches the same names as before (test/constraints-ext-derived.test.js).
