In detail:

- **The FPGA boards' I/O points table off the page's start-up (#8992):** #8931's table of each board's I/O points, by
  which its own I/O pins are placed, moves from `core/circuit-boards.js` to `core/board-io-table.js`. The page loads it
  before a project opens or a circuit's editor mounts, and the bench's worker before its run; Node reads it at once. The
  eager bundle is back under its budget (3,631 → 3,619 KiB).
