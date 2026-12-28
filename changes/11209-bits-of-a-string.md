In detail:

- **`$bits` of a string and of an array of several dimensions (#11209)**: `$bits("ABC")` is 24, and that of a `string` 8 for each character it holds; both were 0. `$bits` of `int m [2][3]` is 192: it counted one dimension only.
