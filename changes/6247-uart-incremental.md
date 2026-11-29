In detail:

- **A System run's UART links decoded once each change (part of #6247):** each report of a run (every 5 ms slice of
  Simulate System, every frame of the System Emulator) decoded each UART link's whole history again, so a long run got
  slower with every byte sent. `core/system-decode.js`'s `linkTraffic` keeps each link's decoder and feeds it only the
  changes new since the last report, the frame under way flushed on a copy; the bytes the same. `test/system-decode.test.js`:
  against the whole history's decode at random cuts (8N1, 8E1 with errors, a run started again), and each change fed once.
