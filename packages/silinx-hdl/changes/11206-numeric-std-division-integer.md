In detail:

- **numeric_std's `/`, `mod` and `rem` of a vector and an integer that does not fit it (#11206):** the integer was cut to the
  vector's width (`e(1 downto 0) mod 5` divided by 1). The operation is done at the wider width and its result resized to
  the vector's, a signed one's sign kept, as the package does (`src/elab-division.js`).
