In detail:

- **Run PS Program no longer takes a cleared PL for a configured one (#10825):** the PL's DONE that it reads
  (`devcfg.INT_STS`, bit 2) is a flag that stays set once the PL is cleared, so the PS-PL level shifters could be turned on, and the resets
  released, on an empty PL. The load now writes a 1 to that flag alone, which clears it unless the PL is configured
  (UG585), then reads it, in OpenOCD's script and in Silinx's own engine; the plan's bounds take that one value of that register and
  no other. From the manual, not seen on a board.
