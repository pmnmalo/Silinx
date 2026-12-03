In detail:

- **ecp5-device and ice40-device after XST (#7028, #6940):** their Design Properties case moved the device back to a
  Spartan-3E part and expected its Toolchain list unlocked (Silinx or XST); since #6940 it is the Silinx toolchain alone,
  locked as the ECP5's and the iCE40's, and they check that. They were outside the related set of #6940's first phase.
  Tests: UI ecp5-device, UI ice40-device.
