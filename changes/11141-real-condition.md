In short:

- **Verilog: a `real` in a condition is judged by its own value:** `if (0.3)`, `!0.3` and an infinity were taken as 0.

In detail:

- **A `real` in a condition (#11141, IEEE 1800-2017 12.4):** `if`, `while`, `?:`, `!`, `&&` and `||` take any `real` but 0.0 as true; one under a half, and an infinity, were false, by their rounded integer.
