In short:

- **SystemVerilog's interfaces and modports:** simulated and synthesized; SystemVerilog's verification language
  (classes, randomization, covergroups, program blocks, mailboxes, semaphores, DPI) refused by Check Syntax with a
  clear message.

In detail:

- **SystemVerilog's interfaces and modports (#8034, its sixth phase):** an interface, its parameters, input ports,
  signals and modports, flattened into its signals as the sources are compiled
  (`packages/silinx-hdl/src/verilog/sv-interfaces.js`): an instance's signals named `<instance>.<signal>`, a module's
  interface port one port per signal of its modport (with none: an output if the module assigns it), its connections
  by name; simulated, elaborated in the hierarchy and synthesized by the Silinx toolchain. What an interface may not
  hold, arrays of interfaces and interface ports connected by position are Check Syntax's errors at their lines; the
  editor's lint reads an interface's file alone with no error. SystemVerilog's verification language (`class`,
  `program`, `covergroup`, `constraint`, `rand` / `randc`, `virtual`, `mailbox`, `semaphore`, `import "DPI-C"`) is one
  Check Syntax error each, its message saying what to write instead, the rest of the file read
  (`packages/silinx-hdl/src/verilog/parser-refuse.js`). Tests: test/sv-interfaces.test.js (the simulation's prints
  against the same design with no interface, Yosys's proof of their equivalence, the errors' exact messages, the
  refusals), test/mcp-sv-interfaces.test.js (Check Syntax, simulation and the bitstream with no warning; a class's
  error), test/ui/systemverilog-interfaces.test.js; the specification (docs/PROJECT.md) and the guide
  (docs/user/en/simulating.md).
- **The interfaces' flattening out of the start-up (#8034, #5093):** loaded in the background, with the primitives'
  libraries (`loadPrimitives`) and before the editor's first check (web/js/hdl-check-worker.js); an interface compiled
  before it is loaded is an error at its line. Its tables and synth-stmts.js's `CASE_ATTRS` with no prototype (#3560).
- **A drawing's Verilog read back with "logic" in a comment no longer taken for SystemVerilog (#8034):** an FSM's
  generated Verilog, whose comments say "next-state logic", read back as a SystemVerilog drawing (phase 4's
  `sourceStandard`, core/preferred-language.js); comments and strings are left out of the test now. A regression test
  in test/preferred-language.test.js.
