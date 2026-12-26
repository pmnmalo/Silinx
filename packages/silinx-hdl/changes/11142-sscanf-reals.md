In detail:

- **`$sscanf` reads `%f`, `%e` and `%g`, a width and `%*` (#11142)**; a `z` digit under `%b`, `%o` and `%h` stays `z` (it was `x`), and a first `x` or `z` digit fills the variable to its left. A conversion it does not read, in a literal format, is a warning.
