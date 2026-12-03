In detail:

- **Vivado's warning on lock-fpga's led[3] expected on every board (#6872):** lock's top drives `led(3)` with '0' on every
  board, and Vivado says so (`[Synth 8-3917] design top has port led[3] driven by constant 0`, run on the Basys 3); its
  expected warnings (`test/vivado-examples-config.mjs`) listed it for the Boolean and the Urbana only (#6643), now for every
  Vivado board, as traffic's unused LEDs. Tests: vivado-examples-config (fails on the old code).
