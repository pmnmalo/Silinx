In short:

- SystemVerilog test benches can use associative arrays (`int count[string]`, `byte mem[int]`, `int a[*]`): `exists`,
  `num`, `delete`, `first` / `next`, and `foreach` over their keys in order.

In detail:

- **SystemVerilog's associative arrays (#8782, phase 1 of #8664):** `T m[K]` keyed by a string, an integral type or any
  integral value (`[*]`); `m[k]` read and written, every method of IEEE 1800 7.9, `foreach` over the keys in order.
  Simulated, read by Check Syntax and the MCP's `simulate`; synthesis refuses them. The simulator also sees a change of
  a string element of an array, which it took as no change.
