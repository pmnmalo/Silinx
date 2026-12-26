In short:

- **Simulate Bench run again:** the time of the run before is no longer shown while the new one is made ready, and a Run
  clicked meanwhile no longer runs the bench twice.

In detail:

- **Simulate Bench and Simulate Device run again (#10201):** the document's status line kept the time of the run before
  until the new one started to compile: it is cleared as the new run takes its place. Run or Run 100 ms clicked before
  the bench was ready, or twice at a breakpoint, started two loops on the same run, its end said twice: it is one run
  now, the longer of the two asked for. Restart clicked before the bench was ready no longer lets it run by itself. A
  check of a real board's bench (`test/ui/bench-real.test.js`) failed once by both.
