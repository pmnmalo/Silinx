In detail:

- **A test no longer writes in the repository's examples (#11121):** the one of an example's hidden files (a Mac's `.DS_Store`)
  puts them in a copy of the server and of the example, in a temporary folder. `project-system`'s, which compares the examples
  before and after its run, failed when the two ran at once.
