In short:

- **Silinx HLS: a task that never ends (`while (1)`) gives its last values** when its loop is cut in pipeline stages.

In detail:

- **A pipelined loop that never ends (#11077)**: cut in stages to fit the clock, it held every stage while its stream was empty, those
  with a value to write too, and the call that waited for them never ended. An iteration with nothing to read is now not started, and
  the ones before it go on. A loop that reads a stream in a later stage keeps its states.
