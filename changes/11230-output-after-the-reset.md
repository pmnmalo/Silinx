In detail:

- **Check for a Chip watches the outputs after the reset too (#11230):** an output that the reset holds at one value, and that then shows a
  register no reset sets, refuses the design, which was accepted. A comparison of a wide register with one value can still pass.
