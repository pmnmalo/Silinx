In detail:

- **usability.yml's inputs never pasted into its scripts (#6927):** the test files asked for by hand are passed as one
  argument each (an array, after `--`), never word-split nor globbed, the seed and the steps are checked to be whole
  numbers, and the matrix is made by `jq` from the checked values rather than by pasting them into JSON. SECURITY.md says
  the workflows use GitHub's own actions only, which the repository's Actions settings are to allow alone.
