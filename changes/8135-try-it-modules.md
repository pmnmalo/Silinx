In short:

- Try it's VGA monitor and serial terminal can be hidden and shown again from its toolbar's menu, as the Board
  Emulator's could (#8135).

In detail:

- Try it's modules outside the board (the VGA monitor, the serial terminal) each have a checkable item under "Show" in
  its toolbar's menu: hidden, the box is gone and the design goes on; the choice is remembered per module (the Board
  Emulator's #2522, `web/js/emulator-modules.js`, mounted again, not twice, when the boards are built again). Part of
  #8135
