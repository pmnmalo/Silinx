In short:

- **Verilog: `#(rise, fall)` and `#(rise, fall, turn-off)`** of a gate or an `assign` give each change its own delay; the first was used for all.

In detail:

- **The delay by the change (#11153, IEEE 1800-2017 28.16):** to 1 the rise, to 0 the fall, to `z` the turn-off, the smallest to `x`, and to `z` with two; a vector's (10.3.3) the fall when it is all 0, the turn-off when it is all `z`, else the rise.
