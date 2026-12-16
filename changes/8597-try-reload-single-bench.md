In short:

- A reload while Try it runs on a single device's bench runs it again there, with no error.

In detail:

- **Try it on a single device's bench comes back after a reload (#8597):** the bench's toolbar's Try it kept
  `trybench:bench.circ.json` for the reload, which reopened it by the bench of several devices' path and said
  `ERROR: Try it: bench: the project has no bench of devices`, the bench not reopened. `tryBench` takes the bench's file
  from the kept key when the project has no bench of several devices.
