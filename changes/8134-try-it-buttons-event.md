In short:

- Try it's board on the event-driven engine answers a button at once: a button let go comes back up within a second, and
  the design sees the release at once, as on the Board Emulator (#8134).

In detail:

- Try it's board (the System Emulator) on the event-driven engine: a button clicked and let go stayed down for seconds,
  held until the design had seen 100 ms of the board's time; it is now held a second of the user's time at most, at the
  rate the board runs, measured (the Board Emulator's #5849, back in Try it). A run of the bench goes as far as the last
  one's pace allows in about 50 ms of the user's time (at least 10 µs of the board's, at most 50 ms), so that an input is
  seen at once on a slow engine too, not four seconds later (`web/js/system-emu-view.js`). Try it's lines in the console
  ("Try it: …", its warnings and errors) are the emulation's, under the Design task's filter with the Board Emulator's
  (`web/js/messages.js`). The usability tests' Board Emulator opens without the Tools menu's item #8051's phase 5b
  removed. (#8134)
