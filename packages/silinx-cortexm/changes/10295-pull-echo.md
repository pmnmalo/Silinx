In detail:

- **A pin on a circuit (Fixes #10295):** `SocNode`'s `circuit` (`Stm32Node`'s, `Ra4m1Node`'s), the pins on a circuit that says its
  own shorts: the part says none on them, so its own pull heard back, then driven the other way, is not taken for one.
