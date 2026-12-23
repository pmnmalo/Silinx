In detail:

- The test of `external-reports.yml`'s script gives it a HOME and a PATH of its own, not the machine's: on GitHub's macOS
  a program in the PATH wrote that brew needs a HOME, and the test failed (#9911).
