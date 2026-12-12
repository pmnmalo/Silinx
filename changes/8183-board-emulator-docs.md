In detail:

- **The docs name Try it, not the Board Emulator (#8183, part of #7925):** since #8051 removed the Board Emulator, the
  user's guide, the README and the specification still named it, its Emulate task and its Emulate steps. The guide's
  page on the board (`docs/user/en/emulator.md`, its file name kept) is now "Try it on the board", its built models
  said as they run now (a bench's FPGA in Try it Properties…, a board alone's simulated as waveforms); every link to it,
  the README's, the guide's index and its pages (simulating, examples, features, getting started, HLS, modes, the
  FAQ, teaching, toolchains, circuits, the benches, what Silinx is) name Try it. The specification (SPECIFICATION.md,
  PROJECT.md, UI-GUIDELINES.md) and ARCHITECTURE.md, DEVELOPMENT.md and docs/README.md say what Try it does, no longer
  "as the Board Emulator's"; the Emulate task's and Emulate's Pause sections are the Design pane's rows' commands and
  Try it's Pause. The dated records (CHANGELOG.md, docs/audits/) are as they were.
