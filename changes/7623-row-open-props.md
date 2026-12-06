In detail:

- **A device's row double-clicked, the bench not open or a single device's board (#7623, a fix of #7569):** a single
  device's board row (Basys2) double-clicked now opens the bench with its board selected, centred and its Properties
  panel shown, unfolded when it was folded (its row had no double click: a folded panel stayed folded); a multi-device
  project's bench opened by it is centred on the part once its component view is drawn (the editor's `ready`; before, its
  fit moved the part off the middle). Tests: the UI test device-row-open (the panel folded first, the bench closed, a
  single device's board, a narrow window).
