In short:

- **No kind of project left:** New Project, the server and the MCP make a project by what it starts with (a circuit, a
  single device or multi-device), and no message says "a multi-device project" any more: they say what the bench holds.

In detail:

- **A project made by its start alone (#7892):** `core/project-start.js`'s `DESIGN_KIND`, `SYSTEM_KIND`, `newSystemKind`,
  `newFpgaKind`, `startKind` and `requestKind` removed; the stores and the MCP make a project by its `start`
  (`createProject({ start })`, `newProjectJson(name, { start })`, `newProjectDirs(start)`, `createRefusal(start,
  template)`), the starts no kind of their own, New Project's cards their `data-start` alone. `POST /api/projects` takes
  `start` alone: `kind`, its older name (#8645), is a 400, `kind: no longer taken: give start (circuit, single, multi)`,
  as the browser edition's store. The refusals in the starts' words: `a circuit starts empty or from a Circuit example
  (…)`, `multi-device starts empty or from a System example (…)`, `a single device starts from an FPGA or a processor
  board's example: uart-avr is a System example (start multi)`, `no start 'design' (…)` (`unknown project kind`
  before). A description of today that still says a `profile` or a `kind` is read by its bench alone and written without
  it (test/project-format6.test.js).
- **The page's flag and New Project's note:** `<html data-no-device>` (`data-project-kind="design"` before;
  `web/js/project-device-flag.js` `noDeviceOpen`, `setDeviceFlag`); the note of New Project's Multi-device card and of
  Project Properties says `Several devices on its bench, each its own board: each FPGA with its pins, each
  microcontroller with its firmware; the project has no board of its own.` (`DEVICES_NOTE`, its Portuguese too).
- **No "a multi-device project" in a message:** the refusals and the MCP's tool texts say what the bench holds (`the
  project 'p' has no bench of several devices`, `with several devices on the bench the project's top is its bench`,
  `a second device on the bench: …`, `the project 'p' has no bench (bench.circ.json)`), with their Portuguese.
