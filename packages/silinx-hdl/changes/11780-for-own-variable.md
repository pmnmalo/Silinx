In detail:

- **A `for` whose body changes its variable (#11780):** `synth-for.js` goes through its turns with the values known, and
  `toVerilog` writes them one after another; Yosys, which unrolls the others, drops such a change. A change that is not known is
  an error. Test: for-own-variable.
