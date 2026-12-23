In detail:

- **A pull request that changes a family's flow runs its test in the browser's worker (#9808):** a change to a module of
  the Silinx toolchain that the browser edition's flow worker loads selects `test/ui/flow-worker-<family>.test.js` of its
  family (the Gowin, the ECP5, the iCE40, the GateMate and the MachXO have one), or of the two families that share it; a
  module that more of them share selects `flow-worker-backend` alone.
