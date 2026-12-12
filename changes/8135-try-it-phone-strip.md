In short:

- On a phone, Try it's board has its switches and buttons repeated under it, large enough for a finger, as the Board
  Emulator's had (#8135).

In detail:

- Try it's boards on a phone (under 600 px): each board's switches and buttons repeated under it, 44 px at least at
  their own size (not the board's zoom), in the board's order, each with its name and the design's bit; a tap toggles a
  switch, a finger held holds a button (`web/js/emulator-touch.js`, `web/css/phone.css`, `web/js/tasks-emu.js`; the
  Board Emulator's #5121). The strip reads Try it's tips ("SW0: sw<0> (P11)") as well as the Board Emulator's. Part of
  #8135
