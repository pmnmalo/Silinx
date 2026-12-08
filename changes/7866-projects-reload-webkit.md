In detail:

- **The UI test "open, switch and close projects" in WebKit (#7866):** it loads the app again by reloading the page,
  whose cancelled requests the harness leaves out of the page errors (#4475), instead of going to its address, where
  CI's WebKit said Beta's reports and git status, still in flight, as "access control checks" and failed it twice.
  Tests only.
