In short:

- **Simulation:** a wave row selected, the Simulation tab's hierarchy shows the test bench's row at its top, with the most of
  its instances under it; the Objects panel takes less of the height.

In detail:

- **The test bench's row at the top of the Simulation tab's hierarchy (#11888):** `renderProcessTree`'s `reveal` takes a row's
  id, scrolled to the top; the hierarchy's panel is 65% of the height (42% before), the Objects the rest, its splitter as it was.
