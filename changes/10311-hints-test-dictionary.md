In detail:

- **The Portuguese messages of `test/ui/hints.test.js` waited for (#10311):** a design check's message is drawn in
  Portuguese when its dictionary has come, a moment after its help; the test read it at once and failed on a slow machine.
