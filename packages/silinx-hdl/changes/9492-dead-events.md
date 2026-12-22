In detail:

- **What will do nothing is no event (#9492):** a transaction its driver deleted, the timeout of a wait another event ended
  and the delay of a thread that was ended stay out of a run's end (`stall`), of its `pending` and of `nextEventTime()`; they
  make no time step of their own, nor count in `maxSteps`.
