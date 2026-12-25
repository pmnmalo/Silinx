In detail:

- **An `inout` on a part of a signal (#10844):** a module's `inout` connected to one bit or a slice of a bus (`pad u (a, en, q, y[0]);`)
  passes the design checks again. It does not build yet: the synthesis refuses that connection (#10874). It is two copies inside
  Silinx, one each way (#4360), which the rule on a net driven twice (#10415) counted as drivers. The copy into
  the module is no driver now, and the one out of it is one only when something inside drives the port, with its `Z`. Two that clash on a bit are refused once, on the net,
  at the lines that drive it.
