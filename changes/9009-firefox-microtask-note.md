In detail:

- **The UI tests in Firefox (#9009):** Firefox's own note that it reordered a page's microtasks ("The execution of
  microtasks on this page was reordered to avoid unsafe execution.", logged since Import checks a zip with
  DecompressionStream, #8849) is no longer taken as a warning of the page: the harness matches it by its whole text, on
  the local server's page only (`engineNote`, with its test); the product is unchanged.
