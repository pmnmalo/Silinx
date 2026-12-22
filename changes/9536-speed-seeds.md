In short:

- **Optimization Speed on the iCE40, ECP5 and Gowin boards:** it now places and routes a design several times and keeps
  the fastest, 6 to 8 % faster on average on the examples; before, it gave the same circuit as Fast.

In detail:

- **Optimization Speed tries several seeds on the iCE40, the ECP5 and the Gowin (#9536):** Place & Route runs nextpnr with ten
  seeds (four for a design of over 2000 cells, two over 8000) and keeps the fastest routed design, the console and the
  timing report giving each seed's frequency. Fast and Area are unchanged.
