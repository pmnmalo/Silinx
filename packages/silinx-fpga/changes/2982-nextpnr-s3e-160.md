In detail:

- **The Spartan-3E's nextpnr engine at 1.6.0 (part of #2982):** `@silinx/nextpnr-himbaechel-spartan3e` 1.6.0
  (nextpnr-spartan PR 76). Its timing analysis agrees with Silinx's: a net's branches, a SLICEM's slower logic, a routed
  connection's fixed part and no skew on a global clock, which it left out; and the critical path's connections are routed
  again after the routing, a change kept only when the timing gains. On nextpnr built natively, seeds 11-20, the mean
  period is 2.0 % shorter on nine designs and 1.0 % on ten examples on the XC3S250E and XC3S1200E, single designs from 5.0 %
  shorter to 1.9 % longer; the slices are the same. In the application's flow, eleven examples on the
  Basys2-250 and the Nexys2-1200 with seeds 1-5, the median period is shorter on 15 of 22 and longer on 7, 1.4 % shorter on the mean:
  less than one design's own spread from seed to seed, about 3 %. The frequency nextpnr's own log gives is lower on most designs, which are
  no slower: the period Silinx reports is its own analysis's, as before.
