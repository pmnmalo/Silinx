In short:

- **Simulate Bench says a device still starting:** a run that ends while a device's firmware is still booting (a Pico's
  CircuitPython, about 270 ms, past the 100 ms by default) says so in the console, with how long to run.

In detail:

- **A device still starting when the run ends, said (#8606):** Simulate Bench's console and the MCP's `simulate` say
  "pico was still starting when the run ended at 100 ms (its CircuitPython firmware boots in about 270 ms): run it for
  400 ms or more" (the MCP's `starting` too), from the Pico's and the Pico 2's engines' boot times, measured; in
  Portuguese too. uart-fpga-pico's 100 ms run with no byte no longer looks broken.
