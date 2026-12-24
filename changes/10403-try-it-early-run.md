In detail:

- **Try it's Run or Step pressed as the bench has just compiled (#10403):** they wait for the run's first state, at time 0,
  as they wait for its compilation. Pressed before it came, or started by the owner of a shared project followed, the
  console said "Cannot read properties of null (reading 'now')", and after Run the bench said it ran and stood still.
  Step pressed while the bench compiles makes its step once it is ready and leaves it paused: it stood still too, said to run.
