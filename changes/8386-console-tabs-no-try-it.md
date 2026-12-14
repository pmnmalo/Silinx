In short:

- The console's tabs are All, Design, Simulation and Implementation: Try it's messages show under Design (and All), as Try it is part of Design.

In detail:

- **The console's Try it tab removed (#8386):** the console's filters are All, Design, Simulation and Implementation; Try it's
  lines (a run's, its warnings and errors, its board's messages) are Design's (`web/js/messages.js`), and the message source
  `emu` is retired (`core/message.js`), a line of it from an older Silinx (a shared project's owner) read as Design's.
