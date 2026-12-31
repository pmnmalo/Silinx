In detail:

- **A 7-series block RAM read more than 18 bits wide (#12094)**: nextpnr takes the outputs of its upper half as clocked by the RAM's
  other port; with that clock tied off, as a ROM's, their paths were in no clock's frequency and the constraints could be said met
  over them. They are now timed on the clock that reads the RAM: the frequency, the verdict, the choice of the best
  seed and the critical paths have them (`src/xc7-wide-ram.js`).
