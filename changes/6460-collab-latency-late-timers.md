In detail:

- **The shared project's latency benchmark tells the delay from the latency (#6460):** a loaded Windows runner failed
  the test "with 40 ms of round trip: once per hop": the relay's keystroke took 123 ms (median) against a bound of 92.
  The relay was not slow: the same job's test with no delay had every path's keystroke within a few ms. The time was
  the benchmark's own delay: its holds are timers (`setTimeout` of 20 ms per hop), which Windows' clock fires a tick
  late and a loaded machine later still (here about 40 ms each). `scripts/collab-latency-lib.mjs` now times each hold
  and `measure()` reports, for every case, how late they fired (`late`, their 95th percentile; 0 with no delay); the
  test bounds the latency by the holds actually taken (per hop: half the round trip and their lateness) and the work's
  own few ms, instead of widening a fixed bound by Windows' ticks a third time. An update that waited for a round trip
  more still fails it. Tests: collab-latency (a new test with the holds' timer 40 ms late, which the old bound fails).
