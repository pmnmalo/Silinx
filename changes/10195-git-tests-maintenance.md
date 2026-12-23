In detail:

- **The git tests' repositories (#10195):** a push or a commit starts git's maintenance in the background, which removed the
  objects that the test's next clone was copying, so the clone failed once in a while. The tests' git now has it off, in one
  helper (`test/git-env.js`), and a test checks that every test that clones or pushes a repository of its own uses it.
