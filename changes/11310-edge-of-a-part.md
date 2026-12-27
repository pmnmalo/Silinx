In short:

- **VHDL**: `rising_edge(s.clk)`, of a record's field or of an array's element, is read: a clock kept in a record can be used.

In detail:

- **VHDL: the edge functions and the signal attributes of a part of a signal (#11310):** `rising_edge`, `falling_edge`, `'event`, `'stable`, `'last_value` and `'last_event` of a record's field, an array's element, or a bit or a slice of one, which were refused, in the simulation and, for a clock and an asynchronous reset, in the synthesis.
