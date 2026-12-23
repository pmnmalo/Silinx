In detail:

- **A UI test corrected (#10144):** `test/ui/circuit-board-thumbnails.test.js` keeps each board's row of the Parts panel in
  view until its thumbnail is drawn. It scrolled past them all at once: on a slow machine rows passed between two frames
  were never drawn, and waited for in vain. No change in what Silinx does.
