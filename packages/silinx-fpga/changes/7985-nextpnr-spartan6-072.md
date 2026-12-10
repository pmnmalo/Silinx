In detail:
- **nextpnr-himbaechel-spartan6 0.7.2 (#7985):** the Spartan-6's nextpnr pinned at 0.7.2 (pmnmalo/nextpnr-spartan#69):
  its packer makes a CARRY4's stage whose sum and carry out both leave the slice a gate (AND2L) when another stage of the
  slice is one, as Silinx's Map does since #7985, so selftest-fpga packs with nextpnr's Map too. THIRD-PARTY-NOTICES
  follows.
