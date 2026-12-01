In detail:

- **nextpnr-himbaechel-spartan6 0.5.4 (#6747):** the Spartan-6's nextpnr pinned at 0.5.4 (pmnmalo/nextpnr-spartan#62):
  its chip databases are built from Silinx's main with #6198 merged, so the XC6SLX45's 32 switch boxes beside the die's
  hole (INT_TERM, INT_TERM_BRK) may be routed through: the XC6SLX45's chip database leaves out 84 035 PIPs instead of
  156 227. The pin also brings Silinx's device graphs, bit database and delay model as they were on that commit
  (the previous one was #3349's). THIRD-PARTY-NOTICES follows.
