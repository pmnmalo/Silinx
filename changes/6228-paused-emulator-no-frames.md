In detail:

- **A paused Board Emulator asks for no animation frame (#6228):** the message centre (`web/js/messages.js`) asked for a
  frame on every change in the workspace, to look for a new SSim console or emulator log, so a paused emulator's
  redraws (its status line, its oscilloscope) still asked for one now and then. It now asks only when a change adds an
  SSim window, its console or an emulator log. Regression test in `test/ui/emu-hidden.test.js`.
