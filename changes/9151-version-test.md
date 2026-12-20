In detail:

- **test/version.test.js against the version it runs on (#9151):** compareVersions is checked against a version far above
  any release (999.0.0) rather than 16.0.0, which failed once Silinx was 16.0.0.
