In detail:

- **The tests press the bench's Try it once (#10369):** `tryBenchItself` (`test/ui/try-device.js`) waits for the project
  and for the drawing's first view, its components', then presses Try it once. It pressed it again every half second until
  it ran: a press that landed as the run appeared, still compiling, stopped it, and the next one compiled it again, which
  failed a test now and then. The product is not changed: pressed once while the view loads, Try it runs, tested too.
