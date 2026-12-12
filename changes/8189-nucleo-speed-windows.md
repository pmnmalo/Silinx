In detail:

- **The Nucleo's real-time test on a slow runner (#8189):** `test/cortexm-speed.test.js` measures up to ten tenths of a
  second and stops at the first over a fifth of real time, where it took the best of three: a Windows runner slow for
  all three windows read 17 % (#8187) where it usually reads a third.
