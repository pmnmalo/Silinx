In detail:

- **UI tests' race with the Git menu (#7174):** UI stm32-program and UI system-program (its Uno over Web Serial, its
  untrusted project's Program All) play the browser edition on the server edition's page by setting `api.standalone`.
  They now also stub the GitHub sign-in that the browser edition's API adds, for as long as the flag is set: a git
  status read meanwhile built the Git menu, which called `api.githubSignedIn()` and failed the test now and then. The
  helper is shared (`test/ui/browser-edition.mjs`). UI stm32-program builds the Git menu inside that window too, so the
  case is checked every run.
