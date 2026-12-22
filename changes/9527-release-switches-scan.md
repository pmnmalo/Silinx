In detail:

- **The scan for release switches runs on every pull request (#9527):** the test that no build's channel nor release switch
  is left in the sources is a file of its own, `test/release-switches.test.js`, among the repository-wide ones.
