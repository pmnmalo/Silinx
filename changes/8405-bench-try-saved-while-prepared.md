In short:

- **Try it on the bench:** a source saved while the run is being prepared (its firmware built, its netlists made) now runs
  again once the run starts, instead of being left out until the next change.

In detail:

- **The bench's Try it checks the design once it listens to its changes (#8405):** `runAgain` (web/js/circuit-try-bench.js)
  compares the design with the one taken before the run read it as soon as it listens, so a change saved in between, whose
  event was fired before anyone listened, runs again at once; a UI test holds the run's start while a change is saved.
