In detail:

- **The follow tests say what the follower did when one fails (#8076):** `test/ui/collab-activity.test.js` records the
  follower's presses (where each landed, the row under it, what was on top) and adds them, its presence and its console's
  last lines to a failure's message: the flaky follow tests (a press not taken for browsing alone) did not fail again in
  ten throttled runs, so their next failure on CI or locally shows the race.
