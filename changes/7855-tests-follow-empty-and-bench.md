In detail:

- **Three tests follow what main does now (#7855):** drawing-language and cpu-drawing-code took an empty state diagram
  for one that makes no file, which #7839 changed (its module's skeleton at once): a diagram with two states of one name
  is now the one with errors, and an empty FSM on a PIC has its C of no states before it is drawn; circuit-shield
  pressed the Multi-function Shield's button as soon as Try it started, before the bench's run (#7785) was ready, and
  now waits for its ready line. Tests only.
