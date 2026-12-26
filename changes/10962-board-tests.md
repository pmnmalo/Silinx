In detail:

- **A changed board description runs the tests that check every board (#10962):** a pull request that changes `core/boards*.js` also
  runs 18 quick unit tests that read the boards through the device database (`BOARD_TESTS` in `scripts/related-tests.mjs`: the
  drawings' parts, the pins, the levels, the examples' LEDs…), about 20 s in all. A change of the ULX3S's switches had passed
  without them and would have failed in the nightly run.
