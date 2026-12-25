In detail:

- **The boards' test takes the Cora Z7's missing flash (part of #4692):** the board has no configuration flash (it boots from
  its microSD card), and the test of the boards' data asked every board for one. It names the Cora Z7 as the one without, and
  still asks every other board for its flash's type.
