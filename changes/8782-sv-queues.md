In short:

- SystemVerilog test benches can use queues (`int q[$]`) and dynamic arrays (`int d[]`): `push_back`, `pop_front`,
  `q[$]`, `new[n]`, `size()`, `foreach`.

In detail:

- **SystemVerilog's dynamic arrays and queues (#8782, phase 1 of #8664):** `T d[]`, `T q[$]`, `T q[$:max]`; their
  elements read and written by index (`$` the last), slices, `{}` / `{q, x}`, `new[n]` / `new[n] (d)`, every method of
  IEEE 1800 7.5 and 7.10.2, `foreach` and the array queries over them. Simulated, read by Check Syntax and the MCP's
  `simulate`; synthesis refuses them.
