In detail:

- **One reader of a flow's progress (#10853):** the steps begun, completed and failed of an ISE, Quartus, Vivado or Silinx
  toolchain run are read from its lines by `server/flow-progress.js`, no longer by a copy in each. Nothing changes in use.
