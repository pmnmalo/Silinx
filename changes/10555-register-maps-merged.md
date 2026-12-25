In short:

- **Two people on one register map:** a pull, Merge Branch… and Merge Contribution… merge it by its registers. When both added
  one at the same address, the other person's moves to the next free address and the console says so.

In detail:

- **Register maps merged by their registers (#10555):** `.regs.json` files were merged as lines of text. A register both
  sides changed differently is a conflict of that register, Mine or Theirs; one added there over one here (every byte
  counted) moves to the next free address, with a warning (`rui: 0x10 → 0x14`), in Portuguese too, and in the MCP's
  `git` and `contribution` (`moved`); an old register moved onto one the other side added or moved is a conflict; with no
  free address left nothing is written. A register moved once is not moved again by the next merge.
