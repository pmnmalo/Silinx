In detail:

- **A static task's variables that keep their value (#11907):** `synth-static.js` makes them the calling process's own before it is written, the same for
  all its calls, so the latches and registers of a process's variables hold for them. Test: static-task-kept.
