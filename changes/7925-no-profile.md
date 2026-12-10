In short:

- **A board placed on a circuit moves no file:** the first FPGA placed on a circuit's bench gets its own folder
  (`basys2/`) with its constraints file named there and no top module; the circuit's drawings stay where they are, the
  bench's own modules, and a module goes into the board with its Move to.

In detail:

- **No profile, no mode, no Change Mode plans (Part of #7925, its A3; the maintainer's decisions of 2026-12-10):** a
  project is what its bench holds, in memory too: `core/project-profile.js`, `core/project-mode.js`,
  `core/mode-change.js` and `server/mcp-mode.js` removed. What depends on what a project is asks its bench's devices
  (`core/project-devices.js`: `oneDevice`, `severalDevices`, `systemOnBench` new beside `noDevice`, `oneFpga`;
  `isSystemProject` reads them); a description read before its bench is, one of before, is read as it says it is
  (`core/project-migrations.js` describedShape). New Project's three cards are `core/project-start.js`'s starts (their
  `data-start`: circuit, single, multi; `core/examples.js` exampleStarts). The helpers that moved files
  (`nodeMoves`, `ownedOf`, `moved`, `relinked`) moved as they were into `core/file-moves.js`.
- **Placing a device moves no file (Part of #7925, its A3, option (a)):** the first FPGA or chip placed on a bench that
  held none gets its folder, named by its board (`basys2`; a free name when the root holds one), its constraints file
  named on its part and no top module, said in the console and by `edit_circuit`; the circuit's drawings and modules stay
  at the root as the bench's own, its top the bench's (it replaces #7316's move into the device's folder). A second
  device is placed beside the first, nothing moved; a processor board on a circuit holding drawings is placed, not
  refused; one placed again names its folder's constraints file again (#7570). `set_design_properties` `board` on a
  project with no device places the board on its bench as `edit_circuit` does (`server/mcp-board-bench.js`).
- **A circuit's empty settings read from its device's part (Part of #7925):** a top or constraints file that
  silinx.json holds empty (a circuit's `constraints: null`) no longer hides the one its single device's part names
  (`core/device-settings.js`).
- **Tests:** bench-shape (the first FPGA's folder, its drawings at the root, placed again, a second device, a bench
  holding no device), bench-change-text (its line in Portuguese), mcp-design-only (`set_design_properties` `board` on
  a circuit), project-start, project-devices, project-migrations, and the tests that read a profile or a mode, a
  card's `data-mode`, rewritten on the bench's devices; mode-change, mcp-mode, project-mode, project-profile and
  circuit-to-board-device-folder removed with their modules; the specification (PROJECT.md, SYSTEMS.md, ARCHITECTURE.md).
