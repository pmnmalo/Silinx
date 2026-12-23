In short:

- On the 7-series a design with a latch is refused with a message that names the latch's signal.

In detail:

- **A latch on the 7-series (#9964):** nextpnr's xilinx packs no LDCE nor LDPE. Place & Route refuses the design before it
  (xc7-latches.js), naming each latch's signal and its place in the sources when the front end gives it. Placing latches is the
  engine's to add. Tests: xc7-latch.
