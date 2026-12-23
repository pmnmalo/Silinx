In short:

- **The Blue Pill's own LED on the bench:** off while the program does not use its pin; before, it was drawn lit.

In detail:

- **A Blue Pill's LED, PC13, was lit in Try it and `try_it` when no program drove its pin (#9843):** it lights at 0, and its
  brightness was taken as the time the pin was not at 1, a floating pin's too. It is now the time the pin is at 0. Tests:
  stm32-boards.
