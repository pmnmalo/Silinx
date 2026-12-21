In detail:

- **The ISE workflow is valid YAML again (#9233):** the `vivado` input's description (#9222) held an unquoted ": ", which
  YAML refuses, so GitHub rejected `ise.yml` and started none of its runs; it is quoted now. `test/workflows.test.js`
  checks that no plain scalar of the YAML files GitHub reads holds ": ", and parses every workflow and action with a real
  YAML parser (Ruby's Psych, where Ruby is there).
