In detail:

- **The processes' UI test asks for no Try it row (#8469, after #8444):** `test/ui/editing.test.js`'s "processes that
  need no ISE" double-clicked the device top's Try it row, which #8444 took out of every process tree (the device's row's
  menu and the toolbar's run it); it now asserts that the Processes hold none. It failed the nightly CI of 2026-12-14 in
  Chrome, Firefox and WebKit.
