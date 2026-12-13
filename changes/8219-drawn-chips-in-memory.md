In detail:

- **A drawing's chip with no HDL file, on the server too (#8219's phase 1):** the MCP server's Check Circuit, Try it of
  a circuit or a bench and a chip's pins with generics read the project's drawings with no HDL file by their HDL made in
  memory (`core/drawn-sources.js`), as the interface, Check Syntax and Simulate already did: a bench's module whose
  generated file is gone is no longer "no part 'module:…' in the library". A multi-device bench's run (Emulate Bench,
  `try_it`) compiles those drawings' HDL with the rest (`chipRunner`: before, only the files with an HDL file's end
  were compiled, a drawing's HDL made in memory left out). Proved equal to the files' path: the
  examples' 20 drawings' HDL made in memory is their file's text, run with the same outputs; the Circuit examples'
  benches run with the same LEDs at every step with their modules' HDL files removed.
