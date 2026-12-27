In short:

- **Check Syntax**: a sensitivity list with a part of a signal, in a process that reads another part of it, has the warning of a missing signal.

In detail:

- **The sensitivity lists' check looks at parts of signals (#11319):** `process (v(1))` that reads `v(0)`, `process (s.c)` that reads `s.d` and Verilog's `always @(v[1])` that reads `v[0]` had no warning. They have the one of a signal that is not listed, with the signal's name. Parts that together hold what is read have none, nor has an index whose values are not known.
