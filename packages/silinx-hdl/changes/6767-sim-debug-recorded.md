In detail:

- **The simulator's debugger on a run with no design (#6767, #6770):** `simDebugger` of a run recorded (one with no
  design, as the IDE's System waves give it) has no stops and says each breakpoint is in no file of the simulation; it
  threw "Cannot read properties of undefined (reading 'procs')". A stop's reasons are a table with no prototype (#3560,
  #6771).
