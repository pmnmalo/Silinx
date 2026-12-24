In short:

- **A VHDL entity with several architectures**: an instance takes the one it names, `entity work.t(rtl)`. It took the last one, whatever it
  named: a design or test bench that names another gives different results now.
- **VHDL that stops with an error now**, where the name it gives was ignored: an instance of an architecture that does not exist; a
  configuration that chooses another architecture than the last, or another entity (write it in the instance: `entity work.t(rtl)`).
  Translating to Verilog, or converting to a schematic, a module with an instance of another architecture than the last is refused too.

In detail:

- **The architecture an instance names (#10264):** the simulation, Check Syntax, what the synthesis reads, the files a top needs and the
  Design pane's instances take it; with none named, the last one analysed, as before. One that the entity has not is an error with its line,
  where nothing was said: a project with a wrong name there, which simulated before, is refused now. An architecture that instantiates
  another of its own entity elaborates. The translation to Verilog and Convert to Schematic, which have one module of each name, refuse an
  instance of another architecture than the last.
- **VHDL's configurations (#10264):** a configuration specification (`for u1 : t use entity work.t(rtl);`) is applied; it was ignored. A
  configuration declaration is not: one that chooses another architecture or entity than the one taken is an error with its line, never
  ignored. The messages are in Portuguese too.
