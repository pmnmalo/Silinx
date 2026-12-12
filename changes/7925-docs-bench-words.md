In detail:

- **The docs in the bench's words (#7925, phase B, its docs):** `docs/SYSTEMS.md` is `docs/SPECIFICATION.md`, the
  bench's specification: the bench, its devices (named by their labels, their folders' names) and its cables, where it
  said the System, its nodes and its links; the System document kept only as the old format the migration reads (#6477);
  the console's lines as they start now (`uno: programmed.`); no kind of project (a lone FPGA, one device on its bench,
  a bench of several devices). `docs/PROJECT.md`, `docs/ARCHITECTURE.md`, `docs/UI-GUIDELINES.md`, `docs/README.md` and
  ONBOARDING.md the same, every link to SYSTEMS.md following. The user's guide's "Systems" page is "A bench of several
  devices", `docs/user/en/bench-devices.md`, its links followed; the System's words out of `modes.md`, `ai-mcp.md`,
  `circuits-reference.md`, `circuits.md`, `designing.md` and `simulating.md`. The engine's names (`core/system-*.js`,
  #7926) and the interface's labels (Simulate Node, Program Node) stay as they are. `test/docs-drift.test.js` reads
  SPECIFICATION.md.
