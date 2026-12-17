In short:

- SystemVerilog test benches' mailboxes and semaphores.

In detail:

- **SystemVerilog mailboxes and semaphores (#8814, phase 3 of #8664, its second part):** `mailbox` and `mailbox #(T)`,
  bounded or not, with `put`, `get` and `peek` that wait, `try_put`, `try_get`, `try_peek` and `num`; `semaphore` with
  `get` and `put` of one or more keys and `try_get`. Their handles are a class's. They were refused as verification
  constructs before; each misuse is now an error at its line.
