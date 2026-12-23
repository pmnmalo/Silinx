In detail:

- **One description of each board (#5496, its first part):** `core/board-description.js` describes an FPGA board and a
  processor board in one shape (its name, class, clocks and pins, each with its I/O standard and level), from today's
  tables; the bench's check reads its boards' pins there. No change in what Silinx does.
