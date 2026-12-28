In short:

- Gowin boards: an output keeps the drive its constraint asks for in a design with an LVDS output, whatever the ports' names.

In detail:

- **A Gowin output's drive beside an LVDS output (#11455):** every pin lost its drive's fuses when the last cell placed, by its
  name, was an LVDS buffer, as in Apicula 0.32; each pin's is its own now. Test: gowin-diff-io, the fuses read back from the `.fs`.
- **A Gowin differential input (#11460):** no longer has the fuses of an unused pin on top of its own, in a bank at 1.2 V or 1.8 V.
