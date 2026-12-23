In short:

- **A keypad encoder in circuits, the MM74C923:** wired to the 4×4 keypad and a clock, it gives each key's code and says
  when there is one.

In detail:

- **The MM74C923, 20-key encoder (#9237):** it scans its four columns, a step each period of OSC, and a key that stays down
  for four periods gives its code, kept until the next, with DA high while it is held; two keys roll over. Its rows are
  pulled up inside the chip, so that Check Circuit does not call them floating. Its clock comes from outside and its
  debounce time is fixed: the capacitors of OSC and KBM are not simulated, which its Part info says. KiCad's MM74C923
  behaves as it. Convert to Schematic takes it, its keypad too.
