In detail:

- **`toVerilog`'s result says the ranges of the top's ports (#11628):** `ranges`, `{ port: { left, right } }`, of the vectors declared of another
  range than `(n-1 downto 0)`; the text's are all `[n-1:0]`, as before.
