In detail:

- **UI tests: a failed module import the app logged is run once more too (#7173):** WebKit failing to load a module from
  the tests' local server, which the harness runs once more (#4428), failed a test of CI's WebKit job when the app caught
  the import and logged it by `console.error` (`console.error: TypeError: Importing a module script failed.`): the
  harness's `loadFailure` took only the `uncaught: ` form. It takes the `console.error: ` form of WebKit's and of
  Firefox's failed import too, still only when every page error is one (test/ui/harness.js). Test: harness's loadFailure.
