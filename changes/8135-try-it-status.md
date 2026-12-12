In detail:

- Try it's status line, while it runs, is rewritten twice a second at most, as the Board Emulator's (#1106): it was
  every frame, its figures changing too fast to be read; paused, at once (`web/js/system-emu-view.js`). Part of #8135
