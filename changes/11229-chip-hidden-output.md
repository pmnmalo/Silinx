In short:

- **Check for a Chip:** refuses a design whose output looks right in the simulation only because a comparison, a `case` or a ROM
  hides a register that no reset sets.

In detail:

- **An output that hides an unknown register (#11229):** a register with no initial value and no reset, unknown in the simulation,
  was not reported, and a comparison in VHDL, a `case`'s `others` or `default`, or a ROM's word could still give an output a
  known value: the design was accepted. With no register to report, Check for a Chip, the MCP's `check_chip` and the exports for a chip
  now compare the outputs too: one that another power-up changes is an error, with the registers it depends on. A design whose reset
  sets those registers is accepted, and its reset is said.
