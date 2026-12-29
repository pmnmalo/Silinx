In detail:

- **The first FPGA board or chip placed on an empty bench with a name keeps it (#11289):** the MCP's `edit_circuit` with `label: aa` names the
  device and its folder `aa`, as it does beside other devices; it was named by its board, `basys2`, whatever the label. With no label it is
  named by its board as before.
