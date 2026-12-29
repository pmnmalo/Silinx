In short:

- **An output with an enable on a Cyclone V board with the Silinx toolchain** (a `Z` at times, an `inout` that the design drives) stops Place & Route with the names of the ports and what to do.

In detail:

- **The Cyclone V's tri-state pins (#10756)**: nextpnr-mistral stopped on Yosys's own tri-state cell, "Unable to place cell 'y_MISTRAL_OB_PAD_I_$_TBUF__Y'". The error is now said
  before it runs, in the design's terms. Quartus Prime makes such pins.
