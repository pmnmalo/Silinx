In detail:

- **A false short circuit on a Cortex-M board (Fixes #10295):** a pin its part pulls up at reset (the Nucleo's PB4, its D5), then
  driven to 0 by the program with a circuit on it, was warned of as a short circuit; no longer. A real short on a circuit is
  said once, by the circuit; one over a cable by the part, as before.
