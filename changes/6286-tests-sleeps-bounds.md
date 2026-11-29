In detail:

- **Tests that waited a fixed time, then asserted that something happened, wait for it (#6286):** the System
  Emulator's rate runs until 10 ms of the board's time and checks it never ran faster than 1/100 of the time it
  took; its buttons' "still running" waits for the time to move on; the serial terminal at the wrong rate waits for
  what comes back before checking it is not the line (nothing at all passed before); the ASM chart waits for its
  view drawn; the PWM LED waits until it is dimmer. In the unit tests, the project watcher's looks are counted on
  node's mock timers (four in 700 ms, 31 in 300 ms, exactly), a request held at once is checked before the event
  loop's next turn rather than under 100 ms, the owner's views' count has no lower bound a loaded machine can miss
  (the pacer's own test counts them on its clock), and a live schematic's snapshot has two seconds, not half a
  second.
