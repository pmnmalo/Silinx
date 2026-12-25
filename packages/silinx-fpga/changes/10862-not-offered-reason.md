In detail:

- **A part not offered refused with its reason (#10862):** `silinx-fpga build --part xc3s1600e-fg320-4` says that nextpnr has
  no chip database for the die yet, not that its bit database is missing. `s3eNotOfferedReason(device, only)` is that text.
