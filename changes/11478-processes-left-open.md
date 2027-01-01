In detail:

- **Time limits cleared once they no longer count (#11478):** following a shared project (`follow_project`), a shared room's wait
  for a first message that is refused and a real board's wait for its start, when its run is over early, left a timer running
  for 10 seconds to a minute. Test files that kept their process alive after their last test, one for five minutes, end at once.
