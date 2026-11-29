In detail:

- **The oscilloscope's note only when it is used (#6400):** with the compiled engine, the default, the Board
  Emulator's oscilloscope said in the console at every opening that it needs the event-driven engine (#6256). Its
  channels stay disabled with the reason as their tip, and the console says it once, when the oscilloscope's box is
  clicked. UI tests: emu-scope (nothing said at the opening, once after the box is used), narrow's (#5299) console
  lines as before.
