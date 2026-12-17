In short:

- **Unbounded proofs:** when induction cannot prove a module's assertions, Verify Assertions and Verify Property try
  ABC's PDR. It proves the property for every input sequence, or names the depth that shows a failure the depth
  missed.

In detail:

- **ABC's PDR after the induction (#8774):** Verify Assertions and Verify Property run ABC's pdr on the assertions
  (`miter -assert`, their assumptions as constraints, 10 s at most) when `sat -tempinduct` leaves them bounded. The
  verdict is proved "by an inductive invariant", or bounded with the depth that shows a later failure (`beyond`), or
  bounded as before. The MCP's `verify` gives the same, its data's `method` and `beyond` for a property too.
