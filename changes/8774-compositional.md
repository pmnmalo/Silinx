In short:

- **Proofs part by part:** Verify Assertions' **Part by part** proves the modules a design instantiates first. It then
  proves the design with each of them replaced by its assertions.

In detail:

- **Compositional proofs (#8774):** `core/verify-compose.js` proves each instantiated module that has assertions on its
  own. The module is then proved with every instance of a proved one replaced by its contract: its registers free, its
  assertions assumed, its assumptions to prove. When that fails, the module is proved whole, with a warning. This
  ships as the Verify Assertions dialog's check box and the MCP's `verify` with `compositional` (its data's `parts`
  and `whole`). ABC's pdr and the liveness proof take the free signals as inputs (`setundef -undriven -expose`).
