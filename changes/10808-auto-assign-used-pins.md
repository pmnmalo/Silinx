In detail:

- **Auto-assign leaves out a pin another net already has (#10808)**: with an inout on the Basys2's M5, it gave M5 to `led<0>` too, then refused its
  own result. The next LED is taken, and what is left without a pin is said. `pin_planning`'s description names the PDC.
