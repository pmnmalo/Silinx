In detail:

- **The Spartan-6's least period (#10258):** its `timing.txt` ends with the two proved bounds of each clock's period, and the flow's
  report has them (`timing.clocks[].leastNs`), as the Spartan-3E's. Found quicker on the Spartan-3E too:
  only the slowest paths' connections are searched, and the shortest of each kind of input at once, back from it.
