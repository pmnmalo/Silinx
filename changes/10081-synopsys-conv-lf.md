In detail:

- **A test's compiled program read through `lf` (#10081):** `test/lang-vhdl-synopsys-conv.test.js` reads its C program's output as the
  other tests do, so `test/c-interp.test.js`, which checks it, passes again.
