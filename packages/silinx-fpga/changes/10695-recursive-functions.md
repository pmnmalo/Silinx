In detail:

- **A crash of Yosys on a function that calls itself (#10695):** `synthesizeVerilog`'s input takes `recursive`, the front end's
  messages on the functions written as calling themselves, and a crash of Yosys then gives them as its message. The API's
  new `tellRecursion(run, recursive)` (in `./parts` too) does the same for a program that runs Yosys itself.
