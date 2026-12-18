In detail:

- **A package's variables and nets (#8880):** declaring one could stop the Verilog parser with a TypeError when the
  package came first in its file; after a module, one named as that module's port was dropped (taken for the port's
  refinement). A package now starts with no ports of its own.
