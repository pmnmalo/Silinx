In short:

- **A Library module that an FPGA uses and does not list builds, beside other devices too**: the build adds it to the device's Modules and says so.

In detail:

- **A Library module used and not in the device's Modules (#11288)** built while the FPGA was alone on the bench, and stopped building when a
  second device was placed: "module/entity 'gate' not found". Its build now adds it to the device's Modules, before its Check Syntax, and says
  so in one line, the same alone or beside others: Synthesize to Generate Programming File, Implement Bench, Build All and the MCP's
  `run_process`. Only what the top module's hierarchy uses is added, packages too, and a module of the device's own folder comes first. Check
  Syntax alone adds nothing.
