In detail:

- **The tests of an opening that fails hold for the browser edition again (#12033):** the drawings' HDL files are checked at each opening
  there as with the local server, now tested; the tests failed only the reads that take the project's lock, which the check's no longer
  do since #11854.
