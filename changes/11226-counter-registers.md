In detail:

- **Check for a Chip names every register that a power-up counter resets under that counter (#11226):** some had a message of their own, which said
  that nothing resets them. On micro80-fpga the counter `boot` now lists 15 registers, not 11. The designs refused are the same.
