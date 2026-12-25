In short:

- **A module's `inout` connected to one bit or a slice of a bus** (`pad u (a, en, q, y[0]);`) builds again: it was refused as a net driven twice.

In detail:

- **An `inout` on a part of a signal (#10844):** it is two copies inside Silinx, one each way (#4360), which the rule on a net driven twice (#10415) counted as drivers. The copy into
  the module is no driver now, and the one out of it is one only when something inside drives the port, with its `Z`. Two that clash on a bit are refused once, on the net,
  at the lines that drive it.
