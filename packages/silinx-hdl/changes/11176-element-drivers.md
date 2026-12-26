In detail:

- **The simulator resolves each element of a VHDL record or array among its drivers (#11176)**, and an `inout` port connected to one reads it. An array whose elements have one driver each is written as before.
