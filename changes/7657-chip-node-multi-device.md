In short:

- A multi-device project's FPGA changed to its own chip (Change… with None Specified) keeps its row in the Design pane,
  with its modules under it.

In detail:

- **A device's own chip on a multi-device bench, its node kept (#7657):** the System read from the bench
  (core/system-doc.js benchPartDef) knew a board's part and an instrument's, not a device's own chip
  (`chip:<part>-<package>`, #6840). So a chip placed on a multi-device bench, as Change… to None Specified places it, lost
  its node, and its modules showed under the project. The chip's node is kept now. Its Design pane row has its badge, its
  chip as its meta (XC3S250E CP132), [Add] and its modules; project_info gives its `chip`; its menu's Change… takes it back
  to a board.
