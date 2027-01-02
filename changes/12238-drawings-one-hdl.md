In short:

- **Two drawings that name the same HDL file:** every simulation and build used the last one by name, unsaid. Check Syntax now warns,
  naming both, the HDL file and the one the run uses.

In detail:

- **Two drawings of one HDL file (#12238):** left by a rename when another program writes the old file again. The check before a run, the
  MCP's too, warns of them; nothing is refused. Remove of one of them no longer takes the HDL file out of the project: it is the other's too.
