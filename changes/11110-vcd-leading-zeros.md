In detail:

- **The VCD written keeps a 0 before an `x` or a `z` (#11110)**: `4'b00xx` is `b0xx`, no longer `bxx`, which other programs read as `xxxx`.
