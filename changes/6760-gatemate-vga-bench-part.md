In detail:

- **The GateMate Evaluation Board + VGA's bench part (#6760, part of #6590):** a part of its own, drawn as the GateMate
  Evaluation Board (#6748) with its VGA module over both its Pmods, J17A and J17B, which hold its VGA's pins: no pin
  left (core/circuit-boards.js `VGA_OVER`, as the other + VGA boards', #6753); the Board Emulator draws it as its base
  board, its kit's 4-digit display left out (its Pmods hold the VGA board). Part info in English and Portuguese. Every board now has its bench part and its
  drawing (registries-agree's list of boards drawn as rows empty): the tests of a board with no bench part (bench-migrate,
  bench-system, mode-change, system-constraints, UI system-doc-file) take a board of before, `old-board`. Tests:
  circuit-boards, bench-system, circuit-coverage, mcp-circuit, registries-agree, UI circuit-boards and
  circuit-board-look-vga.
