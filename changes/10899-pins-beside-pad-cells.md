In short:

- **A pin with an instantiated pad cell that the design also reads directly** (a tri-state or bidirectional buffer, its pin read by logic, a clock or another output) builds on the iCE40,
  ECP5, MachXO2, CrossLink-NX, Gowin, GateMate and 7-series boards, as on the Spartans: it stopped in Place & Route with a message of nextpnr's own.
- **A pin with an input buffer that something else reads too** stops the synthesis of these boards with the port, the buffer and its line.
- **An instantiated `TRELLIS_IO`** builds on the ECP5 and MachXO2 boards.

In detail:

- **What reads the pin of a pad cell (#10899, #10787)** takes the pad's own input buffer, the step that the Spartans have (#10882), with each family's cells; the
  two halves of a pad, an output buffer and an input buffer on one pin, are built as one. On the ECP5 and the MachXO2 such a design could build with its pad cell on another pin
  and the design's pin always driven: it is right now.
- **The pad on the right port (#11529)**, Spartan-3E and Spartan-6: with `output r, output io`, the tri-state buffer on `io` and `assign r = io`, the pad was built on `r`'s pin. The
  pin is the port that the source connects the pad to, whatever their order.
- **`TRELLIS_IO` (#10788)**: Yosys refused it for two ports, `IOLDO` and `IOLTO`, that only the routed design has: they are not written when the design leaves them open.
