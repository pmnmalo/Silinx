In short:

- Try it started just after an edit of the bench no longer starts again by itself a second later, the board's switches moved
  meanwhile back to off.

In detail:

- **Try it started on a bench not saved yet runs once (#10135):** Try it noted the design it runs, then saved the bench's
  edit itself, and took that save for a change of the design: it ran again less than a second after it started, saying
  "the design changed: run again.", the boards' switches off. It now saves the documents and makes the drawings' missing
  code before it notes the design. A change saved later still runs it again. Test: `test/ui/emu-refresh.test.js`.
