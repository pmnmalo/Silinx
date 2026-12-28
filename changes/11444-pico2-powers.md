In short:

- **Powers in CircuitPython on the Pico 2:** `2**0.5`, and what else calculates in double precision, no longer stops the
  program with a UsageFault.

In detail:

- **The Pico 2's double-precision coprocessor (#11444):** all its instructions are emulated, for CircuitPython and for C
  programs that use the Pico SDK's; before, only its start-up one was, and `print(2**0.5)` in CircuitPython stopped.
