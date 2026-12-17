In detail:

- **SystemVerilog's dynamic arrays and queues (#8782):** the Verilog parser reads `[]`, `[$]`, `[$:max]`, `{}` and
  `new[n] (a)`; src/sv-queue.js types them (`kind: 'queue'`), binds their indexing (`$`), slices, concatenation, `new[]`,
  methods and array queries, and evaluates them; synthesis refuses them.
