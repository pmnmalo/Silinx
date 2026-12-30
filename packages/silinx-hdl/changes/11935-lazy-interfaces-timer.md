In detail:

- **SystemVerilog's interfaces' background load waits for the modules in evaluation (#11935):** `verilog/sv-interfaces-lazy.js` asks for it in
  a timer, no longer while it is evaluated: Firefox 162 refused it in a module worker, which then did not start.
