In short:

- **Live sharing:** an editor's change is written only in the files the owner shares; another file of the project folder stays as
  it is, and the owner is told.

In detail:

- **Live sharing: one rule for what an editor may change (#11383):** a text, a drawing and a drawing's link to its HDL or code are
  checked by one rule, as a deletion is (#9515), on the page and in the MCP's `share_project`: a file that is not shared stays as it is, the change is
  undone for everyone, and the console, or `share_project`'s status, says so. A drawing's new HDL or code is not made over a file
  already there, its name in another case included (`big.vhd` for `BIG.vhd`).
