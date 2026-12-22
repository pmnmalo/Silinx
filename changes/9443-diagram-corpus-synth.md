In detail:

- **The diagram corpus's synthesis runs with the unit tests (#9443):** the ten state machines' netlists by Yosys, against
  their HDL and the cells recorded (`test/diagram-corpus-synth.test.js`, from `npm run test:diagrams`, which no workflow
  ran). The cells are recorded again: since October no machine's netlist became larger or slower, and five are better
  (a combination lock's 34 slices are 18).
