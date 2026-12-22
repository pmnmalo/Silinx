In detail:

- **A change to a family's flow runs that family's examples before the merge (#9363):** `scripts/related-tests.mjs`
  selects, for a changed module of `packages/silinx-fpga/src/` that is a family's (`open-flow-mistral.js`) or that only
  that family's modules import (`qsf.js`), the test files that build the examples on the family's boards (read from the
  targets each file builds, not from its name), whether or not a unit test imports the module: #9336's new warning broke uart-fpga on the Cyclone V's boards, and its check had not
  built it. A module several families share selects one file of each of them, the rest the nightly's.
