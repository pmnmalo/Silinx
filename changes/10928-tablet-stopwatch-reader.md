In detail:

- **The tablet's usability test of the stopwatch no longer fails now and then (#10928):** it read the display at a pause, and a
  digit caught as it changes shows the numbers it blends: a 3 and a 4 look a 9, so 0.83 was read as 0.89, the time it then
  stopped at. The test compares with the earliest number the digits can be. Try it is as it was.
