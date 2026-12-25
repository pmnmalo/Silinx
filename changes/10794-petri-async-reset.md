In short:

- **Petri nets:** a net whose file asks for an asynchronous reset (`"sync": false`) now gets one; it got a synchronous one.

In detail:

- **A Petri net's reset follows its `reset.sync` (#10794):** `false` makes an asynchronous reset in the module, VHDL and
  Verilog, and in the net's chip on the bench; its Properties and the module's header say which it is. A net with no
  field, or with `true`, keeps its synchronous reset, its module the same as before.
