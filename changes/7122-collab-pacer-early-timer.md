In detail:

- **A shared project's views never two within their pace, a loaded computer's too (#7122):** the pacer of a
  participant's view (core/collab-select.js) sent the pending one when its timer fired, which Node fires early by the
  clock when its loop was busy before the timer was set; it is armed again for the rest. test/collab-pace.test.js's
  owner closed whatever its test's end: its failure on a loaded macOS runner had left the owner open, the file's process
  running and the nightly's macOS and Windows jobs cancelled at 90 minutes (#7119).
