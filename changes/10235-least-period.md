In short:

- **How far a period is from the least it could be:** on the Spartan-3E, the Static Timing Report ends with the least period
  each clock could have with this placement and with this logic, so that it says whether another placement may help or the design must change.

In detail:

- **The least period in the Spartan-3E's timing report (#10235):** two bounds by the period's own delays: with this placement, each
  connection on its fastest route; with this logic as packed, each connection the shortest of its kind on the device. In the MCP
  server's timing report too.
