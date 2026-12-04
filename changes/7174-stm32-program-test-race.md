In detail:

- **A UI test's race with the Git menu (#7174):** UI stm32-program plays the browser edition on the server edition's
  page by setting `api.standalone`. It now also stubs the GitHub sign-in that the browser edition's API adds, for as
  long as the flag is set: a git status read meanwhile built the Git menu, which called `api.githubSignedIn()` and
  failed the test now and then. The test builds the Git menu inside that window too, so the case is checked every run.
