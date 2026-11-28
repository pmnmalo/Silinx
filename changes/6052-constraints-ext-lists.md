In detail:

- **Every list of the constraints formats names them all (#6052, the audit #5902's guards):**
  test/constraints-ext-lists.test.js finds each hand-written list of three formats or more in web/js, core/, server/ and
  the toolchain's package and checks it against the UCF and every family's format, the deliberate subsets listed with
  their reasons.
