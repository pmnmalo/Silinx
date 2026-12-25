In detail:

- **The Spartan-6's way to a pad's T has its bits (part of #10755).** A tri-state output or a bidirectional pin does not route on the Spartan-6:
  the four switches to a pad's T were unknown to the bit database, on every pad, and so left out of nextpnr's chip database. They are ISE's now,
  read in its bitstreams of tri-state outputs on every pad of the XC6SLX9, XC6SLX16 and XC6SLX45, and the routing check takes a pad's data and its
  enable as two nets through one OLOGIC2. The pins route once nextpnr's package has a chip database made with them.
  Tests: s6-tristate.
