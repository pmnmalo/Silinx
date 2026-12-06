In short:
- A multi-device project (no top module) no longer shows the Design Summary for a moment as it opens.

In detail:
- A project with no top module opens no Design Summary (#7468): its open opened one behind the documents and the Processes panel closed it a moment later (#1295), which test/ui/system-if-match.test.js waited for as the open's end and found only when it looked in time; the test waits for the open itself.
