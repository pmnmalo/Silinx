In short:

- **Browser edition:** Open Project says what each project's bench holds, as the local server does: its board, for a project
  of an older Silinx too, or no device.

In detail:

- **A project is listed by what its bench holds in the browser edition too (#9761):** its list left the bench's devices out,
  so a circuit was shown with the default FPGA part, and a project of format 3 not opened yet, its bench still in `bench/`,
  with no board.
- **A source that `silinx.json` spells in another case than its file is found in the browser edition too (#9761):** a check
  or a simulation took `SRC/a.vhd` for missing when the file is `src/a.vhd`. The exact name wins where two files' names
  differ only in case.
