In detail:

- **The Rename Symbol and quick fixes' UI test waits for the console's fix (#9850):** it is drawn once `core/quickfix.js` is
  loaded, a moment after its message's row (#9828); the test read the row at once.
