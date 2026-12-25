In detail:

- **A real printed (#10558):** with no format of its own, or with `%p`, it is written as `%g`, not rounded; `%e`, `%f` and `%g` write what
  C's do (`src/values.js`, `realExp`, `realFixed`, `realText`), and `svText` writes a real's fraction.
