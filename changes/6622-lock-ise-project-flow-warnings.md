In detail:

- **The nightly ISE tests: lock-fpga's warnings in ISE's project flow (#6622):** `test/ise/xise-interop.test.js` expects,
  for lock-fpga on the Basys2, the four Xst:753 warnings ISE's own project flow gives on its sync circuit's 74175, whose
  Q̅ outputs are open as on a breadboard (XST of the Spartan-6, on the Nexys3, gives none). Silinx's ISE flow leaves them
  out (#4020), so its build of lock-fpga still expects no warning. The warnings in `test/ise-lock-warnings.mjs`, checked
  in `test/circuit-xst.test.js` against the example's `sync.vhd` (the chip's instance on the line they name, its open
  outputs, each left out by Silinx's flow).
