In detail:
- **The Tasks panel's iMPACT test selects the Basys2's PROM by its name (#6088):** it clicked the chain's first
  device, the PROM while the Basys2's chain listed it first; since #5080 the FPGA is position 1, so the test selects
  the XCF02S by name.
