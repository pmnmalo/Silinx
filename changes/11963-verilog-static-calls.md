In short:

- **Verilog: two calls of a task at once share its variables, as the standard says, unless it is `automatic`.**

In detail:

- **Verilog: a task or a function that is not `automatic` has one set of arguments and variables (#11963)**, which every call uses: two calls
  of a task at once, a function that calls itself, and what a call leaves for the next. Each call that overlapped another had its own, and a
  function called with constants was worked out alone, so a design right only with `automatic` looked right. The circuit is as it was,
  so one that calls itself has a warning in every flow, but when only constant expressions call it: declare it `automatic`.
  Test: verilog-static-calls.
