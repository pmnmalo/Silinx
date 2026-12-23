In detail:

- **The test of an answer that comes just as the scheduler looks for it (#9525):** the engine's Worker holds each
  answer until the scheduler has looked for it, so that the order it checks is certain on a machine where the Worker
  answers first (CI's Windows run found two looks of three).
