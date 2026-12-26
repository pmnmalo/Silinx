In short:

- **Spartan-3E and Spartan-6:** the timing step now warns when a pin's I/O standard has no measured delay, and no longer says
  "All constraints were met." when an OFFSET depends on such a pin.

In detail:

- **A pad whose I/O standard has no measured delay is named (#10898)**, in the console, `open/timing.txt` and `report.timing.unmeasured`.
  It is timed with LVCMOS25's delay, which may be shorter, and nothing said so: on the Spartan-6 any standard but LVCMOS12 to
  LVCMOS33 and LVTTL, on the Spartan-3E those too and an output at LVCMOS18, LVCMOS15 or LVCMOS12. When an OFFSET counts one, its own pad
  or its clock's, the verdict says how many do. New in the API: `unmeasuredLine`. Tests: timing-pads.
