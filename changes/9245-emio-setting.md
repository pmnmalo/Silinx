In short:

- A Zynq's program (the PS) can light the board's LEDs and read its switches, buttons and headers through the FPGA: the
  device's EMIO lines, set by the MCP server for now.

In detail:

- **A Zynq device's EMIO lines (part of #9245):** `psEmio`, `{ "0": "led[0]", "1": "sw[0]" }`, puts lines of the PS's GPIO banks 2
  and 3 on its board's pins, each in its pin's direction. Check Bench says what is wrong with one; Implement builds them
  with the Silinx toolchain, on the local server and in the browser edition, with a PS–PL register map or without one; Simulate and
  Try it join them to the board's LEDs, switches and buttons and to the parts wired to its headers. The MCP server's
  `edit_circuit` sets them; Properties comes next.
- **A Zynq device with a register map found by the build plan (#9668):** its bitstream is `<module>_zynq.bit`, and the plan
  looked for `<module>.bit`: the device was always "not built". A register map chosen or changed now makes it out of date.
