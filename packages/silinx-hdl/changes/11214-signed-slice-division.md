In detail:

- **`/`, `mod` and `rem` of a `signed` slice of a run-time length and an integer (#11214)**: the integer is compared with the slice's own length, and the result resized to it with its sign.
