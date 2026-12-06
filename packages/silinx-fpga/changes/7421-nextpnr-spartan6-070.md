In detail:

- **nextpnr-himbaechel-spartan6 0.7.0 (#7421):** the Spartan-6's nextpnr pinned at 0.7.0 (pmnmalo/nextpnr-spartan#66).
  Its chip database `chipdb-xc6slx9` holds the XC6SLX9's TQG144 beside its CSG324: the EDGE Spartan 6's part (#7364),
  with its 102 pads at the same sites. A test places and routes the traffic design on the EDGE's pads with no warning.
  The chip databases are built from Silinx's main with #7378: the 27 switches measured for the EDGE are no longer left
  out, so the XC6SLX16 leaves out 48 931 PIPs instead of 49 534. The EDGE is not yet in the open flow (#7364's
  phase 3). THIRD-PARTY-NOTICES follows.
