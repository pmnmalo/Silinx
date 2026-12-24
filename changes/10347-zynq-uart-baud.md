In short:

- A Zynq's PS program that changes its UART's baud right after a byte: Simulate Bench sends that byte at its own baud.

In detail:

- **A Zynq PS's bytes each at the baud it was sent at (#10347):** on the bench, the bytes a program sent just before it set another baud were framed at the
  new one; each frame now takes its byte's own time.
