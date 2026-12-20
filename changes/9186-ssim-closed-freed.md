In detail:

- **SSim closed, freed again (#9186):** the Console's copy of an application's line of SSim's console (its coverage
  summary since #9181, a run's Break or stop, a warning) kept SSim's whole window and simulator after it was closed,
  through the line's drawing in the interface's language, a closure of SSim's console; the drawing is made outside it
  now. The ISim command line test (#215) expects the first run's coverage summary in SSim's console, before the
  commands that waited for that run, as the specification says.
