In detail:

- **A DCM whose clock comes from a pad with no dedicated path to it is said again on the Spartan-3E (#11219)**, with the pads that have one: `DCM u_dcm: its CLKIN comes from the pad B8 through general routing: only B9, A9, A10, C9 reach its CLKIN
  on a dedicated path.` nextpnr 1.7.0 no longer says it where the clock's way turns at the edge of the die; Silinx reads it from the routed design.
