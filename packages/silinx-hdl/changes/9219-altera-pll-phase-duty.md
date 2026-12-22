In detail:

- **The `altera_pll`'s phase shifts and duty cycles (#9219):** the model's outputs start `phase_shift<i>` after the lock (a negative
  one, as an SDRAM's clock has, that much earlier: its period less it) and are high `duty_cycle<i>` per cent of their period; both
  were ignored, with no message.
