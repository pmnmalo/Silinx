In detail:

- **nextpnr-himbaechel-spartan6 0.5.3 (#6061):** the Spartan-6's nextpnr pinned at 0.5.3 (pmnmalo/nextpnr-spartan#60):
  router 2's bounding box of an arc goes round a part of the die that no general wire crosses, the XC6SLX45's hole (its
  rows 0 to 35, columns 25 to 34, where only the clock rows' HCLK wires cross). An arc kept in those rows had only a
  global clock line through a BUFH to cross: on two placements of `test/s6-pad-paths-lib.mjs`'s design the route took
  40 to 100 s (40 iterations or more), now 1 to 2 s (2 iterations). Every other placement measured routes as before,
  the same frequency and iterations; no box on the XC6SLX16 changes. THIRD-PARTY-NOTICES follows.
